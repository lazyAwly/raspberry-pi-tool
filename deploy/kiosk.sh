#!/bin/sh
# Chromium im Vollbild-Kiosk, Bildschirm bleibt an. Wird beim Desktop-Login gestartet.
xset s off; xset -dpms; xset s noblank
until curl -s http://localhost:8080 >/dev/null; do sleep 1; done
exec chromium-browser --kiosk --noerrdialogs --disable-infobars --incognito \
  --autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream "http://localhost:8080/?idle=5"
