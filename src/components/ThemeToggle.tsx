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
      className={`m-icon-btn h-9 w-9 ${className}`}
    >
      {isDark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}
