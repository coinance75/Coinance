# Coinance Mobile Downloads (`public/downloads/`)

Static assets in this directory are served directly from `/downloads/*` by Vite (`https://coinance.in/downloads/...`) and read by both the dedicated Download Center (`src/pages/DownloadPage.tsx`) and the quick Download Modal (`src/components/DownloadAppModal.tsx`).

## Hosting the Signed Android APK

1. Build and sign the release APK (`./gradlew assembleRelease`) following [`MOBILE_RELEASE.md`](../../MOBILE_RELEASE.md).
2. Copy the signed APK into this directory as:
   ```text
   public/downloads/coinance-latest.apk
   ```
3. Compute the SHA-256 checksum and verify the APK signature:
   ```bash
   # macOS
   shasum -a 256 public/downloads/coinance-latest.apk

   # Linux
   sha256sum public/downloads/coinance-latest.apk

   # Verify Android v2/v3 signature & signer certificate
   apksigner verify --print-certs public/downloads/coinance-latest.apk
   ```
4. Update `public/downloads/release.json` with the matching release metadata (`version`, `versionCode`, `sha256`, `signingAlgorithm`, `testFlightStatus`, `playStoreStatus`, and `notes`).
5. Rebuild and deploy the web app (`npm run build`). The APK will be served at:
   ```text
   https://coinance.in/downloads/coinance-latest.apk
   ```
   and the Download Center will automatically switch from **Build Pending** to **APK Ready** via its live `HEAD` check.

## Verifying a Downloaded APK

Users and release engineers can verify an installed or downloaded binary against `release.json`:

```bash
shasum -a 256 coinance-latest.apk
```

Confirm the resulting 64-character hex digest matches `sha256` in `/downloads/release.json` before installing on Android.

## Hosting Externally (`VITE_APK_DOWNLOAD_URL`)

> **Note:** `*.apk` binaries are large and are typically hosted on GitHub Releases, S3, or Cloudflare R2 instead of committed to git. To distribute via an external CDN or release URL without placing the binary in `public/downloads/`, set `VITE_APK_DOWNLOAD_URL` in `.env` (along with optional `VITE_APK_VERSION`, `VITE_PLAY_STORE_URL`, and `VITE_APP_STORE_URL`).
