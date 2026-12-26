import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.siliconmarketing.oms',
  appName: 'SM Flow',
  webDir: 'dist',
  server: {
    errorPath: 'offline.html',
    cleartext: true,
    androidScheme: 'https',
    allowNavigation: [
      'sm-order-management.vercel.app',
      '*.vercel.app',
      '*.supabase.co',
      '*'
    ]
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      launchAutoHide: false,
      backgroundColor: '#1c1c1c',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      androidSplashResourceName: 'splash'
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#1c1c1c',
      overlaysWebView: false
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
      iconColor: '#053d77'
    },
    LiveUpdate: {
      readyTimeout: 10000,
      autoDeleteBundles: true,
      autoBlockRolledBackBundles: true
    }
  }
};

export default config;
