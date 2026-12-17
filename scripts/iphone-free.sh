#!/usr/bin/env bash
# Builds Alibe and installs it on a plugged-in iPhone, signed with a free
# Apple ID (sign in once in Xcode > Settings > Accounts). The app runs on its
# own, talking to alibe.online, and stops opening after 7 days: run this again.
set -euo pipefail
cd "$(dirname "$0")/../mobile"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
export ALIBE_FREE_SIGNING=1
export EXPO_PUBLIC_API_BASE_URL="${EXPO_PUBLIC_API_BASE_URL:-https://alibe.online/api}"
export EXPO_PUBLIC_WEB_URL="${EXPO_PUBLIC_WEB_URL:-https://alibe.online}"
npx expo prebuild --platform ios --clean --no-install
(cd ios && pod install)
npx expo run:ios --device --configuration Release "$@"
