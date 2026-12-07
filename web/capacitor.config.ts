import type { CapacitorConfig } from '@capacitor/cli';

// The phone apps are the web build (dist) inside a native shell. `npm run native:sync` rebuilds and copies it in.
const config: CapacitorConfig = {
  appId: 'ie.ember.app', // permanent once the app is published in a store
  appName: 'Ember',
  webDir: 'dist',
  backgroundColor: '#0f3d2e',
  plugins: {
    Keyboard: { resize: 'body' }, // the page shrinks above the keyboard, so sheets and their buttons stay in view
    // a notification that arrives while Ember is open still shows, as it does with Ember closed
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
  android: {
    // The health plugin is Apple Health on the iPhone and Health Connect here (owner's approval, 7 December
    // 2026). It needs Android 8 at least (variables.gradle), and its long list of health permissions is cut to
    // the ones Ember reads and saves in android/app/src/main/AndroidManifest.xml, because Google approves only
    // what an app uses.
    includePlugins: [
      '@capacitor/app',
      '@capgo/capacitor-health',
      '@capacitor/keyboard',
      '@capacitor/local-notifications',
      '@capacitor/push-notifications', // takes push only once google-services.json is added (ANDROID_PUSH in push.js)
      '@capacitor/status-bar',
      '@capgo/capacitor-speech-recognition',
    ],
  },
};

export default config;
