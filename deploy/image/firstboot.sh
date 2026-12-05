#!/bin/sh
# Installiert beim ersten Start mit Internet den Browser (das Raspberry-Pi-OS-Image bringt keinen mit).
set -e
FLAG=/var/lib/ukulele-browser-ok
if command -v chromium >/dev/null 2>&1; then touch "$FLAG"; exit 0; fi
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y chromium
touch "$FLAG"
