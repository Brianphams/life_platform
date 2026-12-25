export async function accountRequest(
  path: string,
  method = "GET",
  body?: unknown,
) {
  const headers: Record<string, string> = {};
  if (method !== "GET") {
    const response = await fetch("/api/v1/auth/csrf", { cache: "no-store" });
    if (!response.ok)
      throw new Error("Không thể xác nhận phiên. Vui lòng tải lại.");
    headers["X-CSRF-Token"] = (await response.json()).csrfToken;
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch("/api/v1/" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (response.status === 401) {
    const next = encodeURIComponent(
      window.location.pathname + window.location.search,
    );
    window.location.assign(`/auth/sign-in?next=${next}`);
    throw new Error("Vui lòng đăng nhập hoặc đăng ký để tiếp tục.");
  }
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.message === "string"
        ? data.message
        : "Không thể hoàn tất yêu cầu.",
    );
  return data;
}

export async function accountAudioRequest(path: string, body: unknown): Promise<
  | { kind: "audio"; blob: Blob; cacheHeader: string }
  | { kind: "fallback"; reason: string; message?: string }
> {
  const csrfRes = await fetch("/api/v1/auth/csrf", { cache: "no-store" });
  if (!csrfRes.ok) {
    return { kind: "fallback", reason: "CSRF_FAILED" };
  }
  const { csrfToken } = await csrfRes.json();
  const res = await fetch("/api/v1/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    return { kind: "fallback", reason: `HTTP_${res.status}` };
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.startsWith("audio/")) {
    return {
      kind: "audio",
      blob: await res.blob(),
      cacheHeader: res.headers.get("x-voice-cache") || "",
    };
  }
  const json = await res.json().catch(() => ({}));
  return {
    kind: "fallback",
    reason: String(json?.reason || "FALLBACK"),
    message: typeof json?.message === "string" ? json.message : undefined,
  };
}

export async function accountSsePost<
  TMeta = Record<string, unknown>,
  TDone = Record<string, unknown>,
>(
  path: string,
  body: unknown,
  handlers: {
    onMeta?: (meta: TMeta) => void;
    onDelta?: (text: string) => void;
    onDone?: (done: TDone) => void;
    onError?: (message: string) => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  const csrfRes = await fetch("/api/v1/auth/csrf", { cache: "no-store", signal });
  if (!csrfRes.ok) {
    throw new Error("Không thể xác nhận phiên. Vui lòng tải lại.");
  }
  const { csrfToken } = await csrfRes.json();
  const response = await fetch("/api/v1/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
      Accept: "text/event-stream",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  });

  if (response.status === 401) {
    const next = encodeURIComponent(
      window.location.pathname + window.location.search,
    );
    window.location.assign(`/auth/sign-in?next=${next}`);
    throw new Error("Vui lòng đăng nhập hoặc đăng ký để tiếp tục.");
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      typeof data?.message === "string"
        ? data.message
        : "Không thể kết nối luồng trả lời AI.",
    );
  }

  if (!response.body) {
    throw new Error("Trình duyệt không hỗ trợ đọc luồng phản hồi trực tiếp.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (!dataLines.length) return;
    const rawData = dataLines.join("\n");
    try {
      const parsed = JSON.parse(rawData);
      if (eventName === "meta") {
        handlers.onMeta?.(parsed as TMeta);
      } else if (eventName === "delta") {
        if (typeof parsed?.text === "string" && parsed.text.length > 0) {
          handlers.onDelta?.(parsed.text);
        }
      } else if (eventName === "done") {
        handlers.onDone?.(parsed as TDone);
      } else if (eventName === "error") {
        handlers.onError?.(
          typeof parsed?.message === "string"
            ? parsed.message
            : "Luồng phản hồi AI tạm gián đoạn.",
        );
      }
    } catch {
      // Ignore malformed SSE payload
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() || "";
      for (const frame of frames) {
        if (frame.trim()) dispatchFrame(frame);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) dispatchFrame(buffer);
  } finally {
    reader.releaseLock();
  }
}
