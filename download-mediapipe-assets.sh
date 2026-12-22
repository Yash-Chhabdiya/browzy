#!/usr/bin/env sh
set -eu
mkdir -p assets/mediapipe/wasm
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
npm pack @mediapipe/tasks-vision
tar -xzf mediapipe-tasks-vision-*.tgz
cp package/vision_bundle.mjs "$OLDPWD/assets/mediapipe/vision_bundle.mjs"
cp package/wasm/* "$OLDPWD/assets/mediapipe/wasm/"
curl -L "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" -o "$OLDPWD/assets/mediapipe/hand_landmarker.task"
echo "MediaPipe assets installed locally."
