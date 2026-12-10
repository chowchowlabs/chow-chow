#!/bin/sh
set -eu
# A verified multilingual base model ships inside the app for offline first use.
destination="$1"
mkdir -p "$(dirname "$destination")"
temporary=$(mktemp "${destination}.XXXXXX")
trap 'rm -f "$temporary"' EXIT
curl --fail --location --retry 3 --silent --show-error \
  'https://huggingface.co/ggerganov/whisper.cpp/resolve/f281eb45af861ab5e5297d23694b7d46e090c02c/ggml-base-q5_1.bin' -o "$temporary"
echo "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898  $temporary" | shasum -a 256 -c -
chmod 644 "$temporary"
mv "$temporary" "$destination"
