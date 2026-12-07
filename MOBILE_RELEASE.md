# Coinance Mobile Release Guide (Android APK, Google Play & Apple App Store)

This guide covers building, signing, verifying, and distributing the native **Coinance** mobile apps (`in.coinance.exchange`) from this Capacitor 6 (`@capacitor/core` 6.1.2) codebase. It stays synchronized with the dedicated Download Center (`src/pages/DownloadPage.tsx`), the Download Modal (`src/components/DownloadAppModal.tsx`), and `/downloads/release.json`.

## 1. Environment Variables (`.env`)

Configure these optional variables in `.env` before running `npm run build` to control `DownloadPage.tsx`, `DownloadAppModal.tsx`, and navigation quick links:

```bash
# Direct APK URL (defaults to /downloads/coinance-latest.apk when omitted)
VITE_APK_DOWNLOAD_URL=https://coinance.in/downloads/coinance-latest.apk

# Displayed release version badge (overrides release.json version when set)
VITE_APK_VERSION=v1.0.0

# Store URLs (leave unset while pending review to show Pre-Register / TestFlight info modals)
VITE_PLAY_STORE_URL=https://play.google.com/store/apps/details?id=in.coinance.exchange
VITE_APP_STORE_URL=https://apps.apple.com/app/idYOUR_APP_ID
```

---

## 2. Build & Sync Web Assets

Always run typecheck, lint, production Vite build, and Capacitor sync before creating native binaries:

```bash
npm install
npm run typecheck
npm run lint
npm run build
npx cap sync
```

- `npx cap copy` updates web assets only (`dist/` -> native `assets/public`).
- `npx cap sync` copies `dist/` and updates native Capacitor plugins and CocoaPods.

---

## 3. In-App & Download Center Version Check (`/downloads/release.json`)

Both `src/pages/DownloadPage.tsx` and `src/components/DownloadAppModal.tsx` fetch `/downloads/release.json` with `cache: 'no-store'` and run a live `HEAD` availability check against `VITE_APK_DOWNLOAD_URL || /downloads/coinance-latest.apk`:

- **HTML SPA Fallback Guard**: If the server returns `200 OK` with `content-type: text/html` (typical SPA rewrite when `coinance-latest.apk` has not been uploaded), the Download Center marks the build as **Build Pending** instead of serving an invalid HTML file as an APK.
- **Native In-App Update Check**: Native Capacitor clients can fetch `https://coinance.in/downloads/release.json` at startup and compare `release.versionCode` (Android) or `release.iosBuildNumber` (iOS) against the installed app version to prompt users when a newer signed build is live.

Keep these fields up to date in `public/downloads/release.json` on every release:

| Field | Example | Purpose |
| --- | --- | --- |
| `appName` | `"Coinance"` | Display name shown across Download Center |
| `appId` | `"in.coinance.exchange"` | Android `applicationId` & iOS Bundle ID |
| `version` | `"v1.0.0"` | Semantic release tag (`versionName` / `MARKETING_VERSION`) |
| `versionCode` | `1` | Monotonic Android `versionCode` integer |
| `apkFile` | `"coinance-latest.apk"` | Suggested download filename |
| `downloadPath` | `"/downloads/coinance-latest.apk"` | Default relative APK path |
| `iosAppId` | `"in.coinance.exchange"` | iOS Bundle Identifier |
| `iosBuildNumber` | `1` | Monotonic iOS `CURRENT_PROJECT_VERSION` |
| `testFlightStatus` | `"Pending App Store Connect Review"` | Displayed in Apple Store / TestFlight status modal |
| `playStoreStatus` | `"Pending Play Console Review"` | Displayed in Google Play Pre-Register status modal |
| `minAndroid` / `targetAndroid` | `"Android 5.1 (API 22)+"` / `"Android 14 (API 34)"` | Must match `android/variables.gradle` |
| `minIos` | `"iOS 13.0+"` | Must match `IPHONEOS_DEPLOYMENT_TARGET` in Xcode |
| `signingAlgorithm` | `"RSA-2048 · APK Signature Scheme v2/v3"` | Displayed on Download Center security metadata |
| `sha256` | `"<64-char hex>"` or `null` | SHA-256 digest of `coinance-latest.apk` |
| `notes` | `string[]` | Release changelog bullets rendered in UI |

---

## 4. Android Release Build, Signing & Versioning

### Prerequisites
- JDK 17+ (`keytool` available in `PATH`)
- Android Studio / Android SDK (`compileSdkVersion 34`, `targetSdkVersion 34`, `minSdkVersion 22` — see `android/variables.gradle`)
- App ID: `in.coinance.exchange` (`android/app/build.gradle`)

### Step A: Bump Version Code & Name

Update `versionCode` and `versionName` inside `android/app/build.gradle` before building a new release, and mirror them in `public/downloads/release.json`:

```groovy
defaultConfig {
    applicationId "in.coinance.exchange"
    minSdkVersion rootProject.ext.minSdkVersion
    targetSdkVersion rootProject.ext.targetSdkVersion
    versionCode 1
    versionName "1.0"
}
```

### Step B: Generate a Release Keystore (one-time)

```bash
keytool -genkeypair -v \
  -keystore android/app/coinance-release.keystore \
  -alias coinance-key \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

> Never commit `*.keystore`, `*.jks`, or keystore passwords to git. Store them securely in a password manager or CI secrets.

### Step C: Configure `signingConfigs` in `android/app/build.gradle`

Add a `signingConfigs` block inside `android { ... }` (reading passwords from environment variables or `gradle.properties`) and attach it to `buildTypes.release`:

```groovy
android {
    signingConfigs {
        release {
            storeFile file('coinance-release.keystore')
            storePassword System.getenv("COINANCE_KEYSTORE_PASS")
            keyAlias 'coinance-key'
            keyPassword System.getenv("COINANCE_KEY_PASS")
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }
}
```

### Step D: Build Signed APK & Play Store AAB

```bash
cd android

# 1. Signed Release APK (for direct download on coinance.in)
./gradlew assembleRelease

# 2. Signed Android App Bundle (.aab) (required by Google Play Console)
./gradlew bundleRelease

cd ..
```

Output paths:
- APK: `android/app/build/outputs/apk/release/app-release.apk`
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`

### Step E: Verify Checksum & Publish Direct APK

```bash
cp android/app/build/outputs/apk/release/app-release.apk public/downloads/coinance-latest.apk
shasum -a 256 public/downloads/coinance-latest.apk
apksigner verify --print-certs public/downloads/coinance-latest.apk
```

Record the SHA-256 digest in `public/downloads/release.json` (`sha256`), run `npm run build`, and deploy. Once live, `DownloadPage.tsx` and `DownloadAppModal.tsx` mark the build **APK Ready**.

### Step F: Google Play Store Release Checklist

- [ ] App created in [Google Play Console](https://play.google.com/console) with package ID `in.coinance.exchange`.
- [ ] Play App Signing enrolled and upload key registered.
- [ ] `app-release.aab` built with bumped `versionCode` and verified on a physical Android device.
- [ ] Store listing assets ready (feature graphic, phone/tablet screenshots, privacy policy URL, Data Safety form, Financial Features declaration).
- [ ] Rolled out to **Internal testing** -> **Production** track.
- [ ] Set `VITE_PLAY_STORE_URL` in `.env` and update `playStoreStatus` in `public/downloads/release.json`.

*(Alternatively, open `android/` in Android Studio via `npx cap open android` -> **Build -> Generate Signed Bundle / APK**.)*

---

## 5. iOS Release Build, TestFlight & App Store Review Checklist

### Prerequisites
- macOS with Xcode 15+ and CocoaPods (`sudo gem install cocoapods` or `brew install cocoapods`)
- Active Apple Developer Program account
- Bundle Identifier: `in.coinance.exchange` (`ios/App/App.xcodeproj/project.pbxproj`)
- Minimum Deployment Target: `iOS 13.0+` (`IPHONEOS_DEPLOYMENT_TARGET = 13.0`)

### Step A: Sync & Open Xcode

```bash
npm run build
npx cap sync ios
npx cap open ios
```

### Step B: Configure Signing & Versioning in Xcode

1. Select the **App** target in Xcode -> **Signing & Capabilities**.
2. Select your Apple Developer **Team** and confirm **Bundle Identifier** is `in.coinance.exchange`.
3. Verify **Display Name** is `Coinance` (`ios/App/App/Info.plist`), and bump **Version** (`MARKETING_VERSION`) and **Build** (`CURRENT_PROJECT_VERSION`).

### Step C: Archive & Upload to App Store Connect

1. Set the build destination to **Any iOS Device (arm64)** in the Xcode toolbar.
2. Run **Product -> Archive**.
3. In the Xcode Organizer window, select the new archive and click **Distribute App** -> **App Store Connect** -> **Upload**.

### Step D: TestFlight Distribution Checklist

- [ ] Build processed cleanly in [App Store Connect](https://appstoreconnect.apple.com) -> **TestFlight**.
- [ ] Export compliance (`ITSAppUsesNonExemptEncryption`) answered in `Info.plist` or App Store Connect.
- [ ] Internal testers added and verified on physical iPhone/iPad (safe-area insets, WebSocket live streams, spot/futures order UI).
- [ ] Beta App Description, feedback email, and TestFlight review notes added for External Testing.
- [ ] `testFlightStatus` and `iosBuildNumber` updated in `public/downloads/release.json`.

### Step E: App Store Review Checklist

- [ ] App Privacy ("nutrition labels") completed accurately for authentication, wallet, and analytics data.
- [ ] Financial / crypto exchange compliance disclosures, age rating, and regional availability configured.
- [ ] Demo reviewer account credentials & step-by-step review notes provided if any features require sign-in.
- [ ] Required 6.7" / 6.5" / 5.5" iPhone (and iPad if supported) screenshots, Support URL, and Privacy Policy URL uploaded.
- [ ] Submitted for **App Store Review**; once approved and live, set `VITE_APP_STORE_URL` in `.env` and redeploy.
