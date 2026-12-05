#!/bin/bash
# Baut ein SD-Karten-Image: offizielles Raspberry Pi OS (64-bit, Desktop) + diese App mit Autostart.
# Braucht root, xz, losetup, curl, python3.   Nutzung: sudo tools/build-image.sh [basis.img.xz] [ausgabeordner]
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen"; exit 1; }
REPO="$(cd "$(dirname "$0")/.." && pwd)"
BASE_XZ="${1:-}"
OUT="${2:-$REPO/dist}"
WORK="$(mktemp -d)"
MNT="$WORK/root"; mkdir -p "$MNT" "$OUT"
LOOP=""
cleanup() { mountpoint -q "$MNT" && umount "$MNT"; [ -n "$LOOP" ] && losetup -d "$LOOP"; rm -rf "$WORK"; }
trap cleanup EXIT

if [ -z "$BASE_XZ" ]; then
  URL=$(curl -sIL -o /dev/null -w '%{url_effective}' https://downloads.raspberrypi.com/raspios_arm64_latest)
  echo "Lade $URL"
  curl -sL -o "$WORK/base.img.xz" "$URL"
  curl -sL "$URL.sha256" | (cd "$WORK" && sed 's|  .*|  base.img.xz|' | sha256sum -c -)
  BASE_XZ="$WORK/base.img.xz"
  BASE_NAME="$(basename "$URL" .img.xz)"
else
  BASE_NAME="$(basename "$BASE_XZ" .img.xz)"
fi

echo "Entpacke Basis-Image …"
xz -dc "$BASE_XZ" > "$WORK/pi.img"

# Root-Partition (2.) aus der MBR lesen und per Offset einbinden (kein udev nötig)
read -r OFFSET SIZE < <(python3 - "$WORK/pi.img" <<'PY'
import struct, sys
b = open(sys.argv[1], "rb").read(512)
s, n = struct.unpack("<II", b[446 + 16 + 8:446 + 16 + 16])
print(s * 512, n * 512)
PY
)
LOOP=$(losetup -f --show -o "$OFFSET" --sizelimit "$SIZE" "$WORK/pi.img")
mount "$LOOP" "$MNT"
[ -d "$MNT/etc/systemd/system" ] || { echo "Root-Partition nicht gefunden"; exit 1; }

echo "Installiere App nach /opt/ukulele …"
APP="$MNT/opt/ukulele"; mkdir -p "$APP"
tar -C "$REPO" --exclude=.git --exclude=dist --exclude=__pycache__ --exclude=data --exclude='static/media/*' -cf - . | tar -C "$APP" -xf -
mkdir -p "$APP/data" "$APP/static/media"
touch "$APP/static/media/.gitkeep"
chown -R 0:0 "$APP"
chown -R 65534:65534 "$APP/songs" "$APP/data"   # Dienst läuft als 'nobody' und muss Songs/Einstellungen speichern
chmod 1777 "$APP/static/media"                  # Videos kann jeder Benutzer hineinlegen
chmod +x "$APP/server.py" "$APP"/deploy/*.sh "$APP"/deploy/image/*.sh

SYS="$MNT/etc/systemd/system"
install -m 644 "$REPO/deploy/image/ukulele-tabs.service" "$REPO/deploy/image/ukulele-firstboot.service" "$REPO/deploy/image/ukulele-media.service" "$REPO/deploy/image/ukulele-update.service" "$REPO/deploy/image/ukulele-update.path" "$SYS/"
mkdir -p "$SYS/multi-user.target.wants"
ln -sf /etc/systemd/system/ukulele-tabs.service "$SYS/multi-user.target.wants/ukulele-tabs.service"
ln -sf /etc/systemd/system/ukulele-firstboot.service "$SYS/multi-user.target.wants/ukulele-firstboot.service"
ln -sf /etc/systemd/system/ukulele-media.service "$SYS/multi-user.target.wants/ukulele-media.service"
ln -sf /etc/systemd/system/ukulele-update.path "$SYS/multi-user.target.wants/ukulele-update.path"
mkdir -p "$MNT/etc/xdg/autostart"
install -m 644 "$REPO/deploy/image/ukulele-kiosk.desktop" "$MNT/etc/xdg/autostart/"
echo "ukulele-tabs $(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo unknown) auf $BASE_NAME" > "$MNT/etc/ukulele-image-release"

sync; umount "$MNT"; losetup -d "$LOOP"; LOOP=""
NAME="ukulele-pi-$BASE_NAME"
echo "Komprimiere → $OUT/$NAME.img.xz (dauert einige Minuten) …"
xz -T0 -6 -c "$WORK/pi.img" > "$OUT/$NAME.img.xz"
(cd "$OUT" && sha256sum "$NAME.img.xz" > "$NAME.img.xz.sha256")
ls -lh "$OUT/$NAME.img.xz"
