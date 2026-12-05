#!/usr/bin/env python3
"""Ukulele-Tabs, Kaminfeuer-Video und mehr für den Raspberry Pi. Nur Python-Standardbibliothek."""
import html
import ipaddress
import json
import os
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

import chordpro

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
SONGS = Path(os.environ.get("SONGS_DIR", ROOT / "songs"))
STATE_FILE = Path(os.environ.get("STATE_FILE", ROOT / "data" / "state.json"))
MAX_BODY = 2_000_000
SLUG = re.compile(r"[a-z0-9-]+")


def slugify(text):
    t = text.lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        t = t.replace(a, b)
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")[:80] or "song"


def parse_song(path):
    """Datei: Kopfzeilen 'title:' / 'artist:', dann Leerzeile, dann der Text."""
    raw = path.read_text(encoding="utf-8")
    meta, lines, i = {"title": path.stem, "artist": ""}, raw.split("\n"), 0
    while i < len(lines) and re.match(r"^(title|artist):", lines[i], re.I):
        k, v = lines[i].split(":", 1)
        meta[k.lower()] = v.strip()
        i += 1
    body = "\n".join(lines[i:]).lstrip("\n") if i else raw
    return {"id": path.stem, "title": meta["title"], "artist": meta["artist"], "text": body}


def write_song(title, artist, text, sid=None):
    title, artist, text = chordpro.normalize(title, artist, text)
    if not title or not text:
        raise ValueError("Titel und Text nötig")
    sid = sid or slugify(f"{title}-{artist}" if artist else title)
    SONGS.mkdir(parents=True, exist_ok=True)
    head = f"title: {title}\n" + (f"artist: {artist}\n" if artist else "")
    (SONGS / f"{sid}.txt").write_text(f"{head}\n{text}\n", encoding="utf-8")
    return sid


# ---------- Zustand: Favoriten, Setlist, Einstellungen pro Song ----------
def load_state():
    try:
        s = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        s = {}
    return {"favorites": s.get("favorites", []), "setlist": s.get("setlist", []), "prefs": s.get("prefs", {}),
            "settings": {"instrument": (s.get("settings") or {}).get("instrument", "uke")}}


def clean_state(d):
    ids = lambda v: [x for x in v if isinstance(x, str) and SLUG.fullmatch(x)][:500] if isinstance(v, list) else []
    prefs = {}
    for k, v in (d.get("prefs") or {}).items():
        if isinstance(k, str) and SLUG.fullmatch(k) and isinstance(v, dict):
            p = {}
            if isinstance(v.get("transpose"), int):
                p["transpose"] = max(-11, min(11, v["transpose"]))
            if isinstance(v.get("speed"), int):
                p["speed"] = max(5, min(300, v["speed"]))
            prefs[k] = p
    inst = (d.get("settings") or {}).get("instrument")
    return {"favorites": ids(d.get("favorites")), "setlist": ids(d.get("setlist")), "prefs": prefs,
            "settings": {"instrument": inst if inst in ("uke", "bari", "guitar") else "uke"}}


def save_state(s):
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
    tmp.replace(STATE_FILE)


# ---------- Import per Link ----------
def _check_public(url):
    u = urllib.parse.urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("Nur http(s)-Links erlaubt")
    for info in socket.getaddrinfo(u.hostname, u.port or (443 if u.scheme == "https" else 80)):
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise ValueError("Interne Adressen sind nicht erlaubt")


class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _check_public(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class _Text(HTMLParser):
    SKIP = {"script", "style", "noscript", "head", "svg"}

    def __init__(self):
        super().__init__()
        self.out, self.pre, self.skip, self.pre_depth, self.in_title, self.title = [], [], 0, 0, False, ""
        self._cur = None

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.in_title = True
        if tag in self.SKIP and tag != "head":
            self.skip += 1
        if tag == "pre":
            self.pre_depth += 1
            if self.pre_depth == 1:
                self._cur = []
        if tag in ("br",):
            (self._cur if self._cur is not None else self.out).append("\n")
        if tag in ("p", "div", "li", "h1", "h2", "h3", "tr"):
            self.out.append("\n")

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if tag in self.SKIP and tag != "head":
            self.skip = max(0, self.skip - 1)
        if tag == "pre" and self.pre_depth:
            self.pre_depth -= 1
            if self.pre_depth == 0 and self._cur is not None:
                self.pre.append("".join(self._cur))
                self._cur = None

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self.skip:
            return
        (self._cur if self._cur is not None else self.out).append(data)


def import_url(url):
    _check_public(url)
    opener = urllib.request.build_opener(_SafeRedirect)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ukulele-tabs importer)"})
    with opener.open(req, timeout=12) as r:
        raw = r.read(MAX_BODY)
        charset = r.headers.get_content_charset() or "utf-8"
        ctype = r.headers.get_content_type()
    text = raw.decode(charset, errors="replace")
    if ctype != "text/html" and "<html" not in text[:500].lower():
        return {"title": "", "artist": "", "text": text}
    p = _Text()
    p.feed(text)
    title = re.split(r"\s+[-|–—]\s+", html.unescape(p.title).strip())[0]
    title = re.sub(r"\s*(chords?|tabs?|ukulele|akkorde)\b.*$", "", title, flags=re.I).strip()
    body = max(p.pre, key=len) if p.pre else re.sub(r"\n{3,}", "\n\n", "".join(p.out)).strip()
    return {"title": title, "artist": "", "text": body.strip("\n")}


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

    def _body(self):
        n = int(self.headers.get("Content-Length", 0))
        if n <= 0 or n > MAX_BODY:
            raise ValueError("ungültige Größe")
        return json.loads(self.rfile.read(n))

    def _song_path(self, sid):
        return SONGS / f"{sid}.txt" if SLUG.fullmatch(sid) else None

    def do_GET(self):
        path = unquote(self.path.split("?")[0])
        if path == "/api/songs":
            songs = [parse_song(p) for p in SONGS.glob("*.txt")]
            for s in songs:
                s.pop("text")
            songs.sort(key=lambda s: s["title"].lower())
            return self._json(songs)
        if path == "/api/state":
            return self._json(load_state())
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
        try:
            d = self._body()
            if self.path == "/api/songs":
                sid = d.get("id")
                if sid is not None and not (isinstance(sid, str) and SLUG.fullmatch(sid)):
                    raise ValueError("ungültige id")
                sid = write_song(str(d["title"]), str(d.get("artist", "")), str(d["text"]), sid)
                return self._json({"id": sid}, 201)
            if self.path == "/api/import":
                return self._json(import_url(str(d["url"]).strip()))
        except (ValueError, KeyError, TypeError) as e:
            return self._json({"error": str(e) or "ungültige Anfrage"}, 400)
        except (urllib.error.URLError, OSError) as e:
            return self._json({"error": f"Abruf fehlgeschlagen: {e}"}, 502)
        return self._json({"error": "nicht gefunden"}, 404)

    def do_PUT(self):
        if self.path != "/api/state":
            return self._json({"error": "nicht gefunden"}, 404)
        try:
            save_state(clean_state(self._body()))
        except (ValueError, AttributeError, TypeError):
            return self._json({"error": "ungültige Anfrage"}, 400)
        return self._json({"ok": True})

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
