#!/bin/sh
# Übernimmt Feuer-Videos von der Boot-Partition (Laufwerk "bootfs" am PC):
#  1. Videodateien (.mp4 .webm .m4v .mov) werden nach static/media verschoben.
#  2. Steht in video-url.txt ein Link, wird das Video heruntergeladen (wartet auf das Internet).
BOOT="${BOOT:-/boot/firmware}"
MEDIA="${MEDIA:-/opt/ukulele/static/media}"
mkdir -p "$MEDIA"

find "$BOOT" -maxdepth 1 -type f \( -iname '*.mp4' -o -iname '*.webm' -o -iname '*.m4v' -o -iname '*.mov' \) | while read -r f; do
  echo "Verschiebe $f"
  mv -f "$f" "$MEDIA/" && chmod 644 "$MEDIA/$(basename "$f")"
done

URLFILE="$BOOT/video-url.txt"
[ -f "$URLFILE" ] || exit 0
URL=$(head -n1 "$URLFILE" | tr -d '\r\n ')
case "$URL" in http://*|https://*) ;; *) echo "video-url.txt: kein gültiger Link"; exit 0;; esac
TMP="$MEDIA/.download.tmp"
i=0
while [ "$i" -lt "${TRIES:-20}" ]; do
  i=$((i + 1))
  if curl -L --fail -sS -A "Mozilla/5.0" --connect-timeout 20 -o "$TMP" "$URL"; then
    if [ "$(head -c 12 "$TMP" | od -An -c | grep -c 'f   t   y   p')" -ge 1 ] || [ "$(head -c 4 "$TMP" | od -An -tx1 | tr -d ' ')" = "1a45dfa3" ]; then
      EXT=mp4; [ "$(head -c 4 "$TMP" | od -An -tx1 | tr -d ' ')" = "1a45dfa3" ] && EXT=webm
      mv -f "$TMP" "$MEDIA/kamin-download.$EXT" && chmod 644 "$MEDIA/kamin-download.$EXT"
      mv -f "$URLFILE" "$BOOT/video-url.erledigt.txt"
      echo "Video geladen: kamin-download.$EXT"
      exit 0
    fi
    echo "Die Adresse liefert kein Video (evtl. eine Webseite statt der Datei)."
    rm -f "$TMP"
    mv -f "$URLFILE" "$BOOT/video-url.fehler.txt"   # nicht endlos wiederholen
    exit 0
  fi
  echo "Download fehlgeschlagen (Versuch $i), warte …"
  sleep "${WAIT:-30}"
done
rm -f "$TMP"
exit 0
