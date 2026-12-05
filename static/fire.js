// Kaminfeuer-Bildschirmschoner: spielt ein echtes Feuer-Video aus static/media/ in Endlosschleife.
// Lege dazu ein oder mehrere Videos (mp4/webm) in static/media/ – siehe README.
const Fireplace = (() => {
  const box = document.getElementById("fireplace");
  const video = document.getElementById("fire-video");
  const hint = document.getElementById("fire-hint");
  const yt = document.getElementById("fire-yt");
  let files = null, dark = false;

  // YouTube-Link -> Einbett-Adresse in Endlosschleife (Video oder Playlist)
  function embedUrl(link) {
    let u; try { u = new URL(link); } catch { return null; }
    const list = u.searchParams.get("list");
    let id = u.searchParams.get("v") || (u.hostname.endsWith("youtu.be") ? u.pathname.slice(1) : (u.pathname.match(/\/(embed|shorts|live)\/([\w-]{11})/) || [])[2]);
    const q = "autoplay=1&controls=0&rel=0&modestbranding=1&playsinline=1&loop=1&iv_load_policy=3";
    const host = "https://www.youtube-nocookie.com/embed/";
    if (id && /^[\w-]{11}$/.test(id)) return host + id + "?" + q + "&playlist=" + (list || id) + (list ? "&list=" + encodeURIComponent(list) : "");
    if (list) return host + "videoseries?" + q + "&list=" + encodeURIComponent(list);
    return null;
  }

  async function pick() {
    if (!files || !files.length) { // leere Liste nicht merken: neu hinzugefügte Videos werden sofort gefunden
      try { files = await (await fetch("/api/media")).json(); } catch { files = []; }
    }
    return files.length ? files[Math.floor(Math.random() * files.length)] : null;
  }

  return {
    get active() { return !box.hidden; },
    get dark() { return dark; },
    embedUrl,
    async start(black, link) {
      if (this.active) return;
      dark = !!black;
      box.hidden = false;
      const e = !dark && link && embedUrl(link);
      if (e) { hint.hidden = true; yt.hidden = false; yt.src = e; return; }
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
      yt.hidden = true; yt.removeAttribute("src");
      box.hidden = true;
    },
  };
})();
