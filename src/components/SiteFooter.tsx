import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import LogoMark from './LogoMark';
import {
  POLICY_LINKS,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_OPERATOR,
  SUPPORT_EMAIL,
} from '../lib/site';

export default function SiteFooter({ compact = false, showPolicies = true }: { compact?: boolean; showPolicies?: boolean }) {
  const year = new Date().getFullYear();

  if (compact) {
    return (
      <footer className="site-footer site-footer-brand force-dark shrink-0 border-t border-white/10 px-3 py-2 text-[11px] leading-snug text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 text-white">
            <span className="font-display font-semibold text-white">{SITE_NAME}</span>
            <span className="hidden sm:inline">
              {' '}· Operated by <span className="text-white">{SITE_OPERATOR}</span> · © {year} All rights
              reserved.
            </span>
            <span className="sm:hidden">
              {' '}· © {year} · <span className="text-white">{SITE_OPERATOR}</span>
            </span>
          </span>

          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 sm:ml-auto">
            {showPolicies && (
              <nav className="flex flex-wrap items-center gap-x-3 gap-y-0.5" aria-label="Policy links">
                {POLICY_LINKS.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="text-white transition hover:text-white/80 hover:underline"
                  >
                    {link.shortLabel}
                  </Link>
                ))}
              </nav>
            )}

            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-1 text-white transition hover:text-white/80 hover:underline"
            >
              <Mail size={11} className="shrink-0" />
              {SUPPORT_EMAIL}
            </a>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="site-footer site-footer-brand force-dark relative z-10 w-full border-t border-white/10 px-4 sm:px-6 py-8 text-sm text-white/85">
      <div className={`max-w-6xl mx-auto grid gap-8 sm:grid-cols-2 ${showPolicies ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        <div>
          <div className="flex items-center gap-2">
            <LogoMark className="h-8 w-8" />
            <span className="font-display font-bold text-base text-white">{SITE_NAME}</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-white/80 max-w-xs">{SITE_DESCRIPTION}</p>
          <p className="mt-3 text-xs text-white/80">
            Operated by <span className="text-white">{SITE_OPERATOR}</span>
          </p>
        </div>

        {showPolicies && (
          <div>
            <p className="font-display font-semibold text-sm text-white">Policies &amp; support</p>
            <ul className="mt-3 space-y-2 text-xs">
              {POLICY_LINKS.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-white/85 hover:text-white hover:underline transition"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="font-display font-semibold text-sm text-white">Contact us</p>
          <p className="mt-3 text-xs leading-relaxed text-white/80">
            Business, payment and support queries:
          </p>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-white hover:text-white/80 hover:underline"
          >
            <Mail size={13} />
            {SUPPORT_EMAIL}
          </a>
          <p className="mt-3 text-xs leading-relaxed text-white/75">
            Mingloo is a dating and social networking platform. Support is provided by email.
          </p>
        </div>
      </div>

      <p className="max-w-6xl mx-auto mt-6 pt-4 border-t border-white/15 text-[11px] text-white/80">
        © {year} {SITE_NAME}. All rights reserved. · Operated by {SITE_OPERATOR}.
      </p>
    </footer>
  );
}
