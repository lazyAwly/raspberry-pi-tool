#!/bin/sh
# Auf dem Pi ausführen:  sudo sh deploy/install.sh   (Repo liegt in /home/pi/raspberry-pi-tool)
set -e
cd "$(dirname "$0")/.."
install -m 644 deploy/ukulele-tabs.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now ukulele-tabs
chmod +x deploy/kiosk.sh
mkdir -p /home/pi/.config/autostart
cat > /home/pi/.config/autostart/ukulele-kiosk.desktop <<DESK
[Desktop Entry]
Type=Application
Name=Ukulele Kiosk
Exec=/home/pi/raspberry-pi-tool/deploy/kiosk.sh
DESK
chown -R pi:pi /home/pi/.config/autostart
echo "Fertig. Neustart (sudo reboot) startet Kiosk + Server."
