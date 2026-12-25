import type { NextRequest } from "next/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex",
  "X-Content-Type-Options": "nosniff",
};
const failure = (status: number, message: string) =>
  new Response(message, { status, headers: privateHeaders });
const maximum = 12 * 1024 * 1024;
function typescriptApi(parts: string[]) {
  if (parts[0] !== "api" || parts[1] !== "v1") return false;
  const path = parts.slice(2).join("/");
  return [
    /^auth\/(csrf|register|login|me|refresh|logout|forgot-password|request-verification|verify-email|reset-password|change-password|handle-check|handle|devices)$/,
    /^admin\/(overview|rbac\/catalog|system\/(?:health|brand|vietqr)|assets(?:\/[a-f0-9-]{36})?|users(?:\/[a-f0-9-]{36}(?:\/(?:permissions|profile-meta))?)?|star-tiers\/(?:analytics|config|sync)|posts(?:\/[a-f0-9-]{36})?|jobs(?:\/[a-f0-9-]{36})?|companies(?:\/(?:policy|[a-f0-9-]{36}))?|monetization|billing\/(?:overview|grant|plans\/[a-z0-9_-]{2,40}|orders\/[a-f0-9-]{36})|campaigns\/[a-f0-9-]{36}|pipeline(?:\/crawl-company)?|interview-reports(?:\/[a-f0-9-]{36})?|ai-telemetry|ai-config(?:\/test)?|ai-cache(?:\/purge)?|safety-config|safety-test|safety-events|audit)$/i,
    /^assets\/library$/i,
    /^(?:site\/ping|metrics\/visit|system\/error-reports)$/i,
    /^admin\/debug-board(?:\/(?:bulk-action|[a-f0-9-]{36}))?$/i,
    /^users\/me\/(profile|appearance|cv|generated-cv|saved-jobs(?:\/ids)?|experiences|educations|certifications|projects|goals|onboarding-checklist|insights|dashboard)(?:\/[a-f0-9-]{36}(?:\/(?:primary|export|parsed|autofill))?)?$/i,
    /^privacy\/settings$/,
    /^companies(?:\/[a-f0-9-]{36}(?:\/(?:members|analytics|intelligence|ask|brief|interview-reports))?)?$/i,
    /^ai\/feedback$/i,
    /^interview\/(catalog|questions|context|quick-evaluate|quick-micro-lesson|voice\/(?:config|transcribe|speak)|sessions(?:\/[a-f0-9-]{36}(?:\/turns\/[a-f0-9-]{36}\/(?:answer|micro-lesson|complete-micro-lesson))?)?)$/i,
    /^recruiter\/jobs$/,
    /^jobs(?:\/[a-f0-9-]{36}(?:\/save)?)?$/i,
    /^applications(?:\/me|\/job\/[a-f0-9-]{36}|\/[a-f0-9-]{36}(?:\/(?:reapply|status|offer(?:\/respond)?|schedule-interview|rescreen))?)?$/i,
    /^job-alerts(?:\/[a-f0-9-]{36})?$/i,
    /^notifications(?:\/read-all|\/[a-f0-9-]{36}\/read)?$/i,
    /^social\/connections(?:\/suggestions(?:\/[a-f0-9-]{36}\/dismiss)?|\/[a-f0-9-]{36}(?:\/status)?)?$/i,
    /^social\/audience-lists(?:\/[a-f0-9-]{36})?$/i,
    /^feed$/,
    /^explore$/i,
    /^workspace\/(?:org-rbac\/catalog|my-invitations|invitations\/[a-f0-9-]{36}\/respond|companies\/[a-f0-9-]{36}\/(?:overview|invitations(?:\/[a-f0-9-]{36})?|members\/[a-f0-9-]{36}|wallet\/topup|campaigns|courses|internal-docs(?:\/[a-f0-9-]{36})?|onboardings|interview-kit)|applications\/[a-f0-9-]{36}\/(?:assign|scorecards)|campaigns\/[a-f0-9-]{36}\/(?:status|click)|onboardings\/[a-f0-9-]{36})$/i,
    /^billing\/(?:plans|me|orders)$/i,
    /^onboarding\/[a-f0-9-]{36}\/(?:coach-meta|ask)$/i,
    /^career-edu\/(?:review-queue|assets\/[a-f0-9]{64}\/[a-z0-9._-]{1,120}|study-decks(?:\/extract-source|\/generate|\/[a-f0-9-]{36})?|courses(?:\/[a-f0-9-]{36}(?:\/(?:studio|complete|milestones|dig-deeper|highlight-ask(?:\/stream)?|highlights(?:\/[a-f0-9-]{36})?|weak-drill(?:\/submit)?))?)?)$/i,
    /^cv-studio\/enhance-bullet$/i,
    /^social\/posts(?:\/[a-f0-9-]{36}(?:\/(?:comments|reactions|engagement))?)?$/i,
    /^social\/comments\/[a-f0-9-]{36}\/reactions$/i,
    /^social\/users\/[a-f0-9-]{36}\/follows?$/i,
    /^moderation\/reports(?:\/[a-f0-9-]{36})?$/i,
    /^moderation\/recovery-requests(?:\/[a-f0-9-]{36})?$/i,
    /^recommendations\/people$/i,
    /^recommendations\/jobs$/i,
    /^external-jobs(?:\/saved\/ids|\/(?:crawl|sync)|\/[a-f0-9-]{36}(?:\/(?:summary|save|screen))?)?$/i,
    /^search$/i,
    /^social\/profile\/@?[a-z0-9._-]{1,80}$/i,
    /^messages(?:\/search|\/conversations(?:\/[a-f0-9-]{36}(?:\/(?:read|typing|state))?)?|\/unread-summary)?$/i,
    /^messages$/,
    /^presence\/heartbeat$/,
    /^tasks\/[a-f0-9-]{36}$/i,
    /^files\/[a-f0-9-]{36}\.(?:pdf|docx)$/i,
    /^files\/media(?:\/[a-f0-9-]{36}\.(?:jpg|png|webp))?$/i,
  ].some((pattern) => pattern.test(path));
}
async function body(request: NextRequest) {
  if (!request.body) return undefined;
  if (Number(request.headers.get("content-length")) > maximum)
    throw new RangeError("Payload too large");
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new RangeError("Payload too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
async function proxy(
  request: NextRequest,
  context: { params: Promise<{ legacy: string[] }> },
) {
  const { legacy: parts } = await context.params;
  if (
    parts.some(
      (part) =>
        part === "." ||
        part === ".." ||
        part.includes("/") ||
        part.includes("\\"),
    )
  )
    return failure(404, "Page not found");
  const publicApi =
    parts[0] === "api" && parts[1] === "public" && parts[2] === "v1";
  const typescriptApiRoute = typescriptApi(parts);
  const bridge =
    parts[0] === "legacy" &&
    ["jobs", "company"].includes(parts[1]) &&
    parts.length === 3;
  if (bridge) {
    if (!["GET", "HEAD"].includes(request.method))
      return failure(405, "Method not allowed");
    return new Response(null, {
      status: 308,
      headers: { ...privateHeaders, Location: `/${parts[1]}/${parts[2]}` },
    });
  }
  if (!publicApi && !typescriptApiRoute) return failure(404, "Page not found");
  if (publicApi && !["GET", "HEAD"].includes(request.method))
    return failure(405, "Method not allowed");
  try {
    const origin = new URL(
      process.env.PUBLIC_API_ORIGIN || "http://127.0.0.1:3001",
    );
    if (
      !["http:", "https:"].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash
    )
      throw new Error("Invalid backend origin");
    const path = parts.map(encodeURIComponent).join("/");
    const target = new URL("/" + path + new URL(request.url).search, origin);
    const headers = new Headers();
    const allowed = [
      "accept",
      "accept-language",
      "content-type",
      "range",
      "if-none-match",
      "if-modified-since",
      "x-forwarded-for",
      "x-real-ip",
      "cf-connecting-ip",
      ...(!publicApi
        ? [
            "cookie",
            "authorization",
            "x-csrf-token",
            "x-client-platform",
            "origin",
            "referer",
          ]
        : []),
    ];
    for (const name of allowed) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const isStreamingEndpoint = parts[parts.length - 1] === "stream";
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await body(request),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(isStreamingEndpoint ? 90000 : 45000),
    });
    const output = new Headers(privateHeaders);
    for (const name of [
      "content-type",
      "content-disposition",
      "etag",
      "last-modified",
      "content-range",
      "accept-ranges",
      "vary",
      "x-voice-cache",
      "x-voice-provider",
      "x-voice-model",
      "x-ai-cache",
    ]) {
      const value = upstream.headers.get(name);
      if (value) output.set(name, value);
    }
    if (parts[2] === "career-edu" && parts[3] === "assets") {
      const cc = upstream.headers.get("cache-control");
      if (cc) output.set("Cache-Control", cc);
    }
    if ((upstream.headers.get("content-type") || "").includes("text/event-stream")) {
      output.set("Cache-Control", "no-cache, no-transform");
      output.set("X-Accel-Buffering", "no");
    }
    for (const cookie of upstream.headers.getSetCookie())
      output.append("set-cookie", cookie);
    const location = upstream.headers.get("location");
    if (location) {
      const redirect = new URL(location, target);
      output.set(
        "location",
        redirect.origin === origin.origin
          ? redirect.pathname + redirect.search + redirect.hash
          : redirect.href,
      );
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: output,
    });
  } catch (error) {
    return error instanceof RangeError
      ? failure(413, "Payload too large")
      : failure(503, "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại.");
  }
}
export {
  proxy as GET,
  proxy as HEAD,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as OPTIONS,
};
