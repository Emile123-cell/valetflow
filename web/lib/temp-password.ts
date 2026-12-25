import "server-only";
import { randomBytes } from "node:crypto";
import { escapeHtml, sendEmail } from "@/lib/email";
import { passwordOk } from "@/lib/password";
import { siteUrl } from "@/lib/site-url";

export function newTempPassword(): string {
  for (;;) {
    const password = randomBytes(9).toString("base64url");
    if (passwordOk(password)) return password;
  }
}

// What a form shows after a login is created or reset. The password is
// included only when it could not be emailed.
export type LoginDetails = { email: string; emailed: boolean; tempPassword?: string };

// AUTH-05 and AUTH-07: emails the sign-in details, in English and Arabic.
export async function deliverTempPassword(
  person: { email: string; name: string | null; role: string },
  tempPassword: string,
  kind: "new" | "reset",
): Promise<LoginDetails> {
  const driver = person.role === "driver";
  const { url } = await siteUrl();
  const name = person.name ?? "";
  const en = {
    intro: kind === "new" ? "Your ValetFlow account is ready." : "Your ValetFlow password was reset.",
    where: driver ? "Sign in with the ValetFlow app on your phone." : `Sign in at ${url}/login`,
    next: "You'll choose your own password when you sign in.",
  };
  const ar = {
    intro: kind === "new" ? "حسابك في ValetFlow جاهز." : "تمت إعادة تعيين كلمة مرورك في ValetFlow.",
    where: driver ? "سجّل الدخول من تطبيق ValetFlow على هاتفك." : `سجّل الدخول من ${url}/login`,
    next: "ستختار كلمة مرورك الخاصة عند تسجيل الدخول.",
  };
  const emailed = await sendEmail({
    to: person.email,
    subject: kind === "new" ? "Your ValetFlow login" : "Your new ValetFlow password",
    text: [
      `Hello ${name},`, en.intro, `Email: ${person.email}`, `Temporary password: ${tempPassword}`, en.where, en.next,
      "", `مرحبًا ${name}،`, ar.intro, `البريد الإلكتروني: ${person.email}`, `كلمة المرور المؤقتة: ${tempPassword}`, ar.where, ar.next,
    ].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#0B1E4A;max-width:480px">
<p>Hello ${escapeHtml(name)},</p>
<p>${en.intro}</p>
<p>Email: <b>${escapeHtml(person.email)}</b><br>Temporary password: <b style="font-family:monospace">${tempPassword}</b></p>
<p>${escapeHtml(en.where)}<br>${en.next}</p>
<hr style="border:0;border-top:1px solid #E3E7EF">
<div dir="rtl" lang="ar"><p>مرحبًا ${escapeHtml(name)}،</p>
<p>${ar.intro}</p>
<p>البريد الإلكتروني: <b dir="ltr">${escapeHtml(person.email)}</b><br>كلمة المرور المؤقتة: <b dir="ltr" style="font-family:monospace">${tempPassword}</b></p>
<p>${escapeHtml(ar.where)}<br>${ar.next}</p></div></div>`,
  });
  return emailed ? { email: person.email, emailed } : { email: person.email, emailed, tempPassword };
}
