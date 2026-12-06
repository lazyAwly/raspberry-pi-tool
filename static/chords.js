// Ukulele-Akkorde (Stimmung G C E A): Griffbilder berechnen, als SVG zeichnen, Songs transponieren.
const Chords = (() => {
  // Leersaiten als Halbtöne (tief -> hoch). Ukulele G4 C4 E4 A4, Bariton D3 G3 B3 E4, Gitarre E2 A2 D3 G3 B3 E4
  const INSTRUMENTS = {
    uke: { name: "Ukulele", open: [7, 0, 4, 9], midi: [67, 60, 64, 69], maxFret: 5 },
    bari: { name: "Bariton-Ukulele", open: [2, 7, 11, 4], midi: [50, 55, 59, 64], maxFret: 5 },
    guitar: { name: "Gitarre", open: [4, 9, 2, 7, 11, 4], midi: [40, 45, 50, 55, 59, 64], maxFret: 7 },
    gdrop: { name: "Gitarre (Drop D)", open: [2, 9, 2, 7, 11, 4], midi: [38, 45, 50, 55, 59, 64], maxFret: 7 },
    gdadgad: { name: "Gitarre (DADGAD)", open: [2, 9, 2, 7, 9, 2], midi: [38, 45, 50, 55, 57, 62], maxFret: 7 },
    geb: { name: "Gitarre (Halbton tiefer)", open: [3, 8, 1, 6, 10, 3], midi: [39, 44, 49, 54, 58, 63], maxFret: 7 },
    asax: { name: "Altsaxophon (Es)", sax: true, shift: 9, open: [], midi: [], maxFret: 0 }, // "Griff" = geschriebene Töne (Noten) des Akkords, aufsteigend
    tsax: { name: "Tenorsaxophon (B)", sax: true, shift: 14, open: [], midi: [], maxFret: 0 },
    piano: { name: "Klavier", keys: true, open: [], midi: [], maxFret: 0 }, // "Griff" = MIDI-Noten: Bass links, Akkord rechts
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
  // Klavier: Basston (Grundton oder Slash-Bass) in der tiefen Oktave, Akkord in Grundstellung um das eingestrichene C
  function pianoVoicing(c) {
    let prev = -1;
    const iv = intervals(c.q).map((i) => { while (i < prev) i += 12; prev = i; return i; });
    let base = 55 + ((c.root - 55) % 12 + 12) % 12;
    if (base + Math.max(...iv) > 79) base -= 12;
    return [36 + (c.bass != null ? c.bass : c.root), ...iv.map((i) => base + i)];
  }
  // Saxophon: Akkordtöne aufsteigend als geschriebene Noten (Altsax klingt 9 Halbtöne, Tenorsax 14 tiefer als geschrieben)
  function saxVoicing(c) {
    const sh = INSTRUMENTS[inst].shift;
    let prev = -1;
    const iv = intervals(c.q).map((i) => { while (i < prev) i += 12; prev = i; return i; });
    let base = 60 + (((c.root + sh) % 12) + 12) % 12;
    if (base + Math.max(...iv) > 84) base -= 12;
    return iv.map((i) => base + i);
  }
  const LET = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"], SHARPY = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  function spell(m, flat) {
    let pc = m % 12, acc = "";
    let li = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][pc];
    if (SHARPY[pc]) { if (flat) { li = (li + 1) % 7; acc = "♭"; } else acc = "♯"; }
    return { li, acc, oct: Math.floor(m / 12) - 1 - (flat && SHARPY[pc] && li === 0 ? -1 : 0) };
  }
  const GER = ["C", "D", "E", "F", "G", "A", "H"];
  const noteName = (s) => (s.acc === "♭" && s.li === 6 ? "B" : GER[s.li] + s.acc);
  function staff(tok, f) {
    const n = f ? f.length : 0, sp = 6, W = 40 + Math.max(n, 3) * 24, H = 96, yb = 62;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W * 1.3}" height="${H * 1.3}" class="staff" role="img" aria-label="${tok}">`;
    svg += `<text x="${W / 2}" y="11" text-anchor="middle" class="cn">${tok}</text>`;
    for (let i = 0; i < 5; i++) svg += `<line x1="4" x2="${W - 4}" y1="${yb - i * sp}" y2="${yb - i * sp}" class="sl"/>`;
    svg += `<text x="6" y="${yb + 3}" class="clef" font-size="${sp * 5.2}">𝄞</text>`;
    if (!f) return svg + `<text x="${W / 2}" y="${yb - 8}" text-anchor="middle" class="cm">?</text></svg>`;
    const flat = /^[A-G]b/.test(tok);
    f.forEach((m, i) => {
      const s = spell(m, flat), step = s.oct * 7 + s.li, y = yb - (step - 30) * sp / 2, x = 38 + i * 24;
      for (let st = 28; st >= step; st -= 2) { const ly = yb - (st - 30) * sp / 2; if (st <= 28) svg += `<line x1="${x - 8}" x2="${x + 8}" y1="${ly}" y2="${ly}" class="sl"/>`; }
      for (let st = 40; st <= step; st += 2) { const ly = yb - (st - 30) * sp / 2; svg += `<line x1="${x - 8}" x2="${x + 8}" y1="${ly}" y2="${ly}" class="sl"/>`; }
      if (s.acc) svg += `<text x="${x - 14}" y="${y + 4}" class="acc">${s.acc}</text>`;
      svg += `<ellipse cx="${x}" cy="${y}" rx="4.6" ry="3.4" class="nh"/>`;
      svg += `<text x="${x}" y="${H - 6}" text-anchor="middle" class="nn">${noteName(s)}</text>`;
    });
    return svg + "</svg>";
  }
  // Melodiezeile (Töne mit Oktave, klingend) als Notensystem; beim Saxophon in geschriebene Töne umgerechnet
  function melodySvg(toks) {
    const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 }, sh = INSTRUMENTS[inst].sax ? INSTRUMENTS[inst].shift : 0;
    const ms = toks.map((t) => { const m = /^([A-GH])([#b]?)(\d)$/.exec(t); return m ? 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + sh : null; }).filter((x) => x != null);
    if (!ms.length) return "";
    const flat = toks.some((t) => /^[A-G]b/.test(t)), sp = 5, step = 20, W = 34 + ms.length * step, yb = 52, H = 88;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W * 1.8}" height="${H * 1.8}" class="staff mel" role="img" aria-label="Melodie">`;
    for (let i = 0; i < 5; i++) svg += `<line x1="2" x2="${W - 2}" y1="${yb - i * sp}" y2="${yb - i * sp}" class="sl"/>`;
    svg += `<text x="4" y="${yb + 3}" class="clef" font-size="${sp * 5.2}">𝄞</text>`;
    ms.forEach((m, i) => {
      const s = spell(m, flat), st = s.oct * 7 + s.li, y = yb - (st - 30) * sp / 2, x = 34 + i * step - 6;
      for (let k = 28; k >= st; k -= 2) { const ly = yb - (k - 30) * sp / 2; svg += `<line x1="${x - 7}" x2="${x + 7}" y1="${ly}" y2="${ly}" class="sl"/>`; }
      for (let k = 40; k <= st; k += 2) { const ly = yb - (k - 30) * sp / 2; svg += `<line x1="${x - 7}" x2="${x + 7}" y1="${ly}" y2="${ly}" class="sl"/>`; }
      if (s.acc) svg += `<text x="${x - 13}" y="${y + 3}" class="acc">${s.acc}</text>`;
      svg += `<ellipse cx="${x}" cy="${y}" rx="4" ry="3" class="nh"/><text x="${x}" y="${H - 4}" text-anchor="middle" class="nn">${noteName(s)}</text>`;
    });
    return svg + "</svg>";
  }
  let cache = {}, custom = {};
  function setCustom(m) { custom = m || {}; cache = {}; }
  function voicing(tok) {
    const key = inst + tok;
    if (key in cache) return cache[key];
    if (custom[inst] && custom[inst][tok]) return (cache[key] = custom[inst][tok]);
    const c = parse(tok);
    if (!c) return (cache[key] = null);
    if (inst === "piano") return (cache[key] = pianoVoicing(c));
    if (INSTRUMENTS[inst].sax) return (cache[key] = saxVoicing(c));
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

  // Klaviatur C2 bis B5, Bass-Ton und Akkord-Töne hervorgehoben
  function keyboard(tok, f) {
    const LO = 36, HI = 83, WK = [0, 2, 4, 5, 7, 9, 11], kw = 4.5, kh = 34, W = 28 * kw + 2, H = 56;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W * 1.15}" height="${H * 1.15}" class="kbd" role="img" aria-label="${tok}">`;
    svg += `<text x="${W / 2}" y="12" text-anchor="middle" class="cn">${tok}</text>`;
    if (!f) return svg + `<text x="${W / 2}" y="38" text-anchor="middle" class="cm">?</text></svg>`;
    const bass = f[0], rh = new Set(f.slice(1));
    let wi = 0; const xs = {};
    for (let m = LO; m <= HI; m++) {
      if (!WK.includes(m % 12)) continue;
      xs[m] = 1 + wi * kw;
      svg += `<rect x="${xs[m]}" y="18" width="${kw}" height="${kh}" class="kw${rh.has(m) ? " kh" : m === bass ? " kb" : ""}"/>`;
      wi++;
    }
    for (let m = LO; m <= HI; m++) {
      if (WK.includes(m % 12) || !(m - 1 in xs)) continue;
      svg += `<rect x="${xs[m - 1] + kw * 0.68}" y="18" width="${kw * 0.64}" height="${kh * 0.6}" class="kk${rh.has(m) ? " kh" : m === bass ? " kb" : ""}"/>`;
    }
    return svg + "</svg>";
  }

  function diagram(tok) {
    const f = voicing(tok);
    if (inst === "piano") return keyboard(tok, f);
    if (INSTRUMENTS[inst].sax) return staff(tok, f);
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

  // Akkord anspielen (Web Audio, gezupft von tief nach hoch)
  let actx = null;
  function play(tok) {
    const f = voicing(tok);
    if (!f) return;
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    const sx = INSTRUMENTS[inst].sax, piano = inst === "piano" || sx, base = INSTRUMENTS[inst].midi, t0 = actx.currentTime + 0.02;
    let i = 0;
    f.forEach((fr, s) => {
      if (fr < 0) return;
      const hz = 440 * Math.pow(2, ((sx ? fr - INSTRUMENTS[inst].shift : piano ? fr : base[s] + fr) - 69) / 12), t = t0 + i++ * (sx ? 0.28 : piano ? 0.012 : 0.045);
      const o = actx.createOscillator(), o2 = actx.createOscillator(), g = actx.createGain(), lp = actx.createBiquadFilter();
      o.type = "triangle"; o2.type = "sine"; o.frequency.value = hz; o2.frequency.value = hz * 2;
      lp.type = "lowpass"; lp.frequency.setValueAtTime(hz * 6, t); lp.frequency.exponentialRampToValueAtTime(hz * 1.5, t + 1.2);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(lp); o2.connect(lp); lp.connect(g).connect(actx.destination);
      o.start(t); o2.start(t); o.stop(t + 1.7); o2.stop(t + 1.7);
    });
  }

  // Töne eines Akkords (für die Stimm-Hilfe der zweiten Stimme) und einzelne Töne anspielen
  function tones(tok) {
    const c = parse(tok);
    if (!c) return [];
    const names = c.flat ? NAMES_FLAT : NAMES;
    return [...new Set(intervals(c.q).map((i) => (c.root + i) % 12))].map((pc) => ({ pc, name: names[pc] }));
  }
  function playTone(pc, delay = 0, dur = 1.1) {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    const hz = 440 * Math.pow(2, (60 + pc - 69) / 12) * (pc < 5 ? 1 : 0.5), t = actx.currentTime + 0.02 + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "sine"; o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.05);
  }

  function setInstrument(k) { if (k in INSTRUMENTS) { inst = k; cache = {}; } }
  const api = { INSTRUMENTS, setInstrument, setCustom, play, tones, playTone, get instrument() { return inst; }, parse, voicing, diagram, melodySvg, isChordLine, transposeLine, analyze, NAMES };
  if (typeof module !== "undefined") module.exports = api;
  return api;
})();
