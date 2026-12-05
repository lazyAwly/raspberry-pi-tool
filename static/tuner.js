// Stimmgerät per Mikrofon (YIN-Tonhöhenerkennung). Ukulele: G4 C4 E4 A4 (oder Low-G).
const Tuner = (() => {
  const panel = document.getElementById("tuner");
  const noteEl = document.getElementById("tuner-note");
  const infoEl = document.getElementById("tuner-info");
  const needle = document.getElementById("tuner-needle");
  const stringsBox = document.getElementById("tuner-strings");
  const lowG = document.getElementById("tuner-lowg");
  const SETS = { // Saiten tief -> hoch (bei der Ukulele G4 C4 E4 A4, "reentrant")
    uke: [["G", 392.0], ["C", 261.63], ["E", 329.63], ["A", 440.0]],
    bari: [["D", 146.83], ["G", 196.0], ["B", 246.94], ["E", 329.63]],
    guitar: [["E", 82.41], ["A", 110.0], ["D", 146.83], ["G", 196.0], ["B", 246.94], ["E", 329.63]],
    gdrop: [["D", 73.42], ["A", 110.0], ["D", 146.83], ["G", 196.0], ["B", 246.94], ["E", 329.63]],
    gdadgad: [["D", 73.42], ["A", 110.0], ["D", 146.83], ["G", 196.0], ["A", 220.0], ["D", 293.66]],
    geb: [["Eb", 77.78], ["Ab", 103.83], ["Db", 138.59], ["Gb", 185.0], ["Bb", 233.08], ["Eb", 311.13]],
  };
  let inst = "uke", targets = [], strings = [];
  function build() {
    targets = SETS[inst].map(([n, f]) => [n, inst === "uke" && n === "G" && lowG.checked ? 196.0 : f]);
    stringsBox.innerHTML = targets.map(([n], i) => `<span data-i="${i}">${n}</span>`).join("");
    strings = [...stringsBox.children];
    lowG.parentElement.hidden = inst !== "uke";
    document.getElementById("tuner-title").textContent = "Stimmgerät – " + ({ uke: "Ukulele", bari: "Bariton", guitar: "Gitarre", gdrop: "Gitarre Drop D", gdadgad: "Gitarre DADGAD", geb: "Gitarre ½ Ton tiefer" })[inst];
  }
  lowG.onchange = build;
  let ctx, stream, analyser, buf, raf = 0;

  function yin(data, sr) {
    const N = 2048, maxLag = Math.floor(sr / 70), minLag = Math.floor(sr / 600);
    const d = new Float32Array(maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      for (let i = 0; i < N; i++) { const x = data[i] - data[i + lag]; s += x * x; }
      d[lag] = s;
    }
    let run = 0, best = -1;
    const cm = new Float32Array(maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag++) { run += d[lag]; cm[lag] = (d[lag] * (lag - minLag + 1)) / (run || 1); }
    for (let lag = minLag + 2; lag < maxLag; lag++) {
      if (cm[lag] < 0.15) { while (lag + 1 < maxLag && cm[lag + 1] < cm[lag]) lag++; best = lag; break; }
    }
    if (best < 0) return 0;
    const a = cm[best - 1], b = cm[best], c = cm[best + 1];
    const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
    return sr / (best + shift);
  }

  function nearest(freq) {
    let best = 0, bestC = 1e9;
    targets.forEach(([, f], i) => { const c = 1200 * Math.log2(freq / f); if (Math.abs(c) < Math.abs(bestC)) { bestC = c; best = i; } });
    return { idx: best, name: targets[best][0], cents: bestC };
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    analyser.getFloatTimeDomainData(buf);
    let rms = 0;
    for (let i = 0; i < 2048; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / 2048);
    if (rms < 0.01) { noteEl.textContent = "–"; infoEl.textContent = "Zupfe eine Saite …"; needle.style.left = "50%"; strings.forEach((s) => s.className = ""); panel.classList.remove("ok"); return; }
    const f = yin(buf, ctx.sampleRate);
    if (!f || f < 70 || f > 600) return;
    const { idx, name, cents } = nearest(f);
    noteEl.textContent = name;
    const c = Math.max(-50, Math.min(50, cents));
    needle.style.left = 50 + c + "%";
    strings.forEach((s, i) => s.className = i === idx ? "on" : "");
    const ok = Math.abs(cents) < 5;
    panel.classList.toggle("ok", ok);
    infoEl.textContent = ok ? "✓ gestimmt" : cents < 0 ? `${Math.round(-cents)} Cent zu tief – höher stimmen` : `${Math.round(cents)} Cent zu hoch – tiefer stimmen`;
  }

  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      infoEl.textContent = "Kein Mikrofon-Zugriff (USB-Mikrofon angeschlossen? Seite über localhost/https öffnen).";
      return;
    }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    buf = new Float32Array(analyser.fftSize);
    src.connect(analyser);
    loop();
  }
  function stop() {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close(); ctx = stream = null;
  }
  build();
  return {
    get active() { return !panel.hidden; },
    toggle() {
      panel.hidden = !panel.hidden;
      if (panel.hidden) stop(); else { infoEl.textContent = "Zupfe eine Saite …"; start(); }
    },
    setInstrument(k) { if (SETS[k]) { inst = k; build(); } },
    close() { if (!panel.hidden) { panel.hidden = true; stop(); } },
  };
})();
