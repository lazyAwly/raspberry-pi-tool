# raspberry-pi-tool – Ukulele-Tabs & Kaminfeuer

Für einen Raspberry Pi 4 mit Monitor im Wohnzimmer:

- **Tab-Bibliothek**: Songs suchen, öffnen, groß anzeigen (Schriftgröße, Auto-Scroll).
- **Kaminfeuer-Bildschirmschoner**: startet nach 5 Minuten ohne Eingabe (`?idle=Minuten` in der URL ändert das) oder per Knopf „🔥 Kamin“. Jede Eingabe beendet ihn.
- **Tabs hinzufügen** direkt im Browser, auch vom Handy: `http://<pi-ip>:8080` im selben WLAN, „＋ Neu“, Text einfügen.

Nur Python 3 (Standardbibliothek) und ein Browser – nichts zu installieren.

## Starten (zum Testen)

    python3 server.py        # dann http://localhost:8080

## Dauerhaft auf dem Pi (Raspberry Pi OS mit Desktop)

    git clone https://github.com/lazyAwly/raspberry-pi-tool /home/pi/raspberry-pi-tool
    sudo sh /home/pi/raspberry-pi-tool/deploy/install.sh
    sudo reboot

Der Server läuft dann als Dienst, Chromium startet im Vollbild.

## Tabs

Jeder Song ist eine Textdatei in `songs/`:

    title: Name
    artist: Interpret

    (Leerzeile, dann Akkorde/Tab als Monospace-Text)

Tastatur: Enter öffnet den ersten Treffer · Leertaste Auto-Scroll · ↑/↓ Scroll-Tempo · +/− Schrift · Esc zurück.
