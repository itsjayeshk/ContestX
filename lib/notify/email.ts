import { createHash } from "node:crypto";
import type { Sender } from "./types";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/** Email sender backed by Resend's REST API. */
export function resendSender(apiKey: string | undefined, from: string | undefined): Sender {
  return async ({ email, message, idempotencyKey }) => {
    if (!apiKey || !from) return { ok: false, transient: false, error: "Email is not configured on this server (RESEND_API_KEY / EMAIL_FROM)" };
    try {
      const res = await fetch(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          // Resend drops a repeated request with the same key, so a retried reminder can't send twice.
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from, to: [email], subject: message.subject, html: message.html, text: message.text }),
        signal: AbortSignal.timeout(15_000),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
      if (res.ok) return { ok: true, providerMessageId: data.id };
      if (res.status === 403 && /testing emails|only send testing/i.test(data.message ?? "")) {
        return { ok: false, transient: false, error: "Resend is in test mode. The administrator must configure a verified sender before sending to other addresses." };
      }
      const transient = res.status === 429 || res.status >= 500;
      return { ok: false, transient, error: `Resend ${res.status}: ${data.message ?? data.name ?? "request failed"}` };
    } catch (err) {
      return { ok: false, transient: true, error: `Resend request failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  };
}

// Brevo requires a UUID. Derive a stable UUIDv8 for retries of the same reminder.
function requestUuid(key: string): string {
  const bytes = createHash("sha256").update(key).digest();
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  return bytes.toString("hex", 0, 16).replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
}

/** One explicit provider for both paths. Never fail over after an uncertain send. */
export function emailSender(e: NodeJS.ProcessEnv): Sender {
  if (e.EMAIL_PROVIDER !== "brevo") return resendSender(e.RESEND_API_KEY?.trim(), e.EMAIL_FROM?.trim());
  const key = e.BREVO_API_KEY?.trim();
  const from = e.BREVO_SENDER_EMAIL?.trim();
  return async ({ email, message, idempotencyKey }) => {
    if (!key || !from) return { ok: false, transient: false, error: "Brevo sender is not configured." };
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { "api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          sender: { email: from, name: "ContestX" }, messageVersions: [{ to: [{ email }] }],
          subject: message.subject, htmlContent: message.html, textContent: message.text,
          headers: { idempotencyKey: requestUuid(idempotencyKey) },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && (data?.messageIds?.[0] || data?.messageId)) return { ok: true, providerMessageId: data.messageIds?.[0] ?? data.messageId };
      if (response.status === 400 && data?.code === "duplicate_parameter" && /idempotency/i.test(data.message ?? "")) {
        return { ok: true };
      }
      return { ok: false, transient: response.status === 429 || response.status >= 500,
        error: "Brevo HTTP " + response.status + ". Check the transactional email logs and verified sender." };
    } catch {
      return { ok: false, transient: true, error: "Brevo request failed. Check provider connectivity." };
    }
  };
}
