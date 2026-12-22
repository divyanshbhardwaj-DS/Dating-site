import type { ReactNode } from 'react';
import { POLICY_UPDATED } from '../lib/site';

export type PolicySection = {
  heading: string;
  paragraphs?: ReactNode[];
  bullets?: ReactNode[];
};

type PolicyPageProps = {
  eyebrow?: string;
  title: string;
  summary: string;
  updated?: string;
  sections: PolicySection[];
};

/** Shared layout for the public legal/policy pages: title block + glass article. */
export default function PolicyPage({
  eyebrow = 'Legal',
  title,
  summary,
  updated = POLICY_UPDATED,
  sections,
}: PolicyPageProps) {
  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <p className="text-xs uppercase tracking-[0.2em] text-primary/90">{eyebrow}</p>
      <h1 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold leading-tight gradient-text break-words">
        {title}
      </h1>
      <p className="mt-4 text-sm sm:text-base text-white/60 leading-relaxed">{summary}</p>
      <p className="mt-3 text-xs text-white/35">Last updated: {updated}</p>

      <div className="mt-8 glass-panel p-5 sm:p-8 space-y-7">
        {sections.map((section) => (
          <section key={section.heading}>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              {section.heading}
            </h2>

            {section.paragraphs?.map((paragraph, i) => (
              <p key={i} className="mt-3 text-sm leading-relaxed text-white/65">
                {paragraph}
              </p>
            ))}

            {section.bullets && section.bullets.length > 0 && (
              <ul className="mt-3 space-y-2.5">
                {section.bullets.map((bullet, i) => (
                  <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-white/65">
                    <span
                      aria-hidden="true"
                      className="mt-2 w-1.5 h-1.5 rounded-full bg-primary/70 shrink-0"
                    />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </article>
  );
}
