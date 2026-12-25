interface EmailInput {
  to: string;
  subject: string;
  html: string;
}

/** Send transactional notices through Resend when the server is configured. */
export async function sendEmail(input: EmailInput): Promise<boolean> {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.EMAIL_FROM || '').trim();
  if (!apiKey || !from || !input.to.trim()) {
    console.warn('[EMAIL] Not sent: configure RESEND_API_KEY, EMAIL_FROM, and the recipient email.');
    return false;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html }),
    });
    if (!response.ok) {
      console.error('[EMAIL] Resend rejected a message:', response.status, (await response.text()).slice(0, 300));
      return false;
    }
    return true;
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

export async function emailAdminPaymentProof(input: {
  userName: string;
  userEmail: string;
  orderRef: string;
  planName: string;
  amount: string;
  coins: number;
}) {
  const to = String(process.env.ADMIN_NOTIFICATION_EMAIL || '').trim();
  const clientUrl = String(process.env.CLIENT_URL || '').split(',')[0].trim().replace(/\/$/, '');
  const adminLink = clientUrl ? `${clientUrl}/admin` : '/admin';
  return sendEmail({
    to,
    subject: `Payment screenshot needs review: ${input.orderRef}`,
    html: `<p>A user submitted a payment screenshot. The order needs bank reconciliation, and its provisional coin credit is being processed.</p><ul><li>User: ${escapeHtml(input.userName)} (${escapeHtml(input.userEmail)})</li><li>Order: ${escapeHtml(input.orderRef)}</li><li>Package: ${escapeHtml(input.planName)} (${escapeHtml(input.coins)} coins)</li><li>Amount: ${escapeHtml(input.amount)}</li></ul><p><a href="${escapeHtml(adminLink)}">Open the admin payment review queue</a></p>`,
  });
}

export async function emailPaymentReversal(input: {
  to: string;
  userName: string;
  orderRef: string;
  amount: string;
  coins: number;
  reason: string;
}) {
  return sendEmail({
    to: input.to,
    subject: `Payment rejected and coins reversed: ${input.orderRef}`,
    html: `<p>Hello ${escapeHtml(input.userName)},</p><p>We could not match your submitted payment proof to a received payment. The provisional ${escapeHtml(input.coins)}-coin credit for order <strong>${escapeHtml(input.orderRef)}</strong> has been reversed.</p><p>Order amount: ${escapeHtml(input.amount)}<br>Reason: ${escapeHtml(input.reason)}</p><p>If you completed the payment, contact support with your UTR and order reference.</p>`,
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
