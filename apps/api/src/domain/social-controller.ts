import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { REPORT_CATEGORIES, type ReportCategoryCode } from "@talentflow/contracts";
import { Database, type Row } from "./database.js";
import {
  actor,
  bearerToken,
  companyAccess,
  found,
  type Request,
} from "./access.js";
import { requireAdminPermission } from "./rbac.js";
import {
  evaluateContentSafety,
  getSafetyFilterConfig,
  logSafetyEvent,
} from "./content-safety.js";
import { Identity } from "./identity.js";
import { cookies } from "./identity-controller.js";
import {
  blendSponsoredPosts,
  runGspAuction,
  scoreFeedPosts,
  scorePymkCandidate,
  tokenizeText,
  type AdAuctionCandidate,
} from "./ranking-engine.js";

const ALLOWED_VISIBILITIES = [
  "PUBLIC",
  "CONNECTIONS",
  "CONNECTIONS_EXCEPT",
  "SPECIFIC_USERS",
  "CUSTOM_LIST",
  "COMPANY_INTERNAL",
  "PRIVATE",
];

@Controller("api/v1")
export class SocialController {
  constructor(@Inject(Database) private readonly db: Database) {}

  private async optionalActor(request: Request): Promise<Row | null> {
    const token = bearerToken(request) || cookies(request).access_token || "";
    if (!token) return null;
    try {
      const secret = process.env.AUTH_SECRET || "";
      if (secret.length < 32) return null;
      return await new Identity(this.db, secret).current(token);
    } catch {
      return null;
    }
  }

  private async connected(viewerId: string, authorId: string) {
    if (viewerId === authorId) return true;
    return !!(await this.db.one(
      "SELECT id FROM connections WHERE status='ACCEPTED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
      [viewerId, authorId, authorId, viewerId],
    ));
  }

  private async visible(post: Row, viewer: Row | null) {
    if (post.deletedAt) return false;
    if (!viewer) return post.visibility === "PUBLIC";
    if (post.authorId === viewer.id || viewer.role === "ADMIN") return true;
    const blocked = await this.db.one(
      "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
      [viewer.id, post.authorId, post.authorId, viewer.id],
    );
    if (blocked) return false;

    switch (post.visibility) {
      case "PUBLIC":
        return true;
      case "PRIVATE":
        return false;
      case "CONNECTIONS":
        return this.connected(viewer.id, post.authorId);
      case "CONNECTIONS_EXCEPT": {
        if (!(await this.connected(viewer.id, post.authorId))) return false;
        const denied = await this.db.one(
          "SELECT 1 FROM post_audience_rules WHERE post_id=? AND rule_type='DENY' AND target_user_id=? LIMIT 1",
          [post.id, viewer.id],
        );
        return !denied;
      }
      case "SPECIFIC_USERS": {
        const allowed = await this.db.one(
          "SELECT 1 FROM post_audience_rules WHERE post_id=? AND rule_type='ALLOW' AND target_user_id=? LIMIT 1",
          [post.id, viewer.id],
        );
        return !!allowed;
      }
      case "CUSTOM_LIST": {
        if (!post.audienceListId) return false;
        const inList = await this.db.one(
          "SELECT 1 FROM audience_list_members WHERE list_id=? AND member_user_id=? LIMIT 1",
          [post.audienceListId, viewer.id],
        );
        return !!inList;
      }
      case "COMPANY_INTERNAL": {
        if (!post.companyId) return false;
        const member = await this.db.one(
          "SELECT 1 FROM company_members WHERE company_id=? AND user_id=? LIMIT 1",
          [post.companyId, viewer.id],
        );
        return !!member;
      }
      default:
        return false;
    }
  }

  private async comment(comment: Row, viewer: Row | null) {
    const connected = viewer
      ? await this.connected(viewer.id, comment.authorId)
      : false;
    const reaction = viewer
      ? await this.db.record("reactions", {
          userId: viewer.id,
          targetType: "COMMENT",
          targetId: comment.id,
        })
      : null;
    return {
      ...comment,
      author: await this.person(comment.authorId, connected),
      userReaction: reaction?.reactionType || null,
    };
  }

  private async post(post: Row, viewer: Row | null) {
    const connected = viewer
      ? await this.connected(viewer.id, post.authorId)
      : false;
    const [comments, reaction, company] = await Promise.all([
      this.db.records(
        "comments",
        "post_id=? AND deleted_at IS NULL",
        [post.id],
        "ORDER BY created_at ASC LIMIT 100",
      ),
      viewer
        ? this.db.record("reactions", {
            userId: viewer.id,
            targetType: "POST",
            targetId: post.id,
          })
        : null,
      post.companyId
        ? this.db.record("companies", { id: post.companyId })
        : null,
    ]);
    const author = await this.person(post.authorId, connected);
    const fresh =
      Math.max(0, 72 - (Date.now() - Date.parse(post.createdAt)) / 3_600_000) /
      72;
    const defaultScore =
      Math.round(
        (fresh * 50 +
          Number(post.likeCount) * 1.4 +
          Number(post.commentCount) * 2) *
          100,
      ) / 100;
    return {
      ...post,
      author,
      company,
      comments: await Promise.all(
        comments.map((item) => this.comment(item, viewer)),
      ),
      userReaction: reaction?.reactionType || null,
      feedScore:
        typeof post.feedScore === "number" ? post.feedScore : defaultScore,
      connected,
    };
  }

  @Get("feed") async feed(
    @Req() request: Request,
    @Query() query: Record<string, string>,
  ) {
    const user = query.publicOnly === "true"
      ? null
      : await actor(this.db, request);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 20));
    const mode = query.mode === "recent" ? "recent" : "top";
    const where = ["deleted_at IS NULL"];
    const args: unknown[] = [];

    if (query.authorId) {
      where.push("author_id=?");
      args.push(query.authorId);
    }
    if (query.cursor) {
      const cursor = await this.db.record("posts", { id: query.cursor });
      if (!cursor)
        throw new BadRequestException("Con trỏ bảng tin không hợp lệ.");
      where.push("(created_at<? OR (created_at=? AND id<?))");
      args.push(cursor.createdAt, cursor.createdAt, cursor.id);
    }

    if (user) {
      where.push(
        `(
          author_id=?
          OR (
            NOT EXISTS (
              SELECT 1 FROM connections b
              WHERE b.status='BLOCKED'
                AND ((b.requester_id=? AND b.addressee_id=posts.author_id) OR (b.requester_id=posts.author_id AND b.addressee_id=?))
            )
            AND NOT EXISTS (
              SELECT 1 FROM post_engagements pe
              WHERE pe.user_id=? AND pe.post_id=posts.id AND pe.event_type='HIDE'
            )
            AND (
              visibility='PUBLIC'
              OR (visibility='CONNECTIONS' AND EXISTS (
                SELECT 1 FROM connections c
                WHERE c.status='ACCEPTED'
                  AND ((c.requester_id=? AND c.addressee_id=posts.author_id) OR (c.requester_id=posts.author_id AND c.addressee_id=?))
              ))
              OR (visibility='CONNECTIONS_EXCEPT' AND EXISTS (
                SELECT 1 FROM connections c2
                WHERE c2.status='ACCEPTED'
                  AND ((c2.requester_id=? AND c2.addressee_id=posts.author_id) OR (c2.requester_id=posts.author_id AND c2.addressee_id=?))
              ) AND NOT EXISTS (
                SELECT 1 FROM post_audience_rules r_deny
                WHERE r_deny.post_id=posts.id AND r_deny.rule_type='DENY' AND r_deny.target_user_id=?
              ))
              OR (visibility='SPECIFIC_USERS' AND EXISTS (
                SELECT 1 FROM post_audience_rules r_allow
                WHERE r_allow.post_id=posts.id AND r_allow.rule_type='ALLOW' AND r_allow.target_user_id=?
              ))
              OR (visibility='CUSTOM_LIST' AND posts.audience_list_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM audience_list_members alm
                WHERE alm.list_id=posts.audience_list_id AND alm.member_user_id=?
              ))
              OR (visibility='COMPANY_INTERNAL' AND posts.company_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM company_members cm
                WHERE cm.company_id=posts.company_id AND cm.user_id=?
              ))
            )
          )
        )`,
      );
      args.push(
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
      );
    } else {
      where.push("visibility='PUBLIC'");
    }

    const poolSize = mode === "top" && !query.authorId ? Math.max(limit * 4, 80) : limit;
    const rawCandidates = await this.db.records(
      "posts",
      where.join(" AND "),
      args,
      `ORDER BY created_at DESC,id DESC LIMIT ${poolSize}`,
    );

    if (mode === "recent" || query.authorId || !user) {
      return Promise.all(
        rawCandidates.slice(0, limit).map((item) => this.post(item, user)),
      );
    }

    // Smart Multi-Objective Feed Ranking + GSP Sponsored Post Blending
    const [connRows, followRows, skillRows, authorReactionRows, engRows, viewerProfile, activeAdRows] =
      await Promise.all([
        this.db.all(
          "SELECT requester_id, addressee_id FROM connections WHERE status='ACCEPTED' AND (requester_id=? OR addressee_id=?)",
          [user.id, user.id],
        ),
        this.db.all(
          "SELECT followed_id FROM user_follows WHERE follower_id=?",
          [user.id],
        ),
        this.db.all(
          "SELECT s.name FROM user_skills us JOIN skills s ON s.id=us.skill_id WHERE us.user_id=?",
          [user.id],
        ),
        this.db.all(
          "SELECT p.author_id AS authorId, COUNT(*) AS cnt FROM reactions r JOIN posts p ON p.id=r.target_id WHERE r.user_id=? AND r.target_type='POST' GROUP BY p.author_id LIMIT 100",
          [user.id],
        ),
        this.db.all(
          "SELECT post_id AS postId, SUM(weight) AS totalWeight FROM post_engagements WHERE event_type<>'HIDE' GROUP BY post_id LIMIT 300",
        ),
        this.db.record("user_profiles", { userId: user.id }),
        this.db.records(
          "ad_campaigns",
          "status='ACTIVE' AND kind='SPONSORED_POST' AND target_post_id IS NOT NULL",
          [],
          "LIMIT 30",
        ),
      ]);

    const connectedAuthorIds = new Set<string>();
    for (const r of connRows) {
      connectedAuthorIds.add(
        r.requester_id === user.id ? r.addressee_id : r.requester_id,
      );
    }
    const followedAuthorIds = new Set<string>(
      followRows.map((r) => String(r.followed_id)),
    );
    const viewerSkills = new Set<string>(
      skillRows.map((r) => String(r.name).toLowerCase()),
    );
    const interactedAuthorWeights = new Map<string, number>();
    for (const r of authorReactionRows) {
      interactedAuthorWeights.set(
        String(r.authorId),
        Math.min(0.8, Number(r.cnt) * 0.15),
      );
    }
    const postEngagementWeights = new Map<string, number>();
    for (const r of engRows) {
      postEngagementWeights.set(String(r.postId), Number(r.totalWeight || 0));
    }

    const ranked = scoreFeedPosts(rawCandidates, {
      viewerId: user.id,
      connectedAuthorIds,
      followedAuthorIds,
      interactedAuthorWeights,
      viewerSkills,
      postEngagementWeights,
    }).slice(0, limit);

    // Run GSP Auction for Sponsored Posts
    const adCandidates: AdAuctionCandidate[] = activeAdRows.map((c) => ({
      id: c.id,
      companyId: c.companyId,
      kind: "SPONSORED_POST",
      targetJobId: c.targetJobId,
      targetPostId: c.targetPostId,
      bidCpcVnd: Number(c.bidCpcVnd || 5000),
      dailyBudgetVnd: Number(c.dailyBudgetVnd || 0),
      totalBudgetVnd: Number(c.totalBudgetVnd || 0),
      spentTodayVnd: Number(c.spentTodayVnd || 0),
      spentTotalVnd: Number(c.spentTotalVnd || 0),
      targetSkills: Array.isArray(c.targetSkills) ? c.targetSkills : [],
      targetLocations: Array.isArray(c.targetLocations) ? c.targetLocations : [],
      impressions: Number(c.impressions || 0),
      clicks: Number(c.clicks || 0),
      deliveryMode: c.deliveryMode === "MANUAL_HOT" ? "MANUAL_HOT" : "ALGO",
      manualHotScore: Number(c.manualHotScore || 0),
      pinnedPriority: Boolean(c.pinnedPriority),
      targetReachUsers: c.targetReachUsers != null ? Number(c.targetReachUsers) : null,
      startAt: c.startAt || null,
      endAt: c.endAt || null,
    }));

    const winners = runGspAuction(
      adCandidates,
      viewerSkills,
      String(viewerProfile?.location || ""),
      2,
    );

    const sponsoredPosts: Row[] = [];
    for (const win of winners) {
      if (!win.targetPostId) continue;
      const adPost = await this.db.record("posts", { id: win.targetPostId });
      if (
        adPost &&
        !adPost.deletedAt &&
        adPost.visibility === "PUBLIC" &&
        (await this.visible(adPost, user))
      ) {
        await this.db
          .run("UPDATE ad_campaigns SET impressions=impressions+1 WHERE id=?", [
            win.id,
          ])
          .catch(() => {});
        await this.db
          .run(
            `INSERT INTO ad_campaign_daily_stats (id, campaign_id, stat_date, impressions)
             VALUES (UUID(), ?, UTC_DATE(), 1)
             ON DUPLICATE KEY UPDATE impressions = impressions + 1`,
            [win.id],
          )
          .catch(() => {});
        const isVipAd =
          win.deliveryMode === "MANUAL_HOT" ||
          Boolean(win.pinnedPriority) ||
          Number(win.manualHotScore || 0) >= 80;
        sponsoredPosts.push({
          ...adPost,
          companyId: adPost.companyId || win.companyId || null,
          isSponsored: true,
          isVipAd,
          adTier: isVipAd ? "VIP" : "SPONSORED",
          adPinned: Boolean(win.pinnedPriority),
          adHotScore: Number(win.manualHotScore || 0),
          adCampaignId: win.id,
          clearingCpcVnd: win.clearingCpcVnd,
        });
      }
    }

    const blended = blendSponsoredPosts(ranked, sponsoredPosts, 5).slice(
      0,
      limit,
    );
    return Promise.all(blended.map((item) => this.post(item, user)));
  }

  @Get("social/audience-lists") async getAudienceLists(@Req() request: Request) {
    const user = await actor(this.db, request);
    const lists = await this.db.records(
      "audience_lists",
      "owner_id=?",
      [user.id],
      "ORDER BY created_at DESC LIMIT 30",
    );
    return Promise.all(
      lists.map(async (list) => {
        const members = await this.db.all(
          "SELECT u.id, u.username, p.full_name AS fullName, p.avatar_url AS avatarUrl FROM audience_list_members m JOIN users u ON u.id=m.member_user_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE m.list_id=?",
          [list.id],
        );
        return { ...list, members, memberCount: members.length };
      }),
    );
  }

  @Post("social/audience-lists") async createAudienceList(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 80) {
      throw new BadRequestException("Tên danh sách cần từ 1 đến 80 ký tự.");
    }
    const listNameCheck = await evaluateContentSafety({
      scope: "COMMENT",
      text: name,
      db: this.db,
      userId: user.id,
      isAdmin: user.role === "ADMIN",
      forceSkipAi: true,
      skipDuplicateCheck: true,
    });
    if (!listNameCheck.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMMENT",
        result: listNameCheck,
        rawText: name,
      });
      throw new BadRequestException("Tên danh sách chứa từ ngữ không phù hợp.");
    }
    const memberIds: string[] = Array.isArray(input.memberIds)
      ? input.memberIds.filter((id: unknown) => typeof id === "string")
      : [];
    return this.db.transaction(async (db) => {
      const created = await db.write("audience_lists", {
        ownerId: user.id,
        name,
        icon: typeof input.icon === "string" ? input.icon.slice(0, 32) : "star",
      });
      for (const memberId of [...new Set(memberIds)].slice(0, 200)) {
        if (memberId === user.id) continue;
        const exists = await db.record("users", { id: memberId });
        if (exists && !exists.deletedAt) {
          await db.write("audience_list_members", {
            listId: created.id,
            memberUserId: memberId,
          });
        }
      }
      return created;
    });
  }

  @Delete("social/audience-lists/:id") async deleteAudienceList(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "audience_lists", { id, ownerId: user.id });
    return this.db.transaction(async (db) => {
      await db.run("DELETE FROM audience_list_members WHERE list_id=?", [id]);
      await db.delete("audience_lists", { id, ownerId: user.id });
      return { ok: true };
    });
  }

  @Get("social/posts/:id") async getPost(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await this.optionalActor(request);
    const post = await this.db.record("posts", { id });
    if (!post || !(await this.visible(post, user)))
      throw new NotFoundException();
    return this.post(post, user);
  }

  @Post("social/posts") async createPost(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (typeof input.content !== "string" || input.content.length > 5000)
      throw new BadRequestException("Bài viết tối đa 5.000 ký tự.");
    const media = input.mediaUrls ?? [];
    if (!Array.isArray(media) || media.length > 10)
      throw new BadRequestException("Tối đa 10 tệp đính kèm.");
    if (!input.content.trim() && media.length === 0)
      throw new BadRequestException("Hãy viết nội dung hoặc thêm ảnh.");
    for (const url of media) {
      if (typeof url !== "string" || !url.startsWith("/api/v1/files/media/"))
        throw new BadRequestException("Hãy tải tệp đính kèm trước.");
      const key = url.slice("/api/v1/files/media/".length);
      if (
        !(await this.db.one(
          "SELECT storage_key FROM stored_files WHERE storage_key=? AND owner_id=?",
          [key, user.id],
        ))
      )
        throw new ForbiddenException("Bạn không sở hữu tệp đính kèm.");
    }
    const visibility = input.visibility || "PUBLIC";
    if (!ALLOWED_VISIBILITIES.includes(visibility))
      throw new BadRequestException("Chế độ hiển thị không hợp lệ.");

    if (input.companyId || visibility === "COMPANY_INTERNAL") {
      if (!input.companyId) {
        throw new BadRequestException(
          "Hãy chọn công ty khi đăng bài nội bộ doanh nghiệp.",
        );
      }
      await companyAccess(this.db, user, input.companyId);
    }

    let audienceListId: string | null = null;
    if (visibility === "CUSTOM_LIST") {
      if (typeof input.audienceListId !== "string" || !input.audienceListId) {
        throw new BadRequestException("Hãy chọn danh sách người xem.");
      }
      await found(this.db, "audience_lists", {
        id: input.audienceListId,
        ownerId: user.id,
      });
      audienceListId = input.audienceListId;
    }

    const targetUserIds: string[] = Array.isArray(input.targetUserIds)
      ? input.targetUserIds.filter((id: unknown) => typeof id === "string")
      : [];
    if (visibility === "SPECIFIC_USERS" && targetUserIds.length === 0) {
      throw new BadRequestException(
        "Hãy chọn ít nhất một người được chỉ định xem bài viết.",
      );
    }

    const postSafety = input.content.trim()
      ? await evaluateContentSafety({
          scope: "POST",
          text: input.content,
          db: this.db,
          userId: user.id,
          isAdmin: user.role === "ADMIN",
        })
      : null;
    if (postSafety && !postSafety.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "POST",
        result: postSafety,
        rawText: input.content,
      });
      throw new BadRequestException(postSafety.reason);
    }

    const autoHeld = postSafety?.action === "HOLD";
    const created = await this.db.transaction(async (db) => {
      const postRow = await db.write("posts", {
        authorId: user.id,
        content: input.content,
        companyId: input.companyId || null,
        mediaUrls: media,
        visibility,
        audienceListId,
        deletedAt: autoHeld ? new Date().toISOString() : null,
      });
      if (
        ["SPECIFIC_USERS", "CONNECTIONS_EXCEPT"].includes(visibility) &&
        targetUserIds.length > 0
      ) {
        const ruleType = visibility === "SPECIFIC_USERS" ? "ALLOW" : "DENY";
        for (const targetId of [...new Set(targetUserIds)].slice(0, 200)) {
          if (targetId === user.id) continue;
          await db.write("post_audience_rules", {
            postId: postRow.id,
            targetUserId: targetId,
            ruleType,
          });
        }
      }
      return postRow;
    });
    if (postSafety && (postSafety.action === "FLAG" || postSafety.action === "HOLD")) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "POST",
        result: postSafety,
        rawText: input.content,
        targetId: created.id,
      });
      await this.db
        .write("moderation_reports", {
          reporterId: user.id,
          targetType: "POST",
          targetId: created.id,
          category: postSafety.categories[0] || "OTHER",
          severity: postSafety.severity,
          source: postSafety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
          autoHidden: autoHeld,
          reason: autoHeld
            ? "Bài viết bị bộ lọc thông minh tạm ẩn chờ quản trị viên duyệt"
            : "Bài viết có dấu hiệu cần rà soát ngữ cảnh",
          details: postSafety.aiExplanation || postSafety.reason,
          aiTriage: postSafety.calledAi
            ? {
                tier: postSafety.tier,
                model: postSafety.aiModel,
                provider: postSafety.aiProvider,
                riskScore: postSafety.riskScore,
                explanation: postSafety.aiExplanation,
              }
            : null,
        })
        .catch(() => {});
    }
    const hydrated = await this.post(created, user);
    return {
      ...hydrated,
      moderationNotice: autoHeld
        ? "Bài viết đang được đội ngũ kiểm duyệt rà soát nhanh trước khi hiển thị công khai."
        : null,
    };
  }

  @Post("social/posts/:id/engagement") async recordEngagement(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const post = await found(this.db, "posts", { id });
    if (!(await this.visible(post, user))) {
      throw new NotFoundException();
    }
    const eventType = String(input.eventType || "DWELL").toUpperCase();
    if (!["DWELL", "SAVE", "SHARE", "CLICK", "HIDE"].includes(eventType)) {
      throw new BadRequestException("Tín hiệu tương tác không hợp lệ.");
    }
    const weightMap: Record<string, number> = {
      DWELL: 1.5,
      CLICK: 2.0,
      SAVE: 3.5,
      SHARE: 5.0,
      HIDE: -15.0,
    };
    await this.db.run(
      "INSERT INTO post_engagements(user_id, post_id, event_type, weight, updated_at) VALUES(?,?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE updated_at=UTC_TIMESTAMP(3)",
      [user.id, post.id, eventType, weightMap[eventType]],
    );
    return { ok: true };
  }

  @Delete("social/posts/:id") async deletePost(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    const post = await found(this.db, "posts", { id });
    if (post.authorId !== user.id && user.role !== "ADMIN")
      throw new ForbiddenException();
    return this.db.write(
      "posts",
      { deletedAt: new Date().toISOString() },
      { id },
    );
  }

  @Post("social/posts/:id/comments") async createComment(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (typeof input.content !== "string" || !input.content.trim() || input.content.length > 1200)
      throw new BadRequestException("Bình luận cần từ 1 đến 1.200 ký tự.");
    const commentSafety = await evaluateContentSafety({
      scope: "COMMENT",
      text: input.content,
      db: this.db,
      userId: user.id,
      isAdmin: user.role === "ADMIN",
    });
    if (!commentSafety.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMMENT",
        result: commentSafety,
        rawText: input.content,
      });
      throw new BadRequestException(commentSafety.reason);
    }
    const post = await found(this.db, "posts", { id });
    if (!(await this.visible(post, user))) throw new NotFoundException();
    let parentId: string | null = null;
    if (input.parentId != null) {
      if (typeof input.parentId !== "string")
        throw new BadRequestException("Bình luận cha không hợp lệ.");
      const parent = await found(this.db, "comments", { id: input.parentId });
      if (parent.postId !== id || parent.deletedAt)
        throw new BadRequestException("Bình luận cha không hợp lệ.");
      parentId = parent.id;
    }
    const commentAutoHeld = commentSafety.action === "HOLD";
    const commentRow = await this.db.transaction(async (db) => {
      const created = await db.write("comments", {
        authorId: user.id,
        postId: id,
        parentId,
        content: input.content,
        deletedAt: commentAutoHeld ? new Date().toISOString() : null,
      });
      if (!commentAutoHeld) {
        await db.run(
          "UPDATE posts SET comment_count=comment_count+1 WHERE id=?",
          [id],
        );
        if (post.authorId !== user.id)
          await db.write("notifications", {
            userId: post.authorId,
            type: "COMMENT",
            title: "Bình luận mới",
            body: input.content,
            data: { postId: id },
          });
      }
      return created;
    });
    if (commentSafety.action === "FLAG" || commentSafety.action === "HOLD") {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMMENT",
        result: commentSafety,
        rawText: input.content,
        targetId: commentRow.id,
      });
      await this.db
        .write("moderation_reports", {
          reporterId: user.id,
          targetType: "COMMENT",
          targetId: commentRow.id,
          category: commentSafety.categories[0] || "OTHER",
          severity: commentSafety.severity,
          source: commentSafety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
          autoHidden: commentAutoHeld,
          reason: commentAutoHeld
            ? "Bình luận bị bộ lọc thông minh tạm ẩn chờ duyệt"
            : "Bình luận có dấu hiệu cần rà soát ngữ cảnh",
          details: commentSafety.aiExplanation || commentSafety.reason,
          aiTriage: commentSafety.calledAi
            ? {
                tier: commentSafety.tier,
                model: commentSafety.aiModel,
                provider: commentSafety.aiProvider,
                riskScore: commentSafety.riskScore,
                explanation: commentSafety.aiExplanation,
              }
            : null,
        })
        .catch(() => {});
    }
    return this.comment(commentRow, user);
  }

  @Post("social/posts/:id/reactions") async reactPost(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    return this.react(request, "POST", id, input);
  }

  @Post("social/comments/:id/reactions") async reactComment(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    return this.react(request, "COMMENT", id, input);
  }

  private async react(
    request: Request,
    type: "POST" | "COMMENT",
    id: string,
    input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const target = await found(
      this.db,
      type === "POST" ? "posts" : "comments",
      { id },
    );
    const post =
      type === "POST"
        ? target
        : await found(this.db, "posts", { id: target.postId });
    if (
      !(await this.visible(post, user)) ||
      (type === "COMMENT" && target.deletedAt)
    )
      throw new NotFoundException();
    const choices = [
      "LIKE",
      "LOVE",
      "HAHA",
      "WOW",
      "SAD",
      "ANGRY",
      "CELEBRATE",
      "SUPPORT",
      "INSIGHTFUL",
    ];
    const reactionType = input.reactionType || "LIKE";
    if (!choices.includes(reactionType))
      throw new BadRequestException("Cảm xúc không hợp lệ.");
    const key = { userId: user.id, targetType: type, targetId: id };
    const old = await this.db.record("reactions", key);
    const value = await this.db.transaction(async (db) => {
      if (old?.reactionType === reactionType) {
        await db.delete("reactions", key);
        return null;
      }
      if (old) await db.write("reactions", { reactionType }, key);
      else await db.write("reactions", { ...key, reactionType });
      return reactionType;
    });
    const count = await this.db.one(
      "SELECT COUNT(*) AS total FROM reactions WHERE target_type=? AND target_id=?",
      [type, id],
    );
    if (type === "POST")
      await this.db.write(
        "posts",
        { likeCount: Number(count?.total || 0) },
        { id },
      );
    return {
      userReaction: value,
      totalReactions: Number(count?.total || 0),
      likeCount: Number(count?.total || 0),
    };
  }

  @Post("moderation/reports") async report(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const type = String(input.contentType || input.targetType || "").toUpperCase();
    const categoryCodes = new Set(REPORT_CATEGORIES.map((c) => c.code));
    const rawCat = String(input.category || "OTHER").toUpperCase();
    const category: ReportCategoryCode = categoryCodes.has(rawCat as ReportCategoryCode)
      ? (rawCat as ReportCategoryCode)
      : "OTHER";
    const catMeta =
      REPORT_CATEGORIES.find((c) => c.code === category) ||
      REPORT_CATEGORIES[REPORT_CATEGORIES.length - 1];
    const reason =
      typeof input.reason === "string" && input.reason.trim()
        ? input.reason.trim()
        : catMeta.label;
    const detail =
      typeof input.detail === "string" && input.detail.trim()
        ? input.detail.trim()
        : typeof input.details === "string" && input.details.trim()
          ? input.details.trim()
          : null;

    if (
      !["POST", "COMMENT", "PROFILE", "JOB", "COMPANY", "MESSAGE"].includes(type) ||
      typeof input.targetId !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(input.targetId) ||
      reason.length > 160 ||
      (detail != null && detail.length > 1500)
    ) {
      throw new BadRequestException("Thông tin báo cáo không hợp lệ.");
    }

    // Daily anti-abuse quota: max 15 user reports / 24h
    const dailyRow = await this.db.one(
      "SELECT COUNT(*) AS total FROM moderation_reports WHERE reporter_id=? AND source='USER' AND created_at > UTC_TIMESTAMP(3) - INTERVAL 24 HOUR",
      [user.id],
    );
    if (Number(dailyRow?.total || 0) >= 15 && user.role !== "ADMIN") {
      throw new BadRequestException(
        "Bạn đã gửi nhiều báo cáo trong 24 giờ qua. Vui lòng thử lại sau.",
      );
    }

    // Duplicate PENDING report guard
    const existingPending = await this.db.one(
      "SELECT id FROM moderation_reports WHERE reporter_id=? AND target_type=? AND target_id=? AND status='PENDING' LIMIT 1",
      [user.id, type, input.targetId],
    );
    if (existingPending) {
      throw new ConflictException(
        "Bạn đã báo cáo nội dung này, đội ngũ kiểm duyệt đang xem xét.",
      );
    }

    // Validate target exists, visible, and not self-owned
    if (type === "POST") {
      const post = await found(this.db, "posts", { id: input.targetId });
      if (!(await this.visible(post, user))) throw new NotFoundException();
      if (post.authorId === user.id && user.role !== "ADMIN") {
        throw new BadRequestException("Bạn không thể tự báo cáo bài viết của chính mình.");
      }
    } else if (type === "COMMENT") {
      const comment = await found(this.db, "comments", { id: input.targetId });
      const post = await found(this.db, "posts", { id: comment.postId });
      if (comment.deletedAt || !(await this.visible(post, user)))
        throw new NotFoundException();
      if (comment.authorId === user.id && user.role !== "ADMIN") {
        throw new BadRequestException("Bạn không thể tự báo cáo bình luận của chính mình.");
      }
    } else if (type === "PROFILE") {
      const profile = await found(this.db, "users", { id: input.targetId });
      if (profile.deletedAt || profile.id === user.id)
        throw new BadRequestException("Không thể báo cáo hồ sơ này.");
    } else if (type === "JOB") {
      const job = await found(this.db, "jobs", { id: input.targetId });
      if (job.createdBy === user.id && user.role !== "ADMIN") {
        throw new BadRequestException("Bạn không thể tự báo cáo tin tuyển dụng do mình đăng.");
      }
    } else if (type === "COMPANY") {
      await found(this.db, "companies", { id: input.targetId });
    } else {
      const message = await found(this.db, "messages", { id: input.targetId });
      if (
        !(await this.db.record("conversation_participants", {
          conversationId: message.conversationId,
          userId: user.id,
        }))
      )
        throw new NotFoundException();
    }

    const safetyCfg = await getSafetyFilterConfig(this.db);
    const distinctRow = await this.db.one(
      "SELECT COUNT(DISTINCT reporter_id) AS total FROM moderation_reports WHERE target_type=? AND target_id=? AND status='PENDING' AND source='USER'",
      [type, input.targetId],
    );
    const nextDistinctCount = Number(distinctRow?.total || 0) + 1;
    // Policy: NEVER auto-delete or auto-hide posts, comments, or accounts on user reports.
    // Only explicit Admin moderation action removes or suspends reported targets.
    const shouldAutoHide = false;
    const hitEscalationThreshold =
      nextDistinctCount >= Math.max(2, Number(safetyCfg.autoHideReportThreshold || 3));

    let severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" =
      catMeta.defaultSeverity as "LOW" | "MEDIUM" | "HIGH";
    if (hitEscalationThreshold || (severity === "HIGH" && nextDistinctCount >= 2)) {
      severity = "CRITICAL";
    } else if (nextDistinctCount >= 2 && severity === "MEDIUM") {
      severity = "HIGH";
    }

    const created = await this.db.transaction(async (db) => {
      const reportRow = await db.write("moderation_reports", {
        reporterId: user.id,
        targetType: type,
        targetId: input.targetId,
        category,
        severity,
        source: "USER",
        autoHidden: false,
        reason,
        details: detail,
      });

      if (hitEscalationThreshold) {
        await db.run(
          "UPDATE moderation_reports SET severity='CRITICAL' WHERE target_type=? AND target_id=? AND status='PENDING'",
          [type, input.targetId],
        );
      }

      // Optional per-viewer feed mute ONLY when the reporter explicitly opts in; never deletes the post.
      if (type === "POST" && input.hideFromFeed === true) {
        await db
          .run(
            "INSERT INTO post_engagements(user_id, post_id, event_type, weight, updated_at) VALUES(?,?,'HIDE',-15.0,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE updated_at=UTC_TIMESTAMP(3)",
            [user.id, input.targetId],
          )
          .catch(() => {});
      }

      return reportRow;
    });

    return {
      ...created,
      autoHidden: false,
      groupReportCount: nextDistinctCount,
      message:
        "Đã ghi nhận báo cáo của bạn. Nội dung sẽ được giữ nguyên cho tới khi Quản trị viên xem xét và quyết định xử lý.",
    };
  }

  @Get("moderation/reports") async reports(
    @Req() request: Request,
    @Query() query: Record<string, string>,
  ) {
    const user = await actor(this.db, request);
    requireAdminPermission(user, "MODERATION_REPORTS");

    const where = ["1=1"];
    const args: unknown[] = [];
    const statusQ = String(query.status || "").toUpperCase();
    if (statusQ === "PENDING") {
      where.push("status='PENDING'");
    } else if (statusQ === "RESOLVED") {
      where.push("status<>'PENDING'");
    }
    const typeQ = String(query.targetType || "").toUpperCase();
    if (["POST", "COMMENT", "PROFILE", "JOB", "COMPANY", "MESSAGE"].includes(typeQ)) {
      where.push("target_type=?");
      args.push(typeQ);
    }
    const sevQ = String(query.severity || "").toUpperCase();
    if (["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(sevQ)) {
      where.push("severity=?");
      args.push(sevQ);
    }
    const srcQ = String(query.source || "").toUpperCase();
    if (["USER", "AUTO_FILTER", "AI_FLAG"].includes(srcQ)) {
      where.push("source=?");
      args.push(srcQ);
    }

    const rows = await this.db.records(
      "moderation_reports",
      where.join(" AND "),
      args,
      "ORDER BY FIELD(status, 'PENDING', 'DELETED', 'RESOLVED', 'DISMISSED'), FIELD(severity, 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'), created_at DESC LIMIT 300",
    );

    if (!rows.length) return [];

    // Group report counts per (targetType, targetId)
    const groupCounts = new Map<string, number>();
    for (const r of rows) {
      const key = `${r.targetType}:${r.targetId}`;
      groupCounts.set(key, (groupCounts.get(key) || 0) + 1);
    }

    const catLabelMap = new Map<string, string>(
      REPORT_CATEGORIES.map((c) => [c.code, c.label]),
    );

    // Enrich each report with reporter info & target preview
    return Promise.all(
      rows.map(async (r) => {
        const reporterRow = await this.db.one(
          "SELECT u.id, u.email, u.username, p.full_name AS fullName FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? LIMIT 1",
          [r.reporterId],
        );
        let targetSummary: Record<string, unknown> | null = null;
        if (r.targetType === "POST") {
          const p = await this.db.one(
            "SELECT p.id, p.content, p.media_urls AS mediaUrls, p.deleted_at AS deletedAt, p.author_id AS authorId, u.username AS authorHandle, u.suspended_at AS authorSuspended, up.full_name AS authorName FROM posts p JOIN users u ON u.id=p.author_id LEFT JOIN user_profiles up ON up.user_id=u.id WHERE p.id=? LIMIT 1",
            [r.targetId],
          );
          if (p) {
            let mediaCount = 0;
            try {
              const arr = typeof p.mediaUrls === "string" ? JSON.parse(p.mediaUrls) : p.mediaUrls;
              if (Array.isArray(arr)) mediaCount = arr.length;
            } catch {
              // ignore
            }
            targetSummary = {
              title: "Bài đăng cộng đồng",
              excerpt: String(p.content || "(Đính kèm hình ảnh)").slice(0, 260),
              authorId: p.authorId,
              authorName: p.authorName || p.authorHandle || "Thành viên",
              authorHandle: p.authorHandle || null,
              authorSuspended: Boolean(p.authorSuspended),
              isHidden: Boolean(p.deletedAt),
              mediaCount,
              href: `/feed#${p.id}`,
            };
          }
        } else if (r.targetType === "COMMENT") {
          const c = await this.db.one(
            "SELECT c.id, c.post_id AS postId, c.content, c.deleted_at AS deletedAt, c.author_id AS authorId, u.username AS authorHandle, u.suspended_at AS authorSuspended, up.full_name AS authorName FROM comments c JOIN users u ON u.id=c.author_id LEFT JOIN user_profiles up ON up.user_id=u.id WHERE c.id=? LIMIT 1",
            [r.targetId],
          );
          if (c) {
            targetSummary = {
              title: "Bình luận dưới bài viết",
              excerpt: String(c.content || "").slice(0, 260),
              authorId: c.authorId,
              authorName: c.authorName || c.authorHandle || "Thành viên",
              authorHandle: c.authorHandle || null,
              authorSuspended: Boolean(c.authorSuspended),
              isHidden: Boolean(c.deletedAt),
              href: `/feed#${c.postId}`,
            };
          }
        } else if (r.targetType === "PROFILE") {
          const u = await this.db.one(
            "SELECT u.id, u.email, u.username, u.suspended_at AS suspendedAt, p.full_name AS fullName, p.headline, p.about FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? LIMIT 1",
            [r.targetId],
          );
          if (u) {
            targetSummary = {
              title: u.fullName || u.username || u.email,
              excerpt: [u.headline, u.about].filter(Boolean).join(" — ").slice(0, 240) || "Hồ sơ người dùng",
              authorId: u.id,
              authorName: u.fullName || u.username || u.email,
              authorHandle: u.username || null,
              authorSuspended: Boolean(u.suspendedAt),
              isHidden: Boolean(u.suspendedAt),
              href: u.username ? `/u/${encodeURIComponent(u.username)}` : null,
            };
          }
        } else if (r.targetType === "JOB") {
          const j = await this.db.one(
            "SELECT j.id, j.title, j.description, j.status, j.created_by AS createdBy, c.name AS companyName, u.username AS authorHandle, u.suspended_at AS authorSuspended, up.full_name AS authorName FROM jobs j JOIN companies c ON c.id=j.company_id LEFT JOIN users u ON u.id=j.created_by LEFT JOIN user_profiles up ON up.user_id=u.id WHERE j.id=? LIMIT 1",
            [r.targetId],
          );
          if (j) {
            targetSummary = {
              title: `${j.title} · ${j.companyName}`,
              excerpt: String(j.description || "").replace(/<[^>]*>/g, " ").slice(0, 240),
              authorId: j.createdBy || null,
              authorName: j.authorName || j.companyName,
              authorHandle: j.authorHandle || null,
              authorSuspended: Boolean(j.authorSuspended),
              isHidden: j.status !== "ACTIVE",
              href: `/jobs/${j.id}`,
            };
          }
        } else if (r.targetType === "COMPANY") {
          const c = await this.db.one(
            "SELECT id, name, industry, description FROM companies WHERE id=? LIMIT 1",
            [r.targetId],
          );
          if (c) {
            targetSummary = {
              title: c.name,
              excerpt: [c.industry, c.description].filter(Boolean).join(" — ").slice(0, 240),
              authorId: null,
              authorName: c.name,
              authorHandle: null,
              authorSuspended: false,
              isHidden: false,
              href: `/company/${c.id}`,
            };
          }
        } else if (r.targetType === "MESSAGE") {
          const m = await this.db.one(
            "SELECT m.id, m.content, m.deleted_at AS deletedAt, m.sender_id AS senderId, u.username AS authorHandle, u.suspended_at AS authorSuspended, up.full_name AS authorName FROM messages m JOIN users u ON u.id=m.sender_id LEFT JOIN user_profiles up ON up.user_id=u.id WHERE m.id=? LIMIT 1",
            [r.targetId],
          );
          if (m) {
            targetSummary = {
              title: "Tin nhắn trực tiếp",
              excerpt: String(m.content || "").slice(0, 240),
              authorId: m.senderId,
              authorName: m.authorName || m.authorHandle || "Thành viên",
              authorHandle: m.authorHandle || null,
              authorSuspended: Boolean(m.authorSuspended),
              isHidden: Boolean(m.deletedAt),
              href: null,
            };
          }
        }

        return {
          ...r,
          categoryLabel: catLabelMap.get(String(r.category || "OTHER")) || "Lý do khác",
          groupReportCount: groupCounts.get(`${r.targetType}:${r.targetId}`) || 1,
          reporter: reporterRow
            ? {
                id: reporterRow.id,
                fullName: reporterRow.fullName || reporterRow.username || reporterRow.email,
                username: reporterRow.username || null,
              }
            : null,
          targetSummary,
        };
      }),
    );
  }

  @Patch("moderation/reports/:id") async resolveReport(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const admin = await actor(this.db, request, true);
    requireAdminPermission(admin, "MODERATION_REPORTS");
    const report = await found(this.db, "moderation_reports", { id });
    const rawAction = String(input.action || "").toUpperCase();
    const action = rawAction === "DELETE" ? "HIDE_CONTENT" : rawAction;
    if (!["KEEP", "HIDE_CONTENT", "WARN_AUTHOR", "SUSPEND_AUTHOR"].includes(action)) {
      throw new BadRequestException("Hành động kiểm duyệt không hợp lệ.");
    }
    const note =
      typeof input.note === "string" && input.note.trim()
        ? input.note.trim().slice(0, 500)
        : null;

    return this.db.transaction(async (db) => {
      // Find target author for warning/suspension and all sibling pending reports on same target
      let authorId: string | null = null;
      if (report.targetType === "POST") {
        const p = await db.one("SELECT author_id AS authorId FROM posts WHERE id=? LIMIT 1", [report.targetId]);
        authorId = p?.authorId || null;
      } else if (report.targetType === "COMMENT") {
        const c = await db.one("SELECT author_id AS authorId FROM comments WHERE id=? LIMIT 1", [report.targetId]);
        authorId = c?.authorId || null;
      } else if (report.targetType === "PROFILE") {
        authorId = report.targetId;
      } else if (report.targetType === "JOB") {
        const j = await db.one("SELECT created_by AS createdBy FROM jobs WHERE id=? LIMIT 1", [report.targetId]);
        authorId = j?.createdBy || null;
      } else if (report.targetType === "MESSAGE") {
        const m = await db.one("SELECT sender_id AS senderId FROM messages WHERE id=? LIMIT 1", [report.targetId]);
        authorId = m?.senderId || null;
      }

      const siblings = await db.all(
        "SELECT id, reporter_id AS reporterId, source, auto_hidden AS autoHidden FROM moderation_reports WHERE target_type=? AND target_id=? AND status='PENDING'",
        [report.targetType, report.targetId],
      );
      const hadAutoHidden =
        Boolean(report.autoHidden) || siblings.some((s) => Boolean(s.autoHidden));

      if (action === "KEEP") {
        // Restore content if it had been auto-hidden by report threshold or AI hold!
        if (hadAutoHidden) {
          if (report.targetType === "POST") {
            await db.run("UPDATE posts SET deleted_at=NULL WHERE id=?", [report.targetId]);
          } else if (report.targetType === "COMMENT") {
            await db.run("UPDATE comments SET deleted_at=NULL WHERE id=?", [report.targetId]);
          } else if (report.targetType === "JOB") {
            await db.run(
              "UPDATE jobs SET status='ACTIVE', published_at=COALESCE(published_at, UTC_TIMESTAMP(3)) WHERE id=?",
              [report.targetId],
            );
          }
        }
      } else {
        // HIDE_CONTENT | WARN_AUTHOR | SUSPEND_AUTHOR
        if (report.targetType === "POST") {
          await db.run(
            "UPDATE posts SET deleted_at=COALESCE(deleted_at, UTC_TIMESTAMP(3)) WHERE id=?",
            [report.targetId],
          );
        } else if (report.targetType === "COMMENT") {
          await db.run(
            "UPDATE comments SET deleted_at=COALESCE(deleted_at, UTC_TIMESTAMP(3)) WHERE id=?",
            [report.targetId],
          );
        } else if (report.targetType === "JOB") {
          await db.run("UPDATE jobs SET status='CLOSED' WHERE id=?", [report.targetId]);
        } else if (report.targetType === "MESSAGE") {
          await db.run(
            "UPDATE messages SET deleted_at=COALESCE(deleted_at, UTC_TIMESTAMP(3)) WHERE id=?",
            [report.targetId],
          );
        } else if (report.targetType === "PROFILE") {
          const targetUser = await db.one("SELECT id, role FROM users WHERE id=? LIMIT 1", [report.targetId]);
          if (targetUser && targetUser.role !== "ADMIN" && targetUser.id !== admin.id) {
            await db.run("UPDATE users SET suspended_at=UTC_TIMESTAMP(3) WHERE id=?", [targetUser.id]);
            await db.run(
              "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL",
              [targetUser.id],
            );
          }
        }

        if (action === "SUSPEND_AUTHOR" && authorId && authorId !== admin.id) {
          const targetUser = await db.one("SELECT id, role FROM users WHERE id=? LIMIT 1", [authorId]);
          if (targetUser && targetUser.role !== "ADMIN") {
            await db.run("UPDATE users SET suspended_at=UTC_TIMESTAMP(3) WHERE id=?", [authorId]);
            await db.run(
              "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL",
              [authorId],
            );
          }
        }

        if (authorId && authorId !== admin.id && (action === "WARN_AUTHOR" || action === "HIDE_CONTENT")) {
          const warnTitle =
            action === "WARN_AUTHOR"
              ? "Cảnh báo vi phạm quy chuẩn cộng đồng"
              : "Nội dung của bạn đã bị gỡ bởi quản trị viên";
          const warnBody =
            note ||
            `Nội dung của bạn vi phạm quy chuẩn cộng đồng (${report.reason}) và đã được ẩn khỏi nền tảng. Vui lòng tuân thủ quy định để tránh bị tạm khóa tài khoản.`;
          await db
            .write("notifications", {
              userId: authorId,
              type: "SYSTEM",
              title: warnTitle,
              body: warnBody.slice(0, 400),
              data: { targetType: report.targetType, targetId: report.targetId, action },
            })
            .catch(() => {});
        }
      }

      const nextStatus = action === "KEEP" ? "DISMISSED" : "DELETED";
      // Synchronize all sibling PENDING reports for the same target
      await db.run(
        "UPDATE moderation_reports SET status=?, resolved_by=?, resolved_at=UTC_TIMESTAMP(3), resolution_action=?, resolution_note=? WHERE target_type=? AND target_id=? AND status='PENDING'",
        [nextStatus, admin.id, action, note, report.targetType, report.targetId],
      );

      // Notify distinct community reporters that their report was reviewed
      const notifiedReporters = new Set<string>();
      for (const s of siblings) {
        if (s.source !== "USER" || !s.reporterId || s.reporterId === authorId || notifiedReporters.has(s.reporterId)) {
          continue;
        }
        notifiedReporters.add(s.reporterId);
        await db
          .write("notifications", {
            userId: s.reporterId,
            type: "SYSTEM",
            title: "Báo cáo của bạn đã được xử lý",
            body:
              action === "KEEP"
                ? "Đội ngũ quản trị đã xem xét báo cáo của bạn và xác nhận nội dung chưa vi phạm quy chuẩn cộng đồng."
                : "Cảm ơn bạn đã góp phần giữ môi trường HMB Life an toàn. Nội dung bạn báo cáo đã được xử lý.",
            data: { reportId: s.id, targetType: report.targetType, action },
          })
          .catch(() => {});
      }

      const auditActionMap: Record<string, string> = {
        KEEP: "REPORT_KEEP",
        HIDE_CONTENT: "REPORT_HIDE",
        WARN_AUTHOR: "REPORT_WARN",
        SUSPEND_AUTHOR: "REPORT_SUSPEND",
      };
      await db.run(
        "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
        [
          randomUUID(),
          admin.id,
          auditActionMap[action] || "REPORT_RESOLVE",
          report.targetType,
          report.targetId,
        ],
      );

      return {
        ok: true,
        status: nextStatus,
        action,
        resolvedSiblings: Math.max(1, siblings.length),
      };
    });
  }

  private async person(id: string, connected = false) {
    const [profile, account] = await Promise.all([
      this.db.record("user_profiles", { userId: id }),
      this.db.record("users", { id }),
    ]);
    if (!profile)
      return { id, username: account?.username || null, profile: null };
    const privacy = await this.db.record("privacy_settings", { userId: id });
    const visibility = privacy?.profileVisibility || "PUBLIC";
    if (
      visibility === "PRIVATE" ||
      (visibility === "CONNECTIONS" && !connected)
    )
      return { id, username: account?.username || null, profile: null };
    const { publicSlug, fullName, headline, about, location, avatarUrl } =
      profile;
    return {
      id,
      username: account?.username || publicSlug || null,
      isVerified: Boolean(account?.isVerified),
      verificationStatus:
        account?.verificationStatus || (account?.isVerified ? "FULL_VERIFIED" : "UNVERIFIED"),
      starTier: account?.starTier || (account?.isVerified ? "GOLD" : "NONE"),
      profile: {
        publicSlug: account?.username || publicSlug,
        fullName,
        headline,
        about,
        location,
        avatarUrl,
      },
    };
  }

  @Get("social/profile/:slug") async publicProfile(
    @Param("slug") rawSlug: string,
    @Req() request: Request,
  ) {
    const cleanSlug = decodeURIComponent(rawSlug).replace(/^@+/, "").trim();
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(cleanSlug))
      throw new NotFoundException();

    let user = await this.db.one(
      "SELECT * FROM users WHERE username=? AND deleted_at IS NULL LIMIT 1",
      [cleanSlug.toLowerCase()],
    );
    let profile = user
      ? await this.db.record("user_profiles", { userId: user.id })
      : null;

    if (!profile) {
      profile =
        (await this.db.record("user_profiles", { publicSlug: cleanSlug })) ||
        (/^[a-f0-9-]{36}$/i.test(cleanSlug)
          ? await this.db.record("user_profiles", { userId: cleanSlug })
          : null);
      if (profile) {
        user = await this.db.one(
          "SELECT * FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
          [profile.userId],
        );
      }
    }

    if (!profile || !user) {
      const redirected = await this.db.one(
        "SELECT user_id FROM username_redirects WHERE old_username=? AND expires_at>UTC_TIMESTAMP(3) LIMIT 1",
        [cleanSlug.toLowerCase()],
      );
      if (redirected) {
        user = await this.db.one(
          "SELECT * FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1",
          [redirected.user_id],
        );
        profile = user
          ? await this.db.record("user_profiles", { userId: user.id })
          : null;
      }
    }

    if (!profile || !user) throw new NotFoundException();
    const mappedUser = this.db.map("users", user);
    const privacy = await this.db.record("privacy_settings", {
      userId: mappedUser.id,
    });
    const viewer = await this.optionalActor(request);
    if (viewer) {
      const blocked = await this.db.one(
        "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
        [viewer.id, mappedUser.id, mappedUser.id, viewer.id],
      );
      if (blocked) throw new NotFoundException();
    }
    if (
      viewer?.id !== mappedUser.id &&
      privacy?.profileVisibility &&
      privacy.profileVisibility !== "PUBLIC"
    )
      throw new NotFoundException();
    const [followers, following, relation, candidates, badges, workExperiences, educations, skills] =
      await Promise.all([
        this.db.one(
          "SELECT COUNT(*) AS total FROM user_follows WHERE followed_id=?",
          [mappedUser.id],
        ),
        this.db.one(
          "SELECT COUNT(*) AS total FROM user_follows WHERE follower_id=?",
          [mappedUser.id],
        ),
        viewer
          ? this.db.record("user_follows", {
              followerId: viewer.id,
              followedId: mappedUser.id,
            })
          : null,
        this.db.records(
          "posts",
          "author_id=? AND deleted_at IS NULL",
          [mappedUser.id],
          "ORDER BY created_at DESC,id DESC LIMIT 30",
        ),
        this.db.all(
          "SELECT c.skill_name AS skillName, c.title AS courseTitle FROM user_course_progress p JOIN learning_courses c ON c.id=p.course_id WHERE p.user_id=? AND p.badge_awarded=1",
          [mappedUser.id],
        ),
        this.db.all(
          "SELECT id, company, position, start_date AS startDate, end_date AS endDate, is_current AS isCurrent, description FROM work_experiences WHERE user_id=? ORDER BY is_current DESC, start_date DESC LIMIT 10",
          [mappedUser.id],
        ),
        this.db.all(
          "SELECT id, school, degree, major, gpa, start_year AS startYear, end_year AS endYear FROM educations WHERE user_id=? ORDER BY end_year DESC, start_year DESC LIMIT 10",
          [mappedUser.id],
        ),
        this.db.all(
          "SELECT s.name, s.category, us.level, us.years_exp AS yearsExp FROM user_skills us JOIN skills s ON s.id=us.skill_id WHERE us.user_id=? ORDER BY us.years_exp DESC LIMIT 20",
          [mappedUser.id],
        ),
      ]);
    const visiblePosts = (
      await Promise.all(
        candidates.map(async (post) =>
          (await this.visible(post, viewer)) ? this.post(post, viewer) : null,
        ),
      )
    ).filter(Boolean);
    return {
      id: mappedUser.id,
      username: mappedUser.username || profile.publicSlug,
      isVerified: Boolean(mappedUser.isVerified),
      verificationStatus:
        mappedUser.verificationStatus || (mappedUser.isVerified ? "FULL_VERIFIED" : "UNVERIFIED"),
      starTier: mappedUser.starTier || (mappedUser.isVerified ? "GOLD" : "NONE"),
      roleLabel: mappedUser.roleLabel || null,
      createdAt: mappedUser.createdAt || null,
      isOwnProfile: viewer?.id === mappedUser.id,
      isFollowing: !!relation,
      followerCount: Number(followers?.total || 0),
      followingCount: Number(following?.total || 0),
      postCount: visiblePosts.length,
      verifiedBadges: badges,
      workExperiences: workExperiences.map((w) => ({
        ...w,
        isCurrent: Boolean(w.isCurrent),
      })),
      educations,
      skills,
      posts: visiblePosts,
      profile: {
        publicSlug: mappedUser.username || profile.publicSlug,
        fullName: profile.fullName,
        headline: profile.headline,
        about: profile.about,
        location: profile.location,
        avatarUrl: profile.avatarUrl,
        coverUrl: profile.coverUrl,
        socialLinks: profile.socialLinks,
      },
    };
  }

  @Get("social/connections/suggestions") async suggestions(
    @Req() request: Request,
  ) {
    const user = await actor(this.db, request);
    const [
      candidateUsers,
      allConnections,
      workRows,
      eduRows,
      skillRows,
      dismissedRows,
    ] = await Promise.all([
      this.db.all(
        `SELECT u.id, u.username, u.is_verified AS isVerified, u.verification_status AS verificationStatus, u.star_tier AS starTier, p.full_name AS fullName, p.headline, p.about, p.location
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id=u.id
         WHERE u.deleted_at IS NULL AND u.suspended_at IS NULL AND u.id<>?
           AND u.id NOT IN (
             SELECT addressee_id FROM connections WHERE requester_id=?
             UNION
             SELECT requester_id FROM connections WHERE addressee_id=?
           )
           AND COALESCE((SELECT profile_visibility FROM privacy_settings WHERE user_id=u.id),'PUBLIC')='PUBLIC'
         LIMIT 150`,
        [user.id, user.id, user.id],
      ),
      this.db.all(
        "SELECT requester_id, addressee_id FROM connections WHERE status='ACCEPTED' LIMIT 5000",
      ),
      this.db.all("SELECT user_id, company FROM work_experiences LIMIT 2000"),
      this.db.all("SELECT user_id, school FROM educations LIMIT 2000"),
      this.db.all(
        "SELECT us.user_id, s.name FROM user_skills us JOIN skills s ON s.id=us.skill_id LIMIT 4000",
      ),
      this.db.all(
        "SELECT dismissed_user_id FROM connection_dismissals WHERE user_id=? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY",
        [user.id],
      ),
    ]);

    const viewerProfile = await this.db.record("user_profiles", {
      userId: user.id,
    });
    const adj = new Map<string, Set<string>>();
    const addEdge = (a: string, b: string) => {
      if (!adj.has(a)) adj.set(a, new Set());
      adj.get(a)!.add(b);
    };
    for (const edge of allConnections) {
      addEdge(String(edge.requester_id), String(edge.addressee_id));
      addEdge(String(edge.addressee_id), String(edge.requester_id));
    }
    const degreeMap = new Map<string, number>();
    for (const [uid, neighbors] of adj.entries()) {
      degreeMap.set(uid, neighbors.size);
    }

    const byUserCompany = new Map<string, Set<string>>();
    for (const w of workRows) {
      const uid = String(w.user_id);
      if (!byUserCompany.has(uid)) byUserCompany.set(uid, new Set());
      if (w.company) byUserCompany.get(uid)!.add(String(w.company).trim());
    }
    const byUserSchool = new Map<string, Set<string>>();
    for (const e of eduRows) {
      const uid = String(e.user_id);
      if (!byUserSchool.has(uid)) byUserSchool.set(uid, new Set());
      if (e.school) byUserSchool.get(uid)!.add(String(e.school).trim());
    }
    const byUserSkill = new Map<string, Set<string>>();
    for (const s of skillRows) {
      const uid = String(s.user_id);
      if (!byUserSkill.has(uid)) byUserSkill.set(uid, new Set());
      if (s.name) byUserSkill.get(uid)!.add(String(s.name).toLowerCase());
    }
    const dismissedSet = new Set<string>(
      dismissedRows.map((d) => String(d.dismissed_user_id)),
    );

    const viewerNeighbors = adj.get(user.id) || new Set<string>();
    const viewerCompanies = byUserCompany.get(user.id) || new Set<string>();
    const viewerSchools = byUserSchool.get(user.id) || new Set<string>();
    const viewerSkills = byUserSkill.get(user.id) || new Set<string>();
    const viewerTokens = tokenizeText(
      `${viewerProfile?.headline || ""} ${viewerProfile?.about || ""}`,
    );
    const viewerLoc = String(viewerProfile?.location || "")
      .trim()
      .toLowerCase();

    const scored = candidateUsers
      .filter((cand) => !dismissedSet.has(String(cand.id)))
      .map((cand) => {
        const cid = String(cand.id);
        const candLoc = String(cand.location || "").trim().toLowerCase();
        const result = scorePymkCandidate({
          candidateId: cid,
          viewerNeighbors,
          candidateNeighbors: adj.get(cid) || new Set<string>(),
          degreeMap,
          viewerCompanies,
          candidateCompanies: byUserCompany.get(cid) || new Set<string>(),
          viewerSchools,
          candidateSchools: byUserSchool.get(cid) || new Set<string>(),
          viewerSkills,
          candidateSkills: byUserSkill.get(cid) || new Set<string>(),
          viewerTokens,
          candidateTokens: tokenizeText(
            `${cand.headline || ""} ${cand.about || ""}`,
          ),
          sameLocation: Boolean(
            viewerLoc && candLoc && (viewerLoc.includes(candLoc) || candLoc.includes(viewerLoc)),
          ),
          isVerified: Boolean(cand.isVerified),
          dismissedRecently: false,
        });
        return result;
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);

    return Promise.all(
      scored.map(async (item) => {
        const person = await this.person(item.candidateId);
        return {
          ...person,
          mutualCount: item.mutualCount,
          adamicAdar: item.adamicAdar,
          recommendationScore: item.score,
          reasonLabel: item.reasonLabel,
        };
      }),
    );
  }

  @Post("social/connections/suggestions/:id/dismiss") async dismissSuggestion(
    @Req() request: Request,
    @Param("id") targetId: string,
  ) {
    const user = await actor(this.db, request, true);
    await this.db.run(
      "INSERT INTO connection_dismissals(user_id, dismissed_user_id, created_at) VALUES(?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE created_at=UTC_TIMESTAMP(3)",
      [user.id, targetId],
    );
    return { ok: true };
  }

  @Get("explore") async explore(@Req() request: Request) {
    const viewer = await this.optionalActor(request);
    const [recentPosts, companies, activeJobs, courses, sponsoredJobAds] =
      await Promise.all([
        this.db.all(
          "SELECT content FROM posts WHERE visibility='PUBLIC' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 120",
        ),
        this.db.all(
          `SELECT c.id, c.name, c.industry, c.address, c.website, c.is_verified AS isVerified,
                  (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id AND j.status='ACTIVE') AS activeJobCount,
                  (SELECT COUNT(*) FROM company_knowledge_chunks kc WHERE kc.company_id=c.id) AS knowledgeCount
           FROM companies c
           ORDER BY c.is_verified DESC, activeJobCount DESC, c.name ASC
           LIMIT 8`,
        ),
        this.db.all(
          `SELECT j.id, j.title, j.location, j.job_type AS jobType, j.level, j.is_remote AS isRemote,
                  j.min_salary AS minSalary, j.max_salary AS maxSalary, j.salary_currency AS salaryCurrency,
                  j.required_skills AS requiredSkills, c.id AS companyId, c.name AS companyName
           FROM jobs j JOIN companies c ON c.id=j.company_id
           WHERE j.status='ACTIVE' AND (j.expires_at IS NULL OR j.expires_at>UTC_TIMESTAMP(3))
           ORDER BY j.published_at DESC LIMIT 8`,
        ),
        this.db.records(
          "learning_courses",
          "is_public=1 AND company_id IS NULL",
          [],
          "ORDER BY created_at ASC LIMIT 4",
        ),
        this.db.records(
          "ad_campaigns",
          "status='ACTIVE' AND kind='BOOST_JOB' AND target_job_id IS NOT NULL",
          [],
          "LIMIT 20",
        ),
      ]);

    const tagCounts = new Map<string, number>();
    for (const p of recentPosts) {
      const tags = String(p.content || "").match(/#[\p{L}\p{N}_]{2,32}/gu) || [];
      for (const rawTag of tags) {
        const norm = rawTag.toLowerCase();
        tagCounts.set(norm, (tagCounts.get(norm) || 0) + 1);
      }
    }
    if (tagCounts.size < 5) {
      for (const fallback of [
        "#typescript",
        "#golang",
        "#ai",
        "#systemdesign",
        "#tuyendung",
        "#cloud",
      ]) {
        if (!tagCounts.has(fallback)) tagCounts.set(fallback, 1);
      }
    }
    const trendingTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag, count]) => ({ tag, count }));

    let viewerSkills = new Set<string>();
    if (viewer) {
      const sr = await this.db.all(
        "SELECT s.name FROM user_skills us JOIN skills s ON s.id=us.skill_id WHERE us.user_id=?",
        [viewer.id],
      );
      viewerSkills = new Set(sr.map((r) => String(r.name).toLowerCase()));
    }
    const adWinners = runGspAuction(
      sponsoredJobAds.map((c) => ({
        id: c.id,
        companyId: c.companyId,
        kind: "BOOST_JOB" as const,
        targetJobId: c.targetJobId,
        targetPostId: null,
        bidCpcVnd: Number(c.bidCpcVnd || 5000),
        dailyBudgetVnd: Number(c.dailyBudgetVnd || 0),
        totalBudgetVnd: Number(c.totalBudgetVnd || 0),
        spentTodayVnd: Number(c.spentTodayVnd || 0),
        spentTotalVnd: Number(c.spentTotalVnd || 0),
        targetSkills: Array.isArray(c.targetSkills) ? c.targetSkills : [],
        targetLocations: Array.isArray(c.targetLocations)
          ? c.targetLocations
          : [],
        impressions: Number(c.impressions || 0),
        clicks: Number(c.clicks || 0),
        deliveryMode: c.deliveryMode === "MANUAL_HOT" ? ("MANUAL_HOT" as const) : ("ALGO" as const),
        manualHotScore: Number(c.manualHotScore || 0),
        pinnedPriority: Boolean(c.pinnedPriority),
        targetReachUsers: c.targetReachUsers != null ? Number(c.targetReachUsers) : null,
        startAt: c.startAt || null,
        endAt: c.endAt || null,
      })),
      viewerSkills,
      "",
      2,
    );
    const boostedJobMeta = new Map(
      adWinners.map((w) => {
        const isVipAd =
          w.deliveryMode === "MANUAL_HOT" ||
          Boolean(w.pinnedPriority) ||
          Number(w.manualHotScore || 0) >= 80;
        return [
          w.targetJobId,
          {
            adCampaignId: w.id,
            isVipAd,
            adTier: isVipAd ? "VIP" : "SPONSORED",
            adPinned: Boolean(w.pinnedPriority),
            adHotScore: Number(w.manualHotScore || 0),
          },
        ];
      }),
    );
    for (const w of adWinners) {
      await this.db
        .run("UPDATE ad_campaigns SET impressions=impressions+1 WHERE id=?", [
          w.id,
        ])
        .catch(() => {});
      await this.db
        .run(
          `INSERT INTO ad_campaign_daily_stats (id, campaign_id, stat_date, impressions)
           VALUES (UUID(), ?, UTC_DATE(), 1)
           ON DUPLICATE KEY UPDATE impressions = impressions + 1`,
          [w.id],
        )
        .catch(() => {});
    }

    const mappedJobs = activeJobs.map((j) => {
      let skills = j.requiredSkills;
      if (typeof skills === "string") {
        try {
          skills = JSON.parse(skills);
        } catch {
          skills = [];
        }
      }
      const ad = boostedJobMeta.get(j.id);
      return {
        ...j,
        isRemote: Boolean(j.isRemote),
        requiredSkills: Array.isArray(skills) ? skills : [],
        isSponsored: Boolean(ad),
        isVipAd: Boolean(ad?.isVipAd),
        adTier: ad?.adTier || null,
        adPinned: Boolean(ad?.adPinned),
        adHotScore: ad?.adHotScore || 0,
        adCampaignId: ad?.adCampaignId || null,
      };
    });
    mappedJobs.sort(
      (a, b) =>
        Number(b.isVipAd) - Number(a.isVipAd) ||
        Number(b.isSponsored) - Number(a.isSponsored),
    );

    return {
      trendingTags,
      featuredCompanies: companies.map((c) => ({
        ...c,
        isVerified: Boolean(c.isVerified),
        activeJobCount: Number(c.activeJobCount || 0),
        knowledgeCount: Number(c.knowledgeCount || 0),
      })),
      featuredJobs: mappedJobs,
      courses,
    };
  }

  @Get("social/connections") async list(@Req() request: Request) {
    const user = await actor(this.db, request);
    const rows = await this.db.records(
      "connections",
      "(status<>'BLOCKED' AND (requester_id=? OR addressee_id=?)) OR (status='BLOCKED' AND requester_id=?)",
      [user.id, user.id, user.id],
      "ORDER BY id DESC LIMIT 200",
    );
    return Promise.all(
      rows.map(async (connection) => ({
        ...connection,
        requester: await this.person(
          connection.requesterId,
          connection.status === "ACCEPTED",
        ),
        addressee: await this.person(
          connection.addresseeId,
          connection.status === "ACCEPTED",
        ),
      })),
    );
  }

  @Post("social/connections") async create(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (typeof input.addresseeId !== "string" || input.addresseeId === user.id)
      throw new BadRequestException("Người nhận lời mời không hợp lệ.");
    const target = await found(this.db, "users", { id: input.addresseeId });
    if (target.deletedAt)
      throw new BadRequestException("Tài khoản không khả dụng.");
    const exists = await this.db.one(
      "SELECT id FROM connections WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)",
      [user.id, target.id, target.id, user.id],
    );
    if (exists) throw new ConflictException("Lời mời kết nối đã tồn tại.");
    return this.db.transaction(async (db) => {
      const connection = await db.write("connections", {
        id: randomUUID(),
        requesterId: user.id,
        addresseeId: target.id,
        status: "PENDING",
      });
      await db.write("notifications", {
        userId: target.id,
        type: "CONNECTION_REQUEST",
        title: "Lời mời kết nối mới",
        body: "Bạn có lời mời kết nối mới.",
        data: { connectionId: connection.id, url: "/network" },
      });
      return connection;
    });
  }

  @Patch("social/connections/:id/status") async update(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (!(["ACCEPTED", "BLOCKED"] as unknown[]).includes(input.status))
      throw new BadRequestException("Trạng thái kết nối không hợp lệ.");
    return this.db.transaction(async (db) => {
      const connection = await found(db, "connections", { id }, true);
      if (![connection.requesterId, connection.addresseeId].includes(user.id))
        throw new ForbiddenException();
      if (
        input.status === "ACCEPTED" &&
        (connection.addresseeId !== user.id || connection.status !== "PENDING")
      )
        throw new ForbiddenException();
      if (connection.status === "BLOCKED")
        throw new ConflictException("Kết nối đã bị chặn.");
      const otherUserId =
        connection.requesterId === user.id
          ? connection.addresseeId
          : connection.requesterId;
      // When blocking, normalize requester_id = blocker so ONLY the blocker can unblock later
      if (input.status === "BLOCKED") {
        await db.run(
          "UPDATE connections SET requester_id=?, addressee_id=?, status='BLOCKED' WHERE id=?",
          [user.id, otherUserId, id],
        );
        return found(db, "connections", { id });
      }
      const updated = await db.write(
        "connections",
        { status: input.status },
        { id },
      );
      if (input.status === "ACCEPTED")
        await db.write("notifications", {
          userId: connection.requesterId,
          type: "CONNECTION_ACCEPTED",
          title: "Đã chấp nhận kết nối",
          body: "Lời mời kết nối của bạn đã được chấp nhận.",
          data: { connectionId: id, url: "/network" },
        });
      return updated;
    });
  }

  @Get("social/users/:id/follows") async followList(
    @Req() request: Request,
    @Param("id") id: string,
    @Query("tab") rawTab?: string,
    @Query("limit") rawLimit?: string,
  ) {
    const viewer = await this.optionalActor(request);
    await found(this.db, "users", { id });
    const isOwner = viewer?.id === id;
    if (!isOwner) {
      const privacy = await this.db.record("privacy_settings", { userId: id });
      if (privacy?.profileVisibility && privacy.profileVisibility !== "PUBLIC") {
        throw new ForbiddenException("Danh sách theo dõi ở chế độ riêng tư.");
      }
      if (viewer) {
        const blocked = await this.db.one(
          "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
          [viewer.id, id, id, viewer.id],
        );
        if (blocked) throw new ForbiddenException();
      }
    }

    const tab = String(rawTab || "followers").toLowerCase() === "following"
      ? "following"
      : "followers";
    const limitNum = Number(rawLimit || 100);
    const limit = Number.isSafeInteger(limitNum)
      ? Math.max(1, Math.min(200, limitNum))
      : 100;

    const joinSql =
      tab === "following"
        ? "FROM user_follows uf JOIN users u ON u.id=uf.followed_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE uf.follower_id=? AND u.deleted_at IS NULL AND u.suspended_at IS NULL"
        : "FROM user_follows uf JOIN users u ON u.id=uf.follower_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE uf.followed_id=? AND u.deleted_at IS NULL AND u.suspended_at IS NULL";

    const viewerSelect = viewer
      ? `, EXISTS(SELECT 1 FROM user_follows vf WHERE vf.follower_id=? AND vf.followed_id=u.id) AS isFollowing,
         EXISTS(SELECT 1 FROM user_follows bf WHERE bf.follower_id=u.id AND bf.followed_id=?) AS followsViewer,
         (u.id=?) AS isSelf`
      : ", 0 AS isFollowing, 0 AS followsViewer, 0 AS isSelf";

    const queryArgs = viewer ? [viewer.id, viewer.id, viewer.id, id] : [id];

    const [items, followerCountRow, followingCountRow] = await Promise.all([
      this.db.all(
        `SELECT u.id, u.username, u.is_verified AS isVerified, u.verification_status AS verificationStatus, u.star_tier AS starTier,
                p.public_slug AS publicSlug, p.full_name AS fullName, p.headline, p.location, p.avatar_url AS avatarUrl,
                uf.created_at AS followedAt${viewerSelect}
         ${joinSql}
         ORDER BY uf.created_at DESC
         LIMIT ${limit}`,
        queryArgs,
      ),
      this.db.one(
        "SELECT COUNT(*) AS total FROM user_follows uf JOIN users u ON u.id=uf.follower_id WHERE uf.followed_id=? AND u.deleted_at IS NULL AND u.suspended_at IS NULL",
        [id],
      ),
      this.db.one(
        "SELECT COUNT(*) AS total FROM user_follows uf JOIN users u ON u.id=uf.followed_id WHERE uf.follower_id=? AND u.deleted_at IS NULL AND u.suspended_at IS NULL",
        [id],
      ),
    ]);

    return {
      ownerId: id,
      isOwner,
      tab,
      followerCount: Number(followerCountRow?.total || 0),
      followingCount: Number(followingCountRow?.total || 0),
      items: items.map((row) => ({
        id: String(row.id),
        username: row.username || row.publicSlug || null,
        publicSlug: row.publicSlug || row.username || null,
        fullName: row.fullName || row.username || "Thành viên HMB Life",
        headline: row.headline || null,
        location: row.location || null,
        avatarUrl: row.avatarUrl || null,
        isVerified: Boolean(row.isVerified),
        verificationStatus:
          row.verificationStatus || (row.isVerified ? "FULL_VERIFIED" : "UNVERIFIED"),
        starTier: row.starTier || (row.isVerified ? "GOLD" : "NONE"),
        isFollowing: Boolean(row.isFollowing),
        followsViewer: Boolean(row.followsViewer),
        isSelf: Boolean(row.isSelf),
        followedAt: row.followedAt || null,
      })),
    };
  }

  @Get("social/users/:id/follow") async followState(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    await found(this.db, "users", { id });
    const [following, count, followingCount] = await Promise.all([
      this.db.record("user_follows", { followerId: user.id, followedId: id }),
      this.db.one(
        "SELECT COUNT(*) AS total FROM user_follows WHERE followed_id=?",
        [id],
      ),
      this.db.one(
        "SELECT COUNT(*) AS total FROM user_follows WHERE follower_id=?",
        [id],
      ),
    ]);
    return {
      following: !!following,
      followerCount: Number(count?.total || 0),
      followingCount: Number(followingCount?.total || 0),
    };
  }

  @Post("social/users/:id/follow") async follow(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "users", { id });
    if (id === user.id)
      throw new BadRequestException("Bạn không thể theo dõi chính mình.");
    const blocked = await this.db.one(
      "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))",
      [user.id, id, id, user.id],
    );
    if (blocked) throw new ForbiddenException();
    const key = { followerId: user.id, followedId: id };
    if (!(await this.db.record("user_follows", key)))
      await this.db.write("user_follows", key);
    const count = await this.db.one(
      "SELECT COUNT(*) AS total FROM user_follows WHERE followed_id=?",
      [id],
    );
    return { following: true, followerCount: Number(count?.total || 0) };
  }

  @Delete("social/users/:id/follow") async unfollow(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await this.db.delete("user_follows", {
      followerId: user.id,
      followedId: id,
    });
    const count = await this.db.one(
      "SELECT COUNT(*) AS total FROM user_follows WHERE followed_id=?",
      [id],
    );
    return { following: false, followerCount: Number(count?.total || 0) };
  }

  @Delete("social/connections/:id") async remove(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    const connection = await found(this.db, "connections", { id });
    if (![connection.requesterId, connection.addresseeId].includes(user.id))
      throw new ForbiddenException();
    if (connection.status === "BLOCKED" && connection.requesterId !== user.id) {
      throw new ForbiddenException("Bạn không thể tự gỡ trạng thái chặn này.");
    }
    await this.db.delete("connections", { id });
    return { ok: true };
  }
}
