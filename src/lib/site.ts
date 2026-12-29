/**
 * Public site identity shared by the footer, contact page and policy pages.
 * Keep in sync with the README "Operator & Contact" section.
 */
export const SITE_NAME = 'Mingloo';

/** Business/operator name used for UPI collection and support contact. */
export const SITE_OPERATOR = 'YOGENDRA';

export const SUPPORT_EMAIL = 'mingloo143@gmail.com';

export const SITE_DESCRIPTION =
  'Mingloo is a dating and social networking app with real-time chat, audio and video calls, emoji gifts and a virtual coin wallet.';

export const POLICY_UPDATED = 'December 2026';

export const POLICY_LINKS: ReadonlyArray<{ to: string; label: string; shortLabel: string }> = [
  { to: '/contact', label: 'Contact Us', shortLabel: 'Contact' },
  { to: '/community-guidelines', label: 'Community Guidelines', shortLabel: 'Guidelines' },
  { to: '/terms', label: 'Terms & Conditions', shortLabel: 'Terms' },
  { to: '/privacy', label: 'Privacy Policy', shortLabel: 'Privacy' },
  { to: '/refund-policy', label: 'Refund & Cancellation Policy', shortLabel: 'Refunds' },
  { to: '/shipping-policy', label: 'Shipping & Delivery Policy', shortLabel: 'Delivery' },
];
