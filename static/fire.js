// Kaminfeuer-Bildschirmschoner: spielt ein echtes Feuer-Video aus static/media/ in Endlosschleife.
// Lege dazu ein oder mehrere Videos (mp4/webm) in static/media/ – siehe README.
const Fireplace = (() => {
  const box = document.getElementById("fireplace");
  const video = document.getElementById("fire-video");
  const hint = document.getElementById("fire-hint");
  let files = null, dark = false;

  async function pick() {
    if (!files || !files.length) { // leere Liste nicht merken: neu hinzugefügte Videos werden sofort gefunden
      try { files = await (await fetch("/api/media")).json(); } catch { files = []; }
    }
    return files.length ? files[Math.floor(Math.random() * files.length)] : null;
  }

  return {
    get active() { return !box.hidden; },
    get dark() { return dark; },
    async start(black) {
      if (this.active) return;
      dark = !!black;
      box.hidden = false;
      if (dark) { hint.hidden = true; return; } // Nachtmodus: nur schwarzer Bildschirm
      const f = await pick();
      if (!f) { hint.hidden = false; return; }
      hint.hidden = true;
      video.src = "/media/" + encodeURIComponent(f);
      video.volume = 0.6;
      video.play().catch(() => { video.muted = true; video.play(); });
    },
    stop() {
      if (!this.active) return;
      video.pause(); video.removeAttribute("src"); video.load();
      box.hidden = true;
    },
  };
})();
