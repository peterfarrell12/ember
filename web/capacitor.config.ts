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
    // Apple Health is iPhone only for now. The health plugin's Android half (Health Connect) needs a newer
    // minimum Android version than the app has and adds a long list of health permissions to the Play
    // listing, so it is left out of the Android build until that is decided on purpose.
    includePlugins: [
      '@capacitor/app',
      '@capacitor/keyboard',
      '@capacitor/local-notifications',
      '@capacitor/push-notifications', // takes push only once google-services.json is added (ANDROID_PUSH in push.js)
      '@capacitor/status-bar',
      '@capgo/capacitor-speech-recognition',
    ],
  },
};

export default config;
