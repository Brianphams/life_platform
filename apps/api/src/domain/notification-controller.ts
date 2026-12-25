import { Body, Controller, Get, Inject, Param, Patch, Req } from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, found, type Request } from "./access.js";

let notifPrefEnsured = false;

async function ensureNotificationPrefsTable(db: Database) {
  if (notifPrefEnsured) return;
  await db
    .run(
      `CREATE TABLE IF NOT EXISTS \`notification_preferences\` (
        \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`application_updates\` TINYINT(1) NOT NULL DEFAULT 1,
        \`org_approvals\` TINYINT(1) NOT NULL DEFAULT 1,
        \`network_invites\` TINYINT(1) NOT NULL DEFAULT 1,
        \`ai_practice_reminders\` TINYINT(1) NOT NULL DEFAULT 0,
        \`email_digest\` TINYINT(1) NOT NULL DEFAULT 1,
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    )
    .catch(() => {});
  notifPrefEnsured = true;
}

@Controller("api/v1")
export class NotificationController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get("notifications") async list(@Req() request: Request) {
    const user = await actor(this.db, request);
    return this.db.records(
      "notifications",
      "user_id=?",
      [user.id],
      "ORDER BY created_at DESC,id DESC LIMIT 100",
    );
  }
  @Get("notifications/preferences") async getPreferences(@Req() request: Request) {
    const user = await actor(this.db, request);
    await ensureNotificationPrefsTable(this.db);
    const row = await this.db
      .one("SELECT * FROM notification_preferences WHERE user_id=? LIMIT 1", [user.id])
      .catch(() => null);
    return {
      applicationUpdates: row ? Boolean(Number(row.application_updates)) : true,
      orgApprovals: row ? Boolean(Number(row.org_approvals)) : true,
      networkInvites: row ? Boolean(Number(row.network_invites)) : true,
      aiPracticeReminders: row ? Boolean(Number(row.ai_practice_reminders)) : false,
      emailDigest: row ? Boolean(Number(row.email_digest)) : true,
    };
  }
  @Patch("notifications/preferences") async updatePreferences(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await ensureNotificationPrefsTable(this.db);
    const current = await this.getPreferences(request);
    const next = {
      applicationUpdates:
        input.applicationUpdates !== undefined
          ? Boolean(input.applicationUpdates)
          : current.applicationUpdates,
      orgApprovals:
        input.orgApprovals !== undefined
          ? Boolean(input.orgApprovals)
          : current.orgApprovals,
      networkInvites:
        input.networkInvites !== undefined
          ? Boolean(input.networkInvites)
          : current.networkInvites,
      aiPracticeReminders:
        input.aiPracticeReminders !== undefined
          ? Boolean(input.aiPracticeReminders)
          : current.aiPracticeReminders,
      emailDigest:
        input.emailDigest !== undefined
          ? Boolean(input.emailDigest)
          : current.emailDigest,
    };
    await this.db.run(
      `INSERT INTO notification_preferences
       (user_id, application_updates, org_approvals, network_invites, ai_practice_reminders, email_digest, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         application_updates=VALUES(application_updates),
         org_approvals=VALUES(org_approvals),
         network_invites=VALUES(network_invites),
         ai_practice_reminders=VALUES(ai_practice_reminders),
         email_digest=VALUES(email_digest),
         updated_at=UTC_TIMESTAMP(3)`,
      [
        user.id,
        Number(next.applicationUpdates),
        Number(next.orgApprovals),
        Number(next.networkInvites),
        Number(next.aiPracticeReminders),
        Number(next.emailDigest),
      ],
    );
    return next;
  }
  @Patch("notifications/read-all") async readAll(@Req() request: Request) {
    const user = await actor(this.db, request, true);
    await this.db.run("UPDATE notifications SET is_read=1 WHERE user_id=?", [
      user.id,
    ]);
    return { ok: true };
  }
  @Patch("notifications/:id/read") async read(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    const notification = await found(this.db, "notifications", {
      id,
      userId: user.id,
    });
    return this.db.write(
      "notifications",
      { isRead: true },
      { id: notification.id, userId: user.id },
    );
  }
}
