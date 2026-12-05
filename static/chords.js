// Ukulele-Akkorde (Stimmung G C E A): Griffbilder berechnen, als SVG zeichnen, Songs transponieren.
const Chords = (() => {
  // Leersaiten als Halbtöne (tief -> hoch). Ukulele G4 C4 E4 A4, Bariton D3 G3 B3 E4, Gitarre E2 A2 D3 G3 B3 E4
  const INSTRUMENTS = {
    uke: { name: "Ukulele", open: [7, 0, 4, 9], maxFret: 5 },
    bari: { name: "Bariton-Ukulele", open: [2, 7, 11, 4], maxFret: 5 },
    guitar: { name: "Gitarre", open: [4, 9, 2, 7, 11, 4], maxFret: 7 },
  };
  let inst = "uke";
  const OPEN = () => INSTRUMENTS[inst].open;
  const SHARP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
  const NAMES_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  const QUALITY = {
    "": [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], "-": [0, 3, 7], 5: [0, 7],
    7: [0, 4, 7, 10], m7: [0, 3, 7, 10], min7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11], "7+": [0, 4, 8, 10],
    dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], "+": [0, 4, 8],
    sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7], "7sus4": [0, 5, 7, 10],
    6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 9: [0, 4, 7, 10, 2], m9: [0, 3, 7, 10, 2], maj9: [0, 4, 7, 11, 2],
    add9: [0, 4, 7, 2], madd9: [0, 3, 7, 2], add: [0, 4, 7, 2],
  };
  const CHORD_RE = /^([A-G])([#b]?)([^/\s]*?)(?:\/([A-G])([#b]?))?$/;
  const FILLER = new Set(["|", "||", "/", "-", "–", "x2", "x3", "x4", "2x", "3x", "4x", "(", ")", "N.C.", "NC", "%"]);

  function parse(tok) {
    const m = CHORD_RE.exec(tok);
    if (!m) return null;
    const q = m[3];
    if (!(q in QUALITY) && !/^(m|maj|min|M)?\d*(sus[24]?|add\d+)?(b5|#5|b9|#9)?$/.test(q)) return null;
    const root = (SHARP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? 11 : 0)) % 12;
    const bass = m[4] ? (SHARP[m[4]] + (m[5] === "#" ? 1 : m[5] === "b" ? 11 : 0)) % 12 : null;
    return { root, q, bass, flat: m[2] === "b" || m[5] === "b" };
  }

  function intervals(q) {
    if (q in QUALITY) return QUALITY[q];
    const base = /^(m|min)(?!aj)/.test(q) ? QUALITY.m : QUALITY[""];
    return base; // unbekannte Erweiterung: Grundakkord als Näherung
  }

  // Gewohnte Standardgriffe, wo der Algorithmus einen ungewöhnlichen findet (Schlüssel: Grundton-Halbton:Typ)
  const STANDARD = { "4:": [4, 4, 4, 2], "4:m": [0, 4, 3, 2], "5:maj7": [2, 4, 1, 3], "5:M7": [2, 4, 1, 3], "8:": [5, 3, 4, 3] };
  // Übliche Gitarrengriffe (x = nicht gespielt), wo die Suche etwas Exotisches findet
  const G = (t) => [...t].map((ch) => (ch === "x" ? -1 : parseInt(ch, 36)));
  const GUITAR_STANDARD = {
    "5:": G("133211"), "5:m": G("133111"), "11:": G("x24442"), "11:m": G("x24432"), "10:": G("x13331"),
    "6:": G("244322"), "6:m": G("244222"), "7:": G("320033"), "7:m": G("355333"), "0:m": G("x35543"),
    "0:add9": G("x32030"), "8:": G("466544"), "9:m7": G("x02010"), "4:m7": G("022030"),
  };
  let cache = {};
  function voicing(tok) {
    const key = inst + tok;
    if (key in cache) return cache[key];
    const c = parse(tok);
    if (!c) return (cache[key] = null);
    const k = c.root + ":" + c.q;
    if (inst === "uke" && k in STANDARD) return (cache[key] = STANDARD[k]);
    if (inst === "guitar" && k in GUITAR_STANDARD) return (cache[key] = GUITAR_STANDARD[k]);
    if (inst === "bari") { // Bariton = Ukulele eine Quarte tiefer: gleiche Griffe, Akkord 5 Halbtöne tiefer benannt
      const prev = inst; inst = "uke";
      const v = voicing(transposeToken(tok, 5, false)); inst = prev;
      return (cache[key] = v);
    }
    const open = OPEN(), n = open.length, maxF = INSTRUMENTS[inst].maxFret, guitar = n > 4;
    const all = intervals(c.q).map((i) => (c.root + i) % 12);
    let req = intervals(c.q);
    if (req.length > n || (guitar ? req.length > 5 : req.length > 4)) req = req.filter((i) => i !== 7); // 5. Ton weglassen
    const need = req.map((i) => (c.root + i) % 12);
    const bassPc = c.bass != null ? c.bass : c.root;
    let best = null, bestScore = 1e9;
    const f = new Array(n).fill(0);
    const rec = (i, muting) => {
      if (i === n) {
        const sounding = f.map((x, k) => (x < 0 ? -1 : (open[k] + x) % 12)).filter((x) => x >= 0);
        if (sounding.length < (guitar ? 4 : n)) return;
        if (!sounding.every((p) => all.includes(p)) || !need.every((p) => sounding.includes(p))) return;
        const fretted = f.filter((x) => x > 0);
        const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
        if (span > 3) return;
        let score = Math.max(...f) * 10 + f.reduce((x, y) => x + Math.max(0, y), 0) + span * 3 + (fretted.length > 3 ? 4 : 0);
        if (guitar) {
          score += f.filter((x) => x < 0).length * 3;
          if (sounding[0] !== bassPc) score += 60; // Bass soll der Grundton sein
        }
        if (score < bestScore) { bestScore = score; best = f.slice(); }
        return;
      }
      for (let x = guitar && muting ? -1 : 0; x <= maxF; x++) { f[i] = x; rec(i + 1, muting && x < 0); }
    };
    rec(0, true);
    return (cache[key] = best);
  }

  function diagram(tok) {
    const f = voicing(tok);
    const n = OPEN().length;
    const W = 64, H = 84, x0 = 12, x1 = 52, y0 = 24, fh = 11, dx = (x1 - x0) / (n - 1);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${tok}">`;
    svg += `<text x="${W / 2}" y="12" text-anchor="middle" class="cn">${tok}</text>`;
    if (!f) return svg + `<text x="${W / 2}" y="50" text-anchor="middle" class="cm">?</text></svg>`;
    const fretted = f.filter((x) => x > 0);
    const start = fretted.length && Math.max(...fretted) > 4 ? Math.min(...fretted) : 1;
    for (let i = 0; i < n; i++) { const x = x0 + i * dx; svg += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + fh * 5}" class="gs"/>`; }
    for (let j = 0; j <= 5; j++) svg += `<line x1="${x0}" y1="${y0 + j * fh}" x2="${x1}" y2="${y0 + j * fh}" class="${j === 0 && start === 1 ? "gn" : "gf"}"/>`;
    // Barré: gleicher Bund auf mehreren Saiten, ab erster bis letzter Saite
    const minF = fretted.length ? Math.min(...fretted) : 0;
    const bar = f.map((x, i) => (x === minF ? i : -1)).filter((i) => i >= 0);
    if (n > 4 && minF > 0 && bar.length >= 3 && bar[0] === f.findIndex((x) => x > 0)) {
      const y = y0 + (minF - start + 0.5) * fh;
      svg += `<line x1="${x0 + bar[0] * dx}" y1="${y}" x2="${x0 + bar[bar.length - 1] * dx}" y2="${y}" class="gb"/>`;
    }
    f.forEach((fr, i) => {
      const x = x0 + i * dx;
      if (fr < 0) svg += `<text x="${x}" y="${y0 - 3}" text-anchor="middle" class="cm">×</text>`;
      else if (fr === 0) svg += `<circle cx="${x}" cy="${y0 - 6}" r="3" class="go"/>`;
      else svg += `<circle cx="${x}" cy="${y0 + (fr - start + 0.5) * fh}" r="4.2" class="gd"/>`;
    });
    if (start > 1) svg += `<text x="${x1 + 3}" y="${y0 + fh * 0.8}" class="cm">${start}</text>`;
    return svg + "</svg>";
  }

  function isChordLine(line) {
    const toks = line.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return false;
    let n = 0;
    for (const t of toks) { if (parse(t)) n++; else if (!FILLER.has(t)) return false; }
    return n > 0;
  }

  // Vereinfachen wie bei Ultimate Guitar: Erweiterungen weg, Bass-Ton weg, dim/sus/aug -> Dur bzw. Moll.
  // Dominant-7 bleibt (auf der Ukulele leicht), außer bei Stufe 2.
  function simplifyQuality(q, level) {
    const minor = /^(m|min|-)(?!aj)/.test(q) || /^dim|^m7b5/.test(q);
    if (minor) return "m";
    if (/^(7|9|11|13)$/.test(q) && level < 2) return "7";
    return "";
  }

  function transposeToken(tok, by, preferFlat, simp) {
    const c = parse(tok);
    if (!c) return tok;
    const names = preferFlat ? NAMES_FLAT : NAMES;
    const base = tok.match(CHORD_RE);
    const r = names[(c.root + by + 120) % 12];
    if (simp) return r + simplifyQuality(base[3], simp);
    const b = c.bass == null ? "" : "/" + names[(c.bass + by + 120) % 12];
    return r + base[3] + b;
  }

  function transposeLine(line, by, preferFlat, simp) {
    let out = "";
    const re = /\S+/g;
    let m;
    while ((m = re.exec(line))) {
      const tok = parse(m[0]) ? transposeToken(m[0], by, preferFlat, simp) : m[0];
      if (out.length < m.index) out += " ".repeat(m.index - out.length);
      else if (out.length && !out.endsWith(" ")) out += " ";
      out += tok;
    }
    return out;
  }

  // text -> { lines:[{text, chord}], chords:[einzigartig, in Reihenfolge] }
  function analyze(text, by = 0, simp = 0) {
    const flat = /\b[A-G]b/.test(text.split("\n").filter(isChordLine).join(" ")) || [3, 5, 8, 10].includes(((by % 12) + 12) % 12);
    const seen = new Set(), chords = [];
    const lines = text.split("\n").map((l) => {
      if (!isChordLine(l)) return { text: l, chord: false };
      const t = by || simp ? transposeLine(l, by, flat, simp) : l;
      for (const tok of t.trim().split(/\s+/)) if (parse(tok) && !seen.has(tok)) { seen.add(tok); chords.push(tok); }
      return { text: t, chord: true };
    });
    return { lines, chords };
  }

  function setInstrument(k) { if (k in INSTRUMENTS) { inst = k; cache = {}; } }
  const api = { INSTRUMENTS, setInstrument, get instrument() { return inst; }, parse, voicing, diagram, isChordLine, transposeLine, analyze, NAMES };
  if (typeof module !== "undefined") module.exports = api;
  return api;
})();
