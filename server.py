#!/usr/bin/env python3
"""Ukulele-Tabs + Kaminfeuer für den Raspberry Pi. Nur Python-Standardbibliothek."""
import json
import os
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
SONGS = Path(os.environ.get("SONGS_DIR", ROOT / "songs"))
MAX_BODY = 200_000


def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower().replace("ä", "ae").replace("ö", "oe")
               .replace("ü", "ue").replace("ß", "ss")).strip("-")
    return s or "song"


def parse_song(path):
    """Datei: Kopfzeilen 'title:' / 'artist:', dann Leerzeile, dann der Tab-Text."""
    raw = path.read_text(encoding="utf-8")
    meta, body = {"title": path.stem, "artist": ""}, raw
    lines = raw.split("\n")
    i = 0
    while i < len(lines) and re.match(r"^(title|artist):", lines[i], re.I):
        k, v = lines[i].split(":", 1)
        meta[k.lower()] = v.strip()
        i += 1
    if i:
        body = "\n".join(lines[i:]).lstrip("\n")
    return {"id": path.stem, "title": meta["title"], "artist": meta["artist"], "text": body}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(STATIC), **kw)

    def _json(self, obj, code=200):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _song_path(self, sid):
        if not re.fullmatch(r"[a-z0-9-]+", sid):
            return None
        return SONGS / f"{sid}.txt"

    def do_GET(self):
        path = unquote(self.path.split("?")[0])
        if path == "/api/songs":
            songs = [parse_song(p) for p in sorted(SONGS.glob("*.txt"))]
            for s in songs:
                s.pop("text")
            songs.sort(key=lambda s: s["title"].lower())
            return self._json(songs)
        if path == "/api/media":
            exts = {".mp4", ".webm", ".m4v", ".mov"}
            d = STATIC / "media"
            return self._json(sorted(f.name for f in d.iterdir() if f.suffix.lower() in exts) if d.is_dir() else [])
        if path.startswith("/api/songs/"):
            p = self._song_path(path[len("/api/songs/"):])
            if p and p.exists():
                return self._json(parse_song(p))
            return self._json({"error": "nicht gefunden"}, 404)
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/songs":
            return self._json({"error": "nicht gefunden"}, 404)
        n = int(self.headers.get("Content-Length", 0))
        if n <= 0 or n > MAX_BODY:
            return self._json({"error": "ungültige Größe"}, 400)
        try:
            d = json.loads(self.rfile.read(n))
            title, text = d["title"].strip(), d["text"].rstrip()
        except (ValueError, KeyError, AttributeError):
            return self._json({"error": "title und text nötig"}, 400)
        if not title or not text:
            return self._json({"error": "title und text nötig"}, 400)
        artist = str(d.get("artist", "")).strip()
        sid = slugify(f"{title}-{artist}" if artist else title)
        SONGS.mkdir(parents=True, exist_ok=True)
        head = f"title: {title}\n" + (f"artist: {artist}\n" if artist else "")
        (SONGS / f"{sid}.txt").write_text(f"{head}\n{text}\n", encoding="utf-8")
        return self._json({"id": sid}, 201)

    def do_DELETE(self):
        if not self.path.startswith("/api/songs/"):
            return self._json({"error": "nicht gefunden"}, 404)
        p = self._song_path(self.path[len("/api/songs/"):])
        if p and p.exists():
            p.unlink()
            return self._json({"ok": True})
        return self._json({"error": "nicht gefunden"}, 404)

    def log_message(self, fmt, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", 8080))
    SONGS.mkdir(parents=True, exist_ok=True)
    print(f"Läuft auf http://0.0.0.0:{port}")
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
