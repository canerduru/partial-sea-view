# Partial Sea View — iOS / TestFlight Guide

The native iOS wrapper lives in `ios/` using **Capacitor 9** with **Swift Package Manager** (zero CocoaPods required). It wraps the exact same `dist-ios/` web build with:

- Edge-to-edge fullscreen (`UIStatusBarHidden`, `StatusBar.hide()`, `contentInset: 'never'`, zero URL bar or browser chrome)
- Native `AVAudioSession` (`.playback` category) so Web Audio plays reliably even with the iPhone Silent Switch on
- Native **Taptic Engine** haptics via `@capacitor/haptics` on impacts, collapses, upgrades, worker strikes, and endings
- Separate Bundle ID: **`com.canerduru.partialseaview`** (completely isolated from any other Xcode/Expo/TestFlight projects)

## Optional One-Time CLI Setup

If `xcode-select -p` points to `/Library/Developer/CommandLineTools`, switch it to Xcode once in Terminal:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```

*(The project npm scripts already set `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`, so syncing works even without changing the global setting.)*

## Syncing After Web/Game Changes

Whenever you update game code under `src/` or assets under `public/`:

```bash
npm run ios:sync
```

This builds `dist-ios/` (`tools/release/package.mjs ios`), strips host-only `_headers` and `blockout.glb`, and runs `cap sync ios`.

## Opening & Running on Your iPhone (USB)

1. Open the Xcode project:
   ```bash
   npm run ios:open
   ```
2. In Xcode, select the **App** project in the left sidebar → **App** target → **Signing & Capabilities**.
3. Check **Automatically manage signing**, choose your Apple Developer **Team**, and verify **Bundle Identifier** is `com.canerduru.partialseaview`.
4. Connect your iPhone via USB (trust the Mac & enable Developer Mode on iOS if prompted), select your iPhone as the run destination, and press **Play (`⌘R`)**.

## Uploading to TestFlight

1. First time only: in **App Store Connect** (`appstoreconnect.apple.com`), create a new app record with Bundle ID `com.canerduru.partialseaview` (separate from any other Expo/TestFlight app).
2. In Xcode, set run destination to **Any iOS Device (arm64)**.
3. Click **Product → Archive**.
4. When Organizer opens, click **Distribute App → App Store Connect → Upload**.
5. Wait ~5–15 minutes for processing, then install on your iPhone via the **TestFlight** app.

## App Store Notes

- TestFlight works with the current 3–5 minute demo right away.
- Before submitting for public App Store review, add extra rooms/floors/content to avoid Apple Guideline 4.2 (*Minimum Functionality*).
- `ITSAppUsesNonExemptEncryption` is set to `false` (no custom encryption).
