interface EmailInput {
  to: string;
  subject: string;
  html: string;
}

function parseSender(from: string): { name: string; email: string } {
  const match = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) {
    return {
      name: match[1].replace(/^"|"$/g, '').trim() || 'Mingloo',
      email: match[2].trim(),
    };
  }
  return { name: 'Mingloo', email: from.trim() };
}

async function sendViaBrevo(input: EmailInput, apiKey: string, from: string): Promise<boolean> {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: parseSender(from),
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: input.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.error('[EMAIL] Brevo rejected a message:', response.status, (await response.text()).slice(0, 300));
    return false;
  }
  return true;
}

async function sendViaResend(input: EmailInput, apiKey: string, from: string): Promise<boolean> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.error('[EMAIL] Resend rejected a message:', response.status, (await response.text()).slice(0, 300));
    return false;
  }
  return true;
}

function looksLikePlaceholder(value: string): boolean {
  return /your-verified|your-brevo|replace-with|placeholder|example\.com/i.test(value);
}

/** True only when a real provider key and verified sender are configured. */
export function isEmailConfigured(): boolean {
  const brevoKey = String(process.env.BREVO_API_KEY || '').trim();
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.EMAIL_FROM || '').trim();
  if (!from || (!brevoKey && !resendKey)) return false;
  if (looksLikePlaceholder(from)) return false;
  if (brevoKey && looksLikePlaceholder(brevoKey)) return false;
  if (!brevoKey && resendKey && looksLikePlaceholder(resendKey)) return false;
  return true;
}

/**
 * Send transactional notices through a free email provider.
 * BREVO_API_KEY wins (free 300/day, only a verified sender email needed);
 * otherwise RESEND_API_KEY is used when configured.
 */
export async function sendEmail(input: EmailInput): Promise<boolean> {
  const brevoKey = String(process.env.BREVO_API_KEY || '').trim();
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.EMAIL_FROM || '').trim();
  if (!isEmailConfigured() || !input.to.trim()) {
    console.warn('[EMAIL] Not sent: configure BREVO_API_KEY (recommended, free) or RESEND_API_KEY, EMAIL_FROM, and the recipient email.');
    return false;
  }

  try {
    if (brevoKey) return await sendViaBrevo(input, brevoKey, from);
    return await sendViaResend(input, resendKey, from);
  } catch (error: any) {
    console.error('[EMAIL] Delivery failed:', error?.message || error);
    return false;
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] || char);
}

function clientBaseUrl(): string {
  return String(process.env.CLIENT_URL || '').split(',')[0].trim().replace(/\/$/, '');
}

/** ADMIN_NOTIFICATION_EMAIL wins; otherwise fall back to an email-shaped ADMIN_ID. */
function adminNotificationAddress(): string {
  const explicit = String(process.env.ADMIN_NOTIFICATION_EMAIL || '').trim();
  if (explicit) return explicit;
  const adminId = String(process.env.ADMIN_ID || '').trim();
  return adminId.includes('@') ? adminId : '';
}

export async function emailAdminPaymentProof(input: {
  userName: string;
  userEmail: string;
  orderRef: string;
  planName: string;
  amount: string;
  coins: number;
}) {
  const to = adminNotificationAddress();
  const base = clientBaseUrl();
  const adminLink = base ? `${base}/admin` : '/admin';
  return sendEmail({
    to,
    subject: `Payment screenshot needs review: ${input.orderRef}`,
    html: `<p>A user submitted a payment screenshot. The order needs bank reconciliation, and its provisional coin credit is being processed.</p><ul><li>User: ${escapeHtml(input.userName)} (${escapeHtml(input.userEmail)})</li><li>Order: ${escapeHtml(input.orderRef)}</li><li>Package: ${escapeHtml(input.planName)} (${escapeHtml(input.coins)} coins)</li><li>Amount: ${escapeHtml(input.amount)}</li></ul><p><a href="${escapeHtml(adminLink)}">Open the admin payment review queue</a></p>`,
  });
}

export async function emailChatMessage(input: {
  to: string;
  recipientName: string;
  senderName: string;
  preview: string;
  chatId: string;
}) {
  const base = clientBaseUrl();
  const chatUrl = base ? `${base}/chat/${encodeURIComponent(input.chatId)}` : '';
  const preview = String(input.preview || 'Sent you a message').slice(0, 500);
  return sendEmail({
    to: input.to,
    subject: `New message from ${input.senderName} on Mingloo`,
    html: `<p>Hello ${escapeHtml(input.recipientName || 'there')},</p><p><strong>${escapeHtml(input.senderName)}</strong> sent you a new message on Mingloo:</p><blockquote>${escapeHtml(preview)}</blockquote>${chatUrl ? `<p><a href="${escapeHtml(chatUrl)}">Open the chat and reply</a></p>` : ''}<p>You can also reply from the Chats page in the app.</p>`,
  });
}

export async function emailPaymentReversal(input: {
  to: string;
  userName: string;
  orderRef: string;
  amount: string;
  coins: number;
  reason: string;
  subscriptionCancelled?: boolean;
}) {
  return sendEmail({
    to: input.to,
    subject: `Payment rejected and coins reversed: ${input.orderRef}`,
    html: `<p>Hello ${escapeHtml(input.userName)},</p><p>We could not match your submitted payment proof to a received payment. The provisional ${escapeHtml(input.coins)}-coin credit for order <strong>${escapeHtml(input.orderRef)}</strong> has been reversed.${input.subscriptionCancelled ? ' Any subscription started by this payment has also been cancelled.' : ''}</p><p>Order amount: ${escapeHtml(input.amount)}<br>Reason: ${escapeHtml(input.reason)}</p><p>If you completed the payment, contact support with your UTR and order reference.</p>`,
  });
}

export async function emailPaymentDecision(input: {
  to: string;
  userName: string;
  orderRef: string;
  status: 'verified' | 'rejected';
  reason?: string;
}) {
  const verified = input.status === 'verified';
  return sendEmail({
    to: input.to,
    subject: `Payment ${verified ? 'verified' : 'rejected'}: ${input.orderRef}`,
    html: `<p>Hello ${escapeHtml(input.userName)},</p><p>Your payment order <strong>${escapeHtml(input.orderRef)}</strong> was ${verified ? 'verified by our admin team. Your coins are now confirmed.' : `rejected. Reason: ${escapeHtml(input.reason || 'Payment could not be confirmed.')}`}</p>`,
  });
}

export async function emailAgeVerificationRequired(input: {
  to: string;
  userName: string;
}) {
  const base = clientBaseUrl();
  const profileUrl = base ? `${base}/profile/edit` : '';
  return sendEmail({
    to: input.to,
    subject: 'Action required: confirm your age on Mingloo',
    html: [
      `<p>Hello ${escapeHtml(input.userName || 'there')},</p>`,
      '<p>Mingloo is an adults-only (18+) app. We do not have a date of birth on your account, so we need you to confirm your age to keep using it.</p>',
      '<p>Your profile is currently hidden from other members and social features are limited until your age is confirmed. Please sign in and add your date of birth in your profile. It takes less than a minute.</p>',
      profileUrl
        ? `<p><a href="${escapeHtml(profileUrl)}">Confirm my age</a></p>`
        : '<p>Sign in and open Edit profile to add your date of birth.</p>',
      '<p>You must be at least 18 years old to use Mingloo. If you are under 18, please stop using the app and contact support so we can close your account. Your exact date of birth is never shown publicly.</p>',
      '<p>Thank you,<br>Mingloo Team</p>',
    ].join(''),
  });
}
