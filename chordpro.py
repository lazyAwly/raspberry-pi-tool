"""ChordPro -> 'Akkorde über dem Text' (Monospace) und Import-Hilfen. Nur Standardbibliothek."""
import re

CHORD_IN_TEXT = re.compile(r"\[([^\]]+)\]")
DIRECTIVE = re.compile(r"^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$", re.I)


def looks_like_chordpro(text):
    return bool(re.search(r"\[[A-G][#b]?[^\]\s]{0,8}\]", text)) or bool(re.search(r"^\s*\{(title|t)\s*:", text, re.I | re.M))


def _line(line):
    """'[C]Hallo [G]Welt' -> ('C     G', 'Hallo Welt')"""
    parts = CHORD_IN_TEXT.split(line)  # text, chord, text, chord, text ...
    lyr, ch = parts[0], ""
    for i in range(1, len(parts), 2):
        chord, text = parts[i], parts[i + 1]
        col = len(lyr)
        if ch and len(ch) >= col:  # Akkord würde den vorigen überlappen -> Text aufweiten
            fill = "-" if lyr and lyr[-1] != " " and text[:1] not in ("", " ") else " "
            lyr += fill * (len(ch) + 1 - col)
            col = len(lyr)
        ch += " " * (col - len(ch)) + chord
        lyr += text
    return ch.rstrip(), lyr.rstrip()


def convert(text):
    """Gibt (title, artist, body) zurück. Text ohne ChordPro bleibt unverändert."""
    title = artist = ""
    out = []
    for raw in text.replace("\r\n", "\n").split("\n"):
        d = DIRECTIVE.match(raw)
        if d:
            name, val = d.group(1).lower(), (d.group(2) or "").strip()
            if name in ("title", "t"):
                title = val
            elif name in ("artist", "a", "subtitle", "st"):
                artist = artist or val
            elif name in ("comment", "c", "ci", "cb"):
                out.append(f"[{val}]")
            elif name in ("start_of_chorus", "soc"):
                out += ["", "Refrain:"]
            elif name in ("start_of_verse", "sov"):
                out.append("")
            elif name in ("end_of_chorus", "eoc", "end_of_verse", "eov"):
                out.append("")
            continue
        if raw.lstrip().startswith("#"):
            continue
        if CHORD_IN_TEXT.search(raw):
            ch, lyr = _line(raw)
            out.append(ch)
            if lyr.strip():
                out.append(lyr)
        else:
            out.append(raw.rstrip())
    body = re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip("\n")
    return title, artist, body


def normalize(title, artist, text):
    """Wandelt ChordPro automatisch um; Kopfzeilen aus dem Text haben Vorrang, wenn Felder leer sind."""
    if looks_like_chordpro(text):
        t, a, text = convert(text)
        title, artist = title or t, artist or a
    return title.strip(), artist.strip(), text.strip("\n").rstrip()
