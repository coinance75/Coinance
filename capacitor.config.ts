import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.coinance.exchange',
  appName: 'Coinance',
  webDir: 'dist',
  backgroundColor: '#0B0E11',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'always',
    backgroundColor: '#0B0E11',
  },
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
};

export default config;
