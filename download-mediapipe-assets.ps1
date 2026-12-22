$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force assets/mediapipe/wasm | Out-Null
$tmp = Join-Path $env:TEMP ("browzy-mediapipe-" + [guid]::NewGuid())
New-Item -ItemType Directory -Force $tmp | Out-Null
Push-Location $tmp
try {
  npm pack @mediapipe/tasks-vision
  tar -xzf (Get-ChildItem mediapipe-tasks-vision-*.tgz).Name
  Copy-Item package/vision_bundle.mjs "$PSScriptRoot/assets/mediapipe/vision_bundle.mjs"
  Copy-Item package/wasm/* "$PSScriptRoot/assets/mediapipe/wasm/" -Recurse
  Invoke-WebRequest "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" -OutFile "$PSScriptRoot/assets/mediapipe/hand_landmarker.task"
} finally { Pop-Location; Remove-Item $tmp -Recurse -Force }
Write-Host "MediaPipe assets installed locally."
