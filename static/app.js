const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

let songs = [], current = null, tab = "all", selIdx = 0, editingId = null;
let S = { favorites: [], setlist: [], prefs: {}, chords: {}, settings: { focus_auto: 1, col_sie: "#ff9ec4", col_er: "#8ec5ff", auto_next: 0, metro_auto: 0, video_url: "", instrument: "uke", idle_minutes: 5, night_from: "", night_to: "", pedal: "page", count_in: 0, metro_sound: "click", boomwhackers: 0, bw_note: "all" } };
let selMode = false, picked = new Set();
let artistF = "", sortBy = localStorage.sortBy || "title", tagF = "", diffs = null, nextTimer = null, metroByScroll = false, curSpans = [], curIdx = -1;
let paged = localStorage.paged === "1", page = 0, big = false, bigSeq = [], bigIdx = 0;
const idleMs = () => (Number(params.get("idle")) || S.settings.idle_minutes || 5) * 60 * 1000; // ?idle=Minuten überschreibt
const simp = () => pref(current.id).simple || 0;
const eff = () => current.transpose - (pref(current.id).capo || 0); // gespielte Akkorde = Tonart minus Kapo
let size = Number(localStorage.size) || 28, showChords = localStorage.showChords !== "0";
let scrolling = false, countdown = null, scrollTimer = null, lastInput = Date.now(), fireStartedAt = 0;

// Symbole im SF-Symbols-Stil (Linien, abgerundet)
const ICONS = {
  tuner: '<path d="M3 12h3l2-6 4 12 3-9 2 3h4"/>', metro: '<path d="M8 21 10 4h4l2 17z"/><path d="M12 15 16 7"/><path d="M9.2 17h5.6"/>',
  flame: '<path d="M12 3c.6 3.2 5 5.2 5 10a5 5 0 0 1-10 0c0-1.8.8-3.2 2-4.2 0 1.8.8 3 2 3 .6-2.7-.4-5.2 1-8.8z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', star: '<path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8z"/>',
  more: '<circle cx="5" cy="12" r="1.4" class="d"/><circle cx="12" cy="12" r="1.4" class="d"/><circle cx="19" cy="12" r="1.4" class="d"/>',
};
const ico = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const setIcon = (id, n, label) => { $(id).innerHTML = ico(n) + (label ? `<span>${label}</span>` : ""); };
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
async function api(path, opts) {
  const r = await fetch(path, opts);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}
// Kurze Hinweis-Einblendung unten, optional mit Knopf (z. B. „Rückgängig“)
let noteT = null;
function notify(text, label, fn, ms = 6000) {
  $("note-t").textContent = text;
  const b = $("note-b"); b.hidden = !label; b.textContent = label || "";
  b.onclick = () => { $("note").hidden = true; fn && fn(); };
  $("note").hidden = false; clearTimeout(noteT); noteT = setTimeout(() => ($("note").hidden = true), ms);
}
// Erstes Mal: Tipp nur einmal zeigen
function hintOnce(key, text) { if (localStorage["hint_" + key]) return; localStorage["hint_" + key] = "1"; notify(text, "", null, 9000); }
const nf = (n, d) => n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
function costText(u) {
  if (!u) return "";
  const cent = u.usd * 100;
  return `KI-Kosten dieser Anfrage: ca. ${u.usd >= 0.01 ? nf(u.usd, 3) : nf(u.usd, 4)} US-Dollar (${cent >= 1 ? nf(cent, 1) : nf(cent, 2)} Cent; ${nf(u.in, 0)} Token gesendet, ${nf(u.out, 0)} erhalten). Gesamt bisher: ${nf(u.total_usd, 3)} US-Dollar.`;
}
const post = (path, body) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// ---------- Zustand (Favoriten, Setlist, Transponierung/Tempo je Song) ----------
let saveT = null;
const isoDay = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
let lastPlayed = { id: "", t: 0 };
function logPlay(id, p) { // zählt Öffnen für den Jahresrückblick (gleicher Song binnen 2 Minuten zählt nicht doppelt)
  if (lastPlayed.id === id && Date.now() - lastPlayed.t < 120000) return;
  lastPlayed = { id, t: Date.now() };
  const y = String(new Date().getFullYear());
  p.plays = p.plays || {}; p.plays[y] = (p.plays[y] || 0) + 1;
  S.activity = S.activity || {}; const day = (S.activity[isoDay()] = S.activity[isoDay()] || {}), k = me() || "_";
  day[k] = (day[k] || 0) + 1;
}
function me() { return S.settings.person || ""; }
function syncPerson() { // aktive Person übernimmt Instrument und Boomwhacker-Töne
  const p = (S.people || []).find((x) => x.n === me());
  if (p) { p.i = S.settings.instrument; p.bw = S.settings.bw_note || "all"; }
}
function drawPeople() {
  const sel = $("person"), cur = me();
  sel.hidden = false;
  sel.innerHTML = '<option value="">👤 Alle</option>' + (S.people || []).map((p) => `<option value="${esc(p.n)}">👤 ${esc(p.n)}</option>`).join("") + '<option value="+">＋ Person hinzufügen …</option>' + (cur ? '<option value="-">✕ Person entfernen</option>' : "");
  sel.value = cur;
}
$("person").onchange = (e) => {
  const v = e.target.value; S.people = S.people || [];
  if (v === "+") {
    const n = (prompt("Name der Person (z. B. Mia):") || "").trim().slice(0, 16);
    if (n && n !== "_" && !S.people.some((p) => p.n === n) && S.people.length < 8) { S.people.push({ n, i: S.settings.instrument, bw: S.settings.bw_note || "all" }); S.settings.person = n; }
  } else if (v === "-") {
    if (confirm("Person „" + me() + "“ entfernen? Der Lernstand bleibt gespeichert.")) { S.people = S.people.filter((p) => p.n !== me()); S.settings.person = ""; }
  } else {
    S.settings.person = v;
    const p = S.people.find((x) => x.n === v);
    if (p) { S.settings.bw_note = p.bw; applyInstrument(p.i); applyBw(); if (big) openBig(); }
  }
  drawPeople(); saveState(); renderList(); if (current) renderSong();
};
const canOf = (id) => (((S.prefs[id] || {}).can) || {})[me() || "_"] || 0;
function canUpdate() {
  if (!current) return;
  const c = canOf(current.id);
  $("can").textContent = c === 2 ? "✅" : "📚"; $("can").style.opacity = c ? 1 : 0.45; $("can").classList.toggle("on", c > 0);
  $("can").title = c === 2 ? "Kann ich – tippen zum Zurücksetzen" : c === 1 ? "Lerne ich – tippen für „Kann ich“" : "Noch nicht gelernt – tippen für „Lerne ich“";
}
$("can").onclick = () => {
  if (!current) return;
  const p = pref(current.id); p.can = p.can || {};
  const k = me() || "_", c = ((p.can[k] || 0) + 1) % 3;
  c ? (p.can[k] = c) : delete p.can[k];
  if (!Object.keys(p.can).length) delete p.can;
  if (c === 2) { S.activity = S.activity || {}; const day = (S.activity[isoDay()] = S.activity[isoDay()] || {}); day["✅"] = (day["✅"] || 0) + 1; }
  saveState(); canUpdate();
  notify(c === 2 ? "✅ Kann ich: " + current.title : c === 1 ? "📚 Lerne ich: " + current.title : "Lernstand zurückgesetzt");
};
function saveState() {
  syncPerson();
  clearTimeout(saveT);
  saveT = setTimeout(() => api("/api/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(S) }).catch(() => {}), 300);
}
const pref = (id) => (S.prefs[id] = S.prefs[id] || {});
const isFav = (id) => S.favorites.includes(id);
function toggle(list, id) { const i = list.indexOf(id); i < 0 ? list.push(id) : list.splice(i, 1); saveState(); }

function applyInstrument(k) {
  S.settings.instrument = k;
  Chords.setInstrument(k); Tuner.setInstrument(k);
  const keys = !!(Chords.INSTRUMENTS[k].keys || Chords.INSTRUMENTS[k].sax); // Klavier: kein Kapo, keine Griffe, kein Stimmgerät
  $("capodn").closest(".mrow2").hidden = keys; $("chfix").hidden = keys; $("btn-tuner").hidden = keys;
  $("instrument").value = k; $("s-inst").value = k; if (diffs) { diffs = null; if (sortBy === "diff") ensureDiffs(); }
}
$("instrument").onchange = (e) => { applyInstrument(e.target.value); saveState(); if (current) renderSong(); };

// ---------- Bibliothek ----------
async function loadAll() {
  [songs, S] = await Promise.all([api("/api/songs"), api("/api/state")]); texts = null;
  S.chords = S.chords || {}; Chords.setCustom(S.chords); applyColors();
  S.people = S.people || []; if (me() && !S.people.some((p) => p.n === me())) S.settings.person = "";
  applyInstrument(S.settings.instrument); Metronome.setSound(S.settings.metro_sound); applyBw(); drawPeople();
  const ids = new Set(songs.map((s) => s.id));
  S.favorites = S.favorites.filter((i) => ids.has(i));
  S.setlist = S.setlist.filter((i) => ids.has(i));
  renderList();
}

let texts = null; // Liedtexte für die Volltextsuche (wird beim ersten Suchen geladen)
async function ensureTexts() {
  if (texts !== null) return;
  texts = false;
  try { texts = await api("/api/songs-text"); } catch { texts = null; return; }
  renderList();
}
const lyricHit = (s, q) => { const t = (texts && texts[s.id]) || ""; return t.split("\n").find((l) => !Chords.isChordLine(l) && l.toLowerCase().includes(q)); };
function visibleSongs() {
  const q = $("search").value.trim().toLowerCase();
  if (q.length >= 3 && texts === null) ensureTexts();
  const hit = (s) => (s.title + " " + s.artist).toLowerCase().includes(q) || (q.length >= 3 && texts && (texts[s.id] || "").toLowerCase().includes(q));
  const byId = Object.fromEntries(songs.map((s) => [s.id, s]));
  if (tab === "recent") {
    const last = (s) => (S.prefs[s.id] || {}).last || 0;
    return songs.filter((s) => last(s) && hit(s)).sort((a, b) => last(b) - last(a)).slice(0, 30);
  }
  let base = tab === "set" ? S.setlist.map((i) => byId[i]).filter(Boolean) : tab === "fav" ? songs.filter((s) => isFav(s.id)) : songs;
  let r = base.filter(hit);
  const cf = $("cansel").value;
  if (cf) r = r.filter((s) => (cf === "todo" ? canOf(s.id) < 2 : cf === "learn" ? canOf(s.id) === 1 : canOf(s.id) === 2));
  if (artistF) r = r.filter((s) => artistsOf(s).includes(artistF));
  if (tagF) r = r.filter((s) => ((S.prefs[s.id] || {}).tags || []).includes(tagF));
  if (tab !== "set") {
    if (sortBy === "artist") r = [...r].sort((a, b) => (a.artist || "~").toLowerCase().localeCompare((b.artist || "~").toLowerCase()) || a.title.localeCompare(b.title));
    else if (sortBy === "diff") { if (!diffs) ensureDiffs(); else r = [...r].sort((a, b) => (diffs[a.id] ?? 99) - (diffs[b.id] ?? 99)); }
  }
  return r;
}

// Schwierigkeit = durchschnittliche Griffkosten je Akkord (für das gewählte Instrument)
async function ensureDiffs() {
  if (diffs || diffs === false) return;
  diffs = false;
  try {
    const texts = await api("/api/songs-text");
    const d = {};
    for (const [id, t] of Object.entries(texts)) { const c = Chords.analyze(t).chords; d[id] = c.length ? cost(c) / c.length : 99; }
    diffs = d;
  } catch { diffs = null; return; }
  renderList();
}
const diffLabel = (id) => (diffs && diffs[id] != null && diffs[id] < 99 ? (diffs[id] < 2.3 ? "leicht" : diffs[id] < 3.6 ? "mittel" : "schwer") : "");
const artistsOf = (s) => (s.artist || "").split(/\s*(?:\/|,|&| und | feat\.?| ft\.?)\s*/i).map((a) => a.trim()).filter(Boolean);
function refreshArtists() {
  const n = new Map();
  for (const s of songs) for (const a of artistsOf(s)) n.set(a, (n.get(a) || 0) + 1);
  if (artistF && !n.has(artistF)) artistF = "";
  const list = [...n].sort((a, b) => a[0].localeCompare(b[0], "de"));
  $("artistsel").innerHTML = '<option value="">Alle Interpreten</option>' + list.map(([a, c]) => `<option value="${esc(a).replace(/"/g, "&quot;")}">${esc(a)} (${c})</option>`).join("");
  $("artistsel").value = artistF; $("artistsel").hidden = list.length < 2;
}
function refreshTags() {
  const all = [...new Set(Object.values(S.prefs).flatMap((p) => p.tags || []))].sort();
  if (tagF && !all.includes(tagF)) tagF = "";
  $("tagsel").innerHTML = '<option value="">Alle Stichworte</option>' + all.map((t) => `<option>${esc(t)}</option>`).join("");
  $("tagsel").value = tagF; $("tagsel").hidden = !all.length;
}

function renderList() {
  refreshTags(); refreshArtists(); $("sortsel").value = sortBy;
  const hits = visibleSongs();
  $("setprint").hidden = tab !== "set" || !hits.length;
  $("slbtn").hidden = tab !== "set";
  $("cansel").hidden = !songs.some((s) => (S.prefs[s.id] || {}).can);
  $("clearf").hidden = !artistF && !tagF && !$("cansel").value;
  $("selbar").hidden = !selMode; $("sel-n").textContent = `${picked.size} ausgewählt`;
  selIdx = Math.min(selIdx, Math.max(0, hits.length - 1));
  const ul = $("list");
  ul.innerHTML = "";
  $("count").textContent = `${hits.length} Song${hits.length === 1 ? "" : "s"}` + (tab === "set" && hits.length ? ` · ca. ${Math.max(1, Math.round(hits.reduce((n, s) => n + (s.lines || 30), 0) * 4.5 / 60))} Min` : "");
  const q = $("search").value.trim();
  const webCard = () => {
    if (q.length < 2) return;
    const li = document.createElement("li");
    li.className = "web";
    li.innerHTML = '<div class="meta"><div class="t"></div><div class="a">Sucht Akkord-Seiten im Internet</div></div>';
    li.querySelector(".t").textContent = `🌐 Im Web nach „${q}“ suchen`;
    li.onclick = () => webSearch(q);
    ul.append(li);
    const ql = q.toLowerCase();
    for (const t of THEMES.filter((t) => t.key.startsWith(ql) || ql.startsWith(t.key) || t.name.toLowerCase().includes(ql))) {
      const c = document.createElement("li"); c.className = "web";
      c.innerHTML = '<div class="meta"><div class="t"></div><div class="a"></div></div>';
      c.querySelector(".t").textContent = `${t.icon} Thema „${t.name}“: ${t.songs.length} Lieder holen`;
      c.querySelector(".a").textContent = "Liste ansehen und passende Akkorde automatisch suchen";
      c.onclick = () => { $("listimp").click(); $("l-text").value = t.songs.slice(0, 25).join("\n"); $("l-msg").textContent = `Thema „${t.name}“: Zeilen anpassen oder löschen, dann Start.`; };
      ul.append(c);
    }
  };
  if (!songs.length && !q && tab === "all") {
    const w = document.createElement("li"); w.className = "welcome";
    w.innerHTML = `<h3>Willkommen 👋</h3><p>Deine Bibliothek ist noch leer. Hol dir Songs mit Akkorden aus dem Internet: per Themenliste, per Namensliste oder über die Suche oben.</p><div class="acts"></div>`;
    for (const [label, id] of [["🎄 Themen", "themebtn"], ["📋 Liste importieren", "listimp"], ["＋ Neuen Song anlegen", "add"]]) {
      const b = document.createElement("button"); b.className = id === "themebtn" ? "on" : ""; b.textContent = label; b.onclick = () => $(id).click(); w.querySelector(".acts").append(b);
    }
    ul.append(w); return;
  }
  if (!hits.length) {
    const msg = tab === "set" ? "Die Setlist ist leer. Im Song auf „＋ Setlist“ tippen." : tab === "fav" ? "Noch keine Favoriten. Im Song auf ☆ tippen." : tab === "recent" ? "Noch nichts gespielt." : "Nichts gefunden. Tipp: unten im Web suchen, über ✨ Entdecken Themenlisten holen oder mit „＋ Neu“ selbst anlegen.";
    ul.innerHTML = `<li class="empty">${msg}</li>`;
    webCard();
    return;
  }
  hits.forEach((s, i) => {
    const li = document.createElement("li");
    if (i === selIdx) li.className = "sel";
    li.innerHTML = `<div class="art"></div><div class="meta"><div class="t"></div><div class="a"></div></div>`;
    const h = [...s.title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7), art = li.querySelector(".art");
    art.textContent = (s.title.match(/\p{L}/u) || ["♪"])[0].toUpperCase();
    art.style.background = `linear-gradient(145deg,hsl(${h} 68% 58%),hsl(${(h + 40) % 360} 70% 42%))`;
    li.querySelector(".t").textContent = s.title;
    const lh = q.length >= 3 && !(s.title + " " + s.artist).toLowerCase().includes(q.toLowerCase()) ? lyricHit(s, q.toLowerCase()) : null;
    li.querySelector(".a").textContent = lh ? `„…${lh.trim().slice(0, 70)}…“` : [s.artist, diffLabel(s.id)].filter(Boolean).join(" · ");
    li.onclick = () => (selMode ? pickSong(s.id) : openSong(s.id));
    if (selMode) { li.insertAdjacentHTML("afterbegin", `<span class="chk">${picked.has(s.id) ? "✓" : ""}</span>`); li.classList.toggle("picked", picked.has(s.id)); }
    if (isFav(s.id)) li.insertAdjacentHTML("beforeend", '<span class="star">★</span>');
    if (canOf(s.id)) li.insertAdjacentHTML("beforeend", `<span class="canb">${canOf(s.id) === 2 ? "✅" : "📚"}</span>`);
    if (!selMode && tab !== "set") {
      const d = Object.assign(document.createElement("button"), { textContent: "🗑", className: "mini", title: "Aus der Bibliothek löschen" });
      d.onclick = (e) => { e.stopPropagation(); deleteSong(s.id, s.title); };
      li.append(d);
    }
    if (!selMode && tab === "set") {
      for (const [label, fn] of [["↑", () => move(s.id, -1)], ["↓", () => move(s.id, 1)], ["✕", () => { toggle(S.setlist, s.id); renderList(); }]]) {
        const b = Object.assign(document.createElement("button"), { textContent: label, className: "mini" });
        b.onclick = (e) => { e.stopPropagation(); fn(); };
        li.append(b);
      }
    }
    ul.append(li);
  });
  webCard();
}
function move(id, d) {
  const i = S.setlist.indexOf(id), j = i + d;
  if (j < 0 || j >= S.setlist.length) return;
  [S.setlist[i], S.setlist[j]] = [S.setlist[j], S.setlist[i]];
  saveState(); renderList();
}

// ---------- Song-Ansicht ----------
async function openSong(id) {
  stopScroll();
  current = await api("/api/songs/" + id);
  const p = pref(id);
  current.transpose = p.transpose || 0;
  p.last = Math.floor(Date.now() / 1000);
  logPlay(id, p);
  saveState();
  page = 0; closeBig(); clearNext();
  if (p.bpm) Metronome.setBpm(p.bpm);
  $("title").textContent = current.title + (current.artist ? " – " + current.artist : "");
  setView(true);
  renderSong();
  $("viewer").scrollTop = 0;
  setTimeout(() => hintOnce("more", "Tipp: Unter „⋯ Mehr“ findest du Kapo, Akkorde vereinfachen, Zweite Stimme, Notizen und Drucken."), 1200);
  $("speed").textContent = p.speed || 30;
}

// Duett-Marken (@Sie, @Er, @Beide) und Abschnitte (Refrain, Strophe …)
function computeVoices(lines) {
  const MARK = /^\s*@(Ich|Er|Sie|Beide|Alle)\s*$/i;
  const vname = (l) => { const m = !l.chord && MARK.exec(l.text); return m ? m[1].toLowerCase().replace("ich", "er").replace("alle", "beide") : null; };
  let cur = "";
  return { vname, voice: lines.map((l) => { const v = vname(l); if (v) { cur = v; return "m:" + v; } return cur; }) };
}
const SEC_RE = /^\s*[\[(]?\s*(intro|verse|vers|strophe|chorus|refrain|pre-?chorus|bridge|outro|solo|interlude|zwischenspiel|instrumental|ending|coda)\b[^\]\n]{0,24}[\])]?\s*:?\s*$/i;
function sectionsOf(lines) { const r = []; lines.forEach((l, i) => { if (!l.chord && SEC_RE.test(l.text)) r.push({ line: i, name: l.text.replace(/[\[\]():]/g, "").trim() }); }); return r; }
let curSecs = [];
function drawSections(secs) {
  curSecs = secs;
  $("secrow").hidden = !secs.length;
  $("secs").innerHTML = "";
  secs.forEach((x, i) => { const b = document.createElement("button"); b.textContent = x.name; b.onclick = () => { jumpSection(i); $("morepanel").hidden = true; }; $("secs").append(b); });
}
function jumpSection(i) {
  const x = curSecs[i];
  if (!x) return;
  if (paged) {
    const blk = [...$("tab").children].find((b) => Number(b.dataset.l) >= x.line);
    if (!blk) return;
    const { step } = pageGeom();
    page = Math.max(0, Math.floor((blk.getBoundingClientRect().left - $("tab").getBoundingClientRect().left + 5) / step));
    layoutPaged();
  } else {
    const el = curSpans[x.line], v = $("viewer");
    if (el) v.scrollTo({ top: v.scrollTop + el.getBoundingClientRect().top - v.getBoundingClientRect().top - 24, behavior: "smooth" });
  }
}
function stepSection(d) {
  if (!curSecs.length) return;
  const v = $("viewer"), y = v.getBoundingClientRect().top + 60;
  let cur = -1;
  if (!paged) curSecs.forEach((x, i) => { if (curSpans[x.line] && curSpans[x.line].getBoundingClientRect().top <= y) cur = i; });
  else cur = curSecs.reduce((a, x, i) => { const b = [...$("tab").children].find((c) => Number(c.dataset.l) >= x.line); return b && b.getBoundingClientRect().left < v.getBoundingClientRect().left + 20 ? i : a; }, -1);
  jumpSection(Math.max(0, Math.min(curSecs.length - 1, cur + d)));
}

// Tonart grob erkennen: welche Dur/Moll-Tonleiter passt am besten zu den Akkorden (Anfang und Ende zählen extra)
function keyName(text, by) {
  const toks = [];
  for (const l of Chords.analyze(text, by).lines) if (l.chord) for (const t of l.text.trim().split(/\s+/)) { const c = Chords.parse(t); if (c) toks.push(c); }
  if (toks.length < 3) return "";
  const cls = (c) => (/^(m|min|-)(?!aj)/.test(c.q) ? "m" : /^(dim|m7b5)/.test(c.q) ? "d" : "M");
  const uniq = new Map(toks.map((c) => [c.root + cls(c), c]));
  const MAJ = [[0, "M"], [2, "m"], [4, "m"], [5, "M"], [7, "M"], [9, "m"], [11, "d"]], MIN = [[0, "m"], [2, "d"], [3, "M"], [5, "m"], [7, "m"], [7, "M"], [8, "M"], [10, "M"]];
  let best = null, bs = -1e9;
  for (let r = 0; r < 12; r++) for (const [mode, set] of [["Dur", MAJ], ["Moll", MIN]]) {
    const ok = new Set(set.map(([d, q]) => ((r + d) % 12) + q));
    let s = 0; for (const k of uniq.keys()) s += ok.has(k) ? 2 : -1;
    const tonic = mode === "Dur" ? "M" : "m";
    for (const c of [toks[0], toks[toks.length - 1]]) if (c.root === r && cls(c) === tonic) s += 3;
    if (s > bs) { bs = s; best = `${Chords.NAMES[r]}-${mode}`; }
  }
  return "Tonart " + best;
}
function updateProg() {
  const v = $("viewer"); let p = 0;
  if (paged) { const t = $("tab"), { step } = pageGeom(), pages = Math.max(1, Math.round((t.scrollWidth + 48) / step)); p = pages > 1 ? page / (pages - 1) : 1; }
  else p = v.scrollHeight > v.clientHeight ? v.scrollTop / (v.scrollHeight - v.clientHeight) : 0;
  $("prog").firstChild.style.width = Math.max(0, Math.min(1, p)) * 100 + "%";
}
function renderSong() {
  const { lines, chords } = Chords.analyze(current.text, eff(), simp());
  const { vname, voice } = computeVoices(lines);
  const secs = sectionsOf(lines); drawSections(secs);
  const ICON = { sie: "👩 Sie", er: "👨 Er", beide: "👫 Beide" };
  const html = (l) => (!l.chord && l.text.startsWith("~♪") ? `<span class="melr">${Chords.melodySvg(l.text.slice(2).trim().split(/\s+/))}</span>` : !l.chord && l.text.startsWith("~") ? `<span class="hm">↳ ${esc(l.text.replace(/^~\s*/, ""))}</span>` : vname(l) ? ICON[vname(l)] : l.chord ? bwLine(l.text) : esc(l.text));
  const cls = (i) => (voice[i].startsWith("m:") ? "vm v-" + voice[i].slice(2) : voice[i] ? "v-" + voice[i] : "");
  $("viewer").classList.toggle("paged", paged);
  if (paged) {
    // Blöcke aus Akkordzeile + Textzeile bzw. Tab-Gruppen, damit sie nicht über Spalten zerrissen werden
    const isTab = (l) => /[-|]{3,}/.test(l.text) && !l.chord, blank = (l) => !l.text.trim();
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (blank(l)) continue;
      else if (isTab(l)) { let g = [html(l)]; const k = i; while (i + 1 < lines.length && isTab(lines[i + 1])) g.push(html(lines[++i])); out.push(`<div class="blk ${cls(k)}" data-l="${k}">${g.join("\n")}</div>`); }
      else if (l.chord && lines[i + 1] && !lines[i + 1].chord && !blank(lines[i + 1]) && !isTab(lines[i + 1])) { out.push(`<div class="blk ${cls(i)}" data-l="${i}">${html(l)}\n${html(lines[i + 1])}</div>`); i++; }
      else out.push(`<div class="blk ${cls(i)}" data-l="${i}">${html(l)}</div>`);
    }
    $("tab").innerHTML = out.join("");
  } else $("tab").innerHTML = lines.map((l, i) => `<span class="ln ${cls(i)}" data-c="${l.chord ? 1 : 0}">${html(l)}\n</span>`).join("");
  curSpans = paged ? [] : [...$("tab").children]; curIdx = -1; updateCur();
  const strip = $("chordstrip");
  strip.innerHTML = chords.map(bwDiagram).join("");
  strip.hidden = !showChords || !chords.length;
  drawBwBar(chords);
  $("chords").classList.toggle("on", showChords);
  $("tkey").textContent = (current.transpose > 0 ? "+" : "") + current.transpose;
  $("capo").textContent = pref(current.id).capo || 0;
  $("pagebtn").classList.toggle("on", paged);
  $("simple").classList.toggle("on", simp() > 0);
  $("simple").textContent = ["🪶 Einfach", "🪶 Einfach ✓", "🪶 Noch einfacher ✓"][simp()];
  const nb = $("notebar"), note = pref(current.id).notes || "";
  const tg = pref(current.id).tags || [];
  nb.hidden = !note && !tg.length; nb.textContent = (note ? "📝 " + note : "") + (tg.length ? (note ? "     " : "") + "🏷 " + tg.join(", ") : "");
  drawStrum();
  $("keyname").textContent = keyName(current.text, current.transpose);
  $("printtitle").textContent = current.title + (current.artist ? " – " + current.artist : "");
  updateProg();
  $("fav").classList.toggle("on", isFav(current.id)); canUpdate();
  const inSet = S.setlist.includes(current.id);
  $("setl").textContent = inSet ? "✓ In Setlist" : "＋ Setlist";
  $("setl").classList.toggle("on", inSet);
  const i = S.setlist.indexOf(current.id);
  $("prev").hidden = $("next").hidden = $("setpos").hidden = i < 0;
  $("setpos").textContent = `${i + 1}/${S.setlist.length}`;
  $("prev").disabled = i <= 0;
  $("next").disabled = i < 0 || i >= S.setlist.length - 1;
  applySize();
  if (paged) layoutPaged();
}

function setView(song) {
  document.body.classList.toggle("insong", song);
  $("prog").hidden = !song;
  $("library").hidden = song;
  $("viewer").hidden = !song;
  $("songbar").hidden = !song;
  $("back").hidden = !song;
  if (!song) {
    stopScroll(); closeBig(); setFocus(false); document.body.classList.remove("singalong"); $("singbtn").classList.remove("on"); $("morepanel").hidden = true; $("pageinfo").hidden = true; current = null; $("title").textContent = "Ukulele"; $("chordstrip").hidden = true; $("strumbar").hidden = true; $("notebar").hidden = true; $("bwbar").hidden = true; $("library").scrollTop = 0; window.scrollTo(0, 0);
    renderList(); $("search").focus();
  }
}
const applySize = () => $("tab").style.setProperty("--size", size + "px");
function setSize(d) { size = Math.min(80, Math.max(12, size + d)); localStorage.size = size; applySize(); }
// ---------- Seitenmodus ----------
function pageGeom() {
  const t = $("tab"), gap = parseFloat(getComputedStyle(t).columnGap) || 48;
  return { step: t.clientWidth + gap, gap };
}
function layoutPaged() {
  const v = $("viewer"), t = $("tab");
  t.style.height = Math.max(100, v.clientHeight - 32) + "px";
  const { step, gap } = pageGeom();
  const pages = Math.max(1, Math.round((t.scrollWidth + gap) / step));
  page = Math.min(page, pages - 1);
  v.scrollLeft = page * step;
  $("pageinfo").hidden = false;
  $("pageinfo").textContent = `Seite ${page + 1} / ${pages}`; updateProg();
  return pages;
}
function setPaged(on) {
  paged = on; localStorage.paged = on ? 1 : 0; page = 0;
  if (!on) { $("tab").style.height = ""; $("viewer").scrollLeft = 0; $("pageinfo").hidden = true; }
  if (on) stopScroll();
  if (current) renderSong();
}
function turnPage(d) { // Seite bzw. Bildschirmhöhe blättern (Fußschalter)
  if (!current) return;
  if (paged) { const pages = layoutPaged(); page = Math.max(0, Math.min(pages - 1, page + d)); layoutPaged(); return; }
  $("viewer").scrollBy({ top: d * $("viewer").clientHeight * 0.85, behavior: "smooth" });
}

// ---------- Große Akkord-Ansicht ----------
function openBig() {
  if (!current) return;
  stopScroll();
  const { lines } = Chords.analyze(current.text, eff(), simp());
  const vo = computeVoices(lines).voice;
  bigSeq = [];
  lines.forEach((l, i) => {
    if (!l.chord) return;
    let lyric = "";
    for (let j = i + 1; j < lines.length && !lines[j].chord; j++) if (lines[j].text.trim() && !/^\s*@\w+\s*$/.test(lines[j].text) && !lines[j].text.startsWith("~")) { lyric = lines[j].text.trim(); break; }
    for (const tok of l.text.trim().split(/\s+/)) if (Chords.parse(tok)) bigSeq.push({ chord: tok, lyric, v: vo[i] && !vo[i].startsWith("m:") ? vo[i] : "" });
  });
  bigIdx = 0; big = true;
  $("bigview").hidden = false;
  drawBig();
}
function closeBig() { big = false; $("bigview").hidden = true; }
function drawBig() {
  if (!bigSeq.length) { $("big-now").textContent = "Keine Akkorde in diesem Song."; $("big-next").innerHTML = ""; $("big-lyric").textContent = ""; $("big-info").textContent = ""; return; }
  const c = bigSeq[bigIdx], n = bigSeq[bigIdx + 1];
  $("note").hidden = true;
  $("big-now").innerHTML = bwDiagram(c.chord);
  const mine = S.settings.boomwhackers ? bwTones(c.chord).map((x) => x.pc) : [], bh = $("big-hit");
  bh.hidden = !S.settings.boomwhackers; bh.classList.toggle("on", mine.length > 0);
  bh.innerHTML = mine.map((pc) => `<span style="background:${bwColor(pc)};color:${bwText(pc)}">🥁 ${BWN[pc]}</span>`).join("");
  $("big-next").innerHTML = n ? "Danach: " + bwDiagram(n.chord) : "— Ende —";
  $("big-lyric").textContent = c.lyric; $("big-lyric").className = c.v ? "v-" + c.v : "";
  $("big-info").textContent = `${bigIdx + 1} / ${bigSeq.length}  ·  Tippen oder Pedal = weiter, Esc = zurück`;
}
function bigStep(d) { bigIdx = Math.max(0, Math.min(bigSeq.length - 1, bigIdx + d)); drawBig(); }
$("bigview").onclick = (e) => bigStep(e.clientX < innerWidth / 3 ? -1 : 1);

// ---------- Kapodaster / einfachste Griffe ----------
function cost(chords) {
  let c = 0;
  for (const t of chords) {
    const f = Chords.voicing(t);
    if (!f) { c += 12; continue; }
    if (Chords.INSTRUMENTS[Chords.instrument].sax) { c += 1 + 0.5 * f.filter((m) => [1, 3, 6, 8, 10].includes(m % 12)).length; continue; }
    if (Chords.instrument === "piano") { c += 1 + 0.8 * f.slice(1).filter((m) => [1, 3, 6, 8, 10].includes(m % 12)).length + (f.length > 4 ? 0.6 : 0); continue; }
    const fr = f.filter((x) => x > 0);
    if (!fr.length) continue;
    const lo = Math.min(...fr);
    c += fr.length + (Math.max(...fr) > 3 ? 3 : 0) + (fr.length >= 4 && f.filter((x) => x === lo).length >= 3 ? 4 : 0);
  }
  return c;
}
function setCapo(c) {
  pref(current.id).capo = Math.max(0, Math.min(9, c)); saveState(); renderSong(); if (big) openBig();
}
function suggestEasy() {
  const p = pref(current.id), old = { capo: p.capo || 0, simple: p.simple || 0 };
  const ev = (c, s) => { const ch = Chords.analyze(current.text, current.transpose - c, s).chords; return { n: ch.length, k: cost(ch) + s * 0.6 + c * 0.15 }; };
  const before = ev(old.capo, old.simple);
  let best = { ...old, ...before };
  const I = Chords.INSTRUMENTS[Chords.instrument], maxCapo = I.keys || I.sax ? 0 : 7; // Kapo nur bei Saiteninstrumenten
  for (let c = 0; c <= maxCapo; c++) for (let s = 0; s <= 2; s++) { const r = ev(c, s); if (r.k < best.k - 0.01) best = { capo: c, simple: s, ...r }; }
  if (best.capo === old.capo && best.simple === old.simple) return notify("Das ist schon die einfachste Variante.");
  p.capo = best.capo; p.simple = best.simple; saveState(); renderSong(); if (big) openBig();
  const how = [best.capo ? "Kapo " + best.capo : "", best.simple ? (best.simple > 1 ? "stark vereinfacht" : "vereinfacht") : ""].filter(Boolean).join(" + ") || "ohne Kapo, Originalakkorde";
  notify(`Leichter: ${how} – ${best.n} statt ${before.n} Akkorde`, "Rückgängig", () => { p.capo = old.capo; p.simple = old.simple; saveState(); renderSong(); if (big) openBig(); }, 10000);
}

function transpose(d) {
  current.transpose = (((current.transpose + d + 5) % 12) + 12) % 12 - 5; // -5..+6
  pref(current.id).transpose = current.transpose; saveState(); renderSong();
}
function goSetlist(d) {
  const i = S.setlist.indexOf(current.id) + d;
  if (i >= 0 && i < S.setlist.length) openSong(S.setlist[i]);
}

// ---------- Auto-Scroll ----------
const speed = () => pref(current.id).speed || 30;
function setSpeed(f) {
  const v = Math.min(300, Math.max(5, Math.round(speed() * f) + (f > 1 ? 1 : f < 1 ? -1 : 0)));
  pref(current.id).speed = v; $("speed").textContent = v; $("fp-speed").textContent = v; saveState();
}
function stopScroll() {
  scrolling = false; clearInterval(scrollTimer); clearInterval(countdown); Metronome.cancelCountIn();
  if (metroByScroll) { Metronome.end(); metroByScroll = false; }
  $("scroll").classList.remove("on"); $("scroll").textContent = "▶ Auto-Scroll"; $("fp-play").textContent = "▶";
  if (focusByScroll) setFocus(false);
}
function startScroll() {
  if (paged) setPaged(false);
  const ci = S.settings.count_in;
  if (ci > 0) {
    $("scroll").classList.add("on"); scrolling = true;
    Metronome.countIn(ci, (left) => ($("scroll").textContent = `Einzählen … ${left}`), beginScroll);
    return;
  }
  let n = 3;
  $("scroll").classList.add("on"); $("scroll").textContent = `Start in ${n} …`;
  scrolling = true; // verhindert Kamin während des Countdowns
  countdown = setInterval(() => {
    if (--n > 0) return ($("scroll").textContent = `Start in ${n} …`);
    clearInterval(countdown);
    beginScroll();
  }, 1000);
}
function beginScroll() {
  $("scroll").textContent = "⏸ Auto-Scroll"; $("fp-play").textContent = "⏸";
  if (S.settings.focus_auto && !document.body.classList.contains("focus")) { setFocus(true); focusByScroll = true; hintOnce("scroll", "Tipp: Ein Tippen auf den Bildschirm blendet die Leisten wieder ein."); }
  if (S.settings.metro_auto && !Metronome.running) { Metronome.begin(); metroByScroll = true; }
  const v = $("viewer");
  let acc = 0;
  scrollTimer = setInterval(() => { // speed = Pixel pro Sekunde; Bruchteile aufsammeln
    acc += speed() / 20;
    const px = Math.floor(acc); acc -= px;
    if (px) v.scrollTop += px;
    if (v.scrollTop + v.clientHeight >= v.scrollHeight - 2) scrollEnded();
  }, 50);
}
function clearNext() { clearInterval(nextTimer); nextTimer = null; $("toast").hidden = true; }
function scrollEnded() {
  stopScroll();
  const i = S.setlist.indexOf(current.id);
  if (!S.settings.auto_next || i < 0 || i >= S.setlist.length - 1) return;
  const nid = S.setlist[i + 1], t = (songs.find((s) => s.id === nid) || {}).title || "";
  let n = 5;
  const show = () => { $("toast").hidden = false; $("toast").textContent = `Weiter in ${n} … ${t}  (tippen = abbrechen)`; };
  show();
  nextTimer = setInterval(() => { if (--n <= 0) { clearNext(); openSong(nid).then(startScroll); } else show(); }, 1000);
}
$("toast").onclick = clearNext;
// Zeilenmarker: die Zeile auf ca. 30 % der Höhe wird hervorgehoben
function updateCur() {
  if (paged || !curSpans.length) return;
  const v = $("viewer"), y = v.getBoundingClientRect().top + v.clientHeight * 0.3;
  let lo = 0, hi = curSpans.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (curSpans[m].getBoundingClientRect().top <= y) lo = m; else hi = m - 1; }
  if (lo === curIdx) return;
  curSpans.forEach((s) => s.classList.remove("cur"));
  curIdx = lo; curSpans[lo].classList.add("cur");
  if (curSpans[lo].dataset.c === "1" && curSpans[lo + 1]) curSpans[lo + 1].classList.add("cur");
}
let curRaf = 0;
$("viewer").addEventListener("scroll", () => { if (!curRaf) curRaf = requestAnimationFrame(() => { curRaf = 0; updateCur(); updateProg(); }); }, { passive: true });

// Boomwhackers: Farbe je Ton (C rot, D orange, E gelb, F grün, G türkis, A blau, H lila; Halbtöne schwarz)
const BW = { 0: "#e53935", 2: "#fb8c00", 4: "#fdd835", 5: "#43a047", 7: "#00acc1", 9: "#1e88e5", 11: "#8e24aa" };
const bwColor = (pc) => BW[pc] || "#111";
const bwText = (pc) => ([1, 3, 6, 8, 10, 0, 9, 11].includes(pc) ? "#fff" : "#000"); // lesbare Schrift auf der Farbe
const bwMine = () => { const m = S.settings.bw_note; return m && m !== "all" && m !== "root" ? m.split(",").map(Number) : null; }; // eigene Töne
const BWN = ["C", "Cis", "D", "Dis", "E", "F", "Fis", "G", "Gis", "A", "Ais", "H"];
const bwGrad = (pcs) => { const cs = pcs.map(bwColor), n = cs.length; return `linear-gradient(90deg,${cs.map((c, i) => `${c} ${(i * 100) / n}% ${((i + 1) * 100) / n}%`).join(",")})`; };
// Akkord im Text: in den Farben seiner Töne hinterlegt (nicht passende Akkorde blass)
function bwSpan(t) {
  if (!S.settings.boomwhackers) return { html: `<span class="c">${t}</span>` };
  const pcs = bwTones(t).map((x) => x.pc);
  if (!pcs.length) return { html: `<span class="c off">${t}</span>` };
  const g = bwGrad(pcs);
  return { html: `<span class="c mine${pcs.length > 1 ? " multi" : ""}" style="--bwg:${g};--bwt:${pcs.length > 1 ? "#fff" : bwText(pcs[0])}">${t}</span>`, hold: g };
}
// Akkordzeile: nach einem eigenen Akkord zieht sich ein Farbbalken bis zum nächsten Akkord (so lange wird gespielt)
function bwLine(text) {
  let hold = null;
  return text.split(/(\s+)/).map((t) => {
    if (!t) return "";
    if (Chords.parse(t)) { const r = bwSpan(t); hold = r.hold || null; return r.html; }
    return hold && /^\s+$/.test(t) ? `<span class="hold" style="--bwg:${hold}">${t}</span>` : esc(t);
  }).join("");
}
// Welche Töne eines Akkords bekommen einen Punkt: alle, nur der Grundton oder nur "mein" Boomwhacker-Ton
function bwTones(tok) {
  const all = Chords.tones(tok), m = S.settings.bw_note || "all";
  return m === "all" ? all : m === "root" ? all.slice(0, 1) : all.filter((t) => m.split(",").includes(String(t.pc)));
}
const bwDots = (tok) => bwTones(tok).map((t) => `<b style="background:${bwColor(t.pc)}" title="${t.name}"></b>`).join("");
function bwDiagram(tok) {
  const svg = Chords.diagram(tok);
  return svg; // Farben stehen in der Leiste und im Text, keine Extra-Punkte unter den Griffbildern
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  if (!m || !bwTones(tok).length) return svg;
  const [, w, h, pw, ph] = m.map(Number), ts = bwTones(tok), x0 = (w - ts.length * 7) / 2 + 3.5, k = ph / h;
  return svg.replace(m[0], `viewBox="0 0 ${w} ${h + 9}" width="${pw}" height="${ph + 9 * k}"`)
    .replace(/<\/svg>$/, ts.map((t, i) => `<circle cx="${x0 + i * 7}" cy="${h + 4}" r="3" fill="${bwColor(t.pc)}" stroke="#888" stroke-width=".5"/>`).join("") + "</svg>");
}
function applyBw() { document.body.classList.toggle("bw", !!S.settings.boomwhackers); $("bwquick").classList.toggle("on", !!S.settings.boomwhackers); }
$("bwquick").onclick = () => { S.settings.boomwhackers = S.settings.boomwhackers ? 0 : 1; saveState(); applyBw(); if (current) { renderSong(); if (big) openBig(); } };

// Leiste oben im Song: welche Boomwhacker dieser Song braucht. Antippen = dieser Boomwhacker ist dabei (sonst alle)
function drawBwBar(chords) {
  const bar = $("bwbar");
  bar.hidden = !S.settings.boomwhackers || !chords.length;
  if (bar.hidden) return;
  const need = new Set(chords.flatMap((c) => Chords.tones(c).map((t) => t.pc)));
  const order = [0, 2, 4, 5, 7, 9, 11, 1, 3, 6, 8, 10].filter((pc) => need.has(pc)), mine = bwMine() || [];
  bar.title = "Tippe an, welche Boomwhacker ihr dabei habt. Ohne Auswahl werden alle Farben des Songs angezeigt."; bar.innerHTML = "";
  for (const pc of order) {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: BWN[pc], className: "bwt" + (mine.includes(pc) ? " on" : "") });
    b.style.background = bwColor(pc); b.style.color = bwText(pc); if (!BW[pc]) b.classList.add("blk"); b.title = mine.includes(pc) ? "Ist dabei (nochmal tippen = abwählen)" : "Tippen: dieser Boomwhacker ist dabei";
    b.onclick = () => {
      const m = mine.includes(pc) ? mine.filter((x) => x !== pc) : [...mine, pc];
      S.settings.bw_note = m.length ? m.join(",") : "all"; saveState(); renderSong(); if (big) openBig();
    };
    bar.append(b);
  }
}

// Einstellungen: eigene Boomwhacker-Farben als Auswahl-Kacheln (höchstens 3)
let bwSel = [];
function bwFill() {
  const v = S.settings.bw_note || "all";
  $("s-bwmode").value = v === "all" || v === "root" ? v : "mine"; bwSel = v === "all" || v === "root" ? [] : v.split(",").map(Number);
  bwChips();
}
function bwChips() {
  $("s-bwchips").hidden = $("s-bwmode").value !== "mine"; if ($("s-bwchips").previousElementSibling) $("s-bwchips").previousElementSibling.hidden = $("s-bwchips").hidden;
  $("s-bwchips").innerHTML = "";
  for (let pc = 0; pc < 12; pc++) {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: BWN[pc], className: "bwchip" + (bwSel.includes(pc) ? " on" : "") });
    b.style.background = bwColor(pc); b.style.color = bwText(pc);
    b.onclick = () => { bwSel = bwSel.includes(pc) ? bwSel.filter((x) => x !== pc) : [...bwSel, pc]; bwChips(); };
    $("s-bwchips").append(b);
  }
}
const bwRead = () => ($("s-bwmode").value === "mine" ? (bwSel.length ? [...bwSel].sort((a, b) => a - b).join(",") : "all") : $("s-bwmode").value);
$("s-bwmode").onchange = bwChips;
// Metronom-Takt lässt den Farbbalken in der großen Ansicht pulsieren
Metronome.onBeat = (b) => { const h = $("big-hit"); if (!h.hidden && h.classList.contains("on")) { h.classList.remove("beat", "beat0"); void h.offsetWidth; h.classList.add(b === 0 ? "beat0" : "beat"); } };

// Schlagmuster
const STRUM = { D: ["↓", ""], d: ["↓", "l"], U: ["↑", ""], u: ["↑", "l"], x: ["✕", "l"], "-": ["·", "p"] };
function drawStrum() {
  const own = pref(current.id).strum, sug = { 2: "D U", 3: "D d d", 6: "D d d U d u" }[Metronome.beats] || "D DU UDU";
  const pat = own || sug, el = $("strumbar");
  if (!current || Chords.instrument === "piano" || Chords.INSTRUMENTS[Chords.instrument].sax || (!own && !Metronome.open)) { el.hidden = true; return; } // Vorschlag nur bei geöffnetem Metronom
  el.classList.toggle("sug", !own);
  el.innerHTML = `<small>${own ? "Schlag:" : "Vorschlag (" + (Metronome.beats === 6 ? "6/8" : Metronome.beats + "/4") + "):"}</small>` +
    [...pat].map((c) => (c === " " ? '<span class="gap"></span>' : STRUM[c] ? `<span class="s ${STRUM[c][1]}">${STRUM[c][0]}</span>` : "")).join("");
  el.hidden = false;
}
const toggleScroll = () => (scrolling ? stopScroll() : startScroll());

// ---------- Bildschirmschoner ----------
function idleLimit() {
  if (scrolling || Metronome.running || Tuner.active || big || document.querySelector("dialog[open]")) return Infinity;
  return current ? idleMs() * 4 : idleMs();
}
function isNight() {
  const { night_from: f, night_to: t } = S.settings;
  if (!f || !t || f === t) return false;
  const m = new Date().getHours() * 60 + new Date().getMinutes(), mm = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  return mm(f) < mm(t) ? m >= mm(f) && m < mm(t) : m >= mm(f) || m < mm(t);
}
setInterval(() => {
  const n = isNight();
  if (!Fireplace.active) { if (Date.now() - lastInput > idleLimit()) Fireplace.start(n, S.settings.video_url); }
  else if (Fireplace.dark !== n) { Fireplace.stop(); Fireplace.start(n, S.settings.video_url); }
}, 5000);
const wake = (e) => {
  if (Fireplace.active) {
    if (Date.now() - fireStartedAt < 1500 || (e.type === "mousemove" && Math.abs(e.movementX) + Math.abs(e.movementY) < 6)) return;
    Fireplace.stop();
    e.stopPropagation(); e.preventDefault();
  }
  lastInput = Date.now();
};
for (const ev of ["mousedown", "mousemove", "keydown", "touchstart", "wheel"]) addEventListener(ev, wake, true);
const startFire = () => { fireStartedAt = Date.now(); Fireplace.start(isNight(), S.settings.video_url); };

// ---------- Dialog: neuer/bearbeiteter Song ----------
function openDialog(song) {
  editingId = song ? song.id : null;
  $("dlg-title").textContent = song ? "Song bearbeiten" : "Neuen Song hinzufügen";
  $("f-title").value = song ? song.title : "";
  $("f-artist").value = song ? song.artist : "";
  $("f-text").value = song ? song.text : "";
  $("f-url").value = ""; $("f-msg").textContent = "";
  $("f-del").hidden = !song;
  $("dlg").showModal();
}
$("add").onclick = () => openDialog(null);
$("edit").onclick = () => openDialog(current);

$("f-load").onclick = async () => {
  const url = $("f-url").value.trim();
  if (!url) return;
  $("f-msg").textContent = "Lade …";
  try {
    const r = await post("/api/import", { url });
    if (r.title && !$("f-title").value) $("f-title").value = r.title;
    $("f-text").value = r.text;
    $("f-msg").textContent = "Geladen. Bitte Titel prüfen und Text ggf. bereinigen.";
  } catch (e) { $("f-msg").textContent = "Fehler: " + e.message; }
};

$("f-append").onclick = async () => {
  const url = $("f-url").value.trim();
  if (!url) { $("f-msg").textContent = "Bitte oben einen Link eintragen."; return; }
  $("f-msg").textContent = "Lade …";
  try {
    const r = await post("/api/import", { url });
    $("f-text").value = $("f-text").value.replace(/\s+$/, "") + (($("f-text").value.trim() ? "\n\n" : "") + r.text);
    if (r.title && !$("f-title").value) $("f-title").value = r.title;
    $("f-msg").textContent = "Angehängt. Doppelte Abschnitte bitte von Hand entfernen, dann speichern.";
  } catch (e) { $("f-msg").textContent = "Fehler: " + e.message; }
};

$("f-file").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  const read = await Promise.all(files.map(async (f) => ({ name: f.name.replace(/\.[^.]+$/, ""), text: await f.text() })));
  if (read.length === 1) {
    $("f-text").value = read[0].text;
    if (!$("f-title").value && !/\{(title|t):/i.test(read[0].text)) $("f-title").value = read[0].name;
    $("f-msg").textContent = "Datei geladen.";
    return;
  }
  let ok = 0;
  for (const f of read) { try { await post("/api/songs", { title: /\{(title|t):/i.test(f.text) ? "" : f.name, artist: "", text: f.text }); ok++; } catch {} }
  $("f-msg").textContent = `${ok} von ${read.length} Songs importiert.`;
  await loadAll();
};

$("form").onsubmit = async (e) => {
  if (e.submitter?.value !== "ok") return;
  try {
    const r = await post("/api/songs", { id: editingId, title: $("f-title").value, artist: $("f-artist").value, text: $("f-text").value });
    await loadAll();
    openSong(r.id);
  } catch (err) { alert("Fehler: " + err.message); }
};
async function deleteSong(id, title, quiet) {
  const was = { fav: isFav(id), set: S.setlist.indexOf(id), pref: S.prefs[id] };
  const r = await api("/api/songs/" + id, { method: "DELETE" });
  S.favorites = S.favorites.filter((i) => i !== id); S.setlist = S.setlist.filter((i) => i !== id); delete S.prefs[id];
  saveState();
  if (!quiet) {
    if ($("dlg").open) $("dlg").close();
    await loadAll(); if (current) setView(false);
    notify(`„${title}“ gelöscht.`, "Rückgängig", async () => {
      const b = await post("/api/trash-restore", { key: r.key });
      if (was.fav) S.favorites.push(b.id);
      if (was.set >= 0) S.setlist.splice(Math.min(was.set, S.setlist.length), 0, b.id);
      if (was.pref) S.prefs[b.id] = was.pref;
      saveState(); await loadAll();
    }, 10000);
  }
  return true;
}
$("f-del").onclick = () => deleteSong(editingId, current.title);

// ---------- Websuche ----------
async function webSearch(q) {
  $("web-title").textContent = `Websuche: ${q}`;
  $("web-msg").textContent = "Suche …";
  $("web-list").innerHTML = "";
  if (!$("webdlg").open) $("webdlg").showModal();
  try {
    const res = await api(`/api/search?q=${encodeURIComponent(q)}&instrument=${S.settings.instrument}`);
    $("web-msg").textContent = res.length ? "Seite antippen: Der Text wird geladen und zum Prüfen angezeigt. (Mit ★ markierte Seiten sind Akkord-Seiten.)" : "Keine Treffer. Tipp: nur den Interpreten oder nur den Titel eingeben, oder mit „＋ Neu“ selbst anlegen.";
    for (const r of res) {
      const li = document.createElement("li");
      li.innerHTML = '<div class="t"></div><div class="h"></div><div class="sn"></div>';
      li.querySelector(".t").textContent = r.title;
      li.querySelector(".h").innerHTML = (r.chords ? "<b>★</b> " : "") + esc(r.host) + (r.listing ? " · Übersicht, kein einzelner Song" : "");
      li.querySelector(".sn").textContent = r.snippet;
      li.onclick = () => importResult(r, q);
      $("web-list").append(li);
    }
  } catch (e) { $("web-msg").textContent = "Fehler: " + e.message + (/erreichbar|Abruf/.test(e.message) ? " – Hat der Pi gerade Internet?" : ""); }
}
async function importResult(r, q) {
  $("web-msg").textContent = "Lade Seite …";
  try {
    const d = await post("/api/import", { url: r.url });
    $("webdlg").close();
    openDialog(null);
    $("f-title").value = d.title || q;
    $("f-artist").value = d.artist || "";
    $("f-text").value = d.text;
    $("f-url").value = r.url;
    const chordLines = d.text.split("\n").filter((l) => Chords.isChordLine(l)).length;
    const an = Chords.analyze(d.text).chords, key = (t) => t.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
    const dup = songs.find((s) => key(s.title) === key(d.title || q) || (key(s.title).length > 4 && key(d.title || q).includes(key(s.title))));
    const lvl = an.length ? ((c) => (c < 2.3 ? "leicht" : c < 3.6 ? "mittel" : "schwer"))(cost(an) / an.length) : "";
    $("f-msg").textContent = chordLines ? `Geladen. ${an.length} Akkorde (${an.slice(0, 6).join(" ")}${an.length > 6 ? " …" : ""}), Schwierigkeit: ${lvl}.${dup ? ` ⚠ Ähnlicher Titel schon vorhanden: „${dup.title}“.` : ""} Bitte prüfen und speichern.` : "Geladen, aber ohne erkennbare Akkorde (nur Text?). Mit „🤖 Akkorde mit KI erzeugen“ kannst du Akkorde ergänzen lassen.";
  } catch (e) { $("web-msg").textContent = "Diese Seite lässt sich nicht laden (" + e.message + "). Bitte eine andere wählen."; }
}
$("web-close").onclick = () => $("webdlg").close();

// ---------- KI ----------
$("f-ai").onclick = async () => {
  const text = $("f-text").value.trim();
  if (!$("f-title").value.trim() && !text) { $("f-msg").textContent = "Bitte Titel eintragen (und ggf. den Text einfügen)."; return; }
  if (text && Chords.analyze(text).chords.length >= 3 && !confirm("Der Text enthält schon Akkorde. Von der KI neu setzen lassen?")) return;
  $("f-ai").disabled = true; $("f-msg").textContent = "KI arbeitet … (bis zu einer Minute)";
  try {
    const plain = text.split("\n").filter((l) => !Chords.isChordLine(l)).join("\n");
    const r = await post("/api/ai-chords", { title: $("f-title").value, artist: $("f-artist").value, text: plain, instrument: S.settings.instrument });
    $("f-text").value = r.text;
    $("f-msg").textContent = (plain.trim() ? "Akkorde ergänzt. Bitte beim Spielen prüfen – die KI kann sich irren." : "Akkordfolge (KI-Vorschlag) eingefügt. Du kannst den Liedtext selbst darunter ergänzen.") + "\n" + costText(r.usage);
    notify(costText(r.usage), "", null, 12000);
  } catch (e) { $("f-msg").textContent = "Fehler: " + e.message; }
  $("f-ai").disabled = false;
};

$("f-photo").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  $("f-msg").textContent = "Foto wird gelesen … (bis zu einer Minute)";
  try {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const cv = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    const b64 = cv.toDataURL("image/jpeg", 0.85).split(",")[1];
    const r = await post("/api/ai-photo", { image: b64, media: "image/jpeg", title: $("f-title").value });
    const cur = $("f-text").value.trim();
    $("f-text").value = cur ? cur + "\n\n" + r.text : r.text;
    $("f-msg").textContent = "✓ Abgelesen. Bitte Text und Akkorde prüfen – die KI kann sich verlesen.\n" + costText(r.usage);
    notify(costText(r.usage), "", null, 12000);
  } catch (err) { $("f-msg").textContent = "Fehler: " + err.message; }
};

// ---------- Einstellungen ----------
const fillSettings = () => {
  const c = S.settings;
  $("s-inst").value = c.instrument; $("s-idle").value = c.idle_minutes; $("s-nfrom").value = c.night_from; $("s-nto").value = c.night_to;
  $("s-theme").value = localStorage.theme || "dark"; $("s-focus").value = c.focus_auto; $("s-csie").value = c.col_sie; $("s-cer").value = c.col_er; $("s-pedal").value = c.pedal; $("s-yt").value = c.video_url; $("s-next").value = c.auto_next; $("s-metroauto").value = c.metro_auto; $("s-count").value = c.count_in; $("s-msound").value = c.metro_sound || "click"; bwFill();
};
$("btn-settings").onclick = async () => {
  $("s-key").value = ""; fillSettings();
  $("s-update").disabled = true; $("s-ver").textContent = "";
  $("setdlg").showModal();
  try {
    const c = await api("/api/config");
    $("s-msg").textContent = c.ai ? "✓ KI-Schlüssel ist hinterlegt." : "Noch kein KI-Schlüssel hinterlegt.";
    api("/api/status").then((st) => {
      $("s-status").textContent = [st.host && `Name: ${st.host}`, st.ip && `IP-Adresse: ${st.ip}`, st.temp != null && `Temperatur: ${st.temp} °C`, st.wifi && `WLAN-Signal: ${Math.round(st.wifi.quality / st.wifi.of * 100)} %`, st.disk_total_gb && `Speicher frei: ${st.disk_free_gb} von ${st.disk_total_gb} GB`, st.uptime_h != null && `Läuft seit: ${st.uptime_h} Std.`].filter(Boolean).join("\n");
      const port = location.port ? ":" + location.port : "";
      const url = st.ip ? `http://${st.ip}${port}/remote.html` : `http://${st.host || "ukulele"}.local${port}/remote.html`;
      $("s-remote").textContent = `${url}` + (st.ip ? `\noder http://${st.host}.local${port}/remote.html` : "");
      $("s-remote").style.whiteSpace = "pre-line";
      try { const q = qrcode(0, "M"); q.addData(url); q.make(); $("s-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch {}
    }).catch(() => {});
    loadUsage(); loadTrash(); loadBaks();
    const v = await api("/api/version");
    $("s-ver").textContent = v.version ? `Installierte Version: ${v.version}` : "Installierte Version: unbekannt";
  } catch {}
};
$("setform").onsubmit = async (e) => {
  if (e.submitter?.value !== "ok") return;
  const c = S.settings;
  c.instrument = $("s-inst").value; c.idle_minutes = Math.max(1, Math.min(120, Number($("s-idle").value) || 5));
  c.night_from = $("s-nfrom").value; c.night_to = $("s-nto").value; localStorage.theme = $("s-theme").value; applyTheme();
  c.focus_auto = Number($("s-focus").value); c.col_sie = $("s-csie").value; c.col_er = $("s-cer").value; applyColors();
  c.pedal = $("s-pedal").value; c.auto_next = Number($("s-next").value); c.metro_auto = Number($("s-metroauto").value);
  const yt = $("s-yt").value.trim();
  if (yt && !Fireplace.embedUrl(yt)) { alert("Der YouTube-Link wird nicht erkannt."); e.preventDefault(); return; }
  c.video_url = yt; c.count_in = Number($("s-count").value) || 0; c.metro_sound = $("s-msound").value; c.bw_note = bwRead(); Metronome.setSound(c.metro_sound);
  applyInstrument(c.instrument); saveState(); if (current) renderSong();
  if ($("s-key").value.trim()) await post("/api/config", { anthropic_key: $("s-key").value.trim() });
};
$("s-bundled").onclick = async () => {
  const n = (await api("/api/bundled")).count;
  if (!n) return ($("s-msg").textContent = "Keine unveränderten Beispiel-Songs mehr vorhanden.");
  if (!confirm(`${n} mitgelieferte Beispiel-Songs wirklich entfernen? Eigene und bearbeitete Songs bleiben.`)) return;
  const r = await post("/api/bundled-delete", {});
  await loadAll(); $("s-msg").textContent = `${r.deleted} Songs entfernt.`;
};
$("s-remove").onclick = async () => { await post("/api/config", { anthropic_key: "" }); $("s-msg").textContent = "Schlüssel gelöscht."; };
$("s-restore").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f || !confirm("Sicherung einspielen? Songs gleichen Namens werden überschrieben, Favoriten/Setlist ersetzt.")) return;
  try {
    const r = await (await fetch("/api/restore", { method: "POST", body: f })).json();
    if (r.error) throw new Error(r.error);
    await loadAll(); fillSettings();
    $("s-msg").textContent = `✓ ${r.songs} Songs wiederhergestellt.`;
  } catch (err) { $("s-msg").textContent = "Fehler: " + err.message; }
};
$("s-check").onclick = async () => {
  $("s-msg").textContent = "Prüfe …";
  try {
    const u = await api("/api/update-check");
    $("s-msg").textContent = u.newer ? `Neue Version verfügbar (${u.latest}).` : "✓ Du hast schon die neueste Version.";
    $("s-update").disabled = !u.newer && !!u.current;
  } catch (err) { $("s-msg").textContent = "Fehler: " + err.message; }
};
$("s-update").onclick = async () => {
  $("s-update").disabled = true; $("s-msg").textContent = "Update gestartet …";
  try { await post("/api/update", {}); } catch (err) { $("s-msg").textContent = "Fehler: " + err.message; return; }
  const t0 = Date.now();
  const poll = setInterval(async () => {
    try {
      const st = await api("/api/update-status");
      if (!st.pending && /ENDE/.test(st.log)) {
        clearInterval(poll);
        $("s-msg").textContent = /Fertig:/.test(st.log) ? "✓ Update fertig, lade neu …" : "Update fehlgeschlagen:\n" + st.log.slice(-400);
        if (/Fertig:/.test(st.log)) setTimeout(() => location.reload(), 2500);
      } else if (st.pending && Date.now() - t0 > 25000 && !st.log.trim()) {
        clearInterval(poll);
        $("s-msg").textContent = "Der Update-Dienst fehlt noch. Einmalig per SSH auf dem Pi ausführen:\ncurl -fsSL https://raw.githubusercontent.com/lazyAwly/raspberry-pi-tool/main/deploy/update.sh | sudo sh";
      } else if (st.log.trim()) $("s-msg").textContent = "Aktualisiere …";
    } catch { /* Server startet gerade neu */ }
    if (Date.now() - t0 > 180000) { clearInterval(poll); $("s-msg").textContent = "Zeitüberschreitung. Bitte Seite neu laden."; }
  }, 2000);
};

// ---------- Notizen, Zufall, Liste importieren ----------
$("notebtn").onclick = () => { const p = pref(current.id); $("n-text").value = p.notes || ""; $("n-tags").value = (p.tags || []).join(", "); $("n-strum").value = p.strum || ""; $("notedlg").showModal(); };
$("n-strumpre").onchange = (e) => { if (e.target.value) $("n-strum").value = e.target.value; e.target.value = ""; };
$("notedlg").querySelector("form").onsubmit = (e) => {
  if (e.submitter?.value !== "ok") return;
  const t = $("n-text").value.trim().slice(0, 500);
  const p = pref(current.id);
  if (t) p.notes = t; else delete p.notes;
  const tg = $("n-tags").value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 6);
  if (tg.length) p.tags = tg; else delete p.tags;
  const st = $("n-strum").value.trim();
  if (/^[DUdux\- ]{1,30}$/.test(st)) p.strum = st; else delete p.strum;
  saveState(); renderSong();
};
$("sortsel").onchange = (e) => { sortBy = e.target.value; localStorage.sortBy = sortBy; renderList(); };
$("artistsel").onchange = (e) => { artistF = e.target.value; renderList(); };
$("cansel").onchange = () => renderList();
$("tagsel").onchange = (e) => { tagF = e.target.value; renderList(); };
document.querySelectorAll(".voice").forEach((b) => (b.onclick = () => {
  const t = $("f-text"), at = t.selectionStart;
  t.setRangeText(`${at && t.value[at - 1] !== "\n" ? "\n" : ""}@${b.dataset.v}\n`, at, t.selectionEnd, "end"); t.focus();
}));
Metronome.onChange = (v) => { if (current) { pref(current.id).bpm = v; saveState(); } };
$("clearf").onclick = () => {
  $("cansel").value = ""; artistF = ""; tagF = ""; selIdx = 0; renderList(); };
$("random").onclick = () => { const v = visibleSongs(); const pool = v.length ? v : songs; if (pool.length) openSong(pool[Math.floor(Math.random() * pool.length)].id); };
let listCancel = false;
$("listimp").onclick = () => { $("l-res").innerHTML = ""; $("l-msg").textContent = ""; $("l-go").disabled = false; listCancel = false; $("listdlg").showModal(); };
function openThemes() {
  const g = $("theme-grid"); g.innerHTML = "";
  for (const t of THEMES) {
    const b = document.createElement("button");
    b.innerHTML = `${t.icon} ${esc(t.name)}<small>${t.songs.length} Lieder</small>`;
    b.onclick = () => { $("themedlg").close(); $("listimp").click(); $("l-text").value = t.songs.slice(0, 25).join("\n"); $("l-msg").textContent = `Thema „${t.name}“: Zeilen anpassen oder löschen, dann Start.`; };
    g.append(b);
  }
  $("themedlg").showModal();
}
$("themebtn").onclick = openThemes;
// ---------- Beliebte Songs: Charts und Klassiker ----------
let popMode = "now";
const normT = (t) => t.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, "").replace(/[^a-z0-9äöüß]/g, "");
function popRender(items) {
  const have = new Set(songs.map((s) => normT(s.title)));
  const ul = $("pop-list"); ul.innerHTML = "";
  items.forEach((it) => {
    const li = document.createElement("li"), has = have.has(normT(it.title));
    li.dataset.q = it.q; li.className = has ? "have" : "";
    li.innerHTML = `<span class="chk"></span><div class="t"></div><div class="h"></div>`;
    li.querySelector(".t").textContent = it.title; li.querySelector(".h").textContent = it.artist + (has ? " · schon in der Bibliothek" : "");
    if (!has) li.onclick = () => { li.classList.toggle("picked"); popCount(); };
    ul.append(li);
  });
  popCount();
}
const popCount = () => { const n = $("pop-list").querySelectorAll("li.picked").length; $("pop-n").textContent = n ? `${n} ausgewählt (max. 25)` : "Songs antippen"; $("pop-go").disabled = !n; };
async function popLoad() {
  $("pop-t-now").classList.toggle("on", popMode === "now"); $("pop-t-all").classList.toggle("on", popMode === "all");
  $("pop-ctry").hidden = popMode !== "now"; $("pop-list").innerHTML = "";
  if (popMode === "all") { $("pop-msg").textContent = "Beliebte Songs, die sich gut mit Ukulele oder Gitarre spielen lassen."; return popRender(POPULAR.map((l) => { const [a, ...t] = l.split(" - "); return { title: t.join(" - "), artist: a, q: l }; })); }
  $("pop-msg").textContent = "Lade aktuelle Charts …";
  try {
    const r = await api("/api/charts?country=" + $("pop-c").value);
    $("pop-msg").textContent = "Aktuell meistgespielt (Apple Music). Songs antippen, dann unten „Ausgewählte holen“: Die Akkorde werden im Internet gesucht. Nicht jeder Hit hat passende Akkorde.";
    popRender(r.map((x) => ({ title: x.title, artist: x.artist, q: `${x.artist} - ${x.title}` })));
  } catch (e) { $("pop-msg").textContent = "Fehler: " + e.message + " – Hat der Pi gerade Internet? Unter „Beliebt (alle Zeiten)“ gibt es eine feste Liste."; }
}
$("popbtn").onclick = () => { $("popdlg").showModal(); popLoad(); };
$("pop-t-now").onclick = () => { popMode = "now"; popLoad(); };
$("pop-t-all").onclick = () => { popMode = "all"; popLoad(); };
$("pop-c").onchange = popLoad;
$("pop-close").onclick = () => $("popdlg").close();
$("pop-go").onclick = () => {
  const qs = [...$("pop-list").querySelectorAll("li.picked")].map((li) => li.dataset.q).slice(0, 25);
  $("popdlg").close(); $("listimp").click(); $("l-text").value = qs.join("\n"); $("l-msg").textContent = "Zeilen prüfen, dann Start."; $("l-go").click();
};

$("theme-close").onclick = () => $("themedlg").close();
$("l-close").onclick = () => { listCancel = true; $("listdlg").close(); loadAll(); };
$("l-go").onclick = async () => {
  const lines = [...new Set($("l-text").value.split("\n").map((l) => l.trim()).filter((l) => l.length >= 3))].slice(0, 25);
  if (!lines.length) return ($("l-msg").textContent = "Bitte mindestens eine Zeile eintragen.");
  $("l-go").disabled = true; $("l-res").innerHTML = ""; listCancel = false;
  let ok = 0;
  for (const [i, q] of lines.entries()) {
    if (listCancel) break;
    $("l-msg").textContent = `${i + 1} / ${lines.length} …`;
    const li = document.createElement("li"); li.textContent = "… " + q; $("l-res").append(li);
    try {
      const r = await post("/api/import-best", { query: q, instrument: S.settings.instrument });
      li.className = "ok"; li.textContent = (r.skipped ? "vorhanden: " : "✓ ") + `${r.title}${r.artist ? " – " + r.artist : ""}`; ok++;
    } catch (e) { li.className = "bad"; li.textContent = `✗ ${q}: ${e.message}`; }
    li.scrollIntoView({ block: "nearest" });
    if (i < lines.length - 1 && !listCancel) await new Promise((r) => setTimeout(r, 1500));
  }
  $("l-msg").textContent = `Fertig: ${ok} von ${lines.length}.`; $("l-go").disabled = false;
  await loadAll();
};

// ---------- Knöpfe ----------
$("fire").onclick = startFire;
$("back").onclick = () => setView(false);
$("btn-tuner").onclick = () => Tuner.toggle();
$("btn-metro").onclick = () => { Metronome.toggle(); if (current) drawStrum(); };
$("scroll").onclick = toggleScroll;
$("slower").onclick = () => setSpeed(0.8);
$("faster").onclick = () => setSpeed(1.25);
$("smaller").onclick = () => setSize(-2);
$("bigger").onclick = () => setSize(2);
$("tdown").onclick = () => transpose(-1);
$("tup").onclick = () => transpose(1);
$("capodn").onclick = () => setCapo((pref(current.id).capo || 0) - 1);
$("capoup").onclick = () => setCapo((pref(current.id).capo || 0) + 1);
$("easy").onclick = suggestEasy;
$("simple").onclick = () => { const p = pref(current.id); p.simple = ((p.simple || 0) + 1) % 3; if (!p.simple) delete p.simple; saveState(); renderSong(); if (big) openBig(); };
$("delsong").onclick = () => deleteSong(current.id, current.title);
$("bigbtn").onclick = openBig;
$("pagebtn").onclick = () => setPaged(!paged);
addEventListener("resize", () => { if (paged && current) layoutPaged(); });
$("chords").onclick = () => { showChords = !showChords; localStorage.showChords = showChords ? 1 : 0; renderSong(); };
$("fav").onclick = () => { toggle(S.favorites, current.id); renderSong(); };
$("setl").onclick = () => { toggle(S.setlist, current.id); renderSong(); };
$("prev").onclick = () => goSetlist(-1);
$("next").onclick = () => goSetlist(1);
$("search").oninput = () => { selIdx = 0; renderList(); };
document.querySelectorAll("#tabs button[data-tab]").forEach((b) => (b.onclick = () => {
  tab = b.dataset.tab; selIdx = 0;
  document.querySelectorAll("#tabs button[data-tab]").forEach((x) => x.classList.toggle("on", x === b));
  renderList();
}));

// ---------- Tastatur ----------
addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]") || Fireplace.active) return;
  if (big) {
    const k = e.key;
    if (["PageDown", "ArrowRight", "ArrowDown", " ", "Enter"].includes(k)) bigStep(1);
    else if (["PageUp", "ArrowLeft", "ArrowUp"].includes(k)) bigStep(-1);
    else if (k === "Escape" || k === "b" || k === "B" || k === "Backspace") closeBig();
    else return;
    e.preventDefault(); return;
  }
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (!current) {
    const n = visibleSongs().length;
    if (e.key === "ArrowDown" && n) { selIdx = Math.min(n - 1, selIdx + 1); renderList(); document.querySelector("#list .sel")?.scrollIntoView({ block: "nearest" }); e.preventDefault(); }
    else if (e.key === "ArrowUp" && n) { selIdx = Math.max(0, selIdx - 1); renderList(); document.querySelector("#list .sel")?.scrollIntoView({ block: "nearest" }); e.preventDefault(); }
    else if (e.key === "Enter") { const v = visibleSongs()[selIdx]; v ? openSong(v.id) : $("search").value.trim().length > 1 && webSearch($("search").value.trim()); }
    return;
  }
  if (typing) return;
  if (e.key === "PageDown" || e.key === "PageUp") {
    const d = e.key === "PageDown" ? 1 : -1, mode = S.settings.pedal;
    if (mode === "off") return;
    e.preventDefault();
    if (mode === "chord") openBig(); else turnPage(d);
  }
  else if (e.key === "b" || e.key === "B") openBig();
  else if (e.key === "f" || e.key === "F") setFocus(!document.body.classList.contains("focus"));
  else if (e.key === "[") stepSection(-1);
  else if (e.key === "]") stepSection(1);
  else if (e.key === "p" || e.key === "P") setPaged(!paged);
  else if (e.key === "Escape" || e.key === "Backspace") setView(false);
  else if (e.key === " ") { e.preventDefault(); toggleScroll(); }
  else if (e.key === "+" || e.key === "=") setSize(2);
  else if (e.key === "-") setSize(-2);
  else if (e.key === "ArrowUp") { e.preventDefault(); setSpeed(1.25); }
  else if (e.key === "ArrowDown") { e.preventDefault(); setSpeed(0.8); }
  else if (e.key === "ArrowRight") goSetlist(1);
  else if (e.key === "ArrowLeft") goSetlist(-1);
  else if (e.key === "t" || e.key === "T") transpose(e.shiftKey ? -1 : 1);
});

// ---------- Darstellung, Fokus, Menüs ----------
function applyTheme() {
  let t = localStorage.theme || "dark";
  if (t === "auto") { const h = new Date().getHours(); t = h >= 7 && h < 19 ? "light" : "dark"; }
  document.documentElement.dataset.theme = t;
}
setInterval(applyTheme, 5 * 60 * 1000);
function applyColors() {
  document.documentElement.style.setProperty("--v-sie", S.settings.col_sie);
  document.documentElement.style.setProperty("--v-er", S.settings.col_er);
}
let focusByScroll = false;
function setFocus(on) {
  if (!current && on) return;
  document.body.classList.toggle("focus", on);
  $("fpill").hidden = !on;
  if (on) { $("fp-speed").textContent = speed(); $("fp-play").textContent = scrolling ? "⏸" : "▶"; $("morepanel").hidden = true; }
  else { focusByScroll = false; document.body.classList.remove("singalong"); $("singbtn").classList.remove("on"); }
  if (paged && current) setTimeout(layoutPaged, 0);
}
$("focusbtn").onclick = () => setFocus(true);
$("printbtn").onclick = () => { $("morepanel").hidden = true; setTimeout(() => window.print(), 50); };
$("fitbtn").onclick = () => {
  const longest = Math.max(...Chords.analyze(current.text, eff(), simp()).lines.map((l) => l.text.length), 10), v = $("viewer");
  const avail = paged ? (v.clientWidth - 32 - 48) / 2 : v.clientWidth - 32;
  size = Math.max(12, Math.min(80, Math.floor(avail / (longest * 0.62)))); localStorage.size = size; applySize(); if (paged) layoutPaged();
};
$("fp-exit").onclick = () => setFocus(false);
$("fp-play").onclick = toggleScroll;
$("fp-slow").onclick = () => setSpeed(0.8);
$("fp-fast").onclick = () => setSpeed(1.25);
$("viewer").addEventListener("click", () => { if (document.body.classList.contains("focus") && !getSelection().toString()) setFocus(false); });
$("morebtn").onclick = (e) => { e.stopPropagation(); $("morepanel").hidden = !$("morepanel").hidden; if (paged) setTimeout(layoutPaged, 0); };
$("discover").onclick = (e) => { e.stopPropagation(); $("discmenu").hidden = !$("discmenu").hidden; };
document.addEventListener("click", (e) => {
  if (!$("morepanel").hidden && !$("morepanel").contains(e.target) && e.target !== $("morebtn")) { $("morepanel").hidden = true; if (paged) setTimeout(layoutPaged, 0); }
  if (!$("discmenu").hidden && !$("discmenu").contains(e.target) || (e.target.closest && e.target.closest("#discmenu button"))) $("discmenu").hidden = true;
});
$("chordstrip").onclick = (e) => { const svg = e.target.closest("svg"); if (svg) Chords.play(svg.getAttribute("aria-label")); };
// Wischen: Seite blättern bzw. Setlist vor/zurück
let tx = 0, ty = 0;
$("viewer").addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
$("viewer").addEventListener("touchend", (e) => {
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
  if (Math.abs(dx) < 90 || Math.abs(dy) > 60 || !current) return;
  if (paged) turnPage(dx < 0 ? 1 : -1); else if (S.setlist.includes(current.id)) goSetlist(dx < 0 ? 1 : -1);
}, { passive: true });

// ---------- Zweite Stimme ----------
async function saveCurrentText(text) {
  await post("/api/songs", { id: current.id, title: current.title, artist: current.artist, text });
  const keep = { t: current.transpose }; current = await api("/api/songs/" + current.id); current.transpose = keep.t; renderSong();
}
$("harmbtn").onclick = () => {
  $("morepanel").hidden = true; $("h-msg").textContent = "";
  const box = $("h-chords"); box.innerHTML = "";
  for (const c of Chords.analyze(current.text, eff(), simp()).chords) {
    const t = Chords.tones(c), row = document.createElement("div");
    row.className = "hc"; row.innerHTML = `<b>${esc(c)}</b>`;
    for (const x of t) { const b = document.createElement("button"); b.textContent = "▶ " + x.name; b.onclick = () => Chords.playTone(x.pc); row.append(b); }
    const all = document.createElement("button"); all.textContent = "Alle"; all.onclick = () => t.forEach((x, i) => Chords.playTone(x.pc, i * 0.45, 0.9)); row.append(all);
    box.append(row);
  }
  $("harmdlg").showModal();
};
$("h-close").onclick = () => $("harmdlg").close();
$("h-clear").onclick = async () => { await saveCurrentText(current.text.split("\n").filter((l) => !l.startsWith("~")).join("\n")); $("h-msg").textContent = "Hinweise entfernt."; };
$("h-ai").onclick = async () => {
  $("h-ai").disabled = true; $("h-msg").textContent = "KI arbeitet … (bis zu einer Minute)";
  try {
    const r = await post("/api/ai-harmony", { title: current.title, artist: current.artist, text: current.text });
    await saveCurrentText(r.text);
    $("h-msg").textContent = "✓ Hinweise stehen jetzt unter den Textzeilen (kursiv). Es sind Vorschläge, probiert sie aus.\n" + costText(r.usage);
    notify(costText(r.usage), "", null, 12000);
  } catch (e) { $("h-msg").textContent = "Fehler: " + e.message; }
  $("h-ai").disabled = false;
};
$("m-ai").onclick = async () => {
  $("m-ai").disabled = true; $("h-msg").textContent = "KI schreibt die Melodie … (bis zu einer Minute)";
  try {
    const r = await post("/api/ai-melody", { title: current.title, artist: current.artist, text: current.text });
    await saveCurrentText(r.text);
    $("h-msg").textContent = "✓ Noten stehen unter den Textzeilen (nur Tonhöhen, ohne Rhythmus). Die KI kennt Melodien nur ungefähr – bitte mit dem Gehör prüfen.\n" + costText(r.usage);
    notify(costText(r.usage), "", null, 12000);
  } catch (e) { $("h-msg").textContent = "Fehler: " + e.message; }
  $("m-ai").disabled = false;
};
$("h-split").onclick = async () => {
  const lines = current.text.split("\n").filter((l) => !/^\s*@(Ich|Er|Sie|Beide|Alle)\s*$/i.test(l));
  const hasSec = lines.some((l) => SEC_RE.test(l) && !Chords.isChordLine(l));
  const starts = new Set();
  lines.forEach((l, i) => { if (hasSec ? SEC_RE.test(l) && !Chords.isChordLine(l) : l.trim() && (i === 0 || !lines[i - 1].trim())) starts.add(i); });
  let n = 0; const out = [];
  lines.forEach((l, i) => {
    if (starts.has(i)) { const chorus = /chorus|refrain/i.test(l); out.push("@" + (chorus ? "Beide" : n++ % 2 ? "Er" : "Sie")); }
    out.push(l);
  });
  await saveCurrentText(out.join("\n"));
  $("h-msg").textContent = "✓ Verteilt. Die Marken (@Sie, @Er, @Beide) kannst du im Song-Editor ändern.";
};

// ---------- Akkordwechsel üben ----------
let tr = null;
function chordOptions(sel, keep) {
  const cs = Chords.analyze(current.text, eff(), simp()).chords;
  sel.innerHTML = cs.map((c) => `<option>${esc(c)}</option>`).join("");
  if (keep && cs.includes(keep)) sel.value = keep;
  return cs;
}
function trainStop() {
  if (!tr) return;
  clearInterval(tr.timer); Metronome.end(); tr = null; $("tr-go").textContent = "Start"; $("tr-go").classList.add("on");
}
function trainDraw() {
  const c = [$("tr-a").value, $("tr-b").value][tr.idx];
  $("tr-now").innerHTML = Chords.diagram(c);
  $("tr-info").textContent = `${tr.n} Wechsel · ${Metronome.bpm} BPM`;
}
$("trainbtn").onclick = () => {
  $("morepanel").hidden = true;
  const cs = chordOptions($("tr-a")); chordOptions($("tr-b"));
  if (cs.length < 2) return alert("In diesem Song gibt es weniger als zwei verschiedene Akkorde.");
  $("tr-b").selectedIndex = 1; $("tr-bpm").value = Metronome.bpm > 30 && Metronome.bpm < 120 ? Metronome.bpm : 50;
  $("tr-now").innerHTML = Chords.diagram(cs[0]); $("tr-info").textContent = "";
  $("traindlg").showModal();
};
$("tr-go").onclick = () => {
  if (tr) return trainStop();
  const beats = Number($("tr-beats").value);
  Metronome.setBpm(Number($("tr-bpm").value) || 50);
  Metronome.begin();
  tr = { idx: 0, n: 0, timer: null };
  const tick = () => { tr.idx ^= 1; tr.n++; if ($("tr-auto").value === "1" && tr.n % 16 === 0) { Metronome.setBpm(Metronome.bpm + 5); restart(); } trainDraw(); };
  const restart = () => { clearInterval(tr.timer); tr.timer = setInterval(tick, (60000 / Metronome.bpm) * beats); };
  restart(); trainDraw();
  $("tr-go").textContent = "Stopp"; $("tr-go").classList.remove("on");
};
$("tr-close").onclick = () => { trainStop(); $("traindlg").close(); };
$("traindlg").addEventListener("close", trainStop);

// ---------- Griffe anpassen ----------
function chDraw() {
  const tok = $("ch-sel").value;
  const f = [...$("ch-fr").children].map((i) => (/^[xX-]?$/.test(i.value.trim()) ? -1 : parseInt(i.value, 10)));
  const prev = Chords.voicing(tok);
  $("ch-prev").innerHTML = Chords.diagram(tok);
  return f;
}
function chLoad() {
  const tok = $("ch-sel").value, v = Chords.voicing(tok) || [];
  $("ch-fr").innerHTML = Chords.INSTRUMENTS[Chords.instrument].open.map((_, i) => `<input inputmode="numeric" maxlength="2" value="${v[i] == null ? "" : v[i] < 0 ? "x" : v[i]}">`).join("");
  chDraw();
}
$("chfix").onclick = () => { $("morepanel").hidden = true; if (!chordOptions($("ch-sel")).length) return alert("Dieser Song hat keine Akkorde."); chLoad(); $("chdlg").showModal(); };
$("ch-sel").onchange = chLoad;
$("ch-fr").oninput = () => {
  const tok = $("ch-sel").value, f = [...$("ch-fr").children].map((i) => (/^[xX-]?$/.test(i.value.trim()) ? -1 : parseInt(i.value, 10)));
  if (f.every((x) => Number.isInteger(x) && x >= -1 && x <= 15)) { Chords.setCustom({ ...S.chords, [Chords.instrument]: { ...(S.chords[Chords.instrument] || {}), [tok]: f } }); $("ch-prev").innerHTML = Chords.diagram(tok); }
};
$("ch-save").onclick = () => {
  const tok = $("ch-sel").value, f = [...$("ch-fr").children].map((i) => (/^[xX-]?$/.test(i.value.trim()) ? -1 : parseInt(i.value, 10)));
  if (!f.every((x) => Number.isInteger(x) && x >= -1 && x <= 15)) return alert("Bitte Zahlen von 0 bis 15 oder x eintragen.");
  (S.chords[Chords.instrument] = S.chords[Chords.instrument] || {})[tok] = f;
  Chords.setCustom(S.chords); saveState(); $("chdlg").close(); renderSong();
};
$("ch-reset").onclick = () => {
  const m = S.chords[Chords.instrument]; if (m) delete m[$("ch-sel").value];
  Chords.setCustom(S.chords); saveState(); chLoad(); renderSong();
};
$("ch-close").onclick = () => { Chords.setCustom(S.chords); $("chdlg").close(); renderSong(); };

// ---------- Fernbedienung (nur auf dem Pi-Bildschirm) und Update-Hinweis ----------
const isDisplay = params.has("idle") || params.has("display");
if (isDisplay) {
  let rseq = null, lastStatus = "";
  const runCmd = (c) => {
    if (c === "fire") { Fireplace.active ? Fireplace.stop() : startFire(); return; }
    if (Fireplace.active) Fireplace.stop();
    lastInput = Date.now();
    if (c === "home") return setView(false);
    if (!current) return;
    ({ scroll: toggleScroll, faster: () => setSpeed(1.25), slower: () => setSpeed(0.8), tup: () => transpose(1), tdown: () => transpose(-1),
      next: () => goSetlist(1), prev: () => goSetlist(-1), big: () => (big ? closeBig() : openBig()), pagenext: () => (big ? bigStep(1) : turnPage(1)),
      pageprev: () => (big ? bigStep(-1) : turnPage(-1)), secnext: () => stepSection(1), secprev: () => stepSection(-1), focus: () => setFocus(!document.body.classList.contains("focus")), simple: () => $("simple").click(), easy: () => suggestEasy(), capoup: () => $("capoup").click(), capodown: () => $("capodn").click() })[c]?.();
  };
  setInterval(async () => {
    try {
      const r = await api(`/api/remote?since=${rseq ?? 0}`);
      if (rseq === null) { rseq = r.seq; return; } // alte Befehle nicht nachholen
      rseq = r.seq;
      for (const c of r.cmds) {
        if (["setadd", "setrm", "setup", "setdown"].includes(c.cmd)) {
          const id = c.arg;
          if (c.cmd === "setadd") { if (!S.setlist.includes(id) && songs.some((s) => s.id === id)) S.setlist.push(id); }
          else if (c.cmd === "setrm") S.setlist = S.setlist.filter((i) => i !== id);
          else move(id, c.cmd === "setup" ? -1 : 1);
          saveState(); renderList(); if (current) renderSong();
        } else if (c.cmd === "open") { if (Fireplace.active) Fireplace.stop(); lastInput = Date.now(); openSong(c.arg).catch(() => {}); } else runCmd(c.cmd);
      }
      const st = current ? { id: current.id, title: current.title, scrolling, speed: speed(), transpose: current.transpose, big, simple: simp(), capo: pref(current.id).capo || 0, fire: Fireplace.active } : { fire: Fireplace.active };
      const js = JSON.stringify(st);
      if (js !== lastStatus || r.cmds.length) { lastStatus = js; post("/api/remote-status", { status: st }).catch(() => {}); }
    } catch {}
  }, 1000);
  // Nach einem Update die Seite neu laden, sobald gerade niemand etwas bedient
  let ver0 = null;
  setInterval(async () => {
    try {
      const v = (await api("/api/version")).version;
      if (ver0 === null) ver0 = v;
      else if (v && v !== ver0 && Date.now() - lastInput > 2 * 60 * 1000 && !scrolling && !document.querySelector("dialog[open]")) location.reload();
    } catch {}
  }, 60000);
  // Täglicher Neustart der Seite gegen Speicherlecks, nachts gegen 4 Uhr wenn nichts los ist
  setInterval(() => {
    const t = new Date(), day = t.toDateString();
    if (t.getHours() === 4 && sessionStorage.reloaded !== day && Date.now() - lastInput > 10 * 60 * 1000 && !scrolling && !document.querySelector("dialog[open]")) { sessionStorage.reloaded = day; location.reload(); }
  }, 60000);
  setInterval(() => lastStatus && post("/api/remote-status", { status: JSON.parse(lastStatus) }).catch(() => {}), 8000);
}
// ---------- Mehrfachauswahl ----------
function pickSong(id) { picked.has(id) ? picked.delete(id) : picked.add(id); renderList(); }
function endSelect() { selMode = false; picked.clear(); renderList(); }
$("selmode").onclick = () => { selMode = true; picked.clear(); renderList(); notify("Songs antippen, unten wählst du, was damit passieren soll.", "", null, 5000); };
$("sel-x").onclick = endSelect;
$("sel-set").onclick = () => { let n = 0; for (const id of picked) if (!S.setlist.includes(id)) { S.setlist.push(id); n++; } saveState(); notify(`${n} Song${n === 1 ? "" : "s"} zur Setlist hinzugefügt.`); endSelect(); };
$("sel-fav").onclick = () => { for (const id of picked) if (!isFav(id)) S.favorites.push(id); saveState(); notify(`${picked.size} Favorit${picked.size === 1 ? "" : "en"} gesetzt.`); endSelect(); };
$("sel-del").onclick = async () => {
  if (!picked.size || !confirm(`${picked.size} Songs löschen? Sie liegen 14 Tage im Papierkorb (⚙ Einstellungen → Bibliothek).`)) return;
  const n = picked.size;
  for (const id of [...picked]) await deleteSong(id, "", true);
  endSelect(); await loadAll(); notify(`${n} Songs gelöscht (Papierkorb: ⚙ Einstellungen → Bibliothek).`);
};

// ---------- Setlist drucken ----------
$("setprint").onclick = () => {
  const byId = Object.fromEntries(songs.map((s) => [s.id, s]));
  const items = S.setlist.map((i) => byId[i]).filter(Boolean);
  const mins = Math.max(1, Math.round(items.reduce((n, s) => n + (s.lines || 30), 0) * 4.5 / 60));
  $("setprintarea").innerHTML = `<h1>Setlist</h1><small>${items.length} Songs · ca. ${mins} Min</small><ol>` +
    items.map((s) => { const t = (S.prefs[s.id] || {}).transpose || 0; return `<li><b>${esc(s.title)}</b>${s.artist ? " – " + esc(s.artist) : ""}${t ? ` <small>(Tonart ${t > 0 ? "+" : ""}${t})</small>` : ""}</li>`; }).join("") + "</ol>";
  document.body.classList.add("print-set");
  setTimeout(() => window.print(), 50);
};
addEventListener("afterprint", () => document.body.classList.remove("print-set"));

// ---------- Einstellungen: KI-Zähler, Papierkorb, Sicherungen ----------
async function loadUsage() {
  try {
    const u = await api("/api/ai-usage");
    $("s-price").textContent = `${u.model}: ${nf(u.price_in, 2)} $ je 1 Mio. Token gesendet, ${nf(u.price_out, 2)} $ je 1 Mio. erhalten`;
    $("s-usage").textContent = u.requests ? `Bisher ${u.requests} KI-Anfrage${u.requests === 1 ? "" : "n"} seit ${u.since}: ca. ${nf(u.usd, 3)} US-Dollar (${nf(u.in, 0)} Token gesendet, ${nf(u.out, 0)} erhalten).` : "Noch keine KI-Anfrage gestellt.";
  } catch {}
}
$("s-usage-reset").onclick = async () => { await post("/api/ai-usage-reset", {}); loadUsage(); };
const miniRow = (text, btns) => { const li = document.createElement("li"); li.innerHTML = "<span></span>"; li.firstChild.textContent = text; li.firstChild.title = text; for (const b of btns) li.append(b); return li; };
const miniBtn = (label, fn) => Object.assign(document.createElement("button"), { type: "button", textContent: label, onclick: fn });
async function loadTrash() {
  const ul = $("s-trash"); ul.innerHTML = "";
  try {
    const list = await api("/api/trash");
    for (const t of list) ul.append(miniRow(`${t.title}${t.artist ? " – " + t.artist : ""}`, [miniBtn("Wiederherstellen", async () => { await post("/api/trash-restore", { key: t.key }); await loadAll(); loadTrash(); })]));
    if (list.length) ul.append(miniRow(`${list.length} im Papierkorb`, [miniBtn("Leeren", async () => { if (confirm("Papierkorb endgültig leeren?")) { await post("/api/trash-empty", {}); loadTrash(); } })]));
  } catch {}
}
async function loadBaks() {
  const ul = $("s-baks"); ul.innerHTML = "";
  try {
    for (const b of await api("/api/backups")) {
      const d = b.name.slice(8, 18), kb = Math.max(1, Math.round(b.size / 1024));
      const dl = Object.assign(document.createElement("a"), { href: "/api/backups/" + b.name, download: b.name, textContent: "⬇", className: "btnlink" });
      ul.append(miniRow(`${d} · ${kb} KB`, [dl, miniBtn("Einspielen", async () => {
        if (!confirm(`Sicherung vom ${d} einspielen? Songs gleichen Namens werden überschrieben.`)) return;
        const r = await post("/api/backup-restore", { name: b.name }); await loadAll(); fillSettings(); $("s-msg").textContent = `✓ ${r.songs} Songs wiederhergestellt.`;
      })]));
    }
  } catch {}
}
$("s-bak-now").onclick = async () => { await post("/api/backup-now", {}); loadBaks(); $("s-msg").textContent = "✓ Sicherung angelegt."; };

async function bgUpdateCheck() {
  try { const u = await api("/api/update-check"); $("btn-settings").classList.toggle("badge", !!u.newer && !!u.current); $("btn-settings").title = u.newer ? "Einstellungen – Update verfügbar" : "Einstellungen"; } catch {}
}
setTimeout(bgUpdateCheck, 15000); setInterval(bgUpdateCheck, 6 * 3600 * 1000);

setIcon("btn-tuner", "tuner"); setIcon("btn-metro", "metro"); setIcon("fire", "flame"); setIcon("btn-settings", "sliders");
setIcon("add", "plus", "Neu"); setIcon("back", "back", "Bibliothek"); setIcon("fav", "star"); setIcon("morebtn", "more", "Mehr");
loadAll().then(() => $("search").focus());


// ---------- Akkord-Finder, Quiz, Übungsserie ----------
const dayKey = (d) => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
function noteDay() {
  try {
    const k = dayKey(new Date()), a = JSON.parse(localStorage.getItem("playdays") || "[]");
    if (!a.includes(k)) { a.push(k); localStorage.setItem("playdays", JSON.stringify(a.slice(-400))); }
  } catch {}
  showStreak();
}
function showStreak() {
  let n = 0;
  try {
    const a = new Set(JSON.parse(localStorage.getItem("playdays") || "[]")), d = new Date();
    if (!a.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (a.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  } catch {}
  $("streak").textContent = n >= 2 ? " · 🔥 " + n + " Tage in Folge" : "";
}
if (!isDisplay) { showStreak(); const _os = openSong; openSong = async function (id) { const r = await _os(id); noteDay(); return r; }; }

const fdSel = new Set();
let fdAll = null;
async function fdLoad() {
  $("fd-msg").textContent = "Lade …";
  try {
    const t = await api("/api/songs-text"), by = Object.fromEntries(songs.map((s) => [s.id, s]));
    fdAll = Object.entries(t).filter(([id]) => by[id]).map(([id, x]) => ({ s: by[id], c: Chords.analyze(x).chords }));
  } catch { fdAll = null; $("fd-msg").textContent = "Konnte Songs nicht laden."; return; }
  const n = new Map();
  for (const r of fdAll) for (const c of r.c) n.set(c, (n.get(c) || 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 30).map((x) => x[0]);
  $("fd-chips").innerHTML = "";
  for (const c of top) {
    const b = document.createElement("button");
    b.textContent = c; b.className = "chip" + (fdSel.has(c) ? " on" : "");
    b.onclick = () => { fdSel.has(c) ? fdSel.delete(c) : fdSel.add(c); b.classList.toggle("on"); fdShow(); };
    $("fd-chips").append(b);
  }
  fdShow();
}
function fdShow() {
  const ul = $("fd-list"); ul.innerHTML = "";
  if (!fdAll) return;
  if (!fdSel.size) { $("fd-msg").textContent = "Wähle mindestens einen Akkord."; return; }
  const ok = [], near = [];
  for (const r of fdAll) {
    if (!r.c.length) continue;
    const miss = r.c.filter((c) => !fdSel.has(c));
    if (!miss.length) ok.push([r.s, ""]); else if (miss.length === 1) near.push([r.s, "fehlt: " + miss[0]]);
  }
  $("fd-msg").textContent = ok.length + " Songs komplett spielbar" + (near.length ? ", " + near.length + " fast (1 Akkord fehlt)" : "") + ".";
  for (const [s, note] of [...ok, ...near].slice(0, 60)) {
    const li = document.createElement("li");
    li.textContent = s.title + (s.artist ? " – " + s.artist : "") + (note ? "  (" + note + ")" : "");
    li.onclick = () => { $("finddlg").close(); openSong(s.id); };
    ul.append(li);
  }
}
$("findbtn").onclick = () => { $("discmenu").hidden = true; $("finddlg").showModal(); fdLoad(); };
$("fd-close").onclick = () => $("finddlg").close();

const QPOOL = ["C", "D", "E", "F", "G", "A", "Am", "Dm", "Em", "G7", "C7", "D7", "A7", "Bm", "B7", "E7"];
let qAns = "", qScore = 0, qTotal = 0, qStreak = 0;
function quizNext() {
  const pool = QPOOL.filter((c) => Chords.voicing(c));
  const a = pool[Math.floor(Math.random() * pool.length)];
  const opts = new Set([a]);
  while (opts.size < Math.min(4, pool.length)) opts.add(pool[Math.floor(Math.random() * pool.length)]);
  qAns = a;
  $("qz-dia").innerHTML = Chords.diagram(a).replace(/<text[^>]*class="cn"[^>]*>[^<]*<\/text>/, "");
  $("qz-msg").textContent = "Welcher Akkord ist das?";
  $("qz-opts").innerHTML = "";
  for (const o of [...opts].sort(() => Math.random() - 0.5)) {
    const b = document.createElement("button"); b.textContent = o;
    b.onclick = () => {
      if ($("qz-opts").dataset.done) return;
      $("qz-opts").dataset.done = "1"; qTotal++;
      if (o === qAns) { qScore++; qStreak++; b.classList.add("on"); $("qz-msg").textContent = "Richtig! 🎉" + (qStreak >= 3 ? " " + qStreak + " in Folge" : ""); Chords.play(a); }
      else { qStreak = 0; $("qz-msg").textContent = "Das war " + qAns + "."; for (const x of $("qz-opts").children) if (x.textContent === qAns) x.classList.add("on"); }
      $("qz-score").textContent = qScore + " von " + qTotal + " richtig";
      setTimeout(() => { delete $("qz-opts").dataset.done; if ($("quizdlg").open) quizNext(); }, 1600);
    };
    $("qz-opts").append(b);
  }
}
$("quizbtn").onclick = () => { $("discmenu").hidden = true; qScore = qTotal = qStreak = 0; $("qz-score").textContent = ""; delete $("qz-opts").dataset.done; $("quizdlg").showModal(); quizNext(); };
$("qz-close").onclick = () => $("quizdlg").close();

// ---------- Setlists für Anlässe ----------
function slDraw() {
  const ul = $("sl-list"); ul.innerHTML = "";
  const byId = new Set(songs.map((s) => s.id));
  for (const sl of S.setlists || []) {
    const li = document.createElement("li"), n = sl.ids.filter((i) => byId.has(i)).length;
    li.innerHTML = `<span class="t"></span> <span class="msg">${n} Songs</span>`;
    li.querySelector(".t").textContent = sl.n;
    const ld = Object.assign(document.createElement("button"), { textContent: "Laden", className: "mini" });
    ld.onclick = () => {
      const old = S.setlist.slice();
      S.setlist = sl.ids.filter((i) => byId.has(i)); saveState(); renderList(); $("sldlg").close();
      notify(`Setlist „${sl.n}“ geladen (${S.setlist.length} Songs)`, "Rückgängig", () => { S.setlist = old; saveState(); renderList(); }, 10000);
    };
    const de = Object.assign(document.createElement("button"), { textContent: "🗑", className: "mini", title: "Setlist-Vorlage löschen" });
    de.onclick = () => { S.setlists = S.setlists.filter((x) => x !== sl); saveState(); slDraw(); };
    li.append(ld, de); ul.append(li);
  }
  if (!ul.children.length) ul.innerHTML = '<li class="empty">Noch keine gespeicherten Setlists.</li>';
}
$("slbtn").onclick = () => { $("sl-msg").textContent = ""; slDraw(); $("sldlg").showModal(); };
$("sl-close").onclick = () => $("sldlg").close();
$("sl-save").onclick = () => {
  const n = $("sl-name").value.trim().slice(0, 40);
  if (!n) return ($("sl-msg").textContent = "Bitte einen Namen eingeben.");
  if (!S.setlist.length) return ($("sl-msg").textContent = "Die aktuelle Setlist ist leer.");
  S.setlists = S.setlists || [];
  const ex = S.setlists.find((x) => x.n === n);
  if (ex) ex.ids = S.setlist.slice(); else if (S.setlists.length < 12) S.setlists.push({ n, ids: S.setlist.slice() }); else return ($("sl-msg").textContent = "Maximal 12 Setlists – bitte eine löschen.");
  saveState(); $("sl-name").value = ""; $("sl-msg").textContent = `✓ „${n}“ gespeichert.`; slDraw();
};

// ---------- Fehler-Hinweis ----------
let healthMsgs = [];
async function checkHealth() {
  try { healthMsgs = (await api("/api/health")).issues.map((i) => i.msg); } catch { healthMsgs = []; }
  $("warn").hidden = !healthMsgs.length;
  $("warn").title = healthMsgs.join("\n");
}
$("warn").onclick = () => notify("⚠ " + healthMsgs.join("\n⚠ "), "", null, 20000);
checkHealth(); setInterval(checkHealth, 300000);

// ---------- Wunschbox ----------
let wishN = 0;
async function wishLoad() {
  let ws = [];
  try { ws = await api("/api/wishes"); } catch {}
  const by = Object.fromEntries(songs.map((s) => [s.id, s]));
  ws = ws.filter((w) => by[w.id]).sort((a, b) => b.votes - a.votes || a.at - b.at);
  $("wishbtn").textContent = "🙋 Wunschbox" + (ws.length ? ` (${ws.length})` : "");
  if (isDisplay && ws.length > wishN && wishN >= 0 && !$("wishdlg").open) notify("🙋 Neuer Songwunsch: " + by[ws[ws.length - 1].id].title);
  wishN = ws.length;
  return { ws, by };
}
async function wishShow() {
  const { ws, by } = await wishLoad(), ul = $("w-list"); ul.innerHTML = "";
  for (const w of ws) {
    const s = by[w.id], li = document.createElement("li");
    li.innerHTML = '<span class="t"></span> <span class="msg"></span>';
    li.querySelector(".t").textContent = s.title + (s.artist ? " – " + s.artist : "");
    li.querySelector(".msg").textContent = (w.votes > 1 ? w.votes + "× " : "") + w.names.join(", ");
    const mk = (label, fn, title) => { const b = Object.assign(document.createElement("button"), { textContent: label, className: "mini", title }); b.onclick = fn; return b; };
    li.append(
      mk("＋", () => { if (!S.setlist.includes(s.id)) S.setlist.push(s.id); saveState(); notify("In der Setlist: " + s.title); }, "Zur Setlist"),
      mk("▶", () => { $("wishdlg").close(); openSong(s.id); }, "Öffnen"),
      mk("✕", async () => { await post("/api/wishes-clear", { id: s.id }); wishShow(); }, "Wunsch entfernen"));
    ul.append(li);
  }
  if (!ws.length) ul.innerHTML = '<li class="empty">Noch keine Wünsche.</li>';
}
$("wishbtn").onclick = async () => {
  $("discmenu").hidden = true;
  const st = (await api("/api/status").catch(() => null)) || {}, port = location.port && location.port !== "80" ? ":" + location.port : "";
  const url = st.ip ? `http://${st.ip}${port}/wish.html` : `http://${st.host || "ukulele"}.local${port}/wish.html`;
  $("w-url").textContent = url;
  try { const q = qrcode(0, "M"); q.addData(url); q.make(); $("w-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { $("w-qr").textContent = ""; }
  $("wishdlg").showModal(); wishShow();
};
$("w-close").onclick = () => $("wishdlg").close();
$("w-clear").onclick = async () => { if (confirm("Alle Wünsche löschen?")) { await post("/api/wishes-clear", {}); wishShow(); } };
setTimeout(wishLoad, 2500); setInterval(wishLoad, 60000);

// ---------- Mitsingen: nur Text, sehr groß ----------
$("singbtn").onclick = () => {
  const on = !document.body.classList.contains("singalong");
  if (on && paged) $("pagebtn").click();
  document.body.classList.toggle("singalong", on);
  $("singbtn").classList.toggle("on", on);
  $("morepanel").hidden = true;
  if (on) { setFocus(true); notify("Mitsing-Ansicht an – zum Beenden unten auf ✕ tippen."); }
};

// ---------- Jahresrückblick ----------
function recapBuild(year) {
  const act = Object.entries(S.activity || {}).filter(([d]) => d.startsWith(year + "-")).sort();
  const days = act.filter(([, m]) => Object.entries(m).some(([k, n]) => k !== "✅" && n > 0)).map(([d]) => d);
  let best = 0, run = 0, prev = null;
  for (const d of days) { const t = Date.parse(d + "T12:00:00"); run = prev !== null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
  const per = {}; let plays = 0, learned = 0;
  for (const [d, m] of act) for (const [k, n] of Object.entries(m)) {
    if (k === "✅") { learned += n; continue; }
    plays += n; const o = (per[k] = per[k] || { n: 0, days: new Set() }); o.n += n; o.days.add(d);
  }
  const top = songs.map((s) => ({ s, n: ((S.prefs[s.id] || {}).plays || {})[year] || 0 })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 5);
  return { days: days.length, best, plays, learned, per, top };
}
function recapShow() {
  const year = $("rc-year").value, r = recapBuild(year), box = $("rc-body");
  if (!r.plays) { box.innerHTML = '<p class="msg">Für dieses Jahr gibt es noch keine Daten. Ab jetzt wird mitgezählt, welche Songs ihr öffnet.</p>'; return; }
  const esc2 = esc;
  const people = Object.entries(r.per).sort((a, b) => b[1].n - a[1].n).map(([k, o]) => `<li><b>${esc2(k === "_" ? "Alle" : k)}</b> ${o.n} Songs an ${o.days.size} Tagen</li>`).join("");
  box.innerHTML = `<div class="rc-tiles"><div><b>${r.plays}</b>Songs gespielt</div><div><b>${r.days}</b>Übungstage</div><div><b>${r.best}</b>Tage in Folge (Rekord)</div><div><b>${r.learned}</b>neu gelernt ✅</div></div>`
    + (r.top.length ? `<h3>🏆 Lieblingssongs</h3><ol>${r.top.map((x) => `<li>${esc2(x.s.title)} <span class="msg">${x.n}×</span></li>`).join("")}</ol>` : "")
    + `<h3>👤 Wer hat gespielt?</h3><ul>${people}</ul>`;
}
$("recapbtn").onclick = () => {
  $("discmenu").hidden = true;
  const y = new Date().getFullYear();
  $("rc-year").innerHTML = [y, y - 1, y - 2].map((v) => `<option>${v}</option>`).join("");
  recapShow(); $("recapdlg").showModal();
};
$("rc-year").onchange = recapShow;
$("rc-close").onclick = () => $("recapdlg").close();
