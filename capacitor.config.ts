import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.canerduru.partialseaview',
  appName: 'Partial Sea View',
  webDir: 'dist-ios',
  ios: {
    contentInset: 'never',
    backgroundColor: '#a9c0cc',
    allowsLinkPreview: false,
    scrollEnabled: false,
    preferredContentMode: 'mobile',
  },
};

export default config;
