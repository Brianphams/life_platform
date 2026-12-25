import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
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
import { actor, type Request } from "./access.js";
import {
  recordAdminAudit,
  requireAdminActor,
  validAdminId,
} from "./admin-shared.js";
import { extractClientIp } from "./security.js";
import {
  bindPlatformErrorDb,
  getMemoryErrorRing,
  mapErrorRow,
  recordPlatformError,
  type PlatformErrorSeverity,
  type PlatformErrorSource,
  type PlatformErrorStatus,
} from "./platform-errors.js";

const reportRateMap = new Map<string, { count: number; resetAt: number }>();

function checkReportRateLimit(key: string, maxPerMin = 15): boolean {
  const now = Date.now();
  if (reportRateMap.size > 3000) {
    for (const [k, v] of reportRateMap.entries()) {
      if (v.resetAt <= now) reportRateMap.delete(k);
    }
  }
  const slot = reportRateMap.get(key);
  if (!slot || slot.resetAt <= now) {
    reportRateMap.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (slot.count >= maxPerMin) return false;
  slot.count += 1;
  return true;
}

const VALID_SOURCES = new Set<PlatformErrorSource>([
  "API_ERROR",
  "LLM_ERROR",
  "CLIENT_ERROR",
  "USER_REPORT",
]);
const VALID_SEVERITIES = new Set<PlatformErrorSeverity>([
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
]);
const VALID_STATUSES = new Set<PlatformErrorStatus>([
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "IGNORED",
]);

@Controller("api/v1")
export class DebugBoardController {
  constructor(@Inject(Database) private readonly db: Database) {
    bindPlatformErrorDb(this.db);
  }

  /**
   * Public / Authenticated endpoint to ingest frontend JS crashes (`CLIENT_ERROR`)
   * and user-submitted bug reports (`USER_REPORT`) into the Admin Debug Board.
   * Rate-limited per IP and scrubbed of secrets before persistence.
   */
  @Post("system/error-reports")
  @HttpCode(200)
  async ingestClientOrUserError(@Req() request: Request, @Body() input: Row = {}) {
    const ip = extractClientIp(request) || "unknown";
    if (!checkReportRateLimit(`err:${ip}`, 15)) {
      throw new HttpException(
        "Bạn đang gửi báo lỗi quá nhanh. Vui lòng thử lại sau 1 phút.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let user: Row | null = null;
    try {
      user = await actor(this.db, request, false);
    } catch {
      user = null;
    }

    const rawSource = String(input.source || "USER_REPORT").toUpperCase();
    const source: PlatformErrorSource =
      rawSource === "CLIENT_ERROR" ? "CLIENT_ERROR" : "USER_REPORT";

    const rawCategory = String(input.category || "").trim().slice(0, 48);
    const rawTitle = String(input.title || "").trim();
    const rawMessage = String(input.message || input.description || "").trim();
    const pagePath = String(input.pagePath || input.routePath || "").trim().slice(0, 220);
    const rawCode = String(input.errorCode || "").trim();

    if (source === "USER_REPORT") {
      if (rawMessage.length < 8 || rawMessage.length > 2000) {
        throw new BadRequestException(
          "Vui lòng mô tả chi tiết sự cố từ 8 đến 2.000 ký tự để đội ngũ kỹ thuật hỗ trợ nhanh nhất.",
        );
      }
    } else if (!rawMessage && !rawTitle) {
      return { ok: true, ignored: true };
    }

    const errorCode =
      rawCode ||
      (source === "USER_REPORT"
        ? `USER_${(rawCategory || "BUG").toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`
        : "CLIENT_RUNTIME_ERROR");

    const title =
      rawTitle.slice(0, 220) ||
      (source === "USER_REPORT"
        ? `[Báo lỗi${rawCategory ? ` · ${rawCategory}` : ""}] ${rawMessage.slice(0, 90)}`
        : rawMessage.slice(0, 140));

    const ua = String(request.headers["user-agent"] || "").slice(0, 220);
    const severity: PlatformErrorSeverity =
      source === "USER_REPORT"
        ? rawCategory.toUpperCase().includes("AI") || rawCategory.toUpperCase().includes("LOGIN")
          ? "HIGH"
          : "MEDIUM"
        : "MEDIUM";

    const saved = await recordPlatformError(
      {
        source,
        severity,
        errorCode,
        title,
        message: rawMessage || title,
        routePath: pagePath || null,
        httpMethod: source === "CLIENT_ERROR" ? "BROWSER" : "REPORT",
        provider: source === "CLIENT_ERROR" ? "browser" : "user",
        userId: user ? String(user.id) : null,
        userEmail: user ? String(user.email || "") : null,
        context: {
          category: rawCategory || undefined,
          userAgent: ua || undefined,
          viewport: typeof input.viewport === "string" ? input.viewport.slice(0, 40) : undefined,
          component: typeof input.component === "string" ? input.component.slice(0, 80) : undefined,
          digest: typeof input.digest === "string" ? input.digest.slice(0, 64) : undefined,
          userHandle: user?.username ? `@${user.username}` : undefined,
        },
      },
      this.db,
    );

    return {
      ok: true,
      reportId: saved.id,
      referenceCode: saved.referenceCode,
      message: `Cảm ơn bạn đã báo lỗi! Hệ thống đã ghi nhận mã sự cố ${saved.referenceCode} để đội kỹ thuật xử lý sớm nhất.`,
    };
  }

  /**
   * Admin Debug Board listing with real-time KPI summary and filters.
   */
  @Get("admin/debug-board")
  async listDebugBoard(
    @Req() request: Request,
    @Query("source") rawSource = "ALL",
    @Query("status") rawStatus = "OPEN",
    @Query("severity") rawSeverity = "ALL",
    @Query("q") rawQ = "",
    @Query("limit") rawLimit = "80",
  ) {
    await requireAdminActor(this.db, request, false, ["AUDIT_VIEW", "SYSTEM_SETTINGS"]);

    const limit = Math.max(10, Math.min(200, Number(rawLimit) || 80));
    const where: string[] = ["1=1"];
    const args: unknown[] = [];

    const source = String(rawSource || "ALL").toUpperCase();
    if (source !== "ALL" && VALID_SOURCES.has(source as PlatformErrorSource)) {
      where.push("source=?");
      args.push(source);
    }
    const status = String(rawStatus || "OPEN").toUpperCase();
    if (status === "ACTIVE") {
      where.push("status IN ('OPEN','INVESTIGATING')");
    } else if (status !== "ALL" && VALID_STATUSES.has(status as PlatformErrorStatus)) {
      where.push("status=?");
      args.push(status);
    }
    const severity = String(rawSeverity || "ALL").toUpperCase();
    if (severity !== "ALL" && VALID_SEVERITIES.has(severity as PlatformErrorSeverity)) {
      where.push("severity=?");
      args.push(severity);
    }
    const q = String(rawQ || "").trim().slice(0, 120);
    if (q) {
      where.push("(title LIKE ? OR message LIKE ? OR error_code LIKE ? OR route_path LIKE ? OR last_user_email LIKE ?)");
      const like = `%${q}%`;
      args.push(like, like, like, like, like);
    }

    try {
      const [summaryRow, rows] = await Promise.all([
        this.db.one(
          `SELECT
             SUM(CASE WHEN status IN ('OPEN','INVESTIGATING') THEN 1 ELSE 0 END) AS openTotal,
             SUM(CASE WHEN status IN ('OPEN','INVESTIGATING') AND severity IN ('CRITICAL','HIGH') THEN 1 ELSE 0 END) AS criticalHighOpen,
             SUM(CASE WHEN status IN ('OPEN','INVESTIGATING') AND source='LLM_ERROR' THEN 1 ELSE 0 END) AS llmOpen,
             SUM(CASE WHEN status IN ('OPEN','INVESTIGATING') AND source='USER_REPORT' THEN 1 ELSE 0 END) AS userReportsOpen,
             SUM(CASE WHEN status IN ('OPEN','INVESTIGATING') AND source='API_ERROR' THEN 1 ELSE 0 END) AS apiOpen,
             SUM(CASE WHEN status IN ('OPEN','INVESTIGATING') AND source='CLIENT_ERROR' THEN 1 ELSE 0 END) AS clientOpen,
             SUM(CASE WHEN status='RESOLVED' THEN 1 ELSE 0 END) AS resolvedCount,
             COALESCE(SUM(CASE WHEN last_seen_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) THEN occurrence_count ELSE 0 END), 0) AS occurrences24h
           FROM platform_error_logs`,
        ),
        this.db.all(
          `SELECT * FROM platform_error_logs
           WHERE ${where.join(" AND ")}
           ORDER BY
             FIELD(status, 'OPEN', 'INVESTIGATING', 'RESOLVED', 'IGNORED'),
             FIELD(severity, 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'),
             last_seen_at DESC
           LIMIT ${limit}`,
          args,
        ),
      ]);

      return {
        summary: {
          openTotal: Number(summaryRow?.openTotal || 0),
          criticalHighOpen: Number(summaryRow?.criticalHighOpen || 0),
          llmOpen: Number(summaryRow?.llmOpen || 0),
          userReportsOpen: Number(summaryRow?.userReportsOpen || 0),
          apiOpen: Number(summaryRow?.apiOpen || 0),
          clientOpen: Number(summaryRow?.clientOpen || 0),
          resolvedCount: Number(summaryRow?.resolvedCount || 0),
          occurrences24h: Number(summaryRow?.occurrences24h || 0),
        },
        items: rows.map(mapErrorRow),
      };
    } catch {
      const mem = getMemoryErrorRing();
      return {
        summary: {
          openTotal: mem.filter((m) => m.status === "OPEN").length,
          criticalHighOpen: mem.filter((m) => m.severity === "CRITICAL" || m.severity === "HIGH").length,
          llmOpen: mem.filter((m) => m.source === "LLM_ERROR").length,
          userReportsOpen: mem.filter((m) => m.source === "USER_REPORT").length,
          apiOpen: mem.filter((m) => m.source === "API_ERROR").length,
          clientOpen: mem.filter((m) => m.source === "CLIENT_ERROR").length,
          resolvedCount: 0,
          occurrences24h: mem.reduce((s, m) => s + m.occurrenceCount, 0),
        },
        items: mem.slice(0, limit),
      };
    }
  }

  /**
   * Update status, severity, or resolution note on a Debug Board item.
   */
  @Patch("admin/debug-board/:id")
  async updateDebugItem(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row = {},
  ) {
    const admin = await requireAdminActor(this.db, request, true, [
      "AUDIT_VIEW",
      "SYSTEM_SETTINGS",
    ]);
    validAdminId(id);

    const existing = await this.db.one(
      "SELECT * FROM platform_error_logs WHERE id=? LIMIT 1",
      [id],
    );
    if (!existing) {
      throw new BadRequestException("Không tìm thấy bản ghi lỗi tương ứng.");
    }

    const nextStatus = String(input.status || existing.status).toUpperCase() as PlatformErrorStatus;
    if (!VALID_STATUSES.has(nextStatus)) {
      throw new BadRequestException("Trạng thái xử lý lỗi không hợp lệ.");
    }
    const nextSeverity = String(
      input.severity || existing.severity,
    ).toUpperCase() as PlatformErrorSeverity;
    if (!VALID_SEVERITIES.has(nextSeverity)) {
      throw new BadRequestException("Mức độ nghiêm trọng không hợp lệ.");
    }
    const note =
      typeof input.resolutionNote === "string"
        ? input.resolutionNote.trim().slice(0, 500) || null
        : existing.resolution_note;

    const isResolved = nextStatus === "RESOLVED" || nextStatus === "IGNORED";
    await this.db.run(
      `UPDATE platform_error_logs
       SET status=?,
           severity=?,
           resolution_note=?,
           resolved_by=?,
           resolved_at=?
       WHERE id=?`,
      [
        nextStatus,
        nextSeverity,
        note,
        isResolved ? admin.id : null,
        isResolved ? new Date() : null,
        id,
      ],
    );

    await recordAdminAudit(
      this.db,
      admin.id,
      `DEBUG_BOARD_${nextStatus}`,
      "PLATFORM_ERROR",
      id,
    );

    const updated = await this.db.one(
      "SELECT * FROM platform_error_logs WHERE id=? LIMIT 1",
      [id],
    );
    return {
      ok: true,
      item: updated ? mapErrorRow(updated) : null,
    };
  }

  /**
   * Bulk resolve open errors (e.g. by source) or prune old resolved entries (> 30 days).
   */
  @Post("admin/debug-board/bulk-action")
  async bulkDebugAction(@Req() request: Request, @Body() input: Row = {}) {
    const admin = await requireAdminActor(this.db, request, true, [
      "AUDIT_VIEW",
      "SYSTEM_SETTINGS",
    ]);
    const action = String(input.action || "").toUpperCase();
    if (action === "PRUNE_RESOLVED") {
      await this.db.run(
        "DELETE FROM platform_error_logs WHERE status IN ('RESOLVED','IGNORED') AND COALESCE(resolved_at, last_seen_at) < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)",
      );
      await recordAdminAudit(this.db, admin.id, "DEBUG_BOARD_PRUNE", "PLATFORM_ERROR", admin.id);
      return { ok: true, message: "Đã dọn các bản ghi lỗi đã xử lý cũ hơn 30 ngày." };
    }
    if (action === "RESOLVE_FILTERED") {
      const source = String(input.source || "ALL").toUpperCase();
      if (source !== "ALL" && VALID_SOURCES.has(source as PlatformErrorSource)) {
        await this.db.run(
          "UPDATE platform_error_logs SET status='RESOLVED', resolved_by=?, resolved_at=UTC_TIMESTAMP(3) WHERE status IN ('OPEN','INVESTIGATING') AND source=?",
          [admin.id, source],
        );
      } else {
        await this.db.run(
          "UPDATE platform_error_logs SET status='RESOLVED', resolved_by=?, resolved_at=UTC_TIMESTAMP(3) WHERE status IN ('OPEN','INVESTIGATING')",
          [admin.id],
        );
      }
      await recordAdminAudit(
        this.db,
        admin.id,
        "DEBUG_BOARD_BULK_RESOLVE",
        "PLATFORM_ERROR",
        source,
      );
      return { ok: true, message: "Đã đánh dấu hoàn tất toàn bộ lỗi đang mở theo bộ lọc." };
    }
    throw new BadRequestException("Thao tác hàng loạt không hợp lệ.");
  }
}
