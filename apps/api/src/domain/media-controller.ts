import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UnauthorizedException,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, type Request } from "./access.js";

const maximum = 2 * 1024 * 1024;
const mediaPath = (key: string) => `/api/v1/files/media/${key}`;

@Controller("api/v1/files/media")
export class MediaController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Post() async upload(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    if (
      typeof input.contentBase64 !== "string" ||
      input.contentBase64.length > 2_800_000
    )
      throw new BadRequestException("Ảnh cần nhỏ hơn 2 MB.");
    const match =
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
        input.contentBase64,
      );
    if (!match)
      throw new BadRequestException("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
    const bytes = Buffer.from(match[2], "base64");
    if (
      !bytes.length ||
      bytes.length > maximum ||
      bytes.toString("base64") !== match[2]
    )
      throw new BadRequestException("Ảnh không hợp lệ hoặc vượt quá 2 MB.");
    const mime = match[1];
    const valid =
      mime === "image/jpeg"
        ? bytes.length > 4 &&
          bytes[0] === 0xff &&
          bytes[1] === 0xd8 &&
          bytes[2] === 0xff
        : mime === "image/png"
          ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
          : bytes.length > 12 &&
            bytes.toString("ascii", 0, 4) === "RIFF" &&
            bytes.toString("ascii", 8, 12) === "WEBP";
    if (!valid)
      throw new BadRequestException("Nội dung ảnh không đúng định dạng.");
    const extension = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
    const key = `${randomUUID()}.${extension}`;
    await this.db.transaction(async (db) => {
      const usage = await db.one(
        "SELECT COALESCE(SUM(size_bytes),0) AS total FROM stored_files WHERE owner_id=? AND mime_type LIKE 'image/%'",
        [user.id],
      );
      if (Number(usage?.total || 0) + bytes.length > 80 * 1024 * 1024)
        throw new BadRequestException(
          "Bạn đã dùng hết 80 MB lưu ảnh. Hãy gỡ ảnh cũ trước.",
        );
      await db.write("stored_files", {
        storageKey: key,
        ownerId: user.id,
        originalName: `talentflow-${key}`,
        mimeType: mime,
        sizeBytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        visibility: "PRIVATE",
      });
      await db.run(
        "INSERT INTO stored_file_contents(storage_key,content) VALUES(?,?)",
        [key, bytes],
      );
    });
    return { url: mediaPath(key) };
  }

  @Delete(":key") async remove(
    @Req() request: Request,
    @Param("key") key: string,
  ) {
    const user = await actor(this.db, request, true);
    if (!/^[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(key))
      throw new NotFoundException();
    const file = await this.db.record("stored_files", {
      storageKey: key,
      ownerId: user.id,
    });
    if (!file || !String(file.mimeType).startsWith("image/"))
      throw new NotFoundException();
    const url = mediaPath(key);
    const [profile, post] = await Promise.all([
      this.db.one(
        "SELECT user_id FROM user_profiles WHERE avatar_url=? OR cover_url=? LIMIT 1",
        [url, url],
      ),
      this.db.one(
        "SELECT id FROM posts WHERE deleted_at IS NULL AND JSON_CONTAINS(media_urls, JSON_QUOTE(?)) LIMIT 1",
        [url],
      ),
    ]);
    if (profile || post)
      throw new BadRequestException(
        "Ảnh đang được dùng trong hồ sơ hoặc bài viết.",
      );
    await this.db.delete("stored_files", { storageKey: key, ownerId: user.id });
    return { ok: true };
  }

  @Get(":key") async image(
    @Req() request: Request,
    @Param("key") key: string,
    @Res({ passthrough: true })
    response: { setHeader(name: string, value: string): void },
  ) {
    if (!/^[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(key))
      throw new NotFoundException();
    const file = await this.db.record("stored_files", { storageKey: key });
    if (!file || !String(file.mimeType).startsWith("image/"))
      throw new NotFoundException();
    let viewer: Row | null = null;
    try {
      viewer = await actor(this.db, request);
    } catch (cause) {
      if (!(cause instanceof UnauthorizedException)) throw cause;
    }
    const url = mediaPath(key);
    let allowed = viewer?.id === file.ownerId;
    if (!allowed) {
      const profile = await this.db.one(
        "SELECT p.user_id, s.profile_visibility FROM user_profiles p LEFT JOIN privacy_settings s ON s.user_id=p.user_id WHERE (p.avatar_url=? OR p.cover_url=?) LIMIT 1",
        [url, url],
      );
      if (
        profile &&
        (profile.profile_visibility === "PUBLIC" || !profile.profile_visibility)
      ) {
        const blocked =
          viewer &&
          (await this.db.one(
            "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
            [viewer.id, profile.user_id, profile.user_id, viewer.id],
          ));
        if (!blocked) allowed = true;
      }
    }
    if (!allowed) {
      const posts = await this.db.records(
        "posts",
        "deleted_at IS NULL AND JSON_CONTAINS(media_urls, JSON_QUOTE(?))",
        [url],
        "LIMIT 20",
      );
      for (const post of posts) {
        if (post.visibility === "PUBLIC") {
          const blocked =
            viewer &&
            (await this.db.one(
              "SELECT id FROM connections WHERE status='BLOCKED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
              [viewer.id, post.authorId, post.authorId, viewer.id],
            ));
          if (!blocked) {
            allowed = true;
            break;
          }
        }
        if (post.visibility === "CONNECTIONS" && viewer) {
          const connection = await this.db.one(
            "SELECT id FROM connections WHERE status='ACCEPTED' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1",
            [viewer.id, post.authorId, post.authorId, viewer.id],
          );
          if (connection) {
            allowed = true;
            break;
          }
        }
      }
    }
    if (!allowed) throw new NotFoundException();
    const stored = await this.db.one(
      "SELECT content FROM stored_file_contents WHERE storage_key=?",
      [key],
    );
    if (!stored) throw new NotFoundException();
    response.setHeader("Content-Type", file.mimeType);
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "private, max-age=60");
    return new StreamableFile(stored.content as Buffer);
  }
}
