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
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import { runGspAuction, scorePymkCandidate, tokenizeText } from "./ranking-engine.js";
import {
  hydrateSocialPerson,
  hydrateSocialPost,
  isSocialPostVisible,
  optionalSocialActor,
} from "./social-shared.js";

@Controller("api/v1")
export class NetworkController {
  constructor(@Inject(Database) private readonly db: Database) {}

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
    const viewer = await optionalSocialActor(this.db, request);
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
          (await isSocialPostVisible(this.db, post, viewer)) ? hydrateSocialPost(this.db, post, viewer) : null,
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
        const person = await hydrateSocialPerson(this.db, item.candidateId);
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
    const viewer = await optionalSocialActor(this.db, request);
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
        requester: await hydrateSocialPerson(this.db, 
          connection.requesterId,
          connection.status === "ACCEPTED",
        ),
        addressee: await hydrateSocialPerson(this.db, 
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
    const viewer = await optionalSocialActor(this.db, request);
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
