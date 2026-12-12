// Every email Alibe sends, in one look: the Alibe logo, a clean white card and
// (for notices) one orange button. Simple HTML with inline styles and tables,
// so it renders the same in Gmail, Outlook and Apple Mail, with a plain-text
// version alongside. Kept light (one small logo, one link) so it reads as a
// personal message and stays out of Gmail's Promotions tab.

export type CodePurpose = "signin" | "change-email";

const ORANGE = "#FF6A00";
const INK = "#1B2B34";
const MUTED = "#6B7780";
const LINE = "#ECEFF1";
const PAGE = "#F5F6F7";

const site = () => (process.env.PUBLIC_URL ?? "https://alibe.online").replace(/\/$/, "");
// Served by the backend (src/index.ts: /brand), reached through /api.
const logoUrl = () => `${site()}/api/brand/email-logo.png`;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
// Plain text to HTML paragraphs (blank lines split paragraphs).
const paragraphs = (text: string) =>
  text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:23px;color:${INK};">${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

// The shared frame. `preheader` is the grey preview line inboxes show.
function layout(o: { title: string; preheader: string; body: string; footnote?: string }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>${escape(o.title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAGE};">${escape(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAGE};">
<tr><td align="center" style="padding:28px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
    <tr><td style="padding:0 4px 18px;">
      <a href="${site()}" style="text-decoration:none;color:${INK};">
        <img src="${logoUrl()}" width="36" height="36" alt="Alibe" style="display:inline-block;vertical-align:middle;border:0;border-radius:10px;">
        <span style="display:inline-block;vertical-align:middle;margin-left:10px;font-size:20px;font-weight:800;letter-spacing:-0.3px;color:${ORANGE};">Alibe</span>
      </a>
    </td></tr>
    <tr><td style="background:#ffffff;border-radius:18px;border:1px solid ${LINE};padding:28px 26px;">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:28px;font-weight:800;letter-spacing:-0.3px;color:${INK};">${escape(o.title)}</h1>
      ${o.body}
    </td></tr>
    <tr><td style="padding:18px 6px 0;font-size:12px;line-height:18px;color:${MUTED};">
      ${o.footnote ? `${escape(o.footnote)}<br><br>` : ""}Alibe, the Maldives marketplace. <a href="${site()}" style="color:${MUTED};">alibe.online</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

function button(label: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px;"><tr><td style="border-radius:999px;background:${ORANGE};">
<a href="${escape(href)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;">${escape(label)}</a>
</td></tr></table>`;
}

// ---- one-time codes ----------------------------------------------------------------

const CODE_COPY: Record<CodePurpose, { subject: (code: string) => string; title: string; lead: string }> = {
  signin: {
    subject: (code) => `${code} is your Alibe sign-in code`,
    title: "Your sign-in code",
    lead: "Enter this code in Alibe to sign in.",
  },
  "change-email": {
    subject: (code) => `${code} confirms your new Alibe email`,
    title: "Confirm your email",
    lead: "Enter this code in Alibe to add this email to your account.",
  },
};

export function codeEmail(code: string, purpose: CodePurpose) {
  const { subject, title, lead } = CODE_COPY[purpose];
  // The code sits alone in its own block with user-select:all, so one tap or
  // press-and-hold selects exactly the 6 digits.
  const body = `<p style="margin:0 0 18px;font-size:15px;line-height:23px;">${escape(lead)}</p>
<div style="margin:0 0 16px;padding:16px 0;border-radius:14px;background:#FFF3EA;border:1px solid #FFD9BF;text-align:center;font-size:34px;line-height:40px;font-weight:800;letter-spacing:8px;color:${INK};font-family:'SF Mono',Menlo,Consolas,monospace;-webkit-user-select:all;user-select:all;">${escape(code)}</div>
<p style="margin:0 0 14px;font-size:13px;line-height:19px;color:${MUTED};">Press and hold the code to copy it, then tap Paste code in Alibe. It works for 10 minutes.</p>
<p style="margin:0;font-size:14px;line-height:21px;">Never share it with anyone, not even someone who says they work for Alibe. We will never ask you for it.</p>`;
  const html = layout({ title, preheader: `${code} is your code. It works for 10 minutes.`, body, footnote: "Didn't ask for this? You can ignore this email. Nobody can sign in without the code." });
  const text = `${title}

Your Alibe code is ${code}

${lead} It works for 10 minutes.

Never share this code, not even with someone who says they work for Alibe. We will never ask you for it.

Didn't ask for this? You can ignore this email.

Alibe`;
  return { subject: subject(code), html, text };
}

// ---- notices (applications, reminders, staff invites...) ---------------------------

// A notice from plain text. A link on its own line (https://...) becomes the
// button; `action` names it.
export function noticeEmail(subject: string, text: string, action = "Open Alibe") {
  const lines = text.trim().split("\n");
  const linkLine = lines.map((l) => l.trim()).filter((l) => /^https?:\/\/\S+$/.test(l)).pop();
  const prose = linkLine ? text.replace(linkLine, "").replace(/\n{3,}/g, "\n\n") : text;
  const body = `${paragraphs(prose)}${button(linkLine ? action : "Open Alibe", linkLine ?? site())}`;
  const html = layout({ title: subject, preheader: prose.trim().split("\n")[0].slice(0, 120), body });
  return { subject, html, text: `${text.trim()}\n\nAlibe` };
}
