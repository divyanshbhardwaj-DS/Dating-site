import { AppError } from '../errors.js';

export interface ContentViolation {
  category:
    | 'minor_sexual_exploitation'
    | 'compensated_dating'
    | 'sexual_content'
    | 'harassment_threats'
    | 'spam_scam'
    | 'impersonation';
  label: string;
}

interface Rule {
  category: ContentViolation['category'];
  label: string;
  pattern: RegExp;
}

/**
 * Objectionable-content filter for user-generated text (profiles, captions,
 * comments and chat messages). It is intentionally conservative: it targets
 * clearly prohibited categories required by the Google Play UGC policy and
 * never stores or logs the matched text.
 */
const RULES: Rule[] = [
  {
    category: 'minor_sexual_exploitation',
    label: 'sexual content involving minors',
    pattern:
      /\b(?:child|minor|underage|preteen|teen|kid|loli|shota|schoolgirl|schoolboy)\b[\s\S]{0,40}\b(?:sex|sexual|nude|nudes|naked|porn|escort|fuck|blowjob|bdsm|dating|meet\s*up|pic|pics|photo|photos|video)\b/i,
  },
  {
    category: 'compensated_dating',
    label: 'compensated dating or escort solicitation',
    pattern:
      /\b(?:escort\s*(?:service|girl|boy)?|prostitut(?:e|es|ion)|sugar\s*(?:daddy|mommy|baby|babies)|compensated\s*dating|paid\s*(?:sex|date|dating|companionship|girlfriend|boyfriend)|rent\s*(?:a\s*)?(?:girl|boy|gf|bf)|sex\s*for\s*(?:money|cash|gifts?)|cash\s*for\s*(?:sex|companionship)|onlyfans|fansly|cam\s*(?:girl|boy|model)|escort\s*available)\b/i,
  },
  {
    category: 'sexual_content',
    label: 'sexually explicit content',
    pattern:
      /\b(?:blowjob|handjob|creampie|gangbang|hentai|porn(?:ography|hub)?|send\s*(?:me\s*)?nudes?|nudes?|naked\s*(?:pic|pics|photo|photos|video)|sex\s*chat|sexting|dick\s*pic|cock\s*pic|pussy|bdsm|orgasm|fuck\s*me|fuck(?:ing|ed|er)?|cum\s*shot)\b/i,
  },
  {
    category: 'harassment_threats',
    label: 'harassment or threats',
    pattern:
      /\b(?:kill\s+you|i(?:'| a)?ll\s+kill|want\s+you\s+dead|i(?:'| a)?ll\s+(?:find|hurt|beat)\s+you|rape\s+you|doxx?\s+you|swat\s+you|send\s+(?:you\s+)?(?:to\s+)?hell|hope\s+you\s+die)\b/i,
  },
  {
    category: 'spam_scam',
    label: 'spam or financial solicitation',
    pattern:
      /\b(?:send\s+(?:me\s+)?(?:money|cash|upi|gift\s*card|giftcard|bitcoin|crypto)|(?:paytm|gpay|google\s*pay|phonepe|upi)\s*(?:id|number|me)?\s*[:@-]?\s*[a-z0-9._-]{2,}@[a-z]{2,}|earn\s+money\s+fast|work\s+from\s+home\s+(?:and\s+)?earn|guaranteed\s+returns?|crypto\s+investment|investment\s+scheme|telegram\s*[:@]\s*@?\w+|whatsapp\s*\+?\d{8,}|click\s+(?:this|the)\s+link\s+to\s+(?:win|earn|claim))\b/i,
  },
  {
    category: 'impersonation',
    label: 'impersonation of Mingloo staff or admin',
    pattern:
      /\b(?:i\s*(?:am|'m)|this\s+is)\s+(?:the\s+|an\s+)?(?:admin|administrator|mingloo\s*(?:admin|support|team|staff)|moderator|support\s*team)\b/i,
  },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[._*~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findContentViolation(raw: string | null | undefined): ContentViolation | null {
  if (typeof raw !== 'string') return null;
  const text = normalizeText(raw);
  if (!text) return null;
  const urlCount = (text.match(/https?:\/\//g) || []).length;
  if (urlCount > 2) {
    return { category: 'spam_scam', label: 'excessive links/spam' };
  }
  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      return { category: rule.category, label: rule.label };
    }
  }
  return null;
}

/** Returns true when the text violates the community guidelines. */
export function containsProhibitedContent(raw: string | null | undefined): boolean {
  return findContentViolation(raw) !== null;
}

/**
 * Reject user-generated text that violates the Community Guidelines. The
 * error never echoes the matched phrase back to the user.
 */
export function assertNoProhibitedContent(
  values: Array<string | null | undefined>,
  label = 'This content'
): void {
  for (const value of values) {
    const violation = findContentViolation(value);
    if (violation) {
      // Import lazily is unnecessary; AppError is a plain class.
      throw new AppError(
        400,
        'CONTENT_POLICY_VIOLATION',
        `${label} violates our Community Guidelines (${violation.label}). Please review the guidelines and try again.`
      );
    }
  }
}
