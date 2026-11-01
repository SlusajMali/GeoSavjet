#!/bin/bash
# usage: render.sh page [width height] [query] [outname]
cd "$(dirname "$0")"
W=${2:-1440}; H=${3:-900}; Q=${4:-}; OUT=${5:-$1}
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --user-data-dir="$(mktemp -d)" --disable-gpu --hide-scrollbars --window-size=$W,$H --virtual-time-budget=${BUDGET:-9000} --force-device-scale-factor=1 --screenshot="$(pwd -W)/shots/$OUT.png" "file:///$(pwd -W)/$1.html$Q" >/dev/null 2>&1
ls -la shots/$OUT.png
