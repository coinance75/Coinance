# Coinance Mobile Release Guide (Android APK, Google Play & Apple App Store)

This guide covers building, signing, and distributing the native **Coinance** mobile apps (`in.coinance.exchange`) from this Capacitor 6 codebase.

## 1. Environment Variables (`.env`)

Configure these optional variables in `.env` before running `npm run build` to control the website Download Center (`src/components/DownloadAppModal.tsx`) and navigation quick links:

```bash
# Direct APK URL (defaults to /downloads/coinance-latest.apk when omitted)
VITE_APK_DOWNLOAD_URL=https://coinance.in/downloads/coinance-latest.apk

# Displayed release version badge (defaults to v1.0.0)
VITE_APK_VERSION=v1.0.0

# Store URLs (leave unset while pending review to show Pre-Register / Store Review UI)
VITE_PLAY_STORE_URL=https://play.google.com/store/apps/details?id=in.coinance.exchange
VITE_APP_STORE_URL=https://apps.apple.com/app/idYOUR_APP_ID
```

---

## 2. Build & Sync Web Assets

Always run typecheck, production Vite build, and Capacitor sync before creating native binaries:

```bash
npm install
npm run typecheck
npm run build
npx cap sync
```

- `npx cap copy` updates web assets only (`dist/` -> native `assets/public`).
- `npx cap sync` copies `dist/` and updates native Capacitor plugins/pods.

---

## 3. Android Release Build (Signed APK & Play Store AAB)

### Prerequisites
- JDK 17+ (`keytool` available in `PATH`)
- Android Studio / Android SDK (Compile & Target SDK 34, Min SDK 22 — see `android/variables.gradle`)
- App ID: `in.coinance.exchange` (`android/app/build.gradle`)

### Step A: Generate a Release Keystore (one-time)

```bash
keytool -genkeypair -v \
  -keystore android/app/coinance-release.keystore \
  -alias coinance-key \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

> Never commit `*.keystore`, `*.jks`, or keystore passwords to git. Store them securely in a password manager or CI secrets.

### Step B: Configure `signingConfigs` in `android/app/build.gradle`

Add a `signingConfigs` block inside `android { ... }` (reading passwords from `gradle.properties` or environment variables) and attach it to `buildTypes.release`:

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

### Step C: Build Signed APK (Direct Website Download) & AAB (Google Play Store)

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

### Step D: Publish Direct APK to the Website

Copy the signed release APK into `public/downloads/coinance-latest.apk`, update `public/downloads/release.json` if the version changed, rebuild, and deploy:

```bash
cp android/app/build/outputs/apk/release/app-release.apk public/downloads/coinance-latest.apk
npm run build
```

Once deployed, the APK is served at `https://coinance.in/downloads/coinance-latest.apk` and the Download Center automatically marks it **APK Ready** via its live `HEAD` check.

### Step E: Upload AAB to Google Play Console

1. Open [Google Play Console](https://play.google.com/console) -> **Create app** (`in.coinance.exchange`).
2. Upload `android/app/build/outputs/bundle/release/app-release.aab` to **Internal testing** or **Production**.
3. Once published, set `VITE_PLAY_STORE_URL` in `.env` and redeploy.

*(Alternatively, open `android/` in Android Studio via `npx cap open android` -> **Build -> Generate Signed Bundle / APK**.)*

---

## 4. iOS Release Build (Xcode & Apple App Store Connect)

### Prerequisites
- macOS with Xcode 15+ and CocoaPods (`sudo gem install cocoapods` or `brew install cocoapods`)
- Active Apple Developer Program account
- Bundle Identifier: `in.coinance.exchange` (`ios/App/App.xcodeproj/project.pbxproj`)

### Step A: Sync & Open Xcode

```bash
npm run build
npx cap sync ios
npx cap open ios
```

### Step B: Configure Signing & Capabilities in Xcode

1. Select the **App** target in Xcode -> **Signing & Capabilities**.
2. Select your Apple Developer **Team** and confirm **Bundle Identifier** is `in.coinance.exchange`.
3. Verify **Display Name** is `Coinance` (`ios/App/App/Info.plist`), and bump **Version** (`MARKETING_VERSION`) / **Build** (`CURRENT_PROJECT_VERSION`).

### Step C: Archive & Distribute to App Store Connect

1. Set the build destination to **Any iOS Device (arm64)** in the Xcode toolbar.
2. Run **Product -> Archive**.
3. In the Xcode Organizer window, select the new archive and click **Distribute App** -> **App Store Connect** -> **Upload**.
4. In [App Store Connect](https://appstoreconnect.apple.com), distribute via **TestFlight** or submit for **App Store Review**.
5. Once live, set `VITE_APP_STORE_URL` in `.env` and redeploy.
