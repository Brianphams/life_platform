import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { Identity } from "./identity.js";
import { cookies } from "./identity-controller.js";

export type Request = Parameters<typeof cookies>[0];

export function bearerToken(request: Request): string {
  const auth = request.headers.authorization;
  if (typeof auth === "string" && /^Bearer\s+\S+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  return "";
}

export async function actor(db: Database, request: Request, mutation = false) {
  const secret = process.env.AUTH_SECRET || "";
  if (secret.length < 32)
    throw new ServiceUnavailableException(
      "Dịch vụ tài khoản chưa được cấu hình.",
    );
  const identity = new Identity(db, secret);
  const bearer = bearerToken(request);
  if (bearer) {
    return identity.current(bearer);
  }
  if (mutation) {
    if (
      request.headers.origin !==
      new URL(process.env.APP_URL || "http://localhost:3000").origin
    )
      throw new ForbiddenException();
    identity.checkCsrf(
      cookies(request).csrf_token || "",
      String(request.headers["x-csrf-token"] || ""),
    );
  }
  return identity.current(cookies(request).access_token || "");
}

export function role(user: Row, allowed: string[]) {
  if (!allowed.includes(user.role))
    throw new ForbiddenException("Không có quyền thực hiện thao tác này.");
}

export async function companyAccess(
  db: Database,
  user: Row,
  companyId: string,
  manager = false,
): Promise<Row | null> {
  if (user.role === "ADMIN") {
    return { companyId, userId: user.id, role: "OWNER" };
  }
  const member = await db.record("company_members", {
    companyId,
    userId: user.id,
  });
  if (
    !member ||
    (manager && !["OWNER", "ADMIN", "HR_MANAGER"].includes(member.role))
  ) {
    throw new ForbiddenException("Không có quyền quản lý công ty này.");
  }
  return member;
}

export async function companyRole(
  db: Database,
  user: Row,
  companyId: string,
  allowedRoles: string[],
): Promise<Row> {
  if (user.role === "ADMIN") {
    return { companyId, userId: user.id, role: "OWNER" };
  }
  const member = await db.record("company_members", {
    companyId,
    userId: user.id,
  });
  if (!member || !allowedRoles.includes(member.role)) {
    throw new ForbiddenException(
      "Vai trò của bạn trong công ty không có quyền thực hiện thao tác này.",
    );
  }
  return member;
}

export async function found(
  db: Database,
  table: string,
  key: Row,
  lock = false,
) {
  const value = await db.record(table, key, lock);
  if (!value) throw new NotFoundException();
  return value;
}
