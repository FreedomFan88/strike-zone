#!/bin/bash
# Build + sign Strike Zone (WebView wrapper around ./assets).
# Usage: ./build.sh [versionCode] [versionName] [out.apk]     default: 31 29 StrikeZone.apk
# Required environment (nothing secret is stored in this repo):
#   ANDROID_HOME  Android SDK with platform android-34 and build-tools 34.0.0
#   JAVA_HOME     JDK 11+ (optional if javac is on PATH)
#   KEYSTORE      path to YOUR signing keystore    KEY_ALIAS  its alias
#   KS_PASS       keystore password                KEY_PASS   key password (defaults to KS_PASS)
set -euo pipefail
VC=${1:-31}; VN=${2:-29}; OUT=$(realpath -m "${3:-StrikeZone.apk}")
: "${ANDROID_HOME:?set ANDROID_HOME}"; : "${KEYSTORE:?set KEYSTORE}"; : "${KEY_ALIAS:?set KEY_ALIAS}"; : "${KS_PASS:?set KS_PASS}"; : "${KEY_PASS:=$KS_PASS}"
export KS_PASS KEY_PASS
[ -n "${JAVA_HOME:-}" ] && export PATH="$JAVA_HOME/bin:$PATH"
R="$(cd "$(dirname "$0")" && pwd)"; cd "$R"; B=$R/build
BT=$ANDROID_HOME/build-tools/34.0.0; AJ=$ANDROID_HOME/platforms/android-34/android.jar
# assets/index.html is generated from src/head.html + src/mid.html + src/main.js
python3 -c "
h=open('src/head.html').read();mid=open('src/mid.html').read();m=open('src/main.js').read();open('assets/index.html','w').write(h+mid+m)"
rm -rf "$B" && mkdir -p "$B/gen" "$B/cls"
"$BT/aapt2" compile --dir res -o "$B/res.zip"
"$BT/aapt2" link -o "$B/base.apk" -I "$AJ" --manifest android/AndroidManifest.xml -A assets --java "$B/gen" --version-code "$VC" --version-name "$VN" --min-sdk-version 21 --target-sdk-version 33 "$B/res.zip"
javac -nowarn -source 8 -target 8 -bootclasspath "$AJ" -classpath "$AJ" -d "$B/cls" "$B/gen/com/abby/bowling/R.java" android/src/com/abby/bowling/MainActivity.java android/src/com/abby/bowling/SzNet.java
"$BT/d8" --min-api 21 --lib "$AJ" --output "$B" $(find "$B/cls" -name '*.class')
cd "$B" && cp base.apk u.apk && python3 -c "
import zipfile;z=zipfile.ZipFile('u.apk','a',zipfile.ZIP_DEFLATED);z.write('classes.dex','classes.dex');z.close()"
"$BT/zipalign" -f -p 4 u.apk a.apk
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" --ks-pass env:KS_PASS --key-pass env:KEY_PASS --out "$OUT" a.apk
"$BT/apksigner" verify "$OUT" && echo VERIFIED
ls -la "$OUT"
