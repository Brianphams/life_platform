import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Database, type Row } from "./database.js";
import { actor, companyAccess, found, type Request } from "./access.js";
import {
  evaluateContentSafety,
  logSafetyEvent,
} from "./content-safety.js";
import {
  blendSponsoredPosts,
  runGspAuction,
  scoreFeedPosts,
  type AdAuctionCandidate,
} from "./ranking-engine.js";
import {
  hydrateSocialComment,
  hydrateSocialPost,
  isSocialPostVisible,
  optionalSocialActor,
} from "./social-shared.js";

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
        rawCandidates.slice(0, limit).map((item) => hydrateSocialPost(this.db, item, user)),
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
        (await isSocialPostVisible(this.db, adPost, user))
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
    return Promise.all(blended.map((item) => hydrateSocialPost(this.db, item, user)));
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
    const user = await optionalSocialActor(this.db, request);
    const post = await this.db.record("posts", { id });
    if (!post || !(await isSocialPostVisible(this.db, post, user)))
      throw new NotFoundException();
    return hydrateSocialPost(this.db, post, user);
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
    const hydrated = await hydrateSocialPost(this.db, created, user);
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
    if (!(await isSocialPostVisible(this.db, post, user))) {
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
    if (!(await isSocialPostVisible(this.db, post, user))) throw new NotFoundException();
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
    return hydrateSocialComment(this.db, commentRow, user);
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
      !(await isSocialPostVisible(this.db, post, user)) ||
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
}
