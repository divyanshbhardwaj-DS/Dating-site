import { Link, useLocation } from 'react-router-dom';
import LogoMark from './LogoMark';
import SiteFooter from './SiteFooter';
import ThemeToggle from './ThemeToggle';

/**
 * Shell for public (no-login) pages such as the landing page legal/policy pages:
 * minimal header, scrollable content, and the full site footer.
 */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const showPolicies = location.pathname === '/';
  return (
    <div className="min-h-[100dvh] w-full bg-bg-luxury text-white flex flex-col relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-primary/25 blur-[140px]" />
      <div className="pointer-events-none absolute top-1/3 -right-40 w-[520px] h-[520px] rounded-full bg-accent/20 blur-[140px]" />

      <header className="relative z-10 max-w-6xl mx-auto w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2" aria-label="Mingloo home">
          <LogoMark className="h-9 w-9" />
          <span className="font-display font-bold gradient-text">Mingloo</span>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle />
          <Link
            to="/login"
            className="hidden sm:inline-flex px-3.5 py-2 rounded-full text-xs sm:text-sm text-white/80 hover:text-white border border-white/10 hover:border-white/25 transition"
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

      <main className="relative z-10 flex-1 w-full">{children}</main>

      <SiteFooter showPolicies={showPolicies} />
    </div>
  );
}
