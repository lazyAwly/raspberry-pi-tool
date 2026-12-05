#!/bin/sh
# Lädt ein Feuer-Video in static/media/.   Nutzung: sh deploy/fetch-fire-video.sh <direkte-URL-zur-mp4>
# Kostenlose Videos z.B. auf pexels.com / pixabay.com ("fireplace", 1080p, MP4) – Lizenz dort prüfen.
set -e
[ -n "$1" ] || { echo "Nutzung: $0 <URL zur .mp4>"; exit 1; }
cd "$(dirname "$0")/../static/media"
curl -L --fail -o "kamin-$(date +%s).mp4" "$1"
ls -lh .
