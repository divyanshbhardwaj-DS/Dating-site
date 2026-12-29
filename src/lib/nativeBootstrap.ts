/**
 * Native Android shell wiring (Capacitor).
 *
 * Runs only inside the Capacitor app; on the website every import is skipped
 * and nothing changes. Keeps the Android status bar in sync with the in-app
 * theme, hides the splash screen after the first paint and wires the hardware
 * back button to browser history (minimising the app at the root screens).
 */
import { isNativePlatform } from './platform';
import { getTheme } from './theme';

let started = false;

export async function initNativeShell(): Promise<void> {
  if (!isNativePlatform() || started) return;
  started = true;

  try {
    const [{ StatusBar, Style }, { SplashScreen }, { App }, { Keyboard }] = await Promise.all([
      import('@capacitor/status-bar'),
      import('@capacitor/splash-screen'),
      import('@capacitor/app'),
      import('@capacitor/keyboard'),
    ]);

    const applyStatusBar = async () => {
      const dark = getTheme() === 'dark';
      try {
        await StatusBar.setOverlaysWebView({ overlay: false });
        await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
        await StatusBar.setBackgroundColor({ color: dark ? '#040408' : '#f6f2fd' });
      } catch {
        // Some Android versions ignore status bar colour calls; style still applies.
      }
    };

    await applyStatusBar();
    window.addEventListener('mingloo:theme-change', () => {
      void applyStatusBar();
    });

    try {
      await Keyboard.setResizeMode({ mode: 'body' as never });
    } catch {
      // Keyboard plugin is optional.
    }

    try {
      await SplashScreen.hide();
    } catch {
      // Splash screen auto-hides according to capacitor.config.ts.
    }

    await App.addListener('backButton', ({ canGoBack }) => {
      const path = window.location.pathname;
      const atRootScreen =
        path === '/' ||
        path === '/home' ||
        path === '/login' ||
        path === '/signup' ||
        path === '/onboarding' ||
        path === '/admin';
      if (canGoBack && !atRootScreen) {
        window.history.back();
      } else {
        void App.minimizeApp();
      }
    });
  } catch {
    // Native plugins are optional; the WebView keeps working if one is missing.
  }
}
