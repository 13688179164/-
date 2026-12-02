#!/usr/bin/env bash
# 一键重新打包安卓安装包（资源内置，非薄壳）
# 发布新版本前：先把 android/app/build.gradle 的 versionCode +1，versionName 改成新版本号。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

"$ROOT/sync-web.sh"
npx cap sync android

export JAVA_HOME="$(mise where java@21 2>/dev/null || mise where java@17.0.20+101 2>/dev/null || mise where java@17)"
export ANDROID_HOME=/opt/android-sdk
echo "sdk.dir=/opt/android-sdk" > "$ROOT/android/local.properties"
export GRADLE_OPTS="-Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=18080 -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=18080"

cd "$ROOT/android"
gradle assembleRelease --no-daemon

OUT="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
VER="$(grep -m1 'versionName' "$ROOT/android/app/build.gradle" | sed -E 's/.*"([^"]+)".*/\1/')"
cp "$OUT" "/workspace/GOODWORK-Android-v${VER}.apk"
mkdir -p /workspace/goodwork-auth-preview/download
cp "$OUT" /workspace/goodwork-auth-preview/download/GOODWORK.apk
echo "APK: /workspace/GOODWORK-Android-v${VER}.apk"
echo "下载地址: https://37l9gib3n8sziipttw9.traesite.cn/download/GOODWORK.apk（重新部署网页后生效）"
