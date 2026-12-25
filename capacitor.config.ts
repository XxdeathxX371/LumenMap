interface CapacitorConfigShape {
  appId: string;
  appName: string;
  webDir: string;
  backgroundColor?: string;
  server?: {
    androidScheme?: string;
    cleartext?: boolean;
    allowNavigation?: string[];
  };
  android?: {
    allowMixedContent?: boolean;
    captureInput?: boolean;
    webContentsDebuggingEnabled?: boolean;
    backgroundColor?: string;
  };
  plugins?: Record<string, Record<string, unknown>>;
}

const config: CapacitorConfigShape = {
  appId: 'com.lumenmap.studio',
  appName: 'LumenMap',
  webDir: 'dist',
  backgroundColor: '#161424',
  server: {
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: ['localhost', '127.0.0.1', '192.168.*', '10.*', '172.16.*'],
  },
  android: {
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#161424',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1100,
      launchAutoHide: true,
      backgroundColor: '#171926',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#161424',
      overlaysWebView: false,
    },
  },
};

export default config;
