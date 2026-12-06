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

## Websuche und KI

- **Websuche**: Im Suchfeld einen Titel eingeben und „🌐 Im Web nach … suchen" antippen (oder Enter, wenn lokal nichts gefunden wird). Der Pi fragt DuckDuckGo bzw. Bing und zeigt Treffer, Akkord-Seiten (★) zuerst. Ein Treffer wird geladen und im „Neu"-Dialog zum Prüfen angezeigt. Ultimate-Guitar-Seiten werden vollständig ausgelesen, bei anderen Seiten hängt das Ergebnis davon ab, wie sie aufgebaut sind. Die Suchseiten können ihr Format ändern, dann muss der Parser nachgezogen werden.
- **🤖 Akkorde mit KI** (im „Neu"-Dialog): Mit eingefügtem Liedtext setzt die KI Akkorde über die Zeilen. Der Text wird dabei geprüft und darf nicht verändert werden. Ohne Text liefert sie nur die typische Akkordfolge, ohne Liedtext. Dafür unter ⚙ einen Anthropic-API-Schlüssel eintragen (wird nur auf dem Pi gespeichert). KI-Ergebnisse bitte beim Spielen prüfen.

## Neu: KI-Kosten, Klavier, Beliebte Songs, Sicherheit

- **KI-Kosten:** Nach jeder KI-Aktion (Akkorde erzeugen, Zweite Stimme) steht die Anfrage mit Token und Preis in einer Einblendung. ⚙ Einstellungen → KI zeigt die Summe seit Beginn (zurücksetzbar). Preise: Sonnet 5.5 mit 2 $ / 10 $ je 1 Mio. Token (Eingabe / Ausgabe); bei anderem Modell per `AI_MODEL`, `AI_PRICE_IN`, `AI_PRICE_OUT` anpassen. Es ist eine Schätzung, maßgeblich ist die Anthropic-Rechnung.
- **Wo ist die KI?** Schlüssel: ⚙ → KI. Akkorde: „＋ Neu“ / ✎ Bearbeiten → „🤖 Akkorde mit KI erzeugen“. Zweite Stimme: im Song „⋯ Mehr → Üben → 🎶 Zweite Stimme“.
- **Klavier** als Instrument (Auswahl oben): Akkorde als Klaviatur (Bass links, Akkord rechts), Antippen spielt ihn an. Kapo, Griffe-Editor, Stimmgerät und Schlagmuster entfallen.
- **🔥 Beliebte Songs** (✨ Entdecken): aktuelle Charts (Apple Music, Land wählbar) und eine Liste beliebter Songs aller Zeiten. Antippen, „Ausgewählte holen“, die Akkorde werden im Internet gesucht.
- **Papierkorb:** Gelöschte Songs liegen 14 Tage im Papierkorb (⚙ → Bibliothek), direkt nach dem Löschen gibt es „Rückgängig“.
- **Nachtsicherung:** Ab 3 Uhr legt der Pi täglich eine Sicherung an (`data/backups/`, die letzten 7), in ⚙ → Sicherung und Update ladbar und einspielbar.
- **Kiosk-Stabilität:** Der Browser startet nach einem Absturz automatisch neu, die Seite lädt nachts gegen 4 Uhr neu.
- **🎨 Boomwhacker-Farben:** Im Song mit dem Knopf 🎨 (oben rechts, neben dem Stern) einschalten. Direkt links neben dem Knopf stehen die Farben der Boomwhackers, die der Song braucht (C rot, D orange, E gelb, F grün, G türkis, A blau, H lila, Halbtöne schwarz). Habt ihr nicht alle, tippt ihr die vorhandenen an, dann werden nur diese angezeigt. Jeder Akkord ist im Text in den Farben seiner Töne hinterlegt, darunter zieht sich ein Farbbalken bis zum nächsten Akkord (so lange wird gespielt). Die große Ansicht (B) zeigt oben große Farbblöcke mit den Boomwhackers, die jetzt dran sind, und pulsiert im Takt des Metronoms. Optional: ⚙ → Spielen → nur Grundton.
- **Metronom-Klang:** Klick, Bass + Tick oder Shaker (⚙ → Spielen).
- **Mehrere Songs auswählen:** ✨ Entdecken → ☑ Auswählen (Setlist, Favorit, Löschen). **Setlist drucken** im Tab Setlist. Im Editor hängt „＋ Von Link anhängen“ Text einer zweiten Seite an.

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

## SD-Karte mit fertigem Image (empfohlen)

1. Auf GitHub unter **Releases** die Datei `ukulele-pi-….img.xz` herunterladen (nicht entpacken).
2. **Raspberry Pi Imager** öffnen → Gerät „Raspberry Pi 4" → Betriebssystem ganz unten **„Eigenes Image verwenden"** → die `.img.xz` wählen → SD-Karte wählen.
3. **Einstellungen für WLAN/Benutzer:** Bei eigenen Images ist der Menüpunkt „Anpassung" im Imager (v2) gesperrt. Stattdessen `tools/boot-config.html` im Browser öffnen: Benutzer, Passwort, WLAN und Hostname eintragen, vier Dateien erzeugen (`userconf.txt`, `ssh`, `user-data`, `network-config`). Nach dem Schreiben die SD-Karte **neu einstecken** (der Imager wirft sie aus, Option „Medien nach Beenden auswerfen" kann man abschalten), bis das Laufwerk **bootfs** erscheint, und die Dateien dort hineinlegen (vorhandene `user-data`/`network-config` ersetzen). Alternativ: Tastatur und Maus an den Pi, dann führt dich der Einrichtungsassistent beim ersten Start am Bildschirm.
4. SD-Karte in den Pi, Strom an. Beim **ersten Start** installiert der Pi einmalig den Browser (Chromium) aus dem Internet – das dauert ein paar Minuten, der Bildschirm bleibt so lange leer. Danach startet die App im Vollbild, bei jedem Start.
5. Vom Handy: `http://ukulele.local:8080` (bzw. `http://<hostname>.local:8080`).

Das Image bauen: unter **Actions → „SD-Karten-Image bauen" → Run workflow**. Das Ergebnis erscheint unter Releases. Lokal: `sudo tools/build-image.sh`.

**Feuer-Video gleich mitinstallieren:** In `tools/boot-config.html` einen direkten Link zur Videodatei eintragen (der Pi lädt sie beim ersten Start mit Internet), oder eine `.mp4`/`.webm`-Datei (bis ca. 400 MB) zusätzlich auf das Laufwerk **bootfs** legen. Der Pi verschiebt sie beim Start nach `static/media`. Später geht auch `scp video.mp4 <benutzer>@<hostname>.local:/opt/ukulele/static/media/`.

## Updates (ohne neues Image)

**Per Knopf:** ⚙ Einstellungen → „Nach Update suchen“ → „Jetzt aktualisieren“. Die Seite lädt danach von selbst neu.

**Einmalig nötig** (damit der Knopf funktioniert, wenn dein Pi noch ein älteres Image hat): per SSH (`ssh <benutzer>@<hostname>.local`)

    curl -fsSL https://raw.githubusercontent.com/lazyAwly/raspberry-pi-tool/main/deploy/update.sh | sudo sh

Das installiert auch den Update-Dienst für den Knopf. Alternativ jederzeit manuell: `sudo /opt/ukulele/deploy/update.sh`.

Das Update ersetzt nur den Programmcode. **Songs, Favoriten, Einstellungen, KI-Schlüssel und Videos bleiben unberührt**, neue mitgelieferte Songs werden ergänzt.

Das Repo muss dafür öffentlich sein. Bleibt es privat, speichere auf dem Pi ein GitHub-Token (nur *Contents: Read-only*): `echo "github_pat_…" | sudo tee /etc/ukulele-update-token >/dev/null && sudo chmod 600 /etc/ukulele-update-token` (der Knopf und die Raw-URL oben gehen dann nicht, nur `sudo /opt/ukulele/deploy/update.sh`).

Ein neues Image brauchst du nur, wenn sich am System selbst etwas ändert, nicht für App-Änderungen.

## Einstellungen, Sicherung

⚙ öffnet die Einstellungen: Instrument, Minuten bis zum Kamin, Nachtfenster (nur schwarzer Bildschirm statt Video, z. B. 22:00–06:00), Fußschalter-Verhalten, Einzählen (Metronom-Schläge vor dem Auto-Scroll), KI-Schlüssel, Sicherung und Update.

**Sicherung:** lädt alle Songs plus Favoriten/Setlist/Notizen als ZIP herunter (der KI-Schlüssel ist nie enthalten). „Sicherung einspielen“ stellt sie wieder her, auch auf einem frisch geflashten Pi.

Echtes Abschalten des Monitors (Stromsparen) braucht Systemrechte und ist nicht eingebaut. Der Nachtmodus macht den Bildschirm nur schwarz.

## Spielen: Pedal, Seiten, große Akkorde

- **Fußschalter / Bluetooth-Pedal:** Pedale, die wie eine Tastatur arbeiten (z. B. PageUp/PageDown oder Pfeiltasten), funktionieren direkt. *Blättern* (Standard): PageDown/PageUp blättert eine Seite bzw. Bildschirmhöhe. *Nächster Akkord*: öffnet die große Ansicht und schaltet damit weiter. Einstellbar in ⚙.
- **📄 Seiten (Taste P):** Song in zwei Spalten, Blättern statt Scrollen; Akkord- und Textzeile bleiben zusammen.
- **🔎 Groß (Taste B):** aktueller und nächster Akkord riesig mit Griffbild, darunter die Textzeile. Weiter per Tippen (rechts), Pedal, Leertaste oder →; zurück per ←, Tippen links.
- **Kapo und 💡:** „Kapo +/−“ rechnet die gezeigten Akkorde um, der Klang bleibt gleich. 💡 sucht die Kapo-Stellung (0–5) mit den einfachsten Griffen.
- **📝 Notiz** pro Song, **🕘 Zuletzt** gespielt, **🎲 Zufall**.
- **Bluetooth-Lautsprecher** (für Metronom-Ton): in der Pi-Oberfläche oben rechts das Bluetooth-Symbol → Lautsprecher koppeln (Pi OS Desktop).

## Mehr Funktionen

- **Handy-Fernbedienung:** Am Handy (gleiches WLAN) `http://<hostname>.local:8080/remote.html` öffnen (die genaue Adresse steht in ⚙). Song wählen, Auto-Scroll, Tempo, Tonart, Kapo, Vereinfachen, große Ansicht, blättern, Setlist vor/zurück, Kamin an/aus. Der Pi-Bildschirm zeigt dabei den Song.
- **Mitlauf-Markierung:** Die Zeile in der oberen Bildschirmhälfte ist hervorgehoben, auch beim Auto-Scroll.
- **Schlagmuster:** Pro Song unter 📝 eintragbar (D = runter, U = hoch, d/u = leise, - = Pause). Ohne eigenes Muster gibt es einen Vorschlag passend zur Metronom-Taktart.
- **Tempo pro Song:** Die BPM des Metronoms werden pro Song gemerkt. In ⚙ kann das Metronom automatisch mit dem Auto-Scroll starten.
- **Setlist-Abend:** „Song 3/8“ und geschätzte Dauer; in ⚙ „nach Song-Ende automatisch weiter“ (5 Sekunden Pause, Tippen bricht ab).
- **Sortieren/Filtern:** A–Z, nach Interpret oder „leicht → schwer“ (nach den Griffen); Stichworte pro Song unter 📝 (z. B. „Weihnachten“) und Filter dafür.
- **Themen:** 🎄 Themen (oder einfach „Weihnachten“, „Geburtstag“, „Lagerfeuer“ … ins Suchfeld tippen) liefert eine Liste passender Lieder, die per Listen-Import samt Akkorden geholt wird.
- **Duett:** Im Song-Editor die Knöpfe 👩 Sie / 👨 Er / 👫 Beide fügen Marken (`@Sie`) ein; die folgenden Zeilen werden farbig.
- **Pi-Status** (Temperatur, WLAN, Speicher, IP) in ⚙. Ein roter Punkt am ⚙ zeigt ein verfügbares Update an.
- **Darstellung:** Dunkel oder Hell in ⚙.

- **Übersichtliche Song-Leiste:** oben nur Tonart, Auto-Scroll mit Tempo, ★ und „⋯ Mehr“. Dort: Kapo, einfachste Griffe, Vereinfachen, Ansicht (Akkorde, Groß, Seiten, Fokus, Schriftgröße), Üben, Springen zu Abschnitten (Refrain, Strophe …) und Song-Aktionen. Beim Auto-Scroll blendet der **Fokus-Modus** die Leisten aus; Tippen blendet sie wieder ein.
- **Akkord anhören:** Antippen eines Griffbilds oben spielt den Akkord. **Griffe anpassen** speichert eigene Griffe je Instrument.
- **Akkordwechsel üben:** zwei Akkorde im Takt, das Tempo steigt automatisch.
- **Zweite Stimme (🎶):** Zieltöne jedes Akkords zum Anhören, KI-Hinweise je Zeile („Terz darüber“ usw., braucht den KI-Schlüssel) und automatisches Verteilen von Strophen auf Sie/Er. Die Melodie kennt das Tool nicht, die Hinweise sind Vorschläge.
- **Weitere Instrumente:** Gitarre in Drop D, DADGAD und Halbton tiefer (Griffe und Stimmgerät).
- **Bibliothek aufräumen:** ⚙ → Bibliothek → „Beispiel-Songs entfernen“. Gelöschte Songs kommen bei Updates nicht wieder.

- **Apple-Look:** große Titel, Symbole im SF-Stil, farbige Song-Kacheln, Glas-Leisten, eingebaute Schriften (Inter, JetBrains Mono; beide frei lizenziert, Lizenzen in `static/fonts/`). Dunkel, Hell oder automatisch.
- **Interpret-Filter:** Auswahl „Alle Interpreten“ (mit Anzahl) neben der Sortierung; ein Tipp auf den Interpreten in der Liste filtert ebenfalls.
- **Liedtext-Suche:** Das Suchfeld findet auch Songs, von denen du nur eine Textzeile kennst; der Treffer zeigt die Zeile.
- **Tonart-Anzeige** (grob erkannt), **Fortschrittsbalken** oben im Song, **↔ Passend** (Schrift so groß, dass die breiteste Zeile passt) und **🖨 Drucken**.
- **Willkommens-Karte** bei leerer Bibliothek.

## Songs per Liste holen

Alle Songs einer Seite wie Ultimate Guitar automatisch zu übernehmen ist nicht vorgesehen (Nutzungsbedingungen und Urheberrecht). Stattdessen: Bibliothek → **📋 Liste importieren**, pro Zeile „Interpret - Titel“ (bis 25 auf einmal). Für jede Zeile wird der beste Akkord-Treffer gesucht und gespeichert; vorhandene Songs bleiben unberührt.

## Starten ohne Image

Zum Testen: `python3 server.py` und `http://localhost:8080` öffnen.

Auf einem bereits eingerichteten Pi (Raspberry Pi OS mit Desktop und Chromium):

    git clone https://github.com/lazyAwly/raspberry-pi-tool /home/pi/raspberry-pi-tool
    sudo sh /home/pi/raspberry-pi-tool/deploy/install.sh
    sudo reboot

## Tastatur

Bibliothek: ↑/↓ wählen, Enter öffnen. Song: Leertaste Auto-Scroll, B große Akkorde, P Seiten, Bild↓/↑ Pedal, ↑/↓ Tempo, +/− Schrift, T transponieren (Shift = abwärts), ←/→ vorheriger/nächster Setlist-Song, Esc zurück.

## Neu: Akkord-Finder, Akkord-Quiz, Übungsserie

- **🧩 Akkord-Finder** (✨ Entdecken): Akkorde antippen, die du kannst – die App zeigt alle Songs der Bibliothek, die du damit komplett spielen kannst, plus Songs, bei denen nur ein Akkord fehlt.
- **🎓 Akkord-Quiz** (✨ Entdecken): Griffbild erkennen, aus 4 Namen wählen, mit Punktestand – gut für Kinder.
- **🔥 Übungsserie**: Neben dem Songzähler steht „N Tage in Folge“, sobald an mehreren Tagen hintereinander ein Song geöffnet wurde (pro Browser gespeichert).

## Neu: Saxophon mit Noten

Instrument **Altsaxophon (Es)** oder **Tenorsaxophon (B)** (Auswahl oben rechts oder in ⚙). Statt Griffbildern zeigt die Akkordleiste kleine **Notensysteme**: die Töne des Akkords aufsteigend, mit Notennamen (deutsch: H, B, ♯/♭). Die Noten sind für das Saxophon transponiert (geschriebene Töne); die Akkordnamen im Text bleiben klingend. Antippen spielt die Töne nacheinander ab (in klingender Tonhöhe). Kapo und Stimmgerät sind dabei ausgeblendet. Die Melodie eines Songs gibt es nicht als Noten, da die Bibliothek nur Akkorde und Text enthält.

## Neu: Personen, Lernstand, Melodie-Noten, Zugriff von außen

- **👤 Personen** (Auswahl oben neben dem Instrument): Jede Person (bis zu 8, z. B. die Kinder) hat ihr eigenes Instrument, ihre Boomwhacker-Töne und ihren eigenen Lernstand. Ein Tipp auf den Namen wechselt alles. „Alle“ ist das gemeinsame Profil.
- **📚 Lernstand pro Song** (Knopf im Song): 📚 = lerne ich, ✅ = kann ich. In der Liste erscheint ein Symbol; der Filter „Noch nicht gekonnt / Lerne ich / Kann ich“ erscheint, sobald es etwas gibt.
- **🎼 Melodie als Noten per KI** (⋯ Mehr → Zweite Stimme): Die KI schreibt unter jede Textzeile die Melodietöne als Notensystem. Beim Saxophon sind sie transponiert. Nur Tonhöhen ohne Rhythmus, bitte mit dem Gehör prüfen.
- **Zugriff von außen:** siehe unten. Setze in `data/config.json` den Eintrag `"remote_password": "…"` (oder die Umgebungsvariable `REMOTE_PASSWORD`). Dann bleibt das Heimnetz (und Tailscale) offen wie bisher, jeder andere Zugriff braucht das Passwort (Benutzername beliebig). Ohne Passwort ist der Server wie bisher komplett offen: nie ohne Passwort ins Internet stellen.

### Von außen erreichen (empfohlen: Tailscale)
1. Auf dem Pi: `curl -fsSL https://tailscale.com/install.sh | sh`, dann `sudo tailscale up` und mit dem Konto anmelden.
2. Tailscale auf Handy/Mac installieren, mit demselben Konto anmelden.
3. Erreichbar unter `http://<pi-name>:8080` (Name steht in der Tailscale-App). Keine Portfreigabe im Router nötig.
Alternative: Cloudflare Tunnel (öffentliche Adresse; dann unbedingt `remote_password` setzen). Portfreigabe im Router wird nicht empfohlen.

## Neu: Leichter spielen, Setlists für Anlässe, Foto-Import, Handy, Hinweise

- **💡 Leichter spielen** (⋯ Mehr): Ein Klick wählt Kapo und Vereinfachung mit den leichtesten Griffen und sagt, wie viele Akkorde es vorher und nachher sind. „Rückgängig“ stellt alles wieder her.
- **📂 Setlists** (Tab Setlist): Setlist unter einem Namen speichern (Weihnachtsfeier, Geburtstag …) und später laden, mit Rückgängig. Bis zu 12.
- **📷 Foto vom Liederbuch** (Song-Dialog): Die KI liest Text und Akkorde von einem Foto ab. Die Kosten werden angezeigt, das Ergebnis bitte prüfen.
- **📱 Handy-Fernbedienung:** Songs per ＋ zur Setlist hinzufügen, entfernen und mit ▲▼ umsortieren; neuer Knopf „💡 Leichter spielen“.
- **⚠ Hinweise:** Erscheint oben, wenn Update, Backup oder KI-Anfrage zuletzt fehlgeschlagen sind, der Speicherplatz knapp wird oder die letzte Sicherung zu alt ist.

## Neu: Wunschbox und Mitsing-Ansicht

- **🙋 Wunschbox** (✨ Entdecken): Zeigt einen QR-Code. Gäste scannen ihn mit dem Handy (selbes WLAN), suchen Songs und tippen „Wünschen“, optional mit Namen. Auf dem Bildschirm erscheint ein Hinweis bei neuen Wünschen. In der Wunschbox: ＋ zur Setlist, ▶ öffnen, ✕ entfernen. Mehrfach gewünschte Songs stehen oben. Gespeichert in `data/wishes.json`.
- **🎤 Mitsingen** (⋯ Mehr): Nur der Text, sehr groß, ohne Akkorde, mit Fokus-Ansicht und Auto-Scroll. Beenden mit ✕ unten.

## Neu: Jahresrückblick

**🎁 Jahresrückblick** (✨ Entdecken): Zeigt für das gewählte Jahr, wie viele Songs gespielt wurden, die Übungstage, den Rekord an Tagen in Folge, neu gelernte Songs (✅), die fünf Lieblingssongs und wer wie viel gespielt hat (nach 👤 Personen). Gezählt wird ab dem Update, jedes Öffnen eines Songs zählt (derselbe Song innerhalb von 2 Minuten nur einmal). Die Daten liegen in `state.json` und sind im Backup enthalten.
