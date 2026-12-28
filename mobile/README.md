# Ironleaf Mobile (Capacitor 7 for iOS & Android)

This directory wraps the Ironleaf Phone web application (`../phone/dist`) into native iOS and Android apps using **Capacitor 7**, unlocking native platform capabilities while keeping the exact same end-to-end encrypted sync engine, offline Markdown editor, and Team Channels UI.

## Native capabilities bridged via `phone/src/native-bridge.ts`

1. **Lock-screen background meeting audio**: Keeps microphone recordings alive while the screen locks via `@capacitor-community/keep-awake`, iOS `UIBackgroundModes: [audio]`, and Android `FOREGROUND_SERVICE_MICROPHONE`.
2. **Biometric vault lock**: Prompts Face ID, Touch ID, or Android Biometric on resume before accessing the wrapped local vault key via `@capgo/capacitor-native-biometric`.
3. **Native Share Sheet inbox**: Receives shared links, text, and files from Safari, Mail, Chrome, and messaging apps directly into `Inbox.md` via `send-intent` (Android `ACTION_SEND` + iOS Share Extension).
4. **Deep links for widgets & shortcuts**: Handles `ironleaf://capture?text=...&title=...`, `ironleaf://note/<path>`, `ironleaf://channel/<id>`, `ironleaf://record`, and `ironleaf://tasks`.
5. **Native push alerts (APNs & FCM)**: Registers native device tokens via `@capacitor/push-notifications` alongside the browser PWA's Web Push flow.

## Prerequisites

- Node.js 22+
- **iOS**: macOS with Xcode 16+, CocoaPods / Swift Package Manager, and an Apple Developer Team ID
- **Android**: Android Studio Ladybug+ with Android SDK 35 (API 35) and Java 21

## Build & Sync

```bash
cd mobile
npm install

# First-time native platform scaffolding
npm run add:ios
npm run add:android

# Build ../phone/dist and sync web assets + plugins into native projects
npm run sync
```

## Required native manifest additions

1. **iOS**: Merge the keys from `ios-info-additions.plist` into `ios/App/App/Info.plist`, and enable **Background Modes (Audio, Remote notifications)** and **Push Notifications** under **Signing & Capabilities** in Xcode.
2. **Android**: Merge the permissions, `<service>`, and `<intent-filter>` blocks from `android-manifest-additions.xml` into `android/app/src/main/AndroidManifest.xml`, and place your Firebase `google-services.json` in `android/app/` for FCM push delivery.

## Open in Xcode / Android Studio

```bash
npm run open:ios
npm run open:android
```

## Browser PWA compatibility

`phone/src/native-bridge.ts` imports zero `@capacitor/*` packages at build time. When `phone/` is deployed as a standalone web PWA, `isNativeApp()` returns `false` and every native hook degrades cleanly to standard Web APIs (Service Worker Web Push, Screen Wake Lock, and URL query deep links).
