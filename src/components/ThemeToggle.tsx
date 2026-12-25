import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';

/**
 * Compact light/dark switch. Placed in every top-level header (app, public
 * pages, landing, auth screens, admin) so the choice is always one tap away.
 */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-white/60 transition hover:border-primary/50 hover:bg-primary/10 hover:text-white ${className}`}
    >
      {isDark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}
