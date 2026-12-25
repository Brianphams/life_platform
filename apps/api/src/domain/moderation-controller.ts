import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
import { createHash, randomUUID } from "node:crypto";
import { REPORT_CATEGORIES, type ReportCategoryCode } from "@talentflow/contracts";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";
import { requireAdminPermission } from "./rbac.js";
import { computeReporterTrustWeight } from "./ai-guardrails.js";
import { extractClientIp } from "./security.js";
import { getSafetyFilterConfig } from "./content-safety.js";
import { isSocialPostVisible } from "./social-shared.js";

@Controller("api/v1")
export class ModerationController {
  constructor(@Inject(Database) private readonly db: Database) {}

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
      !["POST", "COMMENT", "PROFILE", "JOB", "COMPANY", "MESSAGE", "AI_QUESTION"].includes(type) ||
      typeof input.targetId !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(input.targetId) ||
      reason.length > 160 ||
      (detail != null && detail.length > 1500)
    ) {
      throw new BadRequestException("Thông tin báo cáo không hợp lệ.");
    }

    // False-report mute enforcement (anti-weaponized mass reporting)
    if (
      user.role !== "ADMIN" &&
      user.reportMutedUntil &&
      Date.parse(String(user.reportMutedUntil)) > Date.now()
    ) {
      throw new BadRequestException(
        "Tài khoản của bạn tạm thời bị hạn chế gửi báo cáo do có nhiều báo cáo sai sự thật trước đó.",
      );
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
    let hasRealInteraction = false;
    let targetJobCompany: Row | null = null;
    let targetAiQuestion: Row | null = null;

    if (type === "POST") {
      const post = await found(this.db, "posts", { id: input.targetId });
      if (!(await isSocialPostVisible(this.db, post, user))) throw new NotFoundException();
      if (post.authorId === user.id && user.role !== "ADMIN") {
        throw new BadRequestException("Bạn không thể tự báo cáo bài viết của chính mình.");
      }
    } else if (type === "COMMENT") {
      const comment = await found(this.db, "comments", { id: input.targetId });
      const post = await found(this.db, "posts", { id: comment.postId });
      if (comment.deletedAt || !(await isSocialPostVisible(this.db, post, user)))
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
      targetJobCompany = await this.db.record("companies", { id: job.companyId });
      const applied = await this.db.record("applications", {
        jobId: job.id,
        candidateId: user.id,
      });
      hasRealInteraction = Boolean(applied);
    } else if (type === "COMPANY") {
      await found(this.db, "companies", { id: input.targetId });
    } else if (type === "AI_QUESTION") {
      targetAiQuestion = await found(this.db, "interview_questions", {
        id: input.targetId,
      });
    } else {
      const message = await found(this.db, "messages", { id: input.targetId });
      if (
        !(await this.db.record("conversation_participants", {
          conversationId: message.conversationId,
          userId: user.id,
        }))
      )
        throw new NotFoundException();
      hasRealInteraction = true;
    }

    const reporterWeight = computeReporterTrustWeight(user, hasRealInteraction);
    const clientIp = extractClientIp(request as never);
    const reporterIpHash = createHash("sha256")
      .update(`hmb-rpt-ip:${clientIp || user.id}`)
      .digest("hex");

    const safetyCfg = await getSafetyFilterConfig(this.db);
    // Weighted anti-bomb-report score: max 1 report weight counted per IP cluster
    const existingPendingReports = await this.db.all(
      "SELECT reporter_id AS reporterId, reporter_weight AS reporterWeight, reporter_ip_hash AS reporterIpHash FROM moderation_reports WHERE target_type=? AND target_id=? AND status='PENDING' AND source='USER'",
      [type, input.targetId],
    );
    const weightByIp = new Map<string, number>();
    for (const r of existingPendingReports) {
      const k = String(r.reporterIpHash || r.reporterId);
      const w = Number(r.reporterWeight || 1);
      weightByIp.set(k, Math.max(weightByIp.get(k) || 0, w));
    }
    weightByIp.set(
      reporterIpHash,
      Math.max(weightByIp.get(reporterIpHash) || 0, reporterWeight),
    );
    const weightedScore = [...weightByIp.values()].reduce((acc, v) => acc + v, 0);
    const nextDistinctCount = existingPendingReports.length + 1;
    // Policy: NEVER blind auto-delete or auto-hide verified content on user reports!
    const threshold = Math.max(2.5, Number(safetyCfg.autoHideReportThreshold || 3));
    const hitEscalationThreshold = weightedScore >= threshold && weightByIp.size >= 2;

    let severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" =
      catMeta.defaultSeverity as "LOW" | "MEDIUM" | "HIGH";
    if (hitEscalationThreshold || (severity === "HIGH" && weightedScore >= 2.0)) {
      severity = "CRITICAL";
    } else if (weightedScore >= 1.5 && severity === "MEDIUM") {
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
        reporterWeight,
        reporterIpHash,
        autoHidden: false,
        reason,
        details: detail,
      });

      if (hitEscalationThreshold) {
        await db.run(
          "UPDATE moderation_reports SET severity='CRITICAL' WHERE target_type=? AND target_id=? AND status='PENDING'",
          [type, input.targetId],
        );
        // Tiered Soft-Action ONLY for unverified Cấp 0 jobs (verified Cấp 2/3 NEVER auto-unlisted!)
        if (
          type === "JOB" &&
          targetJobCompany &&
          !targetJobCompany.isVerified &&
          String(targetJobCompany.verificationTier || "INSTANT") === "INSTANT"
        ) {
          await db
            .run(
              "UPDATE jobs SET soft_warning_note=? WHERE id=? AND scam_confirmed=0",
              [
                "Tin tuyển dụng này đang được đội ngũ An toàn HMB Life kiểm tra theo phản ánh cộng đồng. Tuyệt đối không đóng phí đặt cọc dưới mọi hình thức.",
                input.targetId,
              ],
            )
            .catch(() => {});
        }
        // Company custom AI questions enter FLAGGED_REVIEW (ADMIN_OFFICIAL questions never auto-flagged off!)
        if (
          type === "AI_QUESTION" &&
          targetAiQuestion &&
          String(targetAiQuestion.sourceType || "ADMIN_OFFICIAL") === "COMPANY_CUSTOM"
        ) {
          await db
            .run(
              "UPDATE interview_questions SET moderation_status='FLAGGED_REVIEW', report_count=report_count+1 WHERE id=?",
              [input.targetId],
            )
            .catch(() => {});
        }
      } else if (type === "AI_QUESTION") {
        await db
          .run("UPDATE interview_questions SET report_count=report_count+1 WHERE id=?", [
            input.targetId,
          ])
          .catch(() => {});
      }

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
      weightedScore: Math.round(weightedScore * 100) / 100,
      message:
        "Đã ghi nhận báo cáo của bạn. Đội ngũ kiểm duyệt sẽ xác minh minh bạch trước khi gỡ nội dung.",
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
        // Restore content & clear soft warnings if report was rejected/unfounded
        if (report.targetType === "JOB") {
          await db.run(
            "UPDATE jobs SET soft_warning_note=NULL WHERE id=?",
            [report.targetId],
          );
        }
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
        // Penalize malicious false-reporters (anti-bomb-report)
        if (input.markFalseReport === true) {
          const reporterIds = [
            ...new Set(
              siblings
                .filter((s) => s.source === "USER" && s.reporterId)
                .map((s) => String(s.reporterId)),
            ),
          ];
          for (const rid of reporterIds) {
            await db.run(
              `UPDATE users
               SET false_report_strikes = false_report_strikes + 1,
                   report_muted_until = CASE
                     WHEN false_report_strikes + 1 >= 3 THEN UTC_TIMESTAMP(3) + INTERVAL 7 DAY
                     ELSE report_muted_until
                   END
               WHERE id=? AND role <> 'ADMIN'`,
              [rid],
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
}
