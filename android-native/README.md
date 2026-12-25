# Android APK Packaging & Dual-Screen Guide (LumenMap Studio)

This folder contains the native Kotlin bridge files and checklist to build a **personal / sideloadable offline Capacitor Android APK** (`com.lumenmap.studio`).

## What the Native Bridge Adds
- **True Extended Dual-Screen Output (USB-C HDMI):** Controls stay on your phone/tablet while a clean hardware-accelerated `#000000` projection feed renders on the connected HDMI projector.
- **Keep Screen Awake (`FLAG_KEEP_SCREEN_ON`):** Prevents your phone from dimming or locking during live shows, synced with **Settings → Keep Screen Awake**.
- **Real Wireless Display Scanning:** Uses Android `NsdManager` (mDNS) + `MediaRouter` to list real nearby wireless displays and Chromecast/AirPlay receivers.
- **Offline Storage & Safe-Area Ready:** IndexedDB stores large videos/images safely off `localStorage`, and `viewport-fit=cover` + safe-area CSS respect notches and gesture pills.

---

## Step 1 — Build & Sync the Capacitor Android Project

On your PC (with Node.js + Android Studio installed):

```bash
npm install
npm install -D @capacitor/cli @capacitor/android
npm run build
npx cap add android   # skip if android/ already exists
npx cap sync android
```

---

## Step 2 — Copy Native Kotlin Files

Copy both files into your Android app package folder matching `appId: "com.lumenmap.studio"`:
- `android-native/ProjectorPresentation.kt` → `android/app/src/main/java/com/lumenmap/studio/ProjectorPresentation.kt`
- `android-native/MainActivity.kt` → `android/app/src/main/java/com/lumenmap/studio/MainActivity.kt`

---

## Step 3 — Update `android/app/src/main/AndroidManifest.xml`

Ensure these permissions are listed inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
<uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
```

---

## Step 4 — Generate App Icon & Splash Screen (Optional)

To generate adaptive launcher icons and a matching `#161424` splash screen from LumenMap's icon:
```bash
npm install -D @capacitor/assets
npx capacitor-assets generate --android
```

---

## Step 5 — Build the Sideloadable APK in Android Studio

```bash
npx cap open android
```

Then in Android Studio:
- **Debug / Sideload APK:** `Build → Build Bundle(s) / APK(s) → Build APK(s)`
- Copy the generated `app-debug.apk` to your phone and install it (allow "Install unknown apps" for your file manager).

---

## Real-Device Smoke Test Checklist

1. **Offline Cold Boot:** Turn on Airplane Mode, launch LumenMap → splash fades cleanly to Home with no blank white screen.
2. **Safe Areas:** Check top header and bottom action bars clear the camera cutout / status bar and bottom gesture pill.
3. **Box Builder Joystick:** Open Editor → `+` → `Box`, test the spring-back joystick, Rotate, Scale, Width/Height/Depth sliders, then tap `OK` to verify 5 mapped wall faces.
4. **Heavy Media Persistence:** Import a large image or video loop, save the project, force-close the app, reopen → confirm media reloads cleanly from IndexedDB.
5. **Hardware Back Button:** Verify Back closes open modals → exits Box/Cube Builder → exits Mirror Blackout (returning to Home or Editor where launched) → returns Editor to Home → asks to tap Back again before exiting.
6. **Keep Screen Awake:** Leave the editor/projection open for 2+ minutes and verify the screen stays lit while enabled.
7. **USB-C HDMI Test:** Plug a DisplayPort Alt Mode USB-C→HDMI adapter into your projector/monitor → verify the projector indicator turns emerald **Connected** automatically and unplugging turns it off immediately.
