/**
 * One look for every My Gi email. No imports, so the script that writes the
 * Supabase templates (supabase/templates/build.mjs) can load it directly.
 * Email apps ignore stylesheets, so every style is inline.
 */
export const SITE = 'https://coach.my-gi.app';

const FONT =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailContent {
  /** All text here is HTML: escape anything a person typed. */
  heading: string;
  body: string;
  points?: { title: string; text: string }[];
  button: { label: string; href: string };
  note: string;
  footer: string;
  /**
   * For the emails Supabase fills in. When `onlyIf` is true (someone is typing
   * a code into an app) the numbers replace the button; otherwise they follow it.
   */
  code?: { value: string; onlyIf: string; note: string };
}

export function emailHtml(email: EmailContent): string {
  const points = (email.points ?? [])
    .map(
      (point) =>
        `<tr><td style="padding:0 28px 10px;${FONT}color:#20201E;font-size:16px;line-height:24px;"><strong>${point.title}</strong> ${point.text}</td></tr>`,
    )
    .join('\n');
  const link = `<tr><td style="padding:6px 28px 0;"><a href="${email.button.href}" style="display:block;background:#8A5C2E;border-radius:14px;padding:16px 20px;text-align:center;${FONT}color:#FFFFFF;font-size:17px;line-height:22px;font-weight:600;text-decoration:none;">${email.button.label}</a></td></tr>
<tr><td style="padding:16px 28px 28px;${FONT}color:#6F6C66;font-size:14px;line-height:21px;">${email.note}</td></tr>`;
  const code = email.code;
  const action = code
    ? `{{ if ${code.onlyIf} }}<tr><td align="center" style="padding:6px 28px 0;"><div style="background:#F5F3EE;border-radius:14px;padding:18px 12px;${FONT}color:#20201E;font-size:38px;line-height:46px;font-weight:700;letter-spacing:8px;">${code.value}</div></td></tr>
<tr><td style="padding:16px 28px 28px;${FONT}color:#6F6C66;font-size:14px;line-height:21px;">${code.note}</td></tr>{{ else }}${link}
<tr><td style="padding:0 28px 28px;${FONT}color:#6F6C66;font-size:14px;line-height:21px;">Asked for a code instead? It&rsquo;s <strong style="color:#20201E;font-size:18px;letter-spacing:2px;">${code.value}</strong></td></tr>{{ end }}`
    : link;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>My Gi</title></head>
<body style="margin:0;padding:0;background:#F5F3EE;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F5F3EE;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background:#FFFFFF;border-radius:20px;overflow:hidden;">
<tr><td align="center" bgcolor="#000000" style="background:#000000;padding:28px 24px 24px;"><img src="${SITE}/sign-logo.png" width="112" height="112" alt="My Gi" style="display:block;border:0;${FONT}color:#FFFFFF;font-size:24px;"></td></tr>
<tr><td style="padding:32px 28px 10px;${FONT}color:#20201E;font-size:26px;line-height:32px;font-weight:700;">${email.heading}</td></tr>
<tr><td style="padding:0 28px 20px;${FONT}color:#4A4842;font-size:17px;line-height:26px;">${email.body}</td></tr>
${points}
${action}
<tr><td style="padding:20px 28px 28px;border-top:1px solid #E9E5DC;${FONT}color:#6F6C66;font-size:14px;line-height:21px;">${email.footer}</td></tr>
</table>
<p style="${FONT}color:#6F6C66;font-size:13px;line-height:20px;margin:18px 0 0;">My Gi &middot; my-gi.app<br>See you on the mat.</p>
</td></tr></table>
</body>
</html>
`;
}
