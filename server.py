#!/usr/bin/env python3
"""Ukulele-Tabs, Kaminfeuer-Video und mehr für den Raspberry Pi. Nur Python-Standardbibliothek."""
import html
import collections
import io
import shutil
import threading
import time
import zipfile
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
YT_RE = re.compile(r"^https://(www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)/[\w\-./?=&%]{3,180}$")
INSTRUMENT_IDS = ("uke", "bari", "guitar", "gdrop", "gdadgad", "geb", "piano", "asax", "tsax")
HEX = re.compile(r"#[0-9a-fA-F]{6}")
CHORD_NAME = re.compile(r"[A-G][#b]?[A-Za-z0-9+\-/#]{0,10}")
SETTING_DEFAULTS = {"focus_auto": 1, "col_sie": "#ff9ec4", "col_er": "#8ec5ff", "video_url": "", "instrument": "uke", "idle_minutes": 5, "night_from": "", "night_to": "", "pedal": "page", "count_in": 0, "auto_next": 0, "metro_auto": 0, "metro_sound": "click", "boomwhackers": 0, "bw_note": "all"}


def _settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = dict(SETTING_DEFAULTS)
    if raw.get("instrument") in INSTRUMENT_IDS:
        out["instrument"] = raw["instrument"]
    if isinstance(raw.get("idle_minutes"), int) and not isinstance(raw["idle_minutes"], bool):
        out["idle_minutes"] = max(1, min(120, raw["idle_minutes"]))
    for k in ("night_from", "night_to"):
        if isinstance(raw.get(k), str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", raw[k]):
            out[k] = raw[k]
    if isinstance(raw.get("video_url"), str) and YT_RE.fullmatch(raw["video_url"].strip()):
        out["video_url"] = raw["video_url"].strip()
    for k in ("col_sie", "col_er"):
        if isinstance(raw.get(k), str) and HEX.fullmatch(raw[k]):
            out[k] = raw[k].lower()
    for k in ("auto_next", "metro_auto", "focus_auto", "boomwhackers"):
        if raw.get(k) in (0, 1, True, False):
            out[k] = int(raw[k])
    v = raw.get("bw_note")  # "all", "root" oder die vorhandenen Töne (Halbtonzahlen 0-11, durch Komma)
    if isinstance(v, str) and (v in ("all", "root") or (re.fullmatch(r"\d{1,2}(,\d{1,2}){0,11}", v) and all(int(x) < 12 for x in v.split(",")))):
        out["bw_note"] = v
    if isinstance(raw.get("person"), str) and len(raw["person"].strip()) <= 16:
        out["person"] = raw["person"].strip()
    if raw.get("metro_sound") in ("click", "bass", "shaker"):
        out["metro_sound"] = raw["metro_sound"]
    if raw.get("pedal") in ("page", "chord", "off"):
        out["pedal"] = raw["pedal"]
    if isinstance(raw.get("count_in"), int) and not isinstance(raw["count_in"], bool):
        out["count_in"] = max(0, min(8, raw["count_in"]))
    return out


def load_state():
    try:
        s = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        s = {}
    return clean_state(s if isinstance(s, dict) else {})


def clean_state(d):
    ids = lambda v: [x for x in v if isinstance(x, str) and SLUG.fullmatch(x)][:500] if isinstance(v, list) else []
    isint = lambda v: isinstance(v, int) and not isinstance(v, bool)
    prefs = {}
    for k, v in (d.get("prefs") or {}).items():
        if isinstance(k, str) and SLUG.fullmatch(k) and isinstance(v, dict):
            p = {}
            if isint(v.get("transpose")):
                p["transpose"] = max(-11, min(11, v["transpose"]))
            if isint(v.get("speed")):
                p["speed"] = max(5, min(300, v["speed"]))
            if isint(v.get("bpm")):
                p["bpm"] = max(30, min(240, v["bpm"]))
            if isinstance(v.get("strum"), str) and re.fullmatch(r"[DUdux\- ]{1,30}", v["strum"].strip()):
                p["strum"] = v["strum"].strip()
            if isinstance(v.get("tags"), list):
                tg = [t.strip()[:24] for t in v["tags"] if isinstance(t, str) and t.strip()][:6]
                if tg:
                    p["tags"] = tg
            if isint(v.get("simple")):
                p["simple"] = max(0, min(2, v["simple"]))
            if isint(v.get("capo")):
                p["capo"] = max(0, min(9, v["capo"]))
            if isinstance(v.get("can"), dict):
                cn = {str(n).strip()[:16] or "_": c for n, c in v["can"].items() if c in (1, 2) and not isinstance(c, bool)}
                if cn:
                    p["can"] = dict(list(cn.items())[:12])
            if isinstance(v.get("plays"), dict):
                pl = {k: c for k, c in v["plays"].items() if isinstance(k, str) and re.fullmatch(r"20\d\d", k) and isint(c) and c > 0}
                if pl:
                    p["plays"] = {k: min(c, 99999) for k, c in sorted(pl.items())[-5:]}
            if isint(v.get("last")):
                p["last"] = max(0, v["last"])
            if isinstance(v.get("notes"), str) and v["notes"].strip():
                p["notes"] = v["notes"][:500]
            prefs[k] = p
    chords, n = {}, 0
    for inst, m in (d.get("chords") or {}).items() if isinstance(d.get("chords"), dict) else []:
        if inst in INSTRUMENT_IDS and isinstance(m, dict):
            for name, fr in m.items():
                if n < 300 and isinstance(name, str) and CHORD_NAME.fullmatch(name) and isinstance(fr, list) and 3 <= len(fr) <= 6 \
                        and all(isint(x) and -1 <= x <= 15 for x in fr):
                    chords.setdefault(inst, {})[name] = fr
                    n += 1
    people = []
    for x in (d.get("people") or [])[:8] if isinstance(d.get("people"), list) else []:
        if isinstance(x, dict) and isinstance(x.get("n"), str) and x["n"].strip() and x["n"].strip() != "_":
            bw = x.get("bw")
            ok_bw = isinstance(bw, str) and (bw in ("all", "root") or re.fullmatch(r"\d{1,2}(,\d{1,2}){0,11}", bw))
            people.append({"n": x["n"].strip()[:16], "i": x["i"] if x.get("i") in INSTRUMENT_IDS else "uke", "bw": bw if ok_bw else "all"})
    activity = {}
    if isinstance(d.get("activity"), dict):
        for day, m in sorted(d["activity"].items())[-800:]:
            if isinstance(day, str) and re.fullmatch(r"20\d\d-\d\d-\d\d", day) and isinstance(m, dict):
                mm = {str(n)[:16]: min(c, 9999) for n, c in list(m.items())[:10] if isint(c) and c > 0}
                if mm:
                    activity[day] = mm
    setlists = []
    for x in (d.get("setlists") or [])[:12] if isinstance(d.get("setlists"), list) else []:
        if isinstance(x, dict) and isinstance(x.get("n"), str) and x["n"].strip():
            setlists.append({"n": x["n"].strip()[:40], "ids": ids(x.get("ids"))})
    return {"favorites": ids(d.get("favorites")), "setlist": ids(d.get("setlist")), "prefs": prefs, "chords": chords, "people": people, "setlists": setlists, "activity": activity,
            "settings": _settings(d.get("settings"))}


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


def _fetch(url, ua="Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"):
    _check_public(url)
    opener = urllib.request.build_opener(_SafeRedirect)
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept-Language": "de,en;q=0.8"})
    with opener.open(req, timeout=15) as r:
        raw = r.read(MAX_BODY)
        return raw.decode(r.headers.get_content_charset() or "utf-8", errors="replace"), r.headers.get_content_type()


CHART_COUNTRIES = ("de", "at", "ch", "us", "gb", "fr", "es", "it")
_charts_cache = {}


def charts(country="de"):
    """Aktuell meistgespielte Songs (öffentlicher Apple-Music-Chart-Feed), 6 Stunden zwischengespeichert."""
    country = country if country in CHART_COUNTRIES else "de"
    hit = _charts_cache.get(country)
    if hit and time.time() - hit[0] < 6 * 3600:
        return hit[1]
    raw, _ = _fetch(f"https://rss.applemarketingtools.com/api/v2/{country}/music/most-played/50/songs.json")
    out = []
    for r in (json.loads(raw).get("feed", {}).get("results") or [])[:50]:
        t, a = str(r.get("name", "")).strip(), str(r.get("artistName", "")).strip()
        if t and a:
            out.append({"title": t[:120], "artist": a[:120]})
    if not out:
        raise ValueError("Die Chart-Liste war leer")
    _charts_cache[country] = (time.time(), out)
    return out


def _from_js_store(text):
    """Manche Akkord-Seiten liefern den Songtext als JSON in der Seite ('js-store'), Akkorde als [ch]Am[/ch]."""
    m = re.search(r'class="js-store"[^>]*data-content="([^"]+)"', text)
    if not m:
        return None
    try:
        data = json.loads(html.unescape(m.group(1)))["store"]["page"]["data"]
        body = data["tab_view"]["wiki_tab"]["content"]
        info = data.get("tab", {})
    except (ValueError, KeyError, TypeError):
        return None
    body = re.sub(r"\[/?(ch|tab)\]", "", body).replace("\r\n", "\n")
    return {"title": str(info.get("song_name", "")), "artist": str(info.get("artist_name", "")), "text": body.strip("\n")}


def import_url(url):
    text, ctype = _fetch(url)
    found = _from_js_store(text)
    if found:
        return found
    if ctype != "text/html" and "<html" not in text[:500].lower():
        return {"title": "", "artist": "", "text": text}
    p = _Text()
    p.feed(text)
    title = re.split(r"\s+[-|–—]\s+", html.unescape(p.title).strip())[0]
    title = re.sub(r"\s*(chords?|tabs?|ukulele|akkorde)\b.*$", "", title, flags=re.I).strip()
    body = max(p.pre, key=len) if p.pre else re.sub(r"\n{3,}", "\n\n", "".join(p.out)).strip()
    return {"title": title, "artist": "", "text": body.strip("\n")}


# ---------- Websuche (Bing / DuckDuckGo, ohne API-Schlüssel) ----------
_TAG = re.compile(r"<[^>]+>")
SKIP_HOSTS = ("youtube.", "youtu.be", "spotify.", "amazon.", "facebook.", "instagram.", "tiktok.", "pinterest.", "bing.com", "duckduckgo.com")


def _clean(t):
    return html.unescape(_TAG.sub("", t)).strip()


def _unwrap(href):
    href = html.unescape(href)
    if href.startswith("//"):
        href = "https:" + href
    u = urllib.parse.urlparse(href)
    q = urllib.parse.parse_qs(u.query)
    if "uddg" in q:  # DuckDuckGo-Weiterleitung
        return q["uddg"][0]
    if u.hostname and u.hostname.endswith("bing.com") and u.path.startswith("/ck/") and q.get("u"):
        v = q["u"][0]
        if v.startswith("a1"):
            v = v[2:]
        try:
            return __import__("base64").urlsafe_b64decode(v + "=" * (-len(v) % 4)).decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            return None
    return href


def _parse_ddg(page):
    out = []
    for m in re.finditer(r'<a[^>]*class="[^"]*result__a[^"]*"[^>]*>.*?</a>', page, re.S):
        a = m.group(0)
        h = re.search(r'href="([^"]+)"', a)
        if h:
            rest = page[m.end():m.end() + 2500]
            sn = re.search(r'class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</(?:a|div|td)>', rest, re.S)
            out.append((h.group(1), _clean(a), _clean(sn.group(1)) if sn else ""))
    return out


def _parse_bing(page):
    out = []
    for b in page.split('<li class="b_algo"')[1:]:
        h = re.search(r'<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', b, re.S)
        if h:
            sn = re.search(r"<p[^>]*>(.*?)</p>", b, re.S)
            out.append((h.group(1), _clean(h.group(2)), _clean(sn.group(1)) if sn else ""))
    return out


CHORD_SITES = ("ultimate-guitar.com", "chordie.com", "e-chords.com", "ukutabs.com", "ukulele-tabs.com", "ultralele.com", "chordu.com",
               "guitartabs.cc", "chordsandlyrics.com", "ukulelehelp.com", "chords-and-tabs.net", "tabs4acoustic.com", "songsterr.com", "uke-leele.com")


def _is_listing(url):
    """Interpret-/Suchübersichten statt einzelner Songs (z. B. ultimate-guitar.com/artist/...)."""
    path = urllib.parse.urlparse(url).path.lower()
    return any(x in path for x in ("/artist/", "/artists/", "/search", "/top", "/browse", "/bands/"))


def _search_once(query):
    """Fragt nacheinander DuckDuckGo und Bing; gibt (Ergebnisse, letzter Fehler) zurück."""
    engines = [
        ("https://html.duckduckgo.com/html/?" + urllib.parse.urlencode({"q": query}), _parse_ddg),
        ("https://www.bing.com/search?" + urllib.parse.urlencode({"q": query, "setlang": "de"}), _parse_bing),
    ]
    last_err = None
    for url, parse in engines:
        try:
            page, _ = _fetch(url)
            results, seen = [], set()
            for href, title, snippet in parse(page):
                target = _unwrap(href)
                host = urllib.parse.urlparse(target or "").hostname or ""
                if not target or not target.startswith("http") or any(x in host for x in SKIP_HOSTS) or target in seen:
                    continue
                seen.add(target)
                results.append({"title": title, "url": target, "host": host.removeprefix("www."), "snippet": snippet[:200],
                                "chords": any(host.endswith(x) for x in CHORD_SITES), "listing": _is_listing(target)})
            if results:
                return results, None
        except (urllib.error.URLError, OSError, ValueError) as e:
            last_err = e
    return [], last_err


def _ug_search(q, instrument):
    """Suche direkt bei Ultimate-Guitar (findet Interpret, Titel oder beides). Gibt Akkord-Seiten nach Beliebtheit zurück."""
    page, _ = _fetch("https://www.ultimate-guitar.com/search.php?" + urllib.parse.urlencode({"search_type": "title", "value": q}))
    m = re.search(r'class="js-store"[^>]*data-content="([^"]+)"', page)
    if not m:
        return []
    try:
        items = json.loads(html.unescape(m.group(1)))["store"]["page"]["data"]["results"]
    except (ValueError, KeyError, TypeError):
        return []
    want = ["Ukulele Chords", "Chords"] if instrument in ("uke", "bari") else ["Chords", "Tabs"]
    items = [r for r in items if r.get("type") in want and str(r.get("tab_url", "")).startswith("https://tabs.ultimate-guitar.com/")]
    items.sort(key=lambda r: (want.index(r["type"]), -float(r.get("rating") or 0) * min(int(r.get("votes") or 0), 400) ** 0.5))
    per_song, out = {}, []
    for r in items:
        key = (r.get("artist_name"), r.get("song_name"))
        if per_song.get(key, 0) >= 2:  # höchstens 2 Versionen je Song
            continue
        per_song[key] = per_song.get(key, 0) + 1
        details = [r["type"], f"Version {r.get('version')}"]
        if r.get("rating"):
            details.append(f"★ {float(r['rating']):.1f} ({r.get('votes')} Bewertungen)")
        if r.get("tonality_name"):
            details.append(f"Tonart {r['tonality_name']}")
        out.append({"title": f"{r.get('artist_name')} – {r.get('song_name')}", "url": r["tab_url"], "host": "ultimate-guitar.com",
                    "snippet": " · ".join(details), "chords": True, "listing": False})
    return out[:15]


def web_search(q, instrument="uke"):
    results, err = [], None
    try:
        results = _ug_search(q, instrument)
    except (urllib.error.URLError, OSError, ValueError) as e:
        err = e
    if len(results) < 3:  # zu wenig: allgemeine Suchmaschinen ergänzen
        extra = {"guitar": "chords guitar", "bari": "chords baritone ukulele", "uke": "chords ukulele"}.get(instrument, "chords")
        more, err2 = _search_once(f"{q} {extra}")
        seen = {r["url"] for r in results}
        results += [r for r in more if r["url"] not in seen and r["chords"]]  # nur bekannte Akkord-Seiten, sonst Rauschen
        err = err if results else (err or err2)
    if not results and err and not (isinstance(err, urllib.error.HTTPError) and err.code == 404):
        raise OSError(f"Suche nicht erreichbar: {err}")
    return results[:15]


# ---------- Einstellungen (API-Schlüssel) und KI ----------
CONFIG_FILE = Path(os.environ.get("CONFIG_FILE", ROOT / "data" / "config.json"))
AI_MODEL = os.environ.get("AI_MODEL", "claude-sonnet-5-5")
AI_BASE = os.environ.get("ANTHROPIC_BASE_URL", "https://api.anthropic.com")


def load_config():
    try:
        return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_config(c):
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_FILE.write_text(json.dumps(c), encoding="utf-8")
    os.chmod(CONFIG_FILE, 0o600)


def ai_key():
    return os.environ.get("ANTHROPIC_API_KEY") or load_config().get("anthropic_key", "")


def _is_local(ip):
    try:
        a = ipaddress.ip_address(ip.split("%")[0])
    except ValueError:
        return False
    return a.is_loopback or a.is_private or a.is_link_local or a in ipaddress.ip_network("100.64.0.0/10")  # 100.64/10 = Tailscale


def remote_password():
    return os.environ.get("REMOTE_PASSWORD") or load_config().get("remote_password", "")


CHORD_TOKEN = re.compile(r"^[A-G][#b]?(maj|min|m|M|dim|aug|sus[24]?|add)?\d{0,2}(sus[24]?|add\d+)?(/[A-G][#b]?)?$")


def _is_chord_line(line):
    toks = line.split()
    return bool(toks) and all(CHORD_TOKEN.match(t) or t in ("|", "/", "-", "x2", "x3", "(", ")") for t in toks)


INSTRUMENT_DE = {"uke": "Ukulele (Stimmung G-C-E-A)", "bari": "Bariton-Ukulele (D-G-B-E)", "guitar": "Gitarre", "piano": "Klavier (Akkordsymbole über dem Text)", "asax": "Altsaxophon (Akkordsymbole über dem Text)", "tsax": "Tenorsaxophon (Akkordsymbole über dem Text)"}


# Preise in US-Dollar pro 1 Mio. Token (claude-sonnet-5-5: 2 / 10); bei anderem Modell per Umgebungsvariable anpassbar
AI_PRICE_IN = float(os.environ.get("AI_PRICE_IN", 2.0))
AI_PRICE_OUT = float(os.environ.get("AI_PRICE_OUT", 10.0))
USAGE_FILE = STATE_FILE.parent / "ai_usage.json"
_usage_lock = threading.Lock()


def ai_usage():
    try:
        u = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        u = {}
    return {"requests": int(u.get("requests", 0)), "in": int(u.get("in", 0)), "out": int(u.get("out", 0)),
            "usd": float(u.get("usd", 0.0)), "since": u.get("since", ""), "model": AI_MODEL,
            "price_in": AI_PRICE_IN, "price_out": AI_PRICE_OUT}


def _record_usage(tin, tout):
    usd = (tin * AI_PRICE_IN + tout * AI_PRICE_OUT) / 1_000_000
    with _usage_lock:
        u = ai_usage()
        u["requests"] += 1
        u["in"] += tin
        u["out"] += tout
        u["usd"] = round(u["usd"] + usd, 6)
        u["since"] = u["since"] or time.strftime("%Y-%m-%d")
        USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
        USAGE_FILE.write_text(json.dumps({k: u[k] for k in ("requests", "in", "out", "usd", "since")}), encoding="utf-8")
        total = u["usd"]
    return {"in": tin, "out": tout, "usd": round(usd, 6), "total_usd": total}


HEALTH = {}  # Schlüssel -> (Zeitpunkt, Meldung): letzte bekannte Fehler, werden bei Erfolg gelöscht


def health_set(key, msg=None):
    if msg:
        HEALTH[key] = (time.time(), msg)
    else:
        HEALTH.pop(key, None)


def health_issues():
    out = [{"key": k, "msg": m, "at": int(t)} for k, (t, m) in HEALTH.items()]
    try:
        free = shutil.disk_usage(str(STATE_FILE.parent)).free
        if free < 300_000_000:
            out.append({"key": "disk", "msg": f"Speicherplatz wird knapp (noch {free // 1_000_000} MB frei)."})
    except OSError:
        pass
    try:
        if any(SONGS.glob("*.txt")):
            newest = max((q.stat().st_mtime for q in BACKUPS.glob("ukulele-*.zip")), default=0) if BACKUPS.is_dir() else 0
            songs_old = min(q.stat().st_mtime for q in SONGS.glob("*.txt"))
            if time.time() - newest > 3 * 86400 and time.time() - songs_old > 3 * 86400 and not any("backup" in i["key"] for i in out):
                out.append({"key": "backup-old", "msg": "Die letzte automatische Sicherung ist älter als 3 Tage."})
    except (OSError, ValueError):
        pass
    return out


def _claude(system, user, max_tokens=3000):
    try:
        return _claude_raw(system, user, max_tokens)
    except ValueError:
        raise  # fehlender Schlüssel ist kein Fehler im Betrieb
    except Exception as e:
        health_set("ai", f"KI-Anfrage fehlgeschlagen: {e}")
        raise


def _claude_raw(system, user, max_tokens=3000):
    k = ai_key()
    if not k:
        raise ValueError("Kein KI-Schlüssel hinterlegt (⚙ Einstellungen).")
    body = json.dumps({"model": AI_MODEL, "max_tokens": max_tokens, "system": system, "messages": [{"role": "user", "content": user}]}).encode()  # user: Text oder Liste von Inhaltsblöcken (Bild)
    req = urllib.request.Request(AI_BASE + "/v1/messages", data=body, headers={
        "x-api-key": k, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            data = json.loads(r.read())
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = json.loads(e.read()).get("error", {}).get("message", "")
        except (ValueError, OSError):
            pass
        raise OSError(f"KI-Anfrage abgelehnt ({e.code}) {detail}".strip())
    health_set("ai")
    text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text").strip("\n")
    u = data.get("usage") or {}
    tin = int(u.get("input_tokens", 0) or 0) + int(u.get("cache_creation_input_tokens", 0) or 0) + int(u.get("cache_read_input_tokens", 0) or 0)
    tout = int(u.get("output_tokens", 0) or 0)
    return text, _record_usage(tin, tout)


def ai_chords(title, artist, lyrics, instrument, key):
    k = ai_key()
    if not k:
        raise ValueError("Kein KI-Schlüssel hinterlegt (⚙ Einstellungen).")
    inst = INSTRUMENT_DE.get(instrument, INSTRUMENT_DE["uke"])
    keyhint = f" Tonart: {key}." if key else " Wähle eine für Anfänger gut spielbare Tonart."
    if lyrics.strip():
        system = (f"Du setzt Akkorde für {inst} über einen vom Nutzer gelieferten Liedtext. Gib NUR den Text zurück, im Format 'Akkorde in einer "
                  "eigenen Zeile über der Textzeile' (Monospace, Akkord steht über der Silbe, bei der er wechselt). Verändere, ergänze oder kürze "
                  "den Text NICHT, jede Textzeile bleibt Zeichen für Zeichen erhalten. Nutze einfache, gängige Griffe." + keyhint +
                  " Keine Erklärungen, kein Markdown, keine Codeblöcke.")
        user = f"Titel: {title}\nInterpret: {artist}\n\n{lyrics}"
    else:
        system = (f"Du nennst für {inst} die typische Akkordfolge eines Liedes, aus dem Gedächtnis, ohne Liedtext zu schreiben. Gliedere nach Abschnitten "
                  "(Intro, Strophe, Refrain, Bridge …), je Abschnitt eine Zeile mit den Akkorden durch Leerzeichen getrennt, evtl. '|' für Taktstriche." +
                  keyhint + " Keine Textzeilen des Liedes zitieren. Erste Zeile: 'Akkordfolge (KI-Vorschlag, bitte prüfen)'. Kein Markdown.")
        user = f"Titel: {title}\nInterpret: {artist}"
    text, usage = _claude(system, user)
    text = re.sub(r"^```\w*\n|\n```$", "", text).rstrip()
    if lyrics.strip():  # Sicherung: Textzeilen müssen unverändert sein
        want = [re.sub(r"\s+", " ", l).strip() for l in lyrics.splitlines() if l.strip() and not _is_chord_line(l)]
        got = [re.sub(r"\s+", " ", l).strip() for l in text.splitlines() if l.strip() and not _is_chord_line(l)]
        if want != got:
            raise ValueError("Die KI hat den Text verändert – bitte nochmal versuchen.")
    return text, usage


def ai_harmony(title, artist, text):
    """Fügt unter jede Textzeile eine kurze Hinweiszeile '~ …' für die zweite Singstimme ein."""
    lines = [l for l in text.splitlines() if not l.startswith("~")]
    idx = [i for i, l in enumerate(lines) if l.strip() and not _is_chord_line(l) and not re.match(r"^\s*[@\[]?\s*\w+[:\]]?\s*$", l) and len(l) < 300][:120]
    if not idx:
        raise ValueError("Kein Liedtext gefunden")
    system = ("Du bist Gesangscoach und hilfst bei der zweiten Singstimme eines Duetts. Für JEDE nummerierte Textzeile gibst du eine sehr kurze Anweisung "
              "auf Deutsch (höchstens 8 Wörter), z. B. 'Terz darüber', 'Terz drunter', 'Sext drunter', 'Quinte darüber, Schluss auf Grundton', "
              "'Melodie mitsingen (Unisono)', 'Pause'. Du kennst die Melodie nur ungefähr: wähle musikalisch sichere, parallel geführte Intervalle "
              "(Terz oder Sext), im Refrain etwas anderes als in der Strophe, und ende Phrasen auf Grundton oder Quinte. "
              "Ausgabe: genau eine Zeile pro Textzeile im Format 'n: Hinweis', nichts sonst.")
    user = f"Titel: {title}\nInterpret: {artist}\n\n" + "\n".join(f"{n}| {lines[i]}" for n, i in enumerate(idx, 1))
    out, usage = _claude(system, user, 2500)
    hints = {}
    for m in re.finditer(r"^\s*(\d+)\s*[:.)]\s*(.{2,80})$", out, re.M):
        hints[int(m.group(1))] = m.group(2).strip()
    if len(hints) < max(1, len(idx) // 2):
        raise ValueError("Die KI-Antwort war unbrauchbar – bitte nochmal versuchen.")
    res, pos = [], {i: n for n, i in enumerate(idx, 1)}
    for i, l in enumerate(lines):
        res.append(l)
        if i in pos and pos[i] in hints:
            res.append("~ " + hints[pos[i]])
    return "\n".join(res), usage


def ai_photo(b64, media, title):
    """Liest Liedtext mit Akkorden von einem Foto (Liederbuch, Zettel) ab."""
    if media not in ("image/jpeg", "image/png", "image/webp") or not re.fullmatch(r"[A-Za-z0-9+/=]{100,}", b64):
        raise ValueError("Kein gültiges Bild.")
    system = ("Du liest ein Foto einer Liedseite (Liederbuch, Notizzettel, Akkordblatt) ab und gibst es als reinen Text zurück: "
              "Akkorde in eigenen Zeilen genau über der Silbe, an der sie wechseln (Leerzeichen zur Ausrichtung), darunter die Textzeile. "
              "Strophen durch Leerzeilen trennen, Abschnittsüberschriften wie 'Refrain' als eigene Zeile. Akkordnamen im Format C, Am, G7, F#m, Bb. "
              "Wenn nur Text ohne Akkorde zu sehen ist, gib nur den Text zurück. Erfinde nichts dazu, lass Unleserliches weg. "
              "Gib NUR den abgelesenen Songtext aus, ohne Einleitung oder Kommentar.")
    content = [{"type": "image", "source": {"type": "base64", "media_type": media, "data": b64}},
               {"type": "text", "text": f"Titel (falls bekannt): {title or 'unbekannt'}"}]
    return _claude(system, content, 3500)


NOTE_RE = re.compile(r"[A-G][#b]?[3-6]")


def ai_melody(title, artist, text):
    """Fügt unter jede Textzeile eine Zeile '~♪ C4 D4 …' mit den Melodietönen (klingend) ein."""
    lines = [l for l in text.splitlines() if not l.startswith("~")]
    idx = [i for i, l in enumerate(lines) if l.strip() and not _is_chord_line(l) and not re.match(r"^\s*[@\[]?\s*\w+[:\]]?\s*$", l) and len(l) < 300][:80]
    if not idx:
        raise ValueError("Kein Liedtext gefunden")
    system = ("Du bist Musiklehrer und schreibst die Melodie eines Liedes als einfache Tonfolge auf. Für JEDE nummerierte Textzeile gibst du die Töne der Gesangsmelodie "
              "in der Reihenfolge, höchstens 14 Töne, ein Ton pro Silbe oder Haltepunkt, in der Originaltonart passend zu den Akkorden. Schreibweise: Notenname mit Oktave, "
              "Kreuz als #, b für Erniedrigung, z. B. C4 E4 G4 A#4. Bereich C4 bis C6. Du kennst die Melodie nur ungefähr: bleibe bei bekannten Liedern nah am Original, "
              "sonst wähle singbare Schritte in der Tonleiter und ende Phrasen auf Akkordtönen. Ausgabe: genau eine Zeile pro Textzeile im Format 'n: C4 D4 E4', nichts sonst.")
    user = f"Titel: {title}\nInterpret: {artist}\n\n" + "\n".join(f"{n}| {lines[i]}" for n, i in enumerate(idx, 1))
    out, usage = _claude(system, user, 3500)
    mel = {}
    for m in re.finditer(r"^\s*(\d+)\s*[:.)]\s*(.+)$", out, re.M):
        toks = NOTE_RE.findall(m.group(2))[:14]
        if toks:
            mel[int(m.group(1))] = toks
    if len(mel) < max(1, len(idx) // 2):
        raise ValueError("Die KI-Antwort war unbrauchbar – bitte nochmal versuchen.")
    res, pos = [], {i: n for n, i in enumerate(idx, 1)}
    for i, l in enumerate(lines):
        res.append(l)
        if i in pos and pos[i] in mel:
            res.append("~♪ " + " ".join(mel[pos[i]]))
    return "\n".join(res), usage


# ---------- Sicherung, Update, Listen-Import ----------
VERSION_FILE = ROOT / "VERSION"
UPDATE_DIR = STATE_FILE.parent
REPO = os.environ.get("UPDATE_REPO", "lazyAwly/raspberry-pi-tool")
MAX_RESTORE = 30_000_000


def bundled_unedited():
    """Mitgelieferte Songs, die noch unverändert in der Bibliothek liegen."""
    try:
        man = json.loads((ROOT / "bundled.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    import hashlib
    out = []
    for name, h in man.items():
        p = SONGS / name
        if SLUG.fullmatch(p.stem) and p.is_file() and hashlib.sha256(p.read_bytes()).hexdigest() == h:
            out.append(p)
    return out


TRASH = STATE_FILE.parent / "trash"
BACKUPS = STATE_FILE.parent / "backups"
TRASH_DAYS = 14
BACKUP_KEEP = 7
BACKUP_NAME = re.compile(r"ukulele-\d{4}-\d{2}-\d{2}\.zip")


def trash_song(p):
    """Verschiebt einen Song in den Papierkorb (statt ihn zu löschen) und räumt alte Einträge auf."""
    TRASH.mkdir(parents=True, exist_ok=True)
    key = f"{p.stem}__{int(time.time())}"
    shutil.move(str(p), str(TRASH / f"{key}.txt"))
    cutoff = time.time() - TRASH_DAYS * 86400
    for q in TRASH.glob("*.txt"):
        try:
            if q.stat().st_mtime < cutoff:
                q.unlink()
        except OSError:
            pass
    return key


def trash_list():
    out = []
    for q in sorted(TRASH.glob("*__*.txt"), key=lambda x: -x.stat().st_mtime) if TRASH.is_dir() else []:
        sid, _, ts = q.stem.rpartition("__")
        if SLUG.fullmatch(sid) and ts.isdigit():
            info = parse_song(q)
            out.append({"key": q.stem, "title": info["title"], "artist": info["artist"], "deleted": int(ts)})
    return out


def trash_restore(key):
    q = TRASH / f"{key}.txt"
    sid, _, ts = key.rpartition("__")
    if not (SLUG.fullmatch(sid) and ts.isdigit() and q.is_file()):
        raise ValueError("Eintrag nicht gefunden")
    dest, n = SONGS / f"{sid}.txt", 2
    while dest.exists():
        dest = SONGS / f"{sid}-{n}.txt"
        n += 1
    shutil.move(str(q), str(dest))
    return dest.stem


def backup_list():
    out = []
    for q in sorted(BACKUPS.glob("ukulele-*.zip"), reverse=True) if BACKUPS.is_dir() else []:
        if BACKUP_NAME.fullmatch(q.name):
            out.append({"name": q.name, "size": q.stat().st_size})
    return out


def backup_now(force=False):
    """Legt die Tagessicherung an (höchstens eine pro Tag) und behält die letzten BACKUP_KEEP."""
    BACKUPS.mkdir(parents=True, exist_ok=True)
    f = BACKUPS / f"ukulele-{time.strftime('%Y-%m-%d')}.zip"
    if force or not f.exists():
        tmp = f.with_suffix(".tmp")
        tmp.write_bytes(make_backup())
        tmp.replace(f)
    for old in sorted(BACKUPS.glob("ukulele-*.zip"), reverse=True)[BACKUP_KEEP:]:
        old.unlink(missing_ok=True)
    return f.name


def _backup_loop():
    while True:
        try:
            if time.localtime().tm_hour >= 3 and any(SONGS.glob("*.txt")):
                backup_now()
                health_set("backup")
        except (OSError, zipfile.BadZipFile) as e:
            health_set("backup", f"Die automatische Sicherung ist fehlgeschlagen: {e}")
        time.sleep(1800)


def make_backup():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(SONGS.glob("*.txt")):
            z.write(p, f"songs/{p.name}")
        if STATE_FILE.exists():
            z.writestr("state.json", json.dumps(load_state(), ensure_ascii=False))
    return buf.getvalue()


def restore_backup(data):
    """Spielt Songs und Zustand aus einem Backup-ZIP ein (vorhandene Songs werden überschrieben, nichts gelöscht)."""
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ValueError("Keine gültige Sicherungsdatei")
    songs = 0
    total = 0
    SONGS.mkdir(parents=True, exist_ok=True)
    for info in z.infolist():
        total += info.file_size
        if total > 100_000_000:
            raise ValueError("Datei zu groß")
        m = re.fullmatch(r"songs/([a-z0-9-]+)\.txt", info.filename)
        if m and info.file_size < 500_000:
            (SONGS / f"{m.group(1)}.txt").write_bytes(z.read(info))
            songs += 1
        elif info.filename == "state.json" and info.file_size < 2_000_000:
            save_state(clean_state(json.loads(z.read(info))))
    return songs


def current_version():
    try:
        return VERSION_FILE.read_text().strip()
    except OSError:
        return ""


def update_check():
    cur = current_version()
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/commits/main",
                                 headers={"Accept": "application/vnd.github.sha", "User-Agent": "ukulele-pi"})
    with urllib.request.urlopen(req, timeout=15) as r:
        sha = r.read().decode().strip()
    return {"current": cur, "latest": sha[:7], "newer": bool(cur) and not cur.endswith(sha[:7]) or not cur}


def update_status():
    log = UPDATE_DIR / "update.log"
    req = UPDATE_DIR / "update-request"
    try:
        text = log.read_text(encoding="utf-8", errors="replace")[-1500:]
    except OSError:
        text = ""
    if not req.exists() and re.search(r"(?i)fehler|error|failed|fehlgeschlagen", text[-400:]):
        health_set("update", "Das letzte Update meldet einen Fehler (siehe ⚙ → Update).")
    elif text and not req.exists():
        health_set("update")
    return {"pending": req.exists(), "log": text, "version": current_version()}


def request_update():
    UPDATE_DIR.mkdir(parents=True, exist_ok=True)
    (UPDATE_DIR / "update.log").write_text("", encoding="utf-8")
    (UPDATE_DIR / "update-request").write_text(str(int(time.time())), encoding="utf-8")


# ---------- Fernbedienung (Handy steuert den Pi-Bildschirm) ----------
REMOTE_LOCK = threading.Lock()
REMOTE = {"seq": 0, "cmds": collections.deque(maxlen=60), "status": {}, "status_at": 0}
REMOTE_CMDS = {"open", "scroll", "faster", "slower", "tup", "tdown", "next", "prev", "big", "pagenext", "pageprev", "secnext", "secprev", "focus", "fire", "wake", "home", "simple", "capoup", "capodown", "easy", "setadd", "setrm", "setup", "setdown"}


# ---------- Wunschbox für Gäste ----------
WISH_FILE = STATE_FILE.parent / "wishes.json"
WISH_LOCK = threading.Lock()


def wishes_load():
    try:
        d = json.loads(WISH_FILE.read_text(encoding="utf-8"))
        return [w for w in d if isinstance(w, dict) and SLUG.fullmatch(str(w.get("id", "")))][:60]
    except (OSError, ValueError, TypeError):
        return []


def wish_add(sid, name):
    if not (isinstance(sid, str) and SLUG.fullmatch(sid) and (SONGS / f"{sid}.txt").is_file()):
        raise ValueError("Song nicht gefunden")
    name = re.sub(r"\s+", " ", str(name or "")).strip()[:16]
    with WISH_LOCK:
        ws = wishes_load()
        w = next((x for x in ws if x["id"] == sid), None)
        if w:
            if name and name not in w["names"]:
                w["names"] = (w["names"] + [name])[:8]
            w["votes"] = w.get("votes", 1) + 1
        elif len(ws) < 50:
            ws.append({"id": sid, "names": [name] if name else [], "votes": 1, "at": int(time.time())})
        else:
            raise ValueError("Die Wunschliste ist voll")
        WISH_FILE.parent.mkdir(parents=True, exist_ok=True)
        WISH_FILE.write_text(json.dumps(ws, ensure_ascii=False), encoding="utf-8")
    return ws


def wish_clear(sid=None):
    with WISH_LOCK:
        ws = [w for w in wishes_load() if sid and w["id"] != sid]
        WISH_FILE.write_text(json.dumps(ws, ensure_ascii=False), encoding="utf-8")
    return ws


ID_CMDS = {"open", "setadd", "setrm", "setup", "setdown"}


def remote_push(cmd, arg=""):
    if cmd not in REMOTE_CMDS:
        raise ValueError("unbekannter Befehl")
    if cmd in ID_CMDS and not (isinstance(arg, str) and SLUG.fullmatch(arg)):
        raise ValueError("ungültige id")
    with REMOTE_LOCK:
        REMOTE["seq"] += 1
        REMOTE["cmds"].append((REMOTE["seq"], cmd, arg if cmd in ID_CMDS else ""))
        return REMOTE["seq"]


def remote_poll(since):
    with REMOTE_LOCK:
        return {"seq": REMOTE["seq"], "cmds": [{"n": n, "cmd": c, "arg": a} for n, c, a in REMOTE["cmds"] if n > since]}


def pi_status():
    out = {"host": socket.gethostname()}
    try:
        out["temp"] = round(int(Path("/sys/class/thermal/thermal_zone0/temp").read_text()) / 1000, 1)
    except (OSError, ValueError):
        pass
    try:
        du = shutil.disk_usage("/")
        out["disk_free_gb"], out["disk_total_gb"] = round(du.free / 1e9, 1), round(du.total / 1e9, 1)
    except OSError:
        pass
    try:
        for line in Path("/proc/net/wireless").read_text().splitlines()[2:]:
            parts = line.split()
            out["wifi"] = {"iface": parts[0].rstrip(":"), "quality": int(float(parts[2])), "of": 70}
    except (OSError, ValueError, IndexError):
        pass
    try:
        out["uptime_h"] = round(float(Path("/proc/uptime").read_text().split()[0]) / 3600, 1)
    except (OSError, ValueError):
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        out["ip"] = s.getsockname()[0]
        s.close()
    except OSError:
        pass
    return out


_STOP = {"the", "a", "an", "of", "and", "und", "der", "die", "das", "to", "in", "on", "me", "my", "it", "is"}
_GENERIC = {"traditional", "volkslied", "kinderlied", "misc", "kanon", "spiritual", "unbekannt", "folk"}


def _words(s):
    import unicodedata
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\(.*?\)|\[.*?\]", " ", s).replace("'", "").replace("\u2019", "")
    return re.findall(r"[a-z0-9]+", s)


def _matches(q, cand):
    """Passt ein Suchtreffer zur Zeile 'Interpret - Titel'? Verhindert, dass ein ganz anderer Song übernommen wird."""
    def check(artist, title):
        cw = set(_words(cand))
        tw = [w for w in _words(title) if w not in _STOP] or _words(title)
        if tw and sum(w in cw for w in tw) / len(tw) < 0.7:
            return False
        aw = [w for w in _words(artist) if len(w) >= 3 and w not in _GENERIC]
        return not aw or any(w in cw for w in aw)
    if " - " not in q:
        return check("", q)
    a, t = q.split(" - ", 1)
    return check(a, t) or check(t, a)  # auch "Titel - Interpret" akzeptieren


def import_best(query, instrument="uke"):
    """Sucht zu 'Interpret - Titel' den besten Akkord-Treffer und legt ihn in der Bibliothek ab."""
    q = query.strip()
    if len(q) < 3 or len(q) > 150:
        raise ValueError("Zeile zu kurz oder zu lang")
    results = [r for r in web_search(q, instrument) if r.get("chords") and not r.get("listing") and _matches(q, r["title"])]
    last = None
    for r in results[:3]:
        try:
            d = import_url(r["url"])
        except (ValueError, OSError) as e:
            last = e
            continue
        if sum(1 for l in d["text"].split("\n") if _is_chord_line(l)) < 2 and not chordpro.looks_like_chordpro(d["text"]):
            continue
        title, artist = d.get("title") or q, d.get("artist") or ""
        if " - " in q and (not artist or not d.get("title")):
            a, t = q.split(" - ", 1)
            artist, title = artist or a.strip(), d.get("title") or t.strip()
        title, artist, text = chordpro.normalize(title, artist, d["text"])
        if (SONGS / f"{slugify(f'{title}-{artist}' if artist else title)}.txt").exists():
            return {"id": slugify(f"{title}-{artist}" if artist else title), "title": title, "artist": artist, "skipped": True}
        sid = write_song(title, artist, text)
        return {"id": sid, "title": title, "artist": artist}
    raise ValueError("Kein passender Treffer" if not last else f"Nicht ladbar: {last}")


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

    def _auth_ok(self):
        """Ohne gesetztes Passwort offen wie bisher. Mit Passwort: Heimnetz/Tailscale frei, alles andere nur mit Passwort."""
        pw = remote_password()
        if not pw:
            return True
        peer = self.client_address[0]
        ip = peer
        if ipaddress.ip_address(peer.split("%")[0]).is_loopback:  # Tunnel (cloudflared, Reverse-Proxy) läuft lokal: echte Adresse aus dem Header
            ip = self.headers.get("CF-Connecting-IP") or (self.headers.get("X-Forwarded-For") or "").split(",")[-1].strip() or peer
        if _is_local(ip):
            return True
        import base64, hmac
        try:
            given = base64.b64decode((self.headers.get("Authorization") or "")[6:]).decode("utf-8", "replace").split(":", 1)[1]
        except Exception:
            given = ""
        if hmac.compare_digest(given.encode(), pw.encode()):
            return True
        time.sleep(1)  # bremst Raten
        self.send_response(401)
        self.send_header("WWW-Authenticate", 'Basic realm="Ukulele"')
        self.send_header("Content-Length", "0")
        self.end_headers()
        return False

    def do_GET(self):
        if not self._auth_ok():
            return
        path = unquote(self.path.split("?")[0])
        if path in ("/", "/index.html"):
            # Dateinamen mit Versionsnummer versehen: nach einem Update lädt der Browser garantiert die neuen Skripte
            try:
                ver = int(max(p.stat().st_mtime for p in list(STATIC.glob("*.js")) + list(STATIC.glob("*.css"))))
                page = re.sub(r'(src|href)="([\w-]+\.(?:js|css))"', rf'\1="\2?v={ver}"', (STATIC / "index.html").read_text(encoding="utf-8")).encode()
            except (OSError, ValueError):
                return super().do_GET()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(page)
            return
        if path == "/api/songs":
            songs = [parse_song(p) for p in SONGS.glob("*.txt")]
            for s in songs:
                s["lines"] = s.pop("text").count("\n") + 1
            songs.sort(key=lambda s: s["title"].lower())
            return self._json(songs)
        if path == "/api/state":
            return self._json(load_state())
        if path == "/api/config":
            return self._json({"ai": bool(ai_key()), "model": AI_MODEL})
        if path == "/api/charts":
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            try:
                return self._json(charts((qs.get("country") or ["de"])[0]))
            except (OSError, ValueError) as e:
                return self._json({"error": f"Charts nicht erreichbar: {e}"}, 502)
        if path == "/api/trash":
            return self._json(trash_list())
        if path == "/api/backups":
            return self._json(backup_list())
        if path.startswith("/api/backups/") and BACKUP_NAME.fullmatch(path[len("/api/backups/"):]):
            f = BACKUPS / path[len("/api/backups/"):]
            if f.is_file():
                data = f.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Disposition", f'attachment; filename="{f.name}"')
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            return self._json({"error": "nicht gefunden"}, 404)
        if path == "/api/ai-usage":
            return self._json(ai_usage())
        if path == "/api/backup":
            data = make_backup()
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Disposition", f'attachment; filename="ukulele-sicherung-{time.strftime("%Y-%m-%d")}.zip"')
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/status":
            return self._json(pi_status())
        if path == "/api/songs-text":
            return self._json({p.stem: parse_song(p)["text"] for p in SONGS.glob("*.txt")})
        if path == "/api/remote":
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            try:
                since = int((qs.get("since") or ["0"])[0])
            except ValueError:
                since = 0
            r = remote_poll(since)
            if (qs.get("status") or [""])[0]:
                r["status"] = REMOTE["status"] if time.time() - REMOTE["status_at"] < 15 else {}
            return self._json(r)
        if path == "/api/bundled":
            return self._json({"count": len(bundled_unedited())})
        if path == "/api/version":
            return self._json({"version": current_version()})
        if path == "/api/update-check":
            try:
                return self._json(update_check())
            except (urllib.error.URLError, OSError, ValueError) as e:
                return self._json({"error": f"GitHub nicht erreichbar: {e}"}, 502)
        if path == "/api/wishes":
            ws = wishes_load()
            known = {p.stem for p in SONGS.glob("*.txt")}
            return self._json([w for w in ws if w["id"] in known])
        if path == "/api/health":
            return self._json({"issues": health_issues()})
        if path == "/api/update-status":
            return self._json(update_status())
        if path == "/api/search":
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            q = (qs.get("q") or [""])[0].strip()
            if not q or len(q) > 200:
                return self._json({"error": "Suchbegriff fehlt"}, 400)
            try:
                return self._json(web_search(q, (qs.get("instrument") or ["uke"])[0]))
            except OSError as e:
                return self._json({"error": str(e)}, 502)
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
        if not self._auth_ok():
            return
        try:
            if self.path == "/api/restore":
                n = int(self.headers.get("Content-Length", 0))
                if n <= 0 or n > MAX_RESTORE:
                    raise ValueError("ungültige Größe")
                return self._json({"songs": restore_backup(self.rfile.read(n))})
            d = self._body()
            if self.path == "/api/remote":
                return self._json({"seq": remote_push(str(d.get("cmd", "")), d.get("arg", ""))})
            if self.path == "/api/remote-status":
                st = d.get("status") if isinstance(d.get("status"), dict) else {}
                REMOTE["status"] = {k: st[k] for k in ("id", "title", "scrolling", "speed", "transpose", "fire", "big", "simple", "capo") if k in st and isinstance(st[k], (str, int, bool)) and len(str(st[k])) < 200}
                REMOTE["status_at"] = time.time()
                return self._json({"ok": True})
            if self.path == "/api/bundled-delete":
                ps = bundled_unedited()
                for p in ps:
                    trash_song(p)
                return self._json({"deleted": len(ps)})
            if self.path == "/api/trash-restore":
                return self._json({"id": trash_restore(str(d.get("key", "")))})
            if self.path == "/api/trash-empty":
                for q in TRASH.glob("*.txt") if TRASH.is_dir() else []:
                    q.unlink(missing_ok=True)
                return self._json({"ok": True})
            if self.path == "/api/backup-now":
                return self._json({"name": backup_now(True), "list": backup_list()})
            if self.path == "/api/backup-restore":
                name = str(d.get("name", ""))
                if not BACKUP_NAME.fullmatch(name) or not (BACKUPS / name).is_file():
                    raise ValueError("Sicherung nicht gefunden")
                return self._json({"songs": restore_backup((BACKUPS / name).read_bytes())})
            if self.path == "/api/update":
                request_update()
                return self._json({"ok": True})
            if self.path == "/api/import-best":
                return self._json(import_best(str(d["query"]), str(d.get("instrument", "uke"))), 201)
            if self.path == "/api/songs":
                sid = d.get("id")
                if sid is not None and not (isinstance(sid, str) and SLUG.fullmatch(sid)):
                    raise ValueError("ungültige id")
                sid = write_song(str(d["title"]), str(d.get("artist", "")), str(d["text"]), sid)
                return self._json({"id": sid}, 201)
            if self.path == "/api/import":
                return self._json(import_url(str(d["url"]).strip()))
            if self.path == "/api/config":
                c = load_config()
                key = str(d.get("anthropic_key", "")).strip()
                if key:
                    c["anthropic_key"] = key
                else:
                    c.pop("anthropic_key", None)
                save_config(c)
                return self._json({"ai": bool(ai_key())})
            if self.path == "/api/ai-harmony":
                text, usage = ai_harmony(str(d.get("title", ""))[:200], str(d.get("artist", ""))[:200], str(d.get("text", ""))[:20000])
                return self._json({"text": text, "usage": usage})
            if self.path == "/api/wishes":
                wish_add(d.get("id"), d.get("name"))
                return self._json({"ok": True}, 201)
            if self.path == "/api/wishes-clear":
                wish_clear(d.get("id") if isinstance(d.get("id"), str) else None)
                return self._json({"ok": True})
            if self.path == "/api/ai-photo":
                text, usage = ai_photo(str(d.get("image", "")), str(d.get("media", "")), str(d.get("title", ""))[:200])
                return self._json({"text": text, "usage": usage})
            if self.path == "/api/ai-melody":
                text, usage = ai_melody(str(d.get("title", ""))[:200], str(d.get("artist", ""))[:200], str(d.get("text", ""))[:20000])
                return self._json({"text": text, "usage": usage})
            if self.path == "/api/ai-chords":
                text, usage = ai_chords(str(d.get("title", ""))[:200], str(d.get("artist", ""))[:200], str(d.get("text", ""))[:20000],
                                        str(d.get("instrument", "uke")), str(d.get("key", ""))[:10])
                return self._json({"text": text, "usage": usage})
            if self.path == "/api/ai-usage-reset":
                USAGE_FILE.unlink(missing_ok=True)
                return self._json(ai_usage())
        except (ValueError, KeyError, TypeError) as e:
            return self._json({"error": str(e) or "ungültige Anfrage"}, 400)
        except (urllib.error.URLError, OSError) as e:
            return self._json({"error": f"Abruf fehlgeschlagen: {e}"}, 502)
        return self._json({"error": "nicht gefunden"}, 404)

    def do_PUT(self):
        if not self._auth_ok():
            return
        if self.path != "/api/state":
            return self._json({"error": "nicht gefunden"}, 404)
        try:
            save_state(clean_state(self._body()))
        except (ValueError, AttributeError, TypeError):
            return self._json({"error": "ungültige Anfrage"}, 400)
        return self._json({"ok": True})

    def do_DELETE(self):
        if not self._auth_ok():
            return
        if not self.path.startswith("/api/songs/"):
            return self._json({"error": "nicht gefunden"}, 404)
        p = self._song_path(self.path[len("/api/songs/"):])
        if p and p.exists():
            return self._json({"ok": True, "key": trash_song(p)})
        return self._json({"error": "nicht gefunden"}, 404)

    def end_headers(self):
        # Statische Dateien immer neu prüfen lassen, damit nach einem Update nie alte und neue Teile gemischt werden
        if not any(b"Cache-Control" in h for h in getattr(self, "_headers_buffer", [])):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", 8080))
    SONGS.mkdir(parents=True, exist_ok=True)
    threading.Thread(target=_backup_loop, daemon=True).start()
    print(f"Läuft auf http://0.0.0.0:{port}")
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
