# ContestX for Android

Android 8 or later and an updated Android System WebView are required. The bundled interface uses the Render site's public schedule, with direct public provider requests when records are stale or unavailable. Seven platforms are supported. Coverage is limited by the lists each provider publishes. HackerRank uses the first 20 public results, Kattis excludes events over 31 days, and the four additional providers ignore events more than a year away.

## Build on Windows

Install JDK 17 and Android SDK platform 36 with build-tools 36.0.0. Set JAVA_HOME and ANDROID_HOME. Run from android in PowerShell.

```powershell
./build.ps1
node --test schedule.test.mjs
```

The script builds a debug-signed test APK. For a release bundle, use Google's bundletool 1.18.2 and a private signing directory outside version control.

```powershell
./bundle.ps1 -Bundletool C:/tools/bundletool.jar -Keys C:/private/ContestX
```

On the first run this creates a new upload key and a password encrypted with Windows DPAPI. Use the same directory and Windows account on every release. Back up the key and its password in a separate secure vault before publishing. Increment versionCode before each subsequent upload. Never commit signing material.

## Behavior

- Schedule refresh runs on launch, on demand, and while the app is active. Search and bookmarks are local. Website account sync is not included.
- Tap a bell to schedule a reminder, then choose a common lead time in Alerts. Android may delay inexact alarms. Open the app to pick up rescheduled rounds. Uninstalling erases local data.
- The app links to /android-privacy on the production website. Deploy the web change before publishing.
- Before release test on a real phone, including notification permission denial, offline launch, a reboot, battery saving, cancellation, and opening contest links.
