import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import { evaluateContentSafety } from "./content-safety.js";
import { TtlCache } from "./ai-guardrails.js";

const lookupRateLimiter = new TtlCache<number>(15 * 60 * 1000, 5000);
function enforceMemberLookupLimit(actorId: string, count: number) {
  const key = `msg-lookup:${actorId}`;
  const used = lookupRateLimiter.get(key) || 0;
  if (used + count > 60) {
    throw new HttpException(
      "Bạn đã tìm kiếm quá nhiều tài khoản trong thời gian ngắn. Vui lòng thử lại sau.",
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  lookupRateLimiter.set(key, used + count);
}

@Controller("api/v1")
export class MessagingController {
  constructor(@Inject(Database) private readonly db: Database) {}

  private async participant(conversationId: string, userId: string) {
    const row = await this.db.record("conversation_participants", {
      conversationId,
      userId,
    });
    if (!row)
      throw new ForbiddenException("Không có quyền truy cập cuộc trò chuyện.");
    return row;
  }

  private async areConnected(a: string, b: string) {
    const row = await this.db.one(
      "SELECT id FROM connections WHERE status='ACCEPTED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
      [a, b, b, a],
    );
    return Boolean(row);
  }

  private async canMessage(from: string, to: string) {
    const blocked = await this.db.one(
      "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))",
      [from, to, to, from],
    );
    if (blocked) return false;
    const privacy = await this.db.record("privacy_settings", { userId: to });
    if ((privacy?.allowMessages || "EVERYONE") === "EVERYONE") return true;
    if (privacy?.allowMessages === "CONNECTIONS")
      return this.areConnected(from, to);
    return false;
  }

  private async safePerson(id: string) {
    const [account, profile] = await Promise.all([
      this.db.one(
        "SELECT id, username, is_verified AS isVerified, verification_status AS verificationStatus, star_tier AS starTier FROM users WHERE id=? LIMIT 1",
        [id],
      ),
      this.db.record("user_profiles", { userId: id }),
    ]);
    return {
      id,
      username: account?.username || null,
      isVerified: Boolean(account?.isVerified),
      verificationStatus:
        account?.verificationStatus || (account?.isVerified ? "FULL_VERIFIED" : "UNVERIFIED"),
      starTier: account?.starTier || (account?.isVerified ? "GOLD" : "NONE"),
      profile: profile
        ? {
            fullName: profile.fullName,
            headline: profile.headline,
            location: profile.location,
            avatarUrl: profile.avatarUrl,
            publicSlug: profile.publicSlug,
          }
        : null,
    };
  }

  @Get("messages/conversations")
  async conversations(
    @Req() request: Request,
    @Query("folder") folderQuery = "ALL",
  ) {
    const user = await actor(this.db, request);
    const myLinks = await this.db.records(
      "conversation_participants",
      "user_id=?",
      [user.id],
    );
    if (!myLinks.length) return [];

    const myLinkMap = new Map<string, Row>();
    for (const l of myLinks) myLinkMap.set(String(l.conversationId), l);

    const convIds = [...myLinkMap.keys()];
    const placeholders = convIds.map(() => "?").join(",");
    const rows = await this.db.all(
      `SELECT id, type, title, created_by AS createdBy, last_message_at AS lastMessageAt
       FROM conversations
       WHERE id IN (${placeholders})
       ORDER BY COALESCE(last_message_at, '1970-01-01') DESC, id DESC
       LIMIT 150`,
      convIds,
    );

    const enriched = await Promise.all(
      rows.map(async (conversation) => {
        const myLink = myLinkMap.get(String(conversation.id)) || {};
        const participants = await this.db.records(
          "conversation_participants",
          "conversation_id=?",
          [conversation.id],
        );
        const mapped = await Promise.all(
          participants.map(async (part) => {
            const privacy = await this.db.record("privacy_settings", {
              userId: part.userId,
            });
            const online =
              !!privacy?.showConnections &&
              !!(await this.db.one(
                "SELECT user_id FROM user_presence WHERE user_id=? AND last_seen_at>UTC_TIMESTAMP(3)-INTERVAL 30 SECOND",
                [part.userId],
              ));
            return {
              ...part,
              user: await this.safePerson(part.userId),
              online,
            };
          }),
        );
        const [last, unreadRow] = await Promise.all([
          this.db.all(
            "SELECT * FROM messages WHERE conversation_id=? AND deleted_at IS NULL ORDER BY sent_at DESC,id DESC LIMIT 1",
            [conversation.id],
          ),
          this.db.one(
            `SELECT COUNT(*) AS total FROM messages
             WHERE conversation_id=? AND sender_id<>? AND deleted_at IS NULL
               AND (? IS NULL OR sent_at > ?)`,
            [
              conversation.id,
              user.id,
              myLink.lastReadAt || null,
              myLink.lastReadAt || null,
            ],
          ),
        ]);
        const folder = String(myLink.folder || "INBOX").toUpperCase();
        return {
          id: String(conversation.id),
          type: String(conversation.type || "DIRECT"),
          title: conversation.title || null,
          createdBy: conversation.createdBy || null,
          lastMessageAt: conversation.lastMessageAt || null,
          folder,
          isPinned: Boolean(myLink.isPinned),
          isMuted: Boolean(myLink.isMuted),
          participantRole: myLink.participantRole || "MEMBER",
          unreadCount: Number(unreadRow?.total || 0),
          participants: mapped,
          messages: last.map((message) => this.db.map("messages", message)),
        };
      }),
    );

    // Sort pinned conversations to top, then by latest message timestamp
    enriched.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const aTime = new Date(
        a.messages[0]?.sentAt || a.lastMessageAt || 0,
      ).getTime();
      const bTime = new Date(
        b.messages[0]?.sentAt || b.lastMessageAt || 0,
      ).getTime();
      return bTime - aTime;
    });

    const f = String(folderQuery || "ALL").toUpperCase();
    if (f === "REQUEST") return enriched.filter((c) => c.folder === "REQUEST");
    if (f === "ARCHIVED") return enriched.filter((c) => c.folder === "ARCHIVED");
    if (f === "GROUP")
      return enriched.filter((c) => c.type === "GROUP" && c.folder !== "ARCHIVED");
    if (f === "UNREAD")
      return enriched.filter((c) => c.unreadCount > 0 && c.folder !== "ARCHIVED");
    if (f === "INBOX") return enriched.filter((c) => c.folder === "INBOX");
    return enriched;
  }

  @Post("messages/conversations")
  async createConversation(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    if (
      !Array.isArray(input.participantIds) ||
      input.participantIds.length < 1 ||
      input.participantIds.length > 30 ||
      input.participantIds.some((id: unknown) => typeof id !== "string")
    ) {
      throw new BadRequestException("Chọn từ 1 đến 30 người tham gia.");
    }

    // Rate-limit member identifier lookups to prevent bulk email enumeration
    enforceMemberLookupLimit(String(user.id), input.participantIds.length);

    // Resolve handles or emails gracefully alongside UUIDs (even if user typed "@email@domain.com")
    const resolvedIds: string[] = [user.id];
    for (const raw of input.participantIds as string[]) {
      const clean = raw.trim();
      if (!clean) continue;
      const stripped = clean.replace(/^@+/, "").toLowerCase();
      let target: Row | null = null;
      if (/^[a-f0-9-]{36}$/i.test(clean)) {
        target = await this.db.record("users", { id: clean });
      } else if (stripped.includes("@")) {
        target = await this.db.one(
          "SELECT id FROM users WHERE LOWER(email)=? AND deleted_at IS NULL LIMIT 1",
          [stripped],
        );
      } else {
        target = await this.db.one(
          "SELECT id FROM users WHERE LOWER(username)=? AND deleted_at IS NULL LIMIT 1",
          [stripped],
        );
      }
      if (!target) {
        throw new BadRequestException(
          `Không tìm thấy thành viên "${stripped.includes("@") ? stripped : clean}". Vui lòng kiểm tra lại @handle hoặc email.`,
        );
      }
      if (!resolvedIds.includes(target.id)) {
        resolvedIds.push(target.id);
      }
    }

    if (resolvedIds.length < 2) {
      throw new BadRequestException("Cần ít nhất 1 người nhận khác bạn.");
    }

    for (const id of resolvedIds) {
      if (id !== user.id && !(await this.canMessage(user.id, id))) {
        throw new ForbiddenException("Người nhận không cho phép nhắn tin.");
      }
    }

    const isGroup =
      input.type === "GROUP" ||
      resolvedIds.length > 2 ||
      (typeof input.title === "string" && input.title.trim().length > 0);
    const groupTitle = isGroup
      ? typeof input.title === "string" && input.title.trim()
        ? input.title.trim().slice(0, 140)
        : `Nhóm trao đổi (${resolvedIds.length})`
      : null;

    if (!isGroup && resolvedIds.length === 2) {
      const old = await this.db.one(
        "SELECT c.id FROM conversations c JOIN conversation_participants a ON a.conversation_id=c.id JOIN conversation_participants b ON b.conversation_id=c.id WHERE c.type='DIRECT' AND a.user_id=? AND b.user_id=? LIMIT 1",
        resolvedIds,
      );
      if (old) {
        // Unarchive for initiator if previously archived
        await this.db.run(
          "UPDATE conversation_participants SET folder='INBOX' WHERE conversation_id=? AND user_id=? AND folder='ARCHIVED'",
          [old.id, user.id],
        );
        return found(this.db, "conversations", { id: old.id });
      }
    }

    // Check connection for 1-1 message request folder (Zalo/Messenger style)
    const connectedByRecipient = new Map<string, boolean>();
    for (const id of resolvedIds) {
      if (id === user.id) continue;
      connectedByRecipient.set(id, await this.areConnected(user.id, id));
    }

    return this.db.transaction(async (db) => {
      const conversation = await db.write("conversations", {
        type: isGroup ? "GROUP" : "DIRECT",
        title: groupTitle,
        createdBy: user.id,
        lastMessageAt: new Date().toISOString(),
      });
      for (const id of resolvedIds) {
        const isCreator = id === user.id;
        const folder =
          isCreator || isGroup || connectedByRecipient.get(id)
            ? "INBOX"
            : "REQUEST";
        await db.write("conversation_participants", {
          conversationId: conversation.id,
          userId: id,
          folder,
          isPinned: false,
          isMuted: false,
          participantRole: isCreator ? "OWNER" : "MEMBER",
        });
      }
      return conversation;
    });
  }

  @Patch("messages/conversations/:id/state")
  async updateConversationState(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const link = await this.participant(id, user.id);
    const conv = await found(this.db, "conversations", { id });

    if (input.leaveGroup === true) {
      if (conv.type !== "GROUP") {
        throw new BadRequestException("Chỉ có thể rời khỏi cuộc trò chuyện nhóm.");
      }
      await this.db.delete("conversation_participants", {
        conversationId: id,
        userId: user.id,
      });
      return { ok: true, left: true };
    }

    const updates: Row = {};
    if (input.folder !== undefined) {
      const nextFolder = String(input.folder || "").toUpperCase();
      if (!["INBOX", "REQUEST", "ARCHIVED"].includes(nextFolder)) {
        throw new BadRequestException("Thư mục hội thoại không hợp lệ.");
      }
      updates.folder = nextFolder;
    }
    if (input.isPinned !== undefined) updates.isPinned = Boolean(input.isPinned);
    if (input.isMuted !== undefined) updates.isMuted = Boolean(input.isMuted);

    if (Object.keys(updates).length > 0) {
      await this.db.write("conversation_participants", updates, {
        conversationId: id,
        userId: user.id,
      });
    }

    if (typeof input.title === "string" && conv.type === "GROUP") {
      if (!["OWNER", "ADMIN"].includes(String(link.participantRole || "MEMBER"))) {
        throw new ForbiddenException("Chỉ trưởng nhóm hoặc quản trị nhóm mới có thể đổi tên nhóm.");
      }
      const nextTitle = input.title.trim().slice(0, 140);
      if (nextTitle.length >= 2) {
        const titleSafety = await evaluateContentSafety({
          scope: "COMMENT",
          text: nextTitle,
          db: this.db,
          userId: user.id,
          isAdmin: user.role === "ADMIN",
          forceSkipAi: true,
          skipDuplicateCheck: true,
        });
        if (!titleSafety.allowed) {
          throw new BadRequestException("Tên nhóm chứa nội dung không phù hợp.");
        }
        await this.db.write("conversations", { title: nextTitle }, { id });
      }
    }

    if (Array.isArray(input.addParticipantIds) && conv.type === "GROUP") {
      if (!["OWNER", "ADMIN"].includes(String(link.participantRole || "MEMBER"))) {
        throw new ForbiddenException("Chỉ trưởng nhóm hoặc quản trị nhóm mới có quyền thêm thành viên.");
      }
      const toAdd = (input.addParticipantIds as unknown[])
        .map((x) => String(x || "").trim())
        .filter(Boolean)
        .slice(0, 20);
      if (toAdd.length > 0) {
        enforceMemberLookupLimit(String(user.id), toAdd.length);
        const countRow = await this.db.one(
          "SELECT COUNT(*) AS total FROM conversation_participants WHERE conversation_id=?",
          [id],
        );
        if (Number(countRow?.total || 0) + toAdd.length > 50) {
          throw new BadRequestException("Nhóm trao đổi tối đa 50 thành viên.");
        }
      }
      for (const clean of toAdd) {
        const stripped = clean.replace(/^@+/, "").toLowerCase();
        let target: Row | null = null;
        if (/^[a-f0-9-]{36}$/i.test(clean)) {
          target = await this.db.record("users", { id: clean });
        } else {
          target = await this.db.one(
            "SELECT id FROM users WHERE (LOWER(username)=? OR LOWER(email)=?) AND deleted_at IS NULL LIMIT 1",
            [stripped, stripped],
          );
        }
        if (!target) {
          throw new BadRequestException(
            `Không tìm thấy thành viên "${stripped.includes("@") ? stripped : clean}". Vui lòng kiểm tra lại @handle hoặc email.`,
          );
        }
        const exists = await this.db.record("conversation_participants", {
          conversationId: id,
          userId: target.id,
        });
        if (exists) {
          throw new BadRequestException("Thành viên này đã ở trong nhóm.");
        }
        if (!(await this.canMessage(user.id, target.id))) {
          throw new ForbiddenException("Thành viên này chưa cho phép thêm vào nhóm.");
        }
        await this.db.write("conversation_participants", {
          conversationId: id,
          userId: target.id,
          folder: "INBOX",
          isPinned: false,
          isMuted: false,
          participantRole: "MEMBER",
        });
      }
    }

    return { ok: true, id, ...updates };
  }

  @Get("messages/search")
  async searchMessages(
    @Req() request: Request,
    @Query("q") q = "",
    @Query("conversationId") conversationId = "",
  ) {
    const user = await actor(this.db, request);
    const term = String(q || "").trim();
    if (term.length < 1 || term.length > 120) {
      return { query: term, total: 0, items: [] };
    }
    const escaped = term.replace(/[\\%_]/g, "\\$&");
    const like = `%${escaped}%`;

    if (conversationId && /^[a-f0-9-]{36}$/i.test(conversationId)) {
      await this.participant(conversationId, user.id);
      const rows = await this.db.all(
        `SELECT m.id, m.conversation_id AS conversationId, m.sender_id AS senderId,
                m.content, m.sent_at AS sentAt,
                u.username AS senderHandle, p.full_name AS senderName,
                c.type AS conversationType, c.title AS conversationTitle
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         JOIN users u ON u.id = m.sender_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND m.content LIKE ?
         ORDER BY m.sent_at DESC LIMIT 60`,
        [conversationId, like],
      );
      return { query: term, total: rows.length, items: rows };
    }

    const rows = await this.db.all(
      `SELECT m.id, m.conversation_id AS conversationId, m.sender_id AS senderId,
              m.content, m.sent_at AS sentAt,
              u.username AS senderHandle, p.full_name AS senderName,
              c.type AS conversationType, c.title AS conversationTitle,
              cp.folder
       FROM messages m
       JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = ?
       JOIN conversations c ON c.id = m.conversation_id
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE m.deleted_at IS NULL AND m.content LIKE ?
       ORDER BY m.sent_at DESC LIMIT 60`,
      [user.id, like],
    );
    return { query: term, total: rows.length, items: rows };
  }

  @Get("messages/conversations/:id")
  async history(@Req() request: Request, @Param("id") id: string) {
    const user = await actor(this.db, request);
    await this.participant(id, user.id);
    const rows = await this.db.all(
      "SELECT * FROM messages WHERE conversation_id=? AND deleted_at IS NULL ORDER BY sent_at DESC,id DESC LIMIT 100",
      [id],
    );
    return rows.reverse().map((row) => this.db.map("messages", row));
  }

  @Post("messages")
  async send(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    if (
      typeof input.content !== "string" ||
      !input.content.trim() ||
      input.content.length > 5000
    ) {
      throw new BadRequestException(
        "Tin nhắn phải có nội dung và tối đa 5.000 ký tự.",
      );
    }
    if (typeof input.conversationId !== "string") {
      throw new BadRequestException("Thiếu cuộc trò chuyện.");
    }
    const myPart = await this.participant(input.conversationId, user.id);
    const participants = await this.db.records(
      "conversation_participants",
      "conversation_id=?",
      [input.conversationId],
    );
    for (const part of participants) {
      if (
        part.userId !== user.id &&
        !(await this.canMessage(user.id, part.userId))
      ) {
        throw new ForbiddenException("Người nhận không cho phép nhắn tin.");
      }
    }

    return this.db.transaction(async (db) => {
      const msg = await db.write("messages", {
        conversationId: input.conversationId,
        senderId: user.id,
        content: input.content.trim(),
      });
      await db.run(
        "UPDATE conversations SET last_message_at=UTC_TIMESTAMP(3) WHERE id=?",
        [input.conversationId],
      );
      // Replying to a pending message request auto-accepts it into INBOX
      if (myPart.folder === "REQUEST") {
        await db.write(
          "conversation_participants",
          { folder: "INBOX" },
          { conversationId: input.conversationId, userId: user.id },
        );
      }
      return msg;
    });
  }

  @Patch("messages/conversations/:id/read")
  async read(@Req() request: Request, @Param("id") id: string) {
    const user = await actor(this.db, request, true);
    await this.participant(id, user.id);
    return this.db.transaction(async (db) => {
      const link = await db.write(
        "conversation_participants",
        { lastReadAt: new Date().toISOString() },
        { conversationId: id, userId: user.id },
      );
      await db.run(
        "UPDATE messages SET is_read=1 WHERE conversation_id=? AND sender_id<>?",
        [id, user.id],
      );
      return link;
    });
  }

  @Post("messages/conversations/:id/typing")
  async typing(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await this.participant(id, user.id);
    if (input.isTyping === true)
      await this.db.run(
        "INSERT INTO conversation_typing(conversation_id,user_id,expires_at) VALUES(?,?,UTC_TIMESTAMP(3)+INTERVAL 5 SECOND) ON DUPLICATE KEY UPDATE expires_at=VALUES(expires_at)",
        [id, user.id],
      );
    else
      await this.db.run(
        "DELETE FROM conversation_typing WHERE conversation_id=? AND user_id=?",
        [id, user.id],
      );
    return { ok: true };
  }

  @Post("presence/heartbeat")
  async heartbeat(@Req() request: Request) {
    const user = await actor(this.db, request, true);
    await this.db.run(
      "INSERT INTO user_presence(user_id,last_seen_at) VALUES(?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE last_seen_at=VALUES(last_seen_at)",
      [user.id],
    );
    return { ok: true };
  }

  @Get("messages/unread-summary")
  async unread(@Req() request: Request) {
    const user = await actor(this.db, request);
    const row = await this.db.one(
      "SELECT COUNT(*) total FROM messages m JOIN conversation_participants p ON p.conversation_id=m.conversation_id WHERE p.user_id=? AND p.folder<>'ARCHIVED' AND m.sender_id<>? AND m.deleted_at IS NULL AND (p.last_read_at IS NULL OR m.sent_at>p.last_read_at)",
      [user.id, user.id],
    );
    return { unreadCount: Number(row?.total || 0) };
  }
}
