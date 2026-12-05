const $ = (id) => document.getElementById(id);
const IDLE_MS = (Number(new URLSearchParams(location.search).get("idle")) || 5) * 60 * 1000; // ?idle=Minuten
let songs = [], current = null, size = Number(localStorage.size) || 28;
let scrolling = false, speed = Number(localStorage.speed) || 30, scrollTimer = null, idleTimer = null;

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error((await r.json()).error || r.status);
  return r.json();
}

async function loadList() {
  songs = await api("/api/songs");
  renderList();
}

function renderList() {
  const q = $("search").value.trim().toLowerCase();
  const hits = songs.filter((s) => (s.title + " " + s.artist).toLowerCase().includes(q));
  const ul = $("list");
  ul.innerHTML = "";
  if (!hits.length) ul.innerHTML = '<li class="empty">Nichts gefunden. Über „＋ Neu“ einen Tab hinzufügen.</li>';
  for (const s of hits) {
    const li = document.createElement("li");
    li.innerHTML = `<div class="t"></div><div class="a"></div>`;
    li.firstChild.textContent = s.title;
    li.lastChild.textContent = s.artist;
    li.onclick = () => openSong(s.id);
    ul.append(li);
  }
  ul.firstChild.classList?.add("sel");
}

async function openSong(id) {
  const s = await api("/api/songs/" + id);
  current = s;
  $("title").textContent = s.title + (s.artist ? " – " + s.artist : "");
  $("tab").textContent = s.text;
  setView(true);
  $("viewer").scrollTop = 0;
}

function setView(song) {
  $("library").hidden = song;
  $("viewer").hidden = !song;
  for (const id of ["back", "slower", "scroll", "faster", "smaller", "bigger"]) $(id).hidden = !song;
  if (!song) { stopScroll(); $("title").textContent = "Ukulele-Tabs"; current = null; $("search").focus(); }
  applySize();
}

function applySize() { $("tab").style.setProperty("--size", size + "px"); }
function setSize(d) { size = Math.min(80, Math.max(12, size + d)); localStorage.size = size; applySize(); }

function stopScroll() {
  scrolling = false; clearInterval(scrollTimer); $("scroll").classList.remove("on"); $("scroll").textContent = "▶ Scroll";
}
function toggleScroll() {
  if (scrolling) return stopScroll();
  scrolling = true; $("scroll").classList.add("on"); $("scroll").textContent = "⏸ Scroll";
  let acc = 0;
  scrollTimer = setInterval(() => { // speed = Pixel pro Sekunde, Bruchteile sammeln
    acc += speed / 20;
    const px = Math.floor(acc); acc -= px;
    if (px) $("viewer").scrollTop += px;
  }, 50);
}
function setSpeed(f) { speed = Math.min(200, Math.max(5, Math.round(speed * f))); localStorage.speed = speed; }

// Bildschirmschoner
function resetIdle() {
  if (Fireplace.active) Fireplace.stop();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => Fireplace.start(), IDLE_MS);
}
for (const ev of ["mousedown", "mousemove", "keydown", "touchstart", "wheel"])
  addEventListener(ev, (e) => {
    const wasFire = Fireplace.active;
    resetIdle();
    if (wasFire) e.stopPropagation();
  }, true);

$("fire").onclick = (e) => { e.stopPropagation(); Fireplace.start(); clearTimeout(idleTimer); };
$("back").onclick = () => setView(false);
$("scroll").onclick = toggleScroll;
$("slower").onclick = () => setSpeed(0.75);
$("faster").onclick = () => setSpeed(1.33);
$("smaller").onclick = () => setSize(-2);
$("bigger").onclick = () => setSize(2);
$("search").oninput = renderList;
$("add").onclick = () => $("dlg").showModal();

$("form").onsubmit = async (e) => {
  if (e.submitter?.value !== "ok") return;
  try {
    const r = await api("/api/songs", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: $("f-title").value, artist: $("f-artist").value, text: $("f-text").value }),
    });
    $("form").reset();
    await loadList();
    openSong(r.id);
  } catch (err) { alert("Fehler: " + err.message); }
};

// Tastatur: Enter öffnet ersten Treffer, Esc zurück, Leertaste scrollt, +/- Schriftgröße
addEventListener("keydown", (e) => {
  if ($("dlg").open || Fireplace.active) return;
  if (!current) {
    if (e.key === "Enter") { const s = document.querySelector("#list li:not(.empty)"); s?.click(); }
    return;
  }
  if (e.key === "Escape" || e.key === "Backspace") setView(false);
  else if (e.key === " ") { e.preventDefault(); toggleScroll(); }
  else if (e.key === "+" || e.key === "=") setSize(2);
  else if (e.key === "-") setSize(-2);
  else if (e.key === "ArrowUp" && scrolling) setSpeed(1.33);
  else if (e.key === "ArrowDown" && scrolling) setSpeed(0.75);
});

loadList().then(() => $("search").focus());
resetIdle();
