#!/usr/bin/env python3
"""Wandelt library/*.cho (ChordPro, Songs getrennt durch '---') in songs/*.txt um."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import chordpro  # noqa: E402
import server  # noqa: E402

n = 0
for f in sorted((ROOT / "library").glob("*.cho")):
    for block in f.read_text(encoding="utf-8").split("\n---\n"):
        if block.strip():
            server.write_song("", "", block)
            n += 1
print(f"{n} Songs erzeugt in songs/")

# Manifest der mitgelieferten Songs (Hash), damit die App unveränderte Beispiel-Songs gesammelt entfernen kann
import hashlib, json  # noqa: E402
man = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((ROOT / "songs").glob("*.txt"))}
(ROOT / "bundled.json").write_text(json.dumps(man, indent=0), encoding="utf-8")
