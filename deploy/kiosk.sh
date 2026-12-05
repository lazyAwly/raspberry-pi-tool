#!/bin/sh
# Chromium im Vollbild-Kiosk auf die Tab-App. Läuft mit X11 und Wayland (labwc), nur einmal gleichzeitig.
# Nicht in der Einrichtungs-Sitzung des Raspberry-Pi-Assistenten starten.
[ "$(id -un)" = "rpi-first-boot-wizard" ] && exit 0
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/ukulele-kiosk.lock"
flock -n 9 || exit 0
# Auf dem Image wird Chromium beim ersten Start mit Internet nachinstalliert: so lange warten.
while ! CHROME=$(command -v chromium || command -v chromium-browser); do sleep 5; done
if [ -n "$DISPLAY" ] && command -v xset >/dev/null 2>&1; then xset s off; xset -dpms; xset s noblank; fi
until curl -s -o /dev/null http://localhost:8080; do sleep 1; done
# Stürzt der Browser ab (oder friert ein und wird beendet), startet er nach 3 Sekunden neu.
while true; do
  "$CHROME" --kiosk --noerrdialogs --disable-infobars --disable-session-crashed-bubble --incognito --password-store=basic \
    --autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream \
    "http://localhost:8080/?idle=5"
  sleep 3
  until curl -s -o /dev/null http://localhost:8080; do sleep 1; done
done
