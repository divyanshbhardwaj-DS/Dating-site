import { Mail } from 'lucide-react';

const CONTACT_EMAIL = 'mingloo143@gmail.com';
const OPERATOR = 'YOGENDRA';

export default function SiteFooter({ compact = false }: { compact?: boolean }) {
  const year = new Date().getFullYear();

  if (compact) {
    return (
      <footer className="shrink-0 border-t border-white/10 bg-surface-dark/70 backdrop-blur-xl px-3 py-1.5 text-[11px] leading-snug text-white/45">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <span>
            <span className="font-display font-semibold text-white/70">Mingloo</span> · Operated by{' '}
            <span className="text-white/65">{OPERATOR}</span> · © {year} All rights reserved.
          </span>
          <span>
            Business &amp; payment queries:{' '}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-primary/90 hover:text-primary hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
          </span>
        </div>
      </footer>
    );
  }

  return (
    <footer className="relative z-10 w-full border-t border-white/10 bg-surface-dark/40 px-4 sm:px-6 py-5 text-xs text-white/45">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="font-display font-semibold text-sm text-white/80">Mingloo</p>
          <p className="mt-0.5">
            Operated by <span className="text-white/70">{OPERATOR}</span>
          </p>
        </div>
        <div className="sm:text-right">
          <p>For business and payment-related queries:</p>
          <p className="mt-0.5">
            Contact:{' '}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1 text-primary/90 hover:text-primary hover:underline"
            >
              <Mail size={12} />
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
      </div>
      <p className="max-w-6xl mx-auto mt-4 pt-3 border-t border-white/5 text-[11px] text-white/35">
        © {year} Mingloo. All rights reserved.
      </p>
    </footer>
  );
}
