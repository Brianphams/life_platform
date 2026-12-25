import { randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import { actor, type Request } from "./access.js";
import type { Database } from "./database.js";
import {
  hasAnyAdminPermission,
  requireAdminPermission,
  type AdminPermissionCode,
} from "./rbac.js";

export function validAdminId(id: string): string {
  if (!/^[a-z0-9-]{36}$/i.test(id)) {
    throw new BadRequestException("Mã không hợp lệ.");
  }
  return id;
}

export async function requireAdminActor(
  db: Database,
  request: Request,
  mutation = false,
  required?: AdminPermissionCode | AdminPermissionCode[],
) {
  const user = await actor(db, request, mutation);
  if (required) {
    requireAdminPermission(user, required);
  } else if (!hasAnyAdminPermission(user)) {
    requireAdminPermission(user, "OVERVIEW_VIEW");
  }
  return user;
}

export async function recordAdminAudit(
  db: Database,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
): Promise<void> {
  await db.run(
    "INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)",
    [randomUUID(), actorId, action, targetType, targetId],
  );
}
