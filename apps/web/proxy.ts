import { NextResponse, type NextRequest } from "next/server";

const authPage =
  /^\/auth\/(sign-in|sign-up|forgot-password|reset-password|verify-email)\/?$/;
const authApi =
  /^\/api\/v1\/(?:auth\/(?!handle$|devices$)|companies\/[a-f0-9-]{36}\/intelligence$|assets\/library$|site\/ping$|metrics\/visit$|system\/error-reports$)/i;
const publicFile =
  /^\/(?:_next|images|mascot|favicon\.ico|icon(?:\.svg)?|apple-icon|opengraph-image|twitter-image|manifest\.webmanifest|robots\.txt|sitemap\.xml|pdf\.worker\.min\.mjs)(?:\/|$)/;
const blockedPath =
  /^\/(?:\.env|\.git|runtime-storage|server\.mjs|package(?:-lock)?\.json|database|scripts)(?:\/|$|\.)/i;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  let decodedPath = pathname;
  try {
    decodedPath = decodeURIComponent(pathname).replace(/\\/g, "/");
  } catch {
    return new NextResponse("Bad Request", { status: 400 });
  }
  if (
    decodedPath.includes("\0") ||
    blockedPath.test(pathname) ||
    blockedPath.test(decodedPath)
  ) {
    return new NextResponse("Not Found", { status: 404 });
  }
  if (
    authPage.test(pathname) ||
    authApi.test(pathname) ||
    publicFile.test(pathname)
  )
    return NextResponse.next();
  const isApi = pathname.startsWith("/api/");
  const rawToken = request.cookies.get("access_token")?.value;
  const token =
    rawToken && /^[a-f0-9-]{36}\.[a-f0-9]{64}$/i.test(rawToken)
      ? rawToken
      : undefined;
  const authHeader = request.headers.get("authorization");
  const hasBearer = Boolean(authHeader && /^Bearer\s+\S+/i.test(authHeader));
  if (!token && !(isApi && hasBearer))
    return unauthorized(request, isApi, pathname + search);
  try {
    const origin = new URL(
      process.env.PUBLIC_API_ORIGIN || "http://127.0.0.1:3001",
    );
    const headers: Record<string, string> = {};
    if (token) headers.cookie = `access_token=${token}`;
    else if (authHeader) headers.authorization = authHeader;

    const response = await fetch(new URL("/api/v1/auth/me", origin), {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401)
      return unauthorized(request, isApi, pathname + search);
    if (!response.ok) return unavailable(isApi);
    if (pathname.startsWith("/admin")) {
      const user = await response.json();
      if (user.role !== "ADMIN" && !user.hasAdminAccess)
        return new NextResponse("Không có quyền truy cập.", { status: 403 });
    }
    return NextResponse.next();
  } catch {
    return unavailable(isApi);
  }
}

function unauthorized(request: NextRequest, isApi: boolean, next: string) {
  if (isApi)
    return NextResponse.json(
      { message: "Vui lòng đăng nhập." },
      { status: 401 },
    );
  const url = new URL("/auth/sign-in", request.url);
  url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

function unavailable(isApi: boolean) {
  return isApi
    ? NextResponse.json(
        { message: "Dịch vụ tài khoản đang tạm gián đoạn." },
        { status: 503 },
      )
    : new NextResponse(
        "Dịch vụ tài khoản đang tạm gián đoạn. Vui lòng thử lại sau.",
        {
          status: 503,
          headers: { "content-type": "text/plain; charset=utf-8" },
        },
      );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
