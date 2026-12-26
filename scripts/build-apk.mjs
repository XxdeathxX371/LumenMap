#!/usr/bin/env node
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const nativeDir = path.join(rootDir, 'android-native');
const javaPkgDir = path.join(androidDir, 'app', 'src', 'main', 'java', 'com', 'lumenmap', 'studio');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');

const args = new Set(process.argv.slice(2));
const syncOnly = args.has('--sync-only');
const isRelease = args.has('--release');

function run(cmd, cwd = rootDir) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

function ensureManifestPermissions() {
  if (!fs.existsSync(manifestPath)) {
    console.warn('Warning: AndroidManifest.xml not found; skipping permission patch.');
    return;
  }
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />',
    '<uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  const missing = requiredPermissions.filter((line) => {
    const match = line.match(/android:name="([^"]+)"/);
    return match ? !xml.includes(match[1]) : !xml.includes(line);
  });

  if (missing.length > 0) {
    xml = xml.replace(
      /(<manifest[^>]*>)/,
      `$1\n    ${missing.join('\n    ')}`,
    );
  }

  if (!xml.includes('android:usesCleartextTraffic=')) {
    xml = xml.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
  }
  if (!xml.includes('android:hardwareAccelerated=')) {
    xml = xml.replace('<application', '<application\n        android:hardwareAccelerated="true"');
  }
  if (!xml.includes('AudioLoopbackService')) {
    xml = xml.replace(
      '</application>',
      '        <service\n            android:name=".AudioLoopbackService"\n            android:exported="false"\n            android:foregroundServiceType="mediaProjection" />\n    </application>',
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('✓ Patched AndroidManifest.xml with stage permissions and hardware acceleration.');
}

function ensureKotlinGradleSupport() {
  const rootGradlePath = path.join(androidDir, 'build.gradle');
  const appGradlePath = path.join(androidDir, 'app', 'build.gradle');

  if (fs.existsSync(rootGradlePath)) {
    let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
    if (!rootGradle.includes('kotlin-gradle-plugin')) {
      rootGradle = rootGradle.replace(
        /(classpath\s+['"]com\.android\.tools\.build:gradle:[^'"]+['"])/,
        `$1\n        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21'`,
      );
      fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    }
  }

  if (fs.existsSync(appGradlePath)) {
    let appGradle = fs.readFileSync(appGradlePath, 'utf8');
    if (!appGradle.includes('org.jetbrains.kotlin.android')) {
      appGradle = appGradle.replace(
        /(apply\s+plugin:\s*['"]com\.android\.application['"])/,
        `$1\napply plugin: 'org.jetbrains.kotlin.android'`,
      );
    }
    if (!appGradle.includes('kotlinOptions')) {
      appGradle = appGradle.replace(
        /(buildTypes\s*\{[\s\S]*?\n\s*\})/,
        `$1\n    kotlinOptions {\n        jvmTarget = '21'\n    }`,
      );
    }
    fs.writeFileSync(appGradlePath, appGradle, 'utf8');
  }
  console.log('✓ Verified Kotlin Android Gradle configuration in ./android');
}

function copyNativeBridgeFiles() {
  if (!fs.existsSync(nativeDir)) return;
  fs.mkdirSync(javaPkgDir, { recursive: true });
  const legacyJavaMain = path.join(javaPkgDir, 'MainActivity.java');
  if (fs.existsSync(legacyJavaMain)) {
    fs.unlinkSync(legacyJavaMain);
    console.log(`✓ Removed conflicting ${path.relative(rootDir, legacyJavaMain)}`);
  }
  for (const file of ['MainActivity.kt', 'ProjectorPresentation.kt', 'AudioLoopbackService.kt']) {
    const src = path.join(nativeDir, file);
    const dst = path.join(javaPkgDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dst);
      console.log(`✓ Synced ${file} -> ${path.relative(rootDir, dst)}`);
    }
  }
}

function hasAndroidBuildTools() {
  const javaCheck = spawnSync('java', ['-version'], { stdio: 'ignore' });
  if (javaCheck.status !== 0) return false;
  const sdkEnv = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (sdkEnv && fs.existsSync(sdkEnv)) return true;
  const localProps = path.join(androidDir, 'local.properties');
  if (fs.existsSync(localProps) && /sdk\.dir\s*=/.test(fs.readFileSync(localProps, 'utf8'))) {
    return true;
  }
  return false;
}

function main() {
  run('npm run build');

  if (!fs.existsSync(androidDir)) {
    run('npx cap add android');
  } else {
    run('npx cap sync android');
  }

  copyNativeBridgeFiles();
  ensureKotlinGradleSupport();
  ensureManifestPermissions();
  run('npx cap copy android');

  if (syncOnly) {
    console.log('\n✓ Android project synced cleanly in ./android');
    return;
  }

  if (!hasAndroidBuildTools()) {
    console.log('\n⚠ Android SDK / Java JDK not detected in this environment.');
    console.log('Your complete Capacitor Android project is ready inside ./android.');
    console.log('To generate app-debug.apk on your PC/Mac with Android Studio installed, run:');
    console.log('  npm run apk:build');
    console.log('Or open ./android directly in Android Studio → Build → Build APK(s).');
    return;
  }

  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  const task = isRelease ? 'assembleRelease' : 'assembleDebug';
  run(`${gradlew} ${task}`, androidDir);

  const apkRel = isRelease
    ? 'android/app/build/outputs/apk/release/app-release-unsigned.apk'
    : 'android/app/build/outputs/apk/debug/app-debug.apk';
  console.log(`\n✓ APK compiled successfully: ${apkRel}`);
}

main();
