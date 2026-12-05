const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const IDLE_MS = (Number(params.get("idle")) || 5) * 60 * 1000; // ?idle=Minuten bis zum Kamin

let songs = [], current = null, tab = "all", selIdx = 0, editingId = null;
let S = { favorites: [], setlist: [], prefs: {}, settings: { instrument: "uke" } };
let size = Number(localStorage.size) || 28, showChords = localStorage.showChords !== "0";
let scrolling = false, countdown = null, scrollTimer = null, lastInput = Date.now(), fireStartedAt = 0;

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
async function api(path, opts) {
  const r = await fetch(path, opts);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}
const post = (path, body) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// ---------- Zustand (Favoriten, Setlist, Transponierung/Tempo je Song) ----------
let saveT = null;
function saveState() {
  clearTimeout(saveT);
  saveT = setTimeout(() => api("/api/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(S) }).catch(() => {}), 300);
}
const pref = (id) => (S.prefs[id] = S.prefs[id] || {});
const isFav = (id) => S.favorites.includes(id);
function toggle(list, id) { const i = list.indexOf(id); i < 0 ? list.push(id) : list.splice(i, 1); saveState(); }

function applyInstrument(k) {
  S.settings.instrument = k;
  Chords.setInstrument(k); Tuner.setInstrument(k);
  $("instrument").value = k;
}
$("instrument").onchange = (e) => { applyInstrument(e.target.value); saveState(); if (current) renderSong(); };

// ---------- Bibliothek ----------
async function loadAll() {
  [songs, S] = await Promise.all([api("/api/songs"), api("/api/state")]);
  applyInstrument(S.settings.instrument);
  const ids = new Set(songs.map((s) => s.id));
  S.favorites = S.favorites.filter((i) => ids.has(i));
  S.setlist = S.setlist.filter((i) => ids.has(i));
  renderList();
}

function visibleSongs() {
  const q = $("search").value.trim().toLowerCase();
  const byId = Object.fromEntries(songs.map((s) => [s.id, s]));
  let base = tab === "set" ? S.setlist.map((i) => byId[i]).filter(Boolean) : tab === "fav" ? songs.filter((s) => isFav(s.id)) : songs;
  return base.filter((s) => (s.title + " " + s.artist).toLowerCase().includes(q));
}

function renderList() {
  const hits = visibleSongs();
  selIdx = Math.min(selIdx, Math.max(0, hits.length - 1));
  const ul = $("list");
  ul.innerHTML = "";
  $("count").textContent = `${hits.length} Song${hits.length === 1 ? "" : "s"}`;
  const q = $("search").value.trim();
  const webCard = () => {
    if (q.length < 2) return;
    const li = document.createElement("li");
    li.className = "web";
    li.innerHTML = '<div class="meta"><div class="t"></div><div class="a">Sucht Akkord-Seiten im Internet</div></div>';
    li.querySelector(".t").textContent = `🌐 Im Web nach „${q}“ suchen`;
    li.onclick = () => webSearch(q);
    ul.append(li);
  };
  if (!hits.length) {
    const msg = tab === "set" ? "Die Setlist ist leer. Im Song auf „＋ Setlist“ tippen." : tab === "fav" ? "Noch keine Favoriten. Im Song auf ☆ tippen." : "Nichts gefunden. Über „＋ Neu“ einen Song hinzufügen.";
    ul.innerHTML = `<li class="empty">${msg}</li>`;
    webCard();
    return;
  }
  hits.forEach((s, i) => {
    const li = document.createElement("li");
    if (i === selIdx) li.className = "sel";
    li.innerHTML = `<div class="meta"><div class="t"></div><div class="a"></div></div>`;
    li.querySelector(".t").textContent = s.title;
    li.querySelector(".a").textContent = s.artist;
    li.onclick = () => openSong(s.id);
    if (isFav(s.id)) li.insertAdjacentHTML("beforeend", '<span class="star">★</span>');
    if (tab === "set") {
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
  $("title").textContent = current.title + (current.artist ? " – " + current.artist : "");
  setView(true);
  renderSong();
  $("viewer").scrollTop = 0;
  $("speed").textContent = p.speed || 30;
}

function renderSong() {
  const { lines, chords } = Chords.analyze(current.text, current.transpose);
  $("tab").innerHTML = lines.map((l) =>
    l.chord ? l.text.split(/(\s+)/).map((t) => (Chords.parse(t) ? `<span class="c">${t}</span>` : esc(t))).join("") : esc(l.text)
  ).join("\n");
  const strip = $("chordstrip");
  strip.innerHTML = chords.map(Chords.diagram).join("");
  strip.hidden = !showChords || !chords.length;
  $("chords").classList.toggle("on", showChords);
  $("tkey").textContent = (current.transpose > 0 ? "+" : "") + current.transpose;
  $("fav").textContent = isFav(current.id) ? "★" : "☆";
  $("fav").classList.toggle("on", isFav(current.id));
  const inSet = S.setlist.includes(current.id);
  $("setl").textContent = inSet ? "✓ In Setlist" : "＋ Setlist";
  $("setl").classList.toggle("on", inSet);
  const i = S.setlist.indexOf(current.id);
  $("prev").hidden = $("next").hidden = i < 0;
  $("prev").disabled = i <= 0;
  $("next").disabled = i < 0 || i >= S.setlist.length - 1;
  applySize();
}

function setView(song) {
  $("library").hidden = song;
  $("viewer").hidden = !song;
  $("songbar").hidden = !song;
  $("back").hidden = !song;
  if (!song) {
    stopScroll(); current = null; $("title").textContent = "🎵 Ukulele"; $("chordstrip").hidden = true;
    renderList(); $("search").focus();
  }
}
const applySize = () => $("tab").style.setProperty("--size", size + "px");
function setSize(d) { size = Math.min(80, Math.max(12, size + d)); localStorage.size = size; applySize(); }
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
  pref(current.id).speed = v; $("speed").textContent = v; saveState();
}
function stopScroll() {
  scrolling = false; clearInterval(scrollTimer); clearInterval(countdown);
  $("scroll").classList.remove("on"); $("scroll").textContent = "▶ Auto-Scroll";
}
function startScroll() {
  let n = 3;
  $("scroll").classList.add("on"); $("scroll").textContent = `Start in ${n} …`;
  scrolling = true; // verhindert Kamin während des Countdowns
  countdown = setInterval(() => {
    if (--n > 0) return ($("scroll").textContent = `Start in ${n} …`);
    clearInterval(countdown);
    $("scroll").textContent = "⏸ Auto-Scroll";
    const v = $("viewer");
    let acc = 0;
    scrollTimer = setInterval(() => { // speed = Pixel pro Sekunde; Bruchteile aufsammeln
      acc += speed() / 20;
      const px = Math.floor(acc); acc -= px;
      if (px) v.scrollTop += px;
      if (v.scrollTop + v.clientHeight >= v.scrollHeight - 2) stopScroll();
    }, 50);
  }, 1000);
}
const toggleScroll = () => (scrolling ? stopScroll() : startScroll());

// ---------- Bildschirmschoner ----------
function idleLimit() {
  if (scrolling || Metronome.running || Tuner.active || $("dlg").open || $("webdlg").open || $("setdlg").open) return Infinity;
  return current ? IDLE_MS * 4 : IDLE_MS;
}
setInterval(() => { if (!Fireplace.active && Date.now() - lastInput > idleLimit()) Fireplace.start(); }, 5000);
const wake = (e) => {
  if (Fireplace.active) {
    if (Date.now() - fireStartedAt < 1500 || (e.type === "mousemove" && Math.abs(e.movementX) + Math.abs(e.movementY) < 6)) return;
    Fireplace.stop();
    e.stopPropagation(); e.preventDefault();
  }
  lastInput = Date.now();
};
for (const ev of ["mousedown", "mousemove", "keydown", "touchstart", "wheel"]) addEventListener(ev, wake, true);
const startFire = () => { fireStartedAt = Date.now(); Fireplace.start(); };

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
$("f-del").onclick = async () => {
  if (!confirm(`„${current.title}“ wirklich löschen?`)) return;
  await api("/api/songs/" + editingId, { method: "DELETE" });
  S.favorites = S.favorites.filter((i) => i !== editingId); S.setlist = S.setlist.filter((i) => i !== editingId);
  saveState();
  $("dlg").close();
  await loadAll(); setView(false);
};

// ---------- Websuche ----------
async function webSearch(q) {
  $("web-title").textContent = `Websuche: ${q}`;
  $("web-msg").textContent = "Suche …";
  $("web-list").innerHTML = "";
  if (!$("webdlg").open) $("webdlg").showModal();
  try {
    const res = await api(`/api/search?q=${encodeURIComponent(q)}&instrument=${S.settings.instrument}`);
    $("web-msg").textContent = res.length ? "Seite antippen: Der Text wird geladen und zum Prüfen angezeigt. (Mit ★ markierte Seiten sind Akkord-Seiten.)" : "Keine Treffer.";
    for (const r of res) {
      const li = document.createElement("li");
      li.innerHTML = '<div class="t"></div><div class="h"></div><div class="sn"></div>';
      li.querySelector(".t").textContent = r.title;
      li.querySelector(".h").innerHTML = (r.chords ? "<b>★</b> " : "") + esc(r.host) + (r.listing ? " · Übersicht, kein einzelner Song" : "");
      li.querySelector(".sn").textContent = r.snippet;
      li.onclick = () => importResult(r, q);
      $("web-list").append(li);
    }
  } catch (e) { $("web-msg").textContent = "Fehler: " + e.message; }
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
    $("f-msg").textContent = chordLines ? "Geladen. Bitte prüfen, Titel anpassen und speichern." : "Geladen, aber ohne erkennbare Akkorde (nur Text?). Mit „🤖 Akkorde mit KI erzeugen“ kannst du Akkorde ergänzen lassen.";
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
    $("f-msg").textContent = plain.trim() ? "Akkorde ergänzt. Bitte beim Spielen prüfen – die KI kann sich irren." : "Akkordfolge (KI-Vorschlag) eingefügt. Du kannst den Liedtext selbst darunter ergänzen.";
  } catch (e) { $("f-msg").textContent = "Fehler: " + e.message; }
  $("f-ai").disabled = false;
};

// ---------- Einstellungen ----------
$("btn-settings").onclick = async () => {
  $("s-key").value = "";
  const c = await api("/api/config");
  $("s-msg").textContent = c.ai ? "✓ KI-Schlüssel ist hinterlegt." : "Noch kein Schlüssel hinterlegt.";
  $("setdlg").showModal();
};
$("setform").onsubmit = async (e) => {
  if (e.submitter?.value !== "ok") return;
  if ($("s-key").value.trim()) await post("/api/config", { anthropic_key: $("s-key").value.trim() });
};
$("s-remove").onclick = async () => { await post("/api/config", { anthropic_key: "" }); $("s-msg").textContent = "Schlüssel gelöscht."; };

// ---------- Knöpfe ----------
$("fire").onclick = startFire;
$("back").onclick = () => setView(false);
$("btn-tuner").onclick = () => Tuner.toggle();
$("btn-metro").onclick = () => Metronome.toggle();
$("scroll").onclick = toggleScroll;
$("slower").onclick = () => setSpeed(0.8);
$("faster").onclick = () => setSpeed(1.25);
$("smaller").onclick = () => setSize(-2);
$("bigger").onclick = () => setSize(2);
$("tdown").onclick = () => transpose(-1);
$("tup").onclick = () => transpose(1);
$("chords").onclick = () => { showChords = !showChords; localStorage.showChords = showChords ? 1 : 0; renderSong(); };
$("fav").onclick = () => { toggle(S.favorites, current.id); renderSong(); };
$("setl").onclick = () => { toggle(S.setlist, current.id); renderSong(); };
$("prev").onclick = () => goSetlist(-1);
$("next").onclick = () => goSetlist(1);
$("search").oninput = () => { selIdx = 0; renderList(); };
document.querySelectorAll("#tabs button").forEach((b) => (b.onclick = () => {
  tab = b.dataset.tab; selIdx = 0;
  document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
  renderList();
}));

// ---------- Tastatur ----------
addEventListener("keydown", (e) => {
  if ($("dlg").open || $("webdlg").open || $("setdlg").open || Fireplace.active) return;
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (!current) {
    const n = visibleSongs().length;
    if (e.key === "ArrowDown" && n) { selIdx = Math.min(n - 1, selIdx + 1); renderList(); document.querySelector("#list .sel")?.scrollIntoView({ block: "nearest" }); e.preventDefault(); }
    else if (e.key === "ArrowUp" && n) { selIdx = Math.max(0, selIdx - 1); renderList(); document.querySelector("#list .sel")?.scrollIntoView({ block: "nearest" }); e.preventDefault(); }
    else if (e.key === "Enter") { const v = visibleSongs()[selIdx]; v ? openSong(v.id) : $("search").value.trim().length > 1 && webSearch($("search").value.trim()); }
    return;
  }
  if (typing) return;
  if (e.key === "Escape" || e.key === "Backspace") setView(false);
  else if (e.key === " ") { e.preventDefault(); toggleScroll(); }
  else if (e.key === "+" || e.key === "=") setSize(2);
  else if (e.key === "-") setSize(-2);
  else if (e.key === "ArrowUp") { e.preventDefault(); setSpeed(1.25); }
  else if (e.key === "ArrowDown") { e.preventDefault(); setSpeed(0.8); }
  else if (e.key === "ArrowRight") goSetlist(1);
  else if (e.key === "ArrowLeft") goSetlist(-1);
  else if (e.key === "t" || e.key === "T") transpose(e.shiftKey ? -1 : 1);
});

loadAll().then(() => $("search").focus());
