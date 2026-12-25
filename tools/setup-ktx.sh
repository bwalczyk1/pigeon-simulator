#!/bin/sh
# Unpacks the official Khronos KTX tools into tools/bin without installing them system-wide.
set -eu

VERSION=4.4.2
PACKAGE="KTX-Software-$VERSION-Darwin-$(uname -m).pkg"
BIN="$(cd "$(dirname "$0")" && pwd)/bin"
TARGET="$BIN/ktx-$VERSION"

if [ ! -x "$TARGET/bin/ktx" ]; then
  WORK="$(mktemp -d "$BIN/unpack.XXXXXX")"
  curl -fsSL -o "$WORK/$PACKAGE" "https://github.com/KhronosGroup/KTX-Software/releases/download/v$VERSION/$PACKAGE"
  pkgutil --check-signature "$WORK/$PACKAGE" | head -4
  pkgutil --expand-full "$WORK/$PACKAGE" "$WORK/expanded"
  mkdir -p "$TARGET"

  # The package keeps the executables and the shared library in separate payloads.
  for payload in "$WORK"/expanded/*.pkg/Payload/usr/local; do
    cp -R "$payload/" "$TARGET/"
  done

  rm -r "$WORK"
fi

"$TARGET/bin/ktx" --version
