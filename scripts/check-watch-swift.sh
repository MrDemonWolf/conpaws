#!/usr/bin/env bash
set -euo pipefail

# SwiftPM tests Foundation logic on macOS. Check each watchOS entry point
# separately, including the shared sources and the Debug-only SwiftUI previews.
cd "$(dirname "$0")/../apps/native/targets"
sdk=$(xcrun --sdk watchsimulator --show-sdk-path)
# Match the minimum version in both expo-target.config.js files.
minimum=10.0
target="$(uname -m)-apple-watchos${minimum}-simulator"
scratch=$(mktemp -d "${TMPDIR:-/tmp}/conpaws-watch.XXXXXX")
cleanup() {
  for file in "$scratch"/*; do
    if [[ -f "$file" ]]; then unlink "$file"; fi
  done
  rmdir "$scratch"
}
trap cleanup EXIT

check_watch_target() {
  local folder=$1 module=$2 bundle=$3
  shift 3
  local symbols="$scratch/$module.swift"
  echo "Checking $module ($target)"

  # Xcode supplies typed colors such as .widgetBackground from the target's assets.
  xcrun --sdk watchsimulator actool "$folder/Assets.xcassets" --compile "$scratch" \
    --platform watchsimulator --target-device watch --minimum-deployment-target "$minimum" \
    --bundle-identifier "$bundle" --generate-swift-asset-symbols "$symbols" \
    --output-format human-readable-text

  # One compiler pass per target avoids re-parsing all shared sources for each file.
  xcrun swiftc -typecheck -whole-module-optimization -parse-as-library -swift-version 5 \
    -D DEBUG -sdk "$sdk" -target "$target" -module-name "$module" "$@" \
    "$symbols" _shared/*.swift "$folder"/*.swift
}

watch_bundle=com.mrdemonwolf.conpaws.watchkitapp
check_watch_target watch ConPawsWatch "$watch_bundle"
check_watch_target watch-widget ConPawsWatchWidgetExtension "$watch_bundle.widgets" -application-extension
