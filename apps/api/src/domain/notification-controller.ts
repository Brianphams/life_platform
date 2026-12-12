import { Controller, Get, Inject, Param, Patch, Req } from "@nestjs/common";
import { Database } from "./database.js";
import { actor, found, type Request } from "./access.js";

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
