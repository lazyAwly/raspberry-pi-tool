#!/bin/sh
# Aktualisiert die App auf dem Pi auf den neuesten Stand von GitHub. Songs, Favoriten, Einstellungen und Videos bleiben erhalten.
# Nutzung auf dem Pi:  sudo /opt/ukulele/deploy/update.sh
# Ohne Datei (z. B. beim ersten Mal):  curl -fsSL https://raw.githubusercontent.com/lazyAwly/raspberry-pi-tool/main/deploy/update.sh | sudo sh
# Privates Repo: einmalig ein GitHub-Token (nur Lesezugriff auf Inhalte) speichern:
#   echo "github_pat_..." | sudo tee /etc/ukulele-update-token >/dev/null && sudo chmod 600 /etc/ukulele-update-token
set -eu
# Skript läuft aus einer Kopie, weil es sich beim Update selbst überschreibt
if [ -z "${UKULELE_UPDATE_COPY:-}" ] && [ -f "$0" ]; then
  C=$(mktemp); cp "$0" "$C"; UKULELE_UPDATE_COPY=1 exec sh "$C" "$@"
fi
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen"; exit 1; }
REPO="${REPO:-lazyAwly/raspberry-pi-tool}"
BRANCH="${BRANCH:-main}"
APP="${APP:-/opt/ukulele}"
TOKEN_FILE="${TOKEN_FILE:-/etc/ukulele-update-token}"
URL="${SRC_URL:-https://api.github.com/repos/$REPO/tarball/$BRANCH}"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

echo "Lade den neuesten Stand …"
if [ -r "$TOKEN_FILE" ]; then
  curl -fsSL -H "Authorization: Bearer $(tr -d '\r\n ' < "$TOKEN_FILE")" -H "Accept: application/vnd.github+json" -o "$TMP/src.tgz" "$URL" \
    || { echo "Download fehlgeschlagen (Token ungültig oder abgelaufen?)"; exit 1; }
else
  curl -fsSL -H "Accept: application/vnd.github+json" -o "$TMP/src.tgz" "$URL" \
    || { echo "Download fehlgeschlagen. Ist das Repo privat? Dann ein Token speichern (siehe Kopf dieser Datei)."; exit 1; }
fi
mkdir "$TMP/src"
tar -xzf "$TMP/src.tgz" -C "$TMP/src" --strip-components=1
python3 -m py_compile "$TMP/src/server.py" "$TMP/src/chordpro.py" || { echo "Neuer Stand ist fehlerhaft, abgebrochen."; exit 1; }
rm -rf "$TMP/src/__pycache__"

# Programmdateien ersetzen, Nutzerdaten (Songs, Einstellungen, Videos) nicht anfassen
tar -C "$TMP/src" --exclude=./songs --exclude=./data --exclude=./static/media --exclude=./.github --exclude=./dist -cf - . | tar -C "$APP" -xf -
# neue mitgelieferte Songs ergänzen, vorhandene (auch bearbeitete) nicht überschreiben
# Gelöschte Songs bleiben gelöscht: data/seeded.txt merkt sich, welche mitgelieferten Songs schon einmal angeboten wurden.
# Beim ersten Lauf mit dieser Liste gelten alle derzeit mitgelieferten Songs als bereits angeboten.
SEEDED="$APP/data/seeded.txt"
mkdir -p "$APP/data"
if [ ! -f "$SEEDED" ]; then
  for f in "$TMP"/src/songs/*.txt; do [ -e "$f" ] && basename "$f"; done > "$SEEDED"
else
  for f in "$TMP"/src/songs/*.txt; do
    [ -e "$f" ] || continue
    b=$(basename "$f")
    grep -qxF "$b" "$SEEDED" && continue
    [ -e "$APP/songs/$b" ] || { cp "$f" "$APP/songs/"; chown 65534:65534 "$APP/songs/$b"; }
    echo "$b" >> "$SEEDED"
  done
fi
chown 65534:65534 "$SEEDED" 2>/dev/null || true
chown -R 0:0 "$APP/deploy" "$APP/static" "$APP/tools" 2>/dev/null || true
chmod +x "$APP/server.py" "$APP"/deploy/*.sh "$APP"/deploy/image/*.sh 2>/dev/null || true
# Dienste aktualisieren, falls sich die Unit-Dateien geändert haben
if [ -d /etc/systemd/system ] && [ -d "$APP/deploy/image" ]; then
  for u in ukulele-tabs ukulele-firstboot ukulele-media ukulele-update.service ukulele-update.path; do
    case $u in *.*) f=$u ;; *) f=$u.service ;; esac
    [ -f "$APP/deploy/image/$f" ] && install -m 644 "$APP/deploy/image/$f" /etc/systemd/system/
  done
  if command -v systemctl >/dev/null 2>&1; then
    systemctl daemon-reload || true
    [ -f /etc/systemd/system/ukulele-update.path ] && systemctl enable --now ukulele-update.path >/dev/null 2>&1 || true
  fi
fi
V=$(tar -tzf "$TMP/src.tgz" 2>/dev/null | head -1 | sed 's|/.*||')
echo "$V" > "$APP/VERSION"
chmod 644 "$APP/VERSION"
rm -f "$APP/data/update-request"
if command -v systemctl >/dev/null 2>&1 && systemctl is-enabled ukulele-tabs >/dev/null 2>&1; then
  systemctl restart ukulele-tabs
  echo "Dienst neu gestartet."
fi
echo "Fertig: $V"
echo "Im Browser die Seite neu laden (F5) bzw. den Pi mit 'sudo reboot' neu starten, damit die Oberfläche das Update zeigt."
