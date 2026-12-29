import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mingloo.app',
  appName: 'Mingloo',
  webDir: 'dist',
  // The app is served from https://localhost on Android; remote API calls
  // must also be HTTPS (Render). Cleartext HTTP traffic is disabled.
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#f6f2fd',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#f6f2fd',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      // Light theme is the default: dark status bar icons on a pale background.
      style: 'LIGHT',
      backgroundColor: '#f6f2fd',
      overlaysWebView: false,
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
