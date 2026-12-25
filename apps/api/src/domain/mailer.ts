import { randomUUID } from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import { Database, type Row } from "./database.js";
import { decryptSecret, encryptSecret, sanitizeLogMessage } from "./security.js";

export type MailTransportMode = "auto" | "smtp" | "resend" | "disabled";

export type StoredMailSettings = {
  provider: MailTransportMode;
  fromName: string;
  fromEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassEncrypted?: string;
  resendApiKeyEncrypted?: string;
  updatedAt?: string;
};

export type ResolvedMailConfig = {
  provider: "smtp" | "resend" | "none";
  source: "env" | "db" | "none";
  fromName: string;
  fromEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  resendApiKey: string;
};

export type SendMailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: string;
  meta?: Record<string, unknown>;
};

export type SendMailResult = {
  delivered: boolean;
  provider: "smtp" | "resend" | "none";
  messageId?: string;
  error?: string;
  notConfigured?: boolean;
};

const MAIL_SETTING_KEY = "mail_service_config";

function maskEmailSecret(val: string): string {
  const clean = String(val || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function encodeMimeWord(text: string): string {
  if (/^[\x20-\x7E]*$/.test(text)) return text.replace(/[\r\n]+/g, " ");
  return `=?UTF-8?B?${Buffer.from(text.replace(/[\r\n]+/g, " "), "utf8").toString("base64")}?=`;
}

function wrapBase64(b64: string, width = 76): string {
  const out: string[] = [];
  for (let i = 0; i < b64.length; i += width) {
    out.push(b64.slice(i, i + width));
  }
  return out.join("\r\n");
}

function sanitizeHeaderAddr(addr: string): string {
  return String(addr || "").replace(/[\r\n<>"]/g, "").trim();
}

export async function loadMailSettingsFromDb(
  db: Database,
): Promise<Partial<StoredMailSettings>> {
  try {
    const row = await db.one(
      "SELECT setting_value AS val FROM platform_settings WHERE setting_key=? LIMIT 1",
      [MAIL_SETTING_KEY],
    );
    if (!row?.val) return {};
    const parsed =
      typeof row.val === "string" ? JSON.parse(row.val) : (row.val as Row);
    return parsed && typeof parsed === "object"
      ? (parsed as Partial<StoredMailSettings>)
      : {};
  } catch {
    return {};
  }
}

export async function resolveMailConfig(
  db: Database,
): Promise<ResolvedMailConfig> {
  const dbCfg = await loadMailSettingsFromDb(db);

  const envResend = (process.env.RESEND_API_KEY || "").trim();
  const dbResend = decryptSecret(dbCfg.resendApiKeyEncrypted || "");
  const resendApiKey = envResend || dbResend;

  const envHost = (process.env.SMTP_HOST || "").trim();
  const envUser = (process.env.SMTP_USER || "").trim();
  const envPass = (process.env.SMTP_PASS || process.env.SMTP_PASSWORD || "").trim();
  const envPort = Number(process.env.SMTP_PORT || 0);
  const envSecure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1"
      : envPort === 465;

  const dbHost = String(dbCfg.smtpHost || "").trim();
  const dbUser = String(dbCfg.smtpUser || "").trim();
  const dbPass = decryptSecret(dbCfg.smtpPassEncrypted || "");
  const dbPort = Number(dbCfg.smtpPort || 465);
  const dbSecure =
    dbCfg.smtpSecure !== undefined ? Boolean(dbCfg.smtpSecure) : dbPort === 465;

  const smtpHost = envHost || dbHost;
  const smtpPort = envHost ? (envPort || (envSecure ? 465 : 587)) : (dbPort || 465);
  const smtpSecure = envHost ? envSecure : dbSecure;
  const smtpUser = envHost ? envUser : dbUser;
  const smtpPass = envHost ? envPass : dbPass;

  const fromName =
    (process.env.MAIL_FROM_NAME || "").trim() ||
    String(dbCfg.fromName || "").trim() ||
    "HMB Life";
  const fromEmail =
    (process.env.MAIL_FROM || process.env.SMTP_FROM || "").trim() ||
    String(dbCfg.fromEmail || "").trim() ||
    smtpUser ||
    "no-reply@life.hmbagency.com";

  const preferred = (
    (process.env.MAIL_PROVIDER || dbCfg.provider || "auto") as string
  ).toLowerCase();

  const hasSmtp = Boolean(smtpHost && smtpUser && smtpPass);
  const hasResend = Boolean(resendApiKey);

  let provider: "smtp" | "resend" | "none" = "none";
  if (preferred === "disabled") {
    provider = "none";
  } else if (preferred === "resend" && hasResend) {
    provider = "resend";
  } else if (preferred === "smtp" && hasSmtp) {
    provider = "smtp";
  } else if (hasSmtp) {
    provider = "smtp";
  } else if (hasResend) {
    provider = "resend";
  }

  const source: "env" | "db" | "none" =
    provider === "smtp"
      ? envHost
        ? "env"
        : "db"
      : provider === "resend"
        ? envResend
          ? "env"
          : "db"
        : "none";

  return {
    provider,
    source,
    fromName,
    fromEmail,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    resendApiKey,
  };
}

export async function getPublicMailConfig(db: Database) {
  const dbCfg = await loadMailSettingsFromDb(db);
  const resolved = await resolveMailConfig(db);
  return {
    configured: resolved.provider !== "none",
    activeProvider: resolved.provider,
    source: resolved.source,
    provider: dbCfg.provider || (process.env.MAIL_PROVIDER as MailTransportMode) || "auto",
    fromName: resolved.fromName,
    fromEmail: resolved.fromEmail,
    smtpHost: resolved.smtpHost,
    smtpPort: resolved.smtpPort,
    smtpSecure: resolved.smtpSecure,
    smtpUser: resolved.smtpUser,
    hasSmtpPass: Boolean(resolved.smtpPass),
    smtpPassMasked: resolved.smtpPass ? maskEmailSecret(resolved.smtpPass) : "",
    hasResendKey: Boolean(resolved.resendApiKey),
    resendKeyMasked: resolved.resendApiKey ? maskEmailSecret(resolved.resendApiKey) : "",
    updatedAt: dbCfg.updatedAt || null,
  };
}

export async function saveMailSettingsToDb(
  db: Database,
  input: {
    provider?: MailTransportMode;
    fromName?: string;
    fromEmail?: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpSecure?: boolean;
    smtpUser?: string;
    smtpPass?: string;
    clearSmtpPass?: boolean;
    resendApiKey?: string;
    clearResendKey?: boolean;
  },
  actorId: string,
) {
  const existing = await loadMailSettingsFromDb(db);
  const nextProvider: MailTransportMode =
    input.provider && ["auto", "smtp", "resend", "disabled"].includes(input.provider)
      ? input.provider
      : (existing.provider || "auto");
  const nextPort = Number.isFinite(Number(input.smtpPort))
    ? Math.max(1, Math.min(65535, Math.round(Number(input.smtpPort))))
    : Number(existing.smtpPort || 465);

  const next: StoredMailSettings = {
    provider: nextProvider,
    fromName: String(input.fromName ?? existing.fromName ?? "HMB Life").trim().slice(0, 80) || "HMB Life",
    fromEmail: sanitizeHeaderAddr(String(input.fromEmail ?? existing.fromEmail ?? "")).slice(0, 160),
    smtpHost: String(input.smtpHost ?? existing.smtpHost ?? "").trim().slice(0, 180),
    smtpPort: nextPort,
    smtpSecure:
      input.smtpSecure !== undefined
        ? Boolean(input.smtpSecure)
        : existing.smtpSecure !== undefined
          ? Boolean(existing.smtpSecure)
          : nextPort === 465,
    smtpUser: String(input.smtpUser ?? existing.smtpUser ?? "").trim().slice(0, 180),
    smtpPassEncrypted: input.clearSmtpPass
      ? ""
      : input.smtpPass && input.smtpPass.trim()
        ? encryptSecret(input.smtpPass.trim())
        : existing.smtpPassEncrypted || "",
    resendApiKeyEncrypted: input.clearResendKey
      ? ""
      : input.resendApiKey && input.resendApiKey.trim()
        ? encryptSecret(input.resendApiKey.trim())
        : existing.resendApiKeyEncrypted || "",
    updatedAt: new Date().toISOString(),
  };

  await db.run(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
    [MAIL_SETTING_KEY, JSON.stringify(next), actorId],
  );
  return getPublicMailConfig(db);
}

/**
 * Zero-dependency RFC 5321 SMTP client supporting Implicit TLS (465),
 * STARTTLS (587/25), AUTH PLAIN, AUTH LOGIN, and UTF-8 multipart HTML/text emails.
 */
export async function sendViaSmtp(
  cfg: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    fromName: string;
    fromEmail: string;
    ehloDomain?: string;
    timeoutMs?: number;
    rejectUnauthorized?: boolean;
  },
  msg: { to: string; subject: string; html: string; text: string },
): Promise<{ messageId: string }> {
  const timeoutMs = cfg.timeoutMs ?? 15_000;
  const fromAddr = sanitizeHeaderAddr(cfg.fromEmail || cfg.user);
  const toAddr = sanitizeHeaderAddr(msg.to);
  if (!fromAddr || !toAddr || !toAddr.includes("@")) {
    throw new Error("Địa chỉ email gửi hoặc nhận không hợp lệ.");
  }

  const ehloHost =
    cfg.ehloDomain ||
    (fromAddr.includes("@") ? fromAddr.split("@")[1] : "life.hmbagency.com");
  const messageId = `<${randomUUID()}@${ehloHost}>`;
  const boundary = `hmblife_${randomUUID().replace(/-/g, "")}`;

  const rawHeaders = [
    `From: ${encodeMimeWord(cfg.fromName || "HMB Life")} <${fromAddr}>`,
    `To: <${toAddr}>`,
    `Subject: ${encodeMimeWord(msg.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    `Content-Type: text/plain; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    "",
    wrapBase64(Buffer.from(msg.text || "", "utf8").toString("base64")),
    "",
    `--${boundary}`,
    `Content-Type: text/html; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    "",
    wrapBase64(Buffer.from(msg.html || "", "utf8").toString("base64")),
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");

  // Dot-stuffing per RFC 5321 section 4.5.2
  const stuffedBody = rawHeaders.replace(/(^|\r\n)\./g, "$1..");

  let socket: net.Socket | tls.TLSSocket = cfg.secure
    ? tls.connect({
        host: cfg.host,
        port: cfg.port,
        servername: cfg.host,
        rejectUnauthorized: cfg.rejectUnauthorized ?? true,
      })
    : net.createConnection({ host: cfg.host, port: cfg.port });

  socket.setTimeout(timeoutMs);

  let buffer = "";
  let pendingResolve: ((res: { code: number; lines: string[] }) => void) | null = null;
  let pendingReject: ((err: Error) => void) | null = null;
  let collectedLines: string[] = [];

  const attachListeners = (sock: net.Socket | tls.TLSSocket) => {
    sock.removeAllListeners("data");
    sock.removeAllListeners("error");
    sock.removeAllListeners("timeout");
    sock.removeAllListeners("close");

    sock.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      while (true) {
        const nlIdx = buffer.indexOf("\r\n");
        if (nlIdx < 0) break;
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 2);
        collectedLines.push(line);
        // Final line of SMTP reply has space after 3-digit code (e.g. "250 OK")
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
          const code = Number(line.slice(0, 3));
          const lines = collectedLines;
          collectedLines = [];
          const res = pendingResolve;
          pendingResolve = null;
          pendingReject = null;
          res?.({ code, lines });
        }
      }
    });

    sock.on("error", (err) => {
      const rej = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      rej?.(err);
    });

    sock.on("timeout", () => {
      const err = new Error("SMTP connection timed out");
      sock.destroy(err);
      const rej = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      rej?.(err);
    });

    sock.on("close", () => {
      if (pendingReject) {
        const rej = pendingReject;
        pendingResolve = null;
        pendingReject = null;
        rej(new Error("SMTP connection closed unexpectedly"));
      }
    });
  };

  attachListeners(socket);

  const readReply = () =>
    new Promise<{ code: number; lines: string[] }>((resolve, reject) => {
      pendingResolve = resolve;
      pendingReject = reject;
    });

  const sendCommand = async (cmd: string, expectedCodes: number[]) => {
    const replyPromise = readReply();
    socket.write(`${cmd}\r\n`);
    const reply = await replyPromise;
    if (!expectedCodes.includes(reply.code)) {
      throw new Error(`SMTP ${reply.code}: ${reply.lines.join(" | ").slice(0, 180)}`);
    }
    return reply;
  };

  try {
    const greeting = await readReply();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed (${greeting.code})`);
    }

    let ehlo = await sendCommand(`EHLO ${ehloHost}`, [250]);
    const capabilities = ehlo.lines.join("\n").toUpperCase();

    if (!cfg.secure && capabilities.includes("STARTTLS")) {
      await sendCommand("STARTTLS", [220]);
      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const upgraded = tls.connect(
          {
            socket,
            servername: cfg.host,
            rejectUnauthorized: cfg.rejectUnauthorized ?? true,
          },
          () => resolve(upgraded),
        );
        upgraded.once("error", reject);
      });
      socket.setTimeout(timeoutMs);
      buffer = "";
      collectedLines = [];
      attachListeners(socket);
      ehlo = await sendCommand(`EHLO ${ehloHost}`, [250]);
    }

    const postCaps = ehlo.lines.join("\n").toUpperCase();
    if (cfg.user && cfg.pass) {
      if (postCaps.includes("AUTH") && postCaps.includes("PLAIN")) {
        const plainToken = Buffer.from(`\u0000${cfg.user}\u0000${cfg.pass}`, "utf8").toString(
          "base64",
        );
        await sendCommand(`AUTH PLAIN ${plainToken}`, [235]);
      } else {
        await sendCommand("AUTH LOGIN", [334]);
        await sendCommand(Buffer.from(cfg.user, "utf8").toString("base64"), [334]);
        await sendCommand(Buffer.from(cfg.pass, "utf8").toString("base64"), [235]);
      }
    }

    await sendCommand(`MAIL FROM:<${fromAddr}>`, [250]);
    await sendCommand(`RCPT TO:<${toAddr}>`, [250, 251]);
    await sendCommand("DATA", [354]);
    const dataReplyPromise = readReply();
    socket.write(`${stuffedBody}\r\n.\r\n`);
    const dataReply = await dataReplyPromise;
    if (dataReply.code !== 250) {
      throw new Error(`SMTP DATA rejected (${dataReply.code})`);
    }
    await sendCommand("QUIT", [221, 250]).catch(() => {});
    return { messageId };
  } finally {
    try {
      socket.end();
      socket.destroy();
    } catch {
      // ignore cleanup errors
    }
  }
}

async function sendViaResend(
  cfg: ResolvedMailConfig,
  msg: { to: string; subject: string; html: string; text: string },
): Promise<{ messageId: string }> {
  const from = `${cfg.fromName || "HMB Life"} <${sanitizeHeaderAddr(cfg.fromEmail)}>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [sanitizeHeaderAddr(msg.to)],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) {
    throw new Error(body.message || `Resend HTTP ${res.status}`);
  }
  return { messageId: body.id || randomUUID() };
}

export function renderHmbLifeEmailHtml(opts: {
  eyebrow: string;
  heading: string;
  intro: string;
  otpCode?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  expiryMinutes?: number;
  footnote?: string;
}): { html: string; text: string } {
  const safeEyebrow = escapeHtml(opts.eyebrow);
  const safeHeading = escapeHtml(opts.heading);
  const safeIntro = escapeHtml(opts.intro);
  const safeFootnote = escapeHtml(
    opts.footnote ||
      "Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email và không chia sẻ mã xác thực cho bất kỳ ai.",
  );

  const otpBlock = opts.otpCode
    ? `<div style="margin:24px 0;padding:20px 24px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:14px;text-align:center;">
         <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0F764A;margin-bottom:8px;">MÃ XÁC THỰC 6 SỐ (OTP)</div>
         <div style="font-family:'JetBrains Mono',Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:0.28em;color:#0F172A;">${escapeHtml(opts.otpCode)}</div>
         ${opts.expiryMinutes ? `<div style="font-size:12px;color:#475569;margin-top:8px;">Hiệu lực trong ${opts.expiryMinutes} phút · Tối đa 5 lần nhập sai</div>` : ""}
       </div>`
    : "";

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0;text-align:center;">
           <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 28px;background:#0F764A;color:#FFFFFF;text-decoration:none;border-radius:999px;font-weight:600;font-size:14px;">${escapeHtml(opts.ctaLabel)}</a>
         </div>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#F8FAFC;font-family:'Plus Jakarta Sans','Segoe UI',Arial,sans-serif;color:#0F172A;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:18px;overflow:hidden;">
    <div style="padding:20px 28px;background:#0F172A;color:#F8FAFC;display:flex;align-items:center;justify-content:space-between;">
      <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#FFFFFF;">HMB Life</span>
      <span style="font-size:12px;font-weight:600;color:#87C695;">${safeEyebrow}</span>
    </div>
    <div style="padding:28px;">
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0F172A;">${safeHeading}</h1>
      <p style="margin:0;font-size:14px;line-height:1.65;color:#475569;">${safeIntro}</p>
      ${otpBlock}
      ${ctaBlock}
      <hr style="border:0;border-top:1px solid #E2E8F0;margin:24px 0;">
      <p style="margin:0;font-size:12px;line-height:1.6;color:#64748B;">${safeFootnote}</p>
    </div>
    <div style="padding:14px 28px;background:#F1F5F9;font-size:12px;color:#64748B;text-align:center;">
      © ${new Date().getFullYear()} HMB Life · Nền tảng Kết nối Nghề nghiệp &amp; Luyện Phỏng vấn AI
    </div>
  </div>
</body>
</html>`;

  const textParts = [
    `[HMB Life] ${opts.heading}`,
    "",
    opts.intro,
    opts.otpCode ? `\nMã xác thực OTP 6 số: ${opts.otpCode}` : "",
    opts.expiryMinutes ? `Mã có hiệu lực trong ${opts.expiryMinutes} phút.` : "",
    opts.ctaUrl ? `\nLiên kết: ${opts.ctaUrl}` : "",
    "",
    opts.footnote || "Nếu bạn không yêu cầu thao tác này, vui lòng bỏ qua email.",
  ].filter(Boolean);

  return { html, text: textParts.join("\n") };
}

export async function sendRealEmail(
  db: Database,
  input: SendMailInput,
): Promise<SendMailResult> {
  const cfg = await resolveMailConfig(db);
  const outboxId = randomUUID();
  const safePayload = {
    subject: input.subject.slice(0, 180),
    provider: cfg.provider,
    ...(input.meta || {}),
  };

  if (cfg.provider === "none") {
    await db
      .run(
        `INSERT INTO mail_outbox (id, recipient, template, payload, status, attempts, available_at, created_at)
         VALUES (?, ?, ?, ?, 'FAILED', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          outboxId,
          input.to,
          input.template.slice(0, 32),
          JSON.stringify({ ...safePayload, error: "MAIL_NOT_CONFIGURED" }),
        ],
      )
      .catch(() => {});
    return {
      delivered: false,
      provider: "none",
      notConfigured: true,
      error:
        "Hệ thống chưa cấu hình máy chủ gửi Email (SMTP hoặc Resend API). Quản trị viên vui lòng thiết lập tại /admin → Dữ liệu & API AI → Dịch vụ Email & OAuth.",
    };
  }

  try {
    const res =
      cfg.provider === "resend"
        ? await sendViaResend(cfg, input)
        : await sendViaSmtp(
            {
              host: cfg.smtpHost,
              port: cfg.smtpPort,
              secure: cfg.smtpSecure,
              user: cfg.smtpUser,
              pass: cfg.smtpPass,
              fromName: cfg.fromName,
              fromEmail: cfg.fromEmail,
            },
            input,
          );

    await db
      .run(
        `INSERT INTO mail_outbox (id, recipient, template, payload, status, attempts, available_at, created_at)
         VALUES (?, ?, ?, ?, 'SENT', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          outboxId,
          input.to,
          input.template.slice(0, 32),
          JSON.stringify({ ...safePayload, messageId: res.messageId }),
        ],
      )
      .catch(() => {});

    return {
      delivered: true,
      provider: cfg.provider,
      messageId: res.messageId,
    };
  } catch (err) {
    const safeErr = sanitizeLogMessage(
      err instanceof Error ? err.message : "Email delivery failed",
    );
    console.error(`[MAIL_ERROR] provider=${cfg.provider} template=${input.template} :: ${safeErr}`);
    await db
      .run(
        `INSERT INTO mail_outbox (id, recipient, template, payload, status, attempts, available_at, created_at)
         VALUES (?, ?, ?, ?, 'FAILED', 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          outboxId,
          input.to,
          input.template.slice(0, 32),
          JSON.stringify({ ...safePayload, error: safeErr }),
        ],
      )
      .catch(() => {});
    return {
      delivered: false,
      provider: cfg.provider,
      error: `Không thể gửi email xác thực (${cfg.provider.toUpperCase()}): ${safeErr}`,
    };
  }
}
