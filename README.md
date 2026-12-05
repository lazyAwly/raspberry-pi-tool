# raspberry-pi-tool – Ukulele-/Gitarren-Akkorde, Stimmgerät & Kaminfeuer

Für einen Raspberry Pi 4 mit Monitor im Wohnzimmer. Läuft als kleine Web-App (nur Python 3 + Browser, nichts zu installieren).

## Funktionen

- **Bibliothek** mit rund 55 gemeinfreien Songs (deutsche Volks- und Weihnachtslieder, englische Klassiker), Suche, **Favoriten** und **Setlist** (sortierbar, mit ◀ ▶ zum nächsten Song).
- **Instrument wählbar**: Ukulele (G-C-E-A), Bariton-Ukulele (D-G-B-E) oder Gitarre. Akkord-Diagramme und Stimmgerät passen sich an; die Wahl wird gespeichert.
- **Akkord-Diagramme** oberhalb des Songs, Akkorde im Text farbig.
- **Transponieren** (♭/♯), pro Song gespeichert.
- **Auto-Scroll**: 3-Sekunden-Countdown, Tempo einstellbar und pro Song gespeichert, stoppt am Ende. Solange er läuft, startet kein Bildschirmschoner.
- **Stimmgerät** (Mikrofon; bei der Ukulele auch Low-G) und **Metronom** (Tap-Tempo, 2/4 bis 6/8).
- **Kaminfeuer-Bildschirmschoner** mit echtem Video und Ton. Startet nach 5 Minuten Leerlauf (`?idle=Minuten`), beim geöffneten Song erst nach 4-facher Zeit, nie bei Auto-Scroll/Metronom/Stimmgerät.

## Songs hinzufügen

Über **＋ Neu** (geht auch vom Handy: `http://<pi-ip>:8080` im selben WLAN):

- Text einfügen. Akkorde über dem Text **oder** ChordPro (`[C]Hallo [G]Welt`, wird automatisch umgewandelt).
- **Von Link laden**: URL einer Seite mit Akkorden einfügen, der Text wird übernommen. Bitte prüfen und bereinigen, und nur Inhalte verwenden, die du nutzen darfst.
- **Dateien wählen**: `.txt`/`.cho`/`.pro`, auch mehrere auf einmal.
- **✎** bearbeitet oder löscht einen Song.

Songs liegen als Textdateien in `songs/`. Die mitgelieferte Bibliothek stammt aus `library/*.cho` (ChordPro); neu erzeugen mit `python3 tools/build_library.py`.

Hinweis: Der Server ist ohne Anmeldung im Heimnetz erreichbar; jeder im WLAN kann Songs ändern. Für ein Heimnetz gedacht.

## Feuer-Video

Lege Videos (`.mp4`/`.webm`, am besten 1080p H.264) in `static/media/`; bei mehreren wird zufällig eins gewählt. Kostenlose Clips z. B. auf Pexels/Pixabay (Lizenz prüfen):

    sh deploy/fetch-fire-video.sh <direkte-URL-zur-mp4>

## Starten

Zum Testen: `python3 server.py` und `http://localhost:8080` öffnen.

Dauerhaft auf dem Pi (Raspberry Pi OS mit Desktop, frisch aufgesetzt; ein bestehendes MagicMirror kann dafür überschrieben werden):

    git clone https://github.com/lazyAwly/raspberry-pi-tool /home/pi/raspberry-pi-tool
    sudo sh /home/pi/raspberry-pi-tool/deploy/install.sh
    sudo reboot

Der Server läuft als Dienst, Chromium startet im Vollbild und darf das Mikrofon ohne Nachfrage nutzen (USB-Mikrofon anschließen).

## Tastatur

Bibliothek: ↑/↓ wählen, Enter öffnen. Song: Leertaste Auto-Scroll, ↑/↓ Tempo, +/− Schrift, T transponieren (Shift = abwärts), ←/→ vorheriger/nächster Setlist-Song, Esc zurück.
