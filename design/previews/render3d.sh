#!/bin/bash
# usage: render3d.sh page [query] [outname]  (WebGL via SwiftShader, 1440x900)
cd "$(dirname "$0")"
OUT=${3:-$1}
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --enable-webgl --hide-scrollbars --window-size=1440,900 --virtual-time-budget=${BUDGET:-14000} --force-device-scale-factor=1 --screenshot="$(pwd -W)/shots/$OUT.png" "file:///$(pwd -W)/$1.html$2" >/dev/null 2>&1
ls -la shots/$OUT.png
