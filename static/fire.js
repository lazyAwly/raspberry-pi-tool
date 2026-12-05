// Kaminfeuer: klassischer "Doom-Fire"-Effekt auf niedriger Auflösung, hochskaliert.
// Dazu Holzscheite und warmer Lichtschein. Läuft flüssig auf dem Raspberry Pi 4.
const Fireplace = (() => {
  const canvas = document.getElementById("fireplace");
  const ctx = canvas.getContext("2d");
  const W = 160, H = 90;
  const buf = new Uint8Array(W * H);
  const img = ctx.createImageData(W, H);
  const off = document.createElement("canvas");
  off.width = W; off.height = H;
  const octx = off.getContext("2d");
  const pal = [];
  for (let i = 0; i < 256; i++) { // schwarz → dunkelrot → orange → gelb → weiß
    const t = i / 255;
    pal.push([Math.min(255, t * 520), Math.min(255, Math.max(0, (t - .25) * 400)), Math.min(255, Math.max(0, (t - .72) * 900))]);
  }
  let timer = null, flicker = 0;

  function step() {
    // Glutbett: untere Reihen mit schwankender Hitze, Ränder kühler
    for (let x = 0; x < W; x++) {
      const edge = Math.min(x, W - 1 - x) / 40;
      const hump = .55 + .45 * Math.sin(x * .35 + Date.now() / 900) * Math.sin(x * .13 - Date.now() / 1500);
      const heat = Math.min(1, edge) * Math.max(0, hump) * (210 + Math.random() * 45);
      buf[(H - 1) * W + x] = heat;
      buf[(H - 2) * W + x] = heat * (0.85 + Math.random() * .15);
    }
    for (let y = 0; y < H - 2; y++) {
      for (let x = 0; x < W; x++) {
        const r0 = Math.random(), rnd = r0 < .7 ? 1 : r0 < .85 ? 0 : 2;
        const sx = Math.min(W - 1, Math.max(0, x + rnd - 1));
        const below = buf[(y + 1) * W + sx];
        const decay = (Math.random() * 2) | 0;
        buf[y * W + x] = Math.max(0, below - decay - (y < H * .5 ? 4 : 0));
      }
    }
    // zeichnen
    const d = img.data;
    for (let i = 0; i < W * H; i++) {
      const c = pal[buf[i]], o = i * 4;
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    drawFrame();
  }

  function drawFrame() {
    const w = canvas.width, h = canvas.height;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, w, h);
    // Scheite
    flicker = flicker * .9 + Math.random() * .1;
    const logs = [[.30, .93, .52, .88], [.48, .94, .72, .90], [.38, .90, .62, .93]];
    ctx.lineCap = "round";
    for (const [x1, y1, x2, y2] of logs) {
      ctx.strokeStyle = "#2a1608"; ctx.lineWidth = h * .075;
      ctx.beginPath(); ctx.moveTo(x1 * w, y1 * h); ctx.lineTo(x2 * w, y2 * h); ctx.stroke();
      ctx.strokeStyle = `rgba(255,${80 + flicker * 90 | 0},20,.45)`; ctx.lineWidth = h * .012;
      ctx.beginPath(); ctx.moveTo(x1 * w, y1 * h - h * .02); ctx.lineTo(x2 * w, y2 * h - h * .02); ctx.stroke();
    }
    // Kamin-Mauerwerk als dunkler Rahmen
    const g = ctx.createRadialGradient(w / 2, h * .95, h * .1, w / 2, h * .6, w * .7);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.85)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }

  function resize() { canvas.width = innerWidth; canvas.height = innerHeight; }

  return {
    get active() { return !canvas.hidden; },
    start() {
      if (timer) return;
      resize(); canvas.hidden = false;
      addEventListener("resize", resize);
      timer = setInterval(step, 1000 / 30);
    },
    stop() {
      if (!timer) return;
      clearInterval(timer); timer = null; canvas.hidden = true;
      removeEventListener("resize", resize);
    },
  };
})();
