import type { Database, Row } from "./database.js";
import { bearerToken, type Request } from "./access.js";
import { Identity } from "./identity.js";
import { cookies } from "./identity-controller.js";
import { globalLlmBudget, TtlCache } from "./ai-guardrails.js";
import { resolveEffectiveVerificationStatus } from "./user-tiers.js";

export const qaCache = new TtlCache<Row>(6 * 60 * 60 * 1000, 800);
export const aiGovCache = new TtlCache<Row>(15_000, 8);

export async function optionalActor(
  db: Database,
  request: Request,
): Promise<Row | null> {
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

export type AiGovernancePolicy = {
  allowCompanyAiTests: boolean;
  aiEmergencyFallback: boolean;
  maxDailyLlmCalls: number;
  maxHourlyLlmCalls: number;
  requireEmailVerifiedForLlm: boolean;
};

export async function getAiGovernancePolicy(
  db: Database,
): Promise<AiGovernancePolicy> {
  const cached = aiGovCache.get("policy");
  if (cached) return cached as AiGovernancePolicy;
  const row = await db
    .one(
      "SELECT setting_value AS val FROM platform_settings WHERE setting_key='ai_governance_policy' LIMIT 1",
    )
    .catch(() => null);
  let parsed: Row = {};
  try {
    parsed =
      typeof row?.val === "string" ? JSON.parse(row.val) : row?.val || {};
  } catch {
    parsed = {};
  }
  const policy: AiGovernancePolicy = {
    allowCompanyAiTests: false,
    aiEmergencyFallback: Boolean(parsed.aiEmergencyFallback),
    maxDailyLlmCalls: Number(parsed.maxDailyLlmCalls || 1500),
    maxHourlyLlmCalls: Number(parsed.maxHourlyLlmCalls || 180),
    requireEmailVerifiedForLlm: parsed.requireEmailVerifiedForLlm !== false,
  };
  aiGovCache.set("policy", policy);
  return policy;
}

export async function shouldUseOfflineEval(
  db: Database,
  user: Row,
): Promise<{ offline: boolean; reason: string | null }> {
  const gov = await getAiGovernancePolicy(db);
  if (gov.aiEmergencyFallback) {
    return { offline: true, reason: "EMERGENCY_FALLBACK_ACTIVE" };
  }
  if (gov.requireEmailVerifiedForLlm && user.role !== "ADMIN") {
    const ver = resolveEffectiveVerificationStatus(user);
    if (ver === "UNVERIFIED") {
      return { offline: true, reason: "UNVERIFIED_USER_LOCAL_RUBRIC" };
    }
  }
  const budget = globalLlmBudget.checkAndConsume(
    gov.maxHourlyLlmCalls,
    gov.maxDailyLlmCalls,
  );
  if (!budget.allowed) {
    return { offline: true, reason: "GLOBAL_LLM_BUDGET_CIRCUIT_OPEN" };
  }
  return { offline: false, reason: null };
}
