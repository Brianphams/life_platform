import type { Database, Row } from "./database.js";
import { bearerToken, type Request } from "./access.js";
import { Identity } from "./identity.js";
import { cookies } from "./identity-controller.js";

  export async function optionalSocialActor(db: Database, request: Request): Promise<Row | null> {
    const token = bearerToken(request) || cookies(request).access_token || "";
    if (!token) return null;
    try {
      const secret = process.env.AUTH_SECRET || "";
      if (secret.length < 32) return null;
      return await new Identity(db, secret).current(token);
    } catch {
      return null;
    }
  }

  export async function isSocialConnected(db: Database, viewerId: string, authorId: string) {
    if (viewerId === authorId) return true;
    return !!(await db.one(
      "SELECT id FROM connections WHERE status='ACCEPTED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
      [viewerId, authorId, authorId, viewerId],
    ));
  }

  export async function isSocialPostVisible(db: Database, post: Row, viewer: Row | null) {
    if (post.deletedAt) return false;
    if (!viewer) return post.visibility === "PUBLIC";
    if (post.authorId === viewer.id || viewer.role === "ADMIN") return true;
    const blocked = await db.one(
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
        return isSocialConnected(db, viewer.id, post.authorId);
      case "CONNECTIONS_EXCEPT": {
        if (!(await isSocialConnected(db, viewer.id, post.authorId))) return false;
        const denied = await db.one(
          "SELECT 1 FROM post_audience_rules WHERE post_id=? AND rule_type='DENY' AND target_user_id=? LIMIT 1",
          [post.id, viewer.id],
        );
        return !denied;
      }
      case "SPECIFIC_USERS": {
        const allowed = await db.one(
          "SELECT 1 FROM post_audience_rules WHERE post_id=? AND rule_type='ALLOW' AND target_user_id=? LIMIT 1",
          [post.id, viewer.id],
        );
        return !!allowed;
      }
      case "CUSTOM_LIST": {
        if (!post.audienceListId) return false;
        const inList = await db.one(
          "SELECT 1 FROM audience_list_members WHERE list_id=? AND member_user_id=? LIMIT 1",
          [post.audienceListId, viewer.id],
        );
        return !!inList;
      }
      case "COMPANY_INTERNAL": {
        if (!post.companyId) return false;
        const member = await db.one(
          "SELECT 1 FROM company_members WHERE company_id=? AND user_id=? LIMIT 1",
          [post.companyId, viewer.id],
        );
        return !!member;
      }
      default:
        return false;
    }
  }

  export async function hydrateSocialComment(db: Database, comment: Row, viewer: Row | null) {
    const connected = viewer
      ? await isSocialConnected(db, viewer.id, comment.authorId)
      : false;
    const reaction = viewer
      ? await db.record("reactions", {
          userId: viewer.id,
          targetType: "COMMENT",
          targetId: comment.id,
        })
      : null;
    return {
      ...comment,
      author: await hydrateSocialPerson(db, comment.authorId, connected),
      userReaction: reaction?.reactionType || null,
    };
  }

  export async function hydrateSocialPost(db: Database, post: Row, viewer: Row | null) {
    const connected = viewer
      ? await isSocialConnected(db, viewer.id, post.authorId)
      : false;
    const [comments, reaction, company] = await Promise.all([
      db.records(
        "comments",
        "post_id=? AND deleted_at IS NULL",
        [post.id],
        "ORDER BY created_at ASC LIMIT 100",
      ),
      viewer
        ? db.record("reactions", {
            userId: viewer.id,
            targetType: "POST",
            targetId: post.id,
          })
        : null,
      post.companyId
        ? db.record("companies", { id: post.companyId })
        : null,
    ]);
    const author = await hydrateSocialPerson(db, post.authorId, connected);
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
        comments.map((item) => hydrateSocialComment(db, item, viewer)),
      ),
      userReaction: reaction?.reactionType || null,
      feedScore:
        typeof post.feedScore === "number" ? post.feedScore : defaultScore,
      connected,
    };
  }

  export async function hydrateSocialPerson(db: Database, id: string, connected = false) {
    const [profile, account] = await Promise.all([
      db.record("user_profiles", { userId: id }),
      db.record("users", { id }),
    ]);
    if (!profile)
      return { id, username: account?.username || null, profile: null };
    const privacy = await db.record("privacy_settings", { userId: id });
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
