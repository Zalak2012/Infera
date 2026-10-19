const encodeBase64Url = (input) =>
  Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const sanitizeHeaderValue = (value) =>
  String(value || "")
    .replace(/[\r\n]+/g, "")
    .trim();

/**
 * Exchange Gmail OAuth2 refresh token for a short-lived access token.
 */
const getGmailAccessToken = async () => {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID,
      client_secret: process.env.GMAIL_CLIENT_SECRET,
      refresh_token: process.env.GMAIL_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Gmail OAuth2 token error (${response.status}): ${error}`);
  }

  const data = await response.json();
  if (!data.access_token) {
    throw new Error("Gmail OAuth2 response did not include an access_token");
  }

  return data.access_token;
};

/**
 * Send email over HTTPS using the Gmail REST API (works on Render free tier).
 */
const sendViaGmailApi = async ({ to, subject, html }) => {
  const accessToken = await getGmailAccessToken();
  const fromEmail = sanitizeHeaderValue(
    process.env.GMAIL_USER || process.env.MAIL_USER
  );
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const bodyBase64 = Buffer.from(html, "utf8").toString("base64");

  const headers = [];
  if (fromEmail) {
    headers.push(`From: "Smart Interview Prep" <${fromEmail}>`);
  }
  headers.push(
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    bodyBase64
  );

  const raw = encodeBase64Url(headers.join("\r\n"));

  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Gmail API send error (${response.status}): ${error}`);
  }

  return response.json();
};

/**
 * Fallback: send email via Gmail SMTP using a Gmail App Password (local dev / non-blocked hosts).
 */
const sendViaGmailSmtp = async ({ to, subject, html, text }) => {
  const nodemailer = require("nodemailer");
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });

  return transporter.sendMail({
    from: `"Smart Interview Prep" <${process.env.MAIL_USER}>`,
    to,
    subject,
    html,
    text,
  });
};

/**
 * Send an email using Gmail API (OAuth2 HTTPS) when configured,
 * or fall back to Gmail SMTP (MAIL_USER + MAIL_PASS App Password).
 */
const sendMail = async ({ to, subject, html, text }) => {
  const cleanTo = sanitizeHeaderValue(to);
  const cleanSubject = sanitizeHeaderValue(subject);

  const hasGmailOAuth =
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_SECRET &&
    process.env.GMAIL_REFRESH_TOKEN;

  if (hasGmailOAuth) {
    return sendViaGmailApi({ to: cleanTo, subject: cleanSubject, html });
  }

  if (process.env.MAIL_USER && process.env.MAIL_PASS) {
    return sendViaGmailSmtp({ to: cleanTo, subject: cleanSubject, html, text });
  }

  throw new Error(
    "Gmail credentials missing. Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN (or MAIL_USER and MAIL_PASS)."
  );
};

const sendOTPEmail = async (toEmail, otp) => {
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 400px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
      <h2 style="color: #6366f1; margin-bottom: 8px;">Password Reset OTP</h2>
      <p style="color: #475569;">Use the OTP below to reset your password. It expires in <strong>10 minutes</strong>.</p>
      <div style="font-size: 36px; font-weight: bold; letter-spacing: 12px; color: #1e293b; text-align: center; margin: 24px 0;">
        ${otp}
      </div>
      <p style="color: #94a3b8; font-size: 13px;">If you didn't request this, you can safely ignore this email.</p>
    </div>
  `;

  await sendMail({
    to: toEmail,
    subject: "Your Password Reset OTP",
    html,
    text: `Your password reset OTP is ${otp}. It expires in 10 minutes.`,
  });
};

module.exports = { sendMail, sendOTPEmail };
