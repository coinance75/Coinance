# Coinance Mobile Downloads (`public/downloads/`)

Static assets in this directory are served directly from `/downloads/*` by Vite (`https://coinance.in/downloads/...`).

## Hosting the Android APK

1. Build a signed release APK following [`MOBILE_RELEASE.md`](../../MOBILE_RELEASE.md).
2. Copy the signed APK into this directory as:
   ```text
   public/downloads/coinance-latest.apk
   ```
3. Update `public/downloads/release.json` (`version`, `versionCode`, `minAndroid`, and `notes`) if needed.
4. Rebuild and deploy the web app (`npm run build`). The APK will be available at:
   ```text
   https://coinance.in/downloads/coinance-latest.apk
   ```

> **Note:** `*.apk` binaries are typically large and may be hosted externally on GitHub Releases, S3, or Cloudflare R2 instead of committed to git. To use an external CDN or release URL without placing the file here, set `VITE_APK_DOWNLOAD_URL` in `.env` (and optionally `VITE_APK_VERSION`, `VITE_PLAY_STORE_URL`, `VITE_APP_STORE_URL`).
