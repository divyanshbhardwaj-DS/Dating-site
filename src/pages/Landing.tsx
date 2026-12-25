import { Link } from 'react-router-dom';
import { Coins, Gift, MessageCircle, Wallet } from 'lucide-react';
import LogoMark from '../components/LogoMark';
import SiteFooter from '../components/SiteFooter';
import ThemeToggle from '../components/ThemeToggle';

const features = [
  {
    icon: MessageCircle,
    title: 'Real-time chat',
    text: 'Instant one-to-one conversations powered by live WebSocket updates.',
  },
  {
    icon: Gift,
    title: 'Send emoji gifts',
    text: 'Send roses, hearts, crowns and more. Every gift is delivered instantly in chat.',
  },
  {
    icon: Wallet,
    title: 'Females earn coins',
    text: 'When a female user receives a gift, the full coin value lands in her wallet in real time.',
  },
  {
    icon: Coins,
    title: 'Top-ups & plans',
    text: 'Grab a one-time coin pack or a weekly/monthly plan — pay by UPI QR, coins land after verification.',
  },
];

export default function Landing() {
  return (
    <div className="min-h-[100dvh] w-full bg-bg-luxury text-white relative overflow-hidden flex flex-col">
      <div className="pointer-events-none absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-primary/25 blur-[140px]" />
      <div className="pointer-events-none absolute top-1/3 -right-40 w-[520px] h-[520px] rounded-full bg-accent/20 blur-[140px]" />

      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <LogoMark className="h-9 w-9" />
          <span className="font-display text-xl font-bold gradient-text">Mingloo</span>
        </div>
        <nav className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle />
          <Link
            to="/login"
            className="hidden sm:inline-flex px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm text-white/80 hover:text-white border border-white/10 hover:border-white/25 transition"
          >
            Sign in
          </Link>
          <Link
            to="/signup"
            className="px-3.5 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-semibold bg-gradient-to-r from-primary to-accent text-white shadow-lg shadow-primary/25 hover:opacity-95 transition"
          >
            Create account
          </Link>
        </nav>
      </header>

      <main className="relative z-10 w-full flex-1 max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-16 sm:pb-24">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-primary/90 mb-5">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-glow-pulse" />
            Live chat · Emoji gifts · Coins
          </p>
          <h1 className="font-display text-[2.35rem] sm:text-5xl md:text-6xl font-extrabold leading-[1.06] break-words">
            Chat in real time.
            <br />
            <span className="gradient-text block sm:inline">
              <span className="block sm:inline">Send gifts.</span>{' '}
              <span className="block sm:inline">Earn coins.</span>
            </span>
          </h1>
          <p className="mt-6 text-lg text-white/60 max-w-xl">
            Sign in with email and get free coins to start. Send emoji gifts in any chat — female
            recipients see their wallet balance grow the moment a gift arrives.
          </p>
          <div className="mt-8 sm:mt-9 flex flex-col sm:flex-row flex-wrap gap-3 sm:gap-4">
            <Link
              to="/signup"
              className="px-7 py-3.5 rounded-full font-semibold text-center bg-gradient-to-r from-primary to-accent shadow-xl shadow-primary/25 hover:-translate-y-0.5 transition"
            >
              Get started free
            </Link>
            <Link
              to="/login"
              className="px-7 py-3.5 rounded-full font-semibold text-center border border-white/15 hover:border-primary/50 hover:bg-white/5 transition"
            >
              I already have an account
            </Link>
          </div>
        </div>

        <div className="mt-20 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((feature) => (
            <div key={feature.title} className="glass-panel p-6">
              <div className="w-11 h-11 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center mb-4">
                <feature.icon size={20} className="text-primary" />
              </div>
              <h3 className="font-display text-lg font-bold">{feature.title}</h3>
              <p className="mt-2 text-sm text-white/55 leading-relaxed">{feature.text}</p>
            </div>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
