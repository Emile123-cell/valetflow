import "server-only";
import nodemailer from "nodemailer";

// Emails sent by the website itself (temporary passwords). Codes for
// sign-up and "forgot password" are sent by Supabase, not from here.
//
// Settings, in web/.env.local or the host's environment:
//   SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS,
//   EMAIL_FROM, for example: ValetFlow <no-reply@valetflow.qa>
// Changing provider means changing these values only.
export async function sendEmail(mail: { to: string; subject: string; text: string; html: string }): Promise<boolean> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = process.env;
  if (!SMTP_HOST || !EMAIL_FROM) return false;
  const port = Number(SMTP_PORT || 587);
  try {
    const transport = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      // Passwords must not travel unencrypted. Only a test server on this machine may skip it.
      requireTLS: port !== 465 && !["localhost", "127.0.0.1"].includes(SMTP_HOST),
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    await transport.sendMail({ from: EMAIL_FROM, ...mail });
    return true;
  } catch (e) {
    console.error("Email not sent:", e instanceof Error ? e.message : e);
    return false;
  }
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
