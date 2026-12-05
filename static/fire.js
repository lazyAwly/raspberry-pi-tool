// Kaminfeuer-Bildschirmschoner: spielt ein echtes Feuer-Video aus static/media/ in Endlosschleife.
// Lege dazu ein oder mehrere Videos (mp4/webm) in static/media/ – siehe README.
const Fireplace = (() => {
  const box = document.getElementById("fireplace");
  const video = document.getElementById("fire-video");
  const hint = document.getElementById("fire-hint");
  const clock = document.getElementById("fire-clock");
  let files = null, tick = null;
  const showTime = () => (clock.textContent = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }));

  async function pick() {
    if (!files) {
      try { files = await (await fetch("/api/media")).json(); } catch { files = []; }
    }
    return files.length ? files[Math.floor(Math.random() * files.length)] : null;
  }

  return {
    get active() { return !box.hidden; },
    async start() {
      if (this.active) return;
      box.hidden = false;
      showTime(); tick = setInterval(showTime, 5000);
      const f = await pick();
      if (!f) { hint.hidden = false; return; }
      hint.hidden = true;
      video.src = "/media/" + encodeURIComponent(f);
      video.volume = 0.6;
      video.play().catch(() => { video.muted = true; video.play(); });
    },
    stop() {
      if (!this.active) return;
      clearInterval(tick);
      video.pause(); video.removeAttribute("src"); video.load();
      box.hidden = true;
    },
  };
})();
