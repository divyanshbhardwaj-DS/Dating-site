import { Link } from 'react-router-dom';
import { Clock, Mail, ShieldCheck } from 'lucide-react';
import LogoMark from '../components/LogoMark';
import { SITE_NAME, SITE_OPERATOR, SUPPORT_EMAIL } from '../lib/site';

const HELP_TOPICS = [
  'Account sign-in, registration and profile problems',
  'Payments, coin crediting, wallet transactions and subscriptions',
  'Privacy questions and account or data deletion requests',
  'Reports of abuse, harassment or profiles that break our rules (you can also report and block members directly in the app)',
  'Google Play purchases, subscriptions and refunds',
  'General feedback and business enquiries',
];

const MESSAGE_DETAILS = [
  'The email address registered to your Mingloo account',
  'For payment issues: the transaction or payment reference ID, amount, date and time',
  'The coin pack or subscription involved, if applicable',
  'A short description of the problem and any steps you already tried',
];

export default function Contact() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <p className="text-xs uppercase tracking-[0.2em] text-primary/90">Support</p>
      <h1 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold leading-tight gradient-text">
        Contact Us
      </h1>
      <p className="mt-4 text-sm sm:text-base text-white/60 leading-relaxed max-w-2xl">
        Questions about your account, coins, payments or our policies? Mingloo support is provided
        by email — write to us and we will reply to the address you contact us from.
      </p>

      {/* Primary contact */}
      <div className="mt-8 glass-panel p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center shrink-0">
              <Mail size={20} className="text-primary" />
            </span>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-white/45">Support email</p>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="block font-display font-bold text-lg sm:text-xl text-white break-all hover:text-primary transition"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>
          <p className="text-xs text-white/45 sm:ml-auto sm:text-right sm:max-w-[240px]">
            Use it for account, payment, privacy and abuse reports. Please include your registered
            email.
          </p>
        </div>
      </div>

      {/* Platform + operator */}
      <div className="mt-5 grid sm:grid-cols-2 gap-5">
        <div className="glass-panel p-5 sm:p-6">
          <LogoMark className="h-10 w-10" />
          <p className="mt-4 text-xs uppercase tracking-wider text-white/45">Platform</p>
          <p className="mt-1 font-display font-bold text-lg">{SITE_NAME}</p>
          <p className="mt-2 text-sm text-white/55 leading-relaxed">
            {SITE_NAME} is a dating and social networking platform with real-time chat, audio and
            video calls, emoji gifts and a virtual coin wallet.
          </p>
        </div>

        <div className="glass-panel p-5 sm:p-6">
          <span className="w-10 h-10 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center">
            <ShieldCheck size={18} className="text-primary" />
          </span>
          <p className="mt-4 text-xs uppercase tracking-wider text-white/45">Business / operator</p>
          <p className="mt-1 font-display font-bold text-lg">{SITE_OPERATOR}</p>
          <p className="mt-2 text-sm text-white/55 leading-relaxed">
            {SITE_NAME} is operated by {SITE_OPERATOR}. All business and payment-related queries
            are handled through the support email above.
          </p>
        </div>
      </div>

      {/* What to include + what we help with */}
      <div className="mt-5 grid md:grid-cols-2 gap-5">
        <section className="glass-panel p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold">What to include in your message</h2>
          <ul className="mt-3 space-y-2.5">
            {MESSAGE_DETAILS.map((item) => (
              <li key={item} className="flex gap-2.5 text-sm leading-relaxed text-white/65">
                <span
                  aria-hidden="true"
                  className="mt-2 w-1.5 h-1.5 rounded-full bg-primary/70 shrink-0"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="glass-panel p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold">What we can help with</h2>
          <ul className="mt-3 space-y-2.5">
            {HELP_TOPICS.map((item) => (
              <li key={item} className="flex gap-2.5 text-sm leading-relaxed text-white/65">
                <span
                  aria-hidden="true"
                  className="mt-2 w-1.5 h-1.5 rounded-full bg-accent/70 shrink-0"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Support notes */}
      <div className="mt-5 glass-panel p-5 sm:p-6 flex items-start gap-3">
        <Clock size={17} className="text-white/40 mt-0.5 shrink-0" />
        <p className="text-sm text-white/55 leading-relaxed">
          {SITE_NAME} is an online service, so support is handled entirely by email. Send your
          request at any time and we will respond to your email address. We do not publish a phone
          number or postal address.
        </p>
      </div>

      {/* Related policies */}
      <nav className="mt-6" aria-label="Related policies">
        <p className="text-xs uppercase tracking-[0.2em] text-white/40">Related policies</p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <Link
            to="/community-guidelines"
            className="px-3.5 py-2 rounded-full text-xs border border-white/15 text-white/70 hover:border-primary/50 hover:text-white transition"
          >
            Community Guidelines
          </Link>
          <Link
            to="/terms"
            className="px-3.5 py-2 rounded-full text-xs border border-white/15 text-white/70 hover:border-primary/50 hover:text-white transition"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            to="/privacy"
            className="px-3.5 py-2 rounded-full text-xs border border-white/15 text-white/70 hover:border-primary/50 hover:text-white transition"
          >
            Privacy Policy
          </Link>
          <Link
            to="/refund-policy"
            className="px-3.5 py-2 rounded-full text-xs border border-white/15 text-white/70 hover:border-primary/50 hover:text-white transition"
          >
            Refund &amp; Cancellation Policy
          </Link>
          <Link
            to="/shipping-policy"
            className="px-3.5 py-2 rounded-full text-xs border border-white/15 text-white/70 hover:border-primary/50 hover:text-white transition"
          >
            Shipping &amp; Delivery Policy
          </Link>
        </div>
      </nav>
    </div>
  );
}
