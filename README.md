# raspberry-pi-tool – Ukulele-Tabs & Kaminfeuer

Für einen Raspberry Pi 4 mit Monitor im Wohnzimmer:

- **Tab-Bibliothek**: Songs suchen, öffnen, groß anzeigen (Schriftgröße, Auto-Scroll).
- **Kaminfeuer-Bildschirmschoner** mit echtem Video (inkl. Ton): startet nach 5 Minuten ohne Eingabe (`?idle=Minuten` in der URL ändert das) oder per Knopf „🔥 Kamin“. Jede Eingabe beendet ihn.
- **Tabs hinzufügen** direkt im Browser, auch vom Handy: `http://<pi-ip>:8080` im selben WLAN, „＋ Neu“, Text einfügen.

Nur Python 3 (Standardbibliothek) und ein Browser – nichts zu installieren.

## Starten (zum Testen)

    python3 server.py        # dann http://localhost:8080

## Dauerhaft auf dem Pi (Raspberry Pi OS mit Desktop)

    git clone https://github.com/lazyAwly/raspberry-pi-tool /home/pi/raspberry-pi-tool
    sudo sh /home/pi/raspberry-pi-tool/deploy/install.sh
    sudo reboot

Der Server läuft dann als Dienst, Chromium startet im Vollbild.

## Feuer-Video

Lege ein oder mehrere Videos (`.mp4`/`.webm`, am besten 1080p H.264, ideal 10+ Minuten oder nahtlose Schleife) in `static/media/`. Gibt es mehrere, wird zufällig eines gewählt. Das Video läuft in Endlosschleife. Kostenlose Clips gibt es z. B. auf Pexels oder Pixabay (Lizenz prüfen):

    sh deploy/fetch-fire-video.sh <direkte-URL-zur-mp4>

Videos sind per `.gitignore` nicht im Repo.

## Tabs

Jeder Song ist eine Textdatei in `songs/`:

    title: Name
    artist: Interpret

    (Leerzeile, dann Akkorde/Tab als Monospace-Text)

Tastatur: Enter öffnet den ersten Treffer · Leertaste Auto-Scroll · ↑/↓ Scroll-Tempo · +/− Schrift · Esc zurück.
