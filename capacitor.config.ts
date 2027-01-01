import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.splitshare.app',
  appName: 'SplitShare',
  webDir: 'dist',
  plugins: {
    FirebaseAuthentication: {
      skipNativeAuth: true,
      providers: ['google.com'],
    },
    // Android 16 always draws the app behind the status bar; index.css paints the strip.
    StatusBar: {
      style: 'DARK'
    },
    SystemBars: {
      initialViewportFitValueHint: 'cover'
    },
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#044d4b',
      showSpinner: true,
      spinnerColor: '#ffffff'
    }
  },
};

export default config;
