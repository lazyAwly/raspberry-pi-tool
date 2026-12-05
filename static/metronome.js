// Metronom mit Web Audio und Beat-Anzeige.
const Metronome = (() => {
  const panel = document.getElementById("metro");
  const bpmEl = document.getElementById("metro-bpm");
  const dots = document.getElementById("metro-dots");
  const startBtn = document.getElementById("metro-start");
  let bpm = Number(localStorage.bpm) || 80, beats = Number(localStorage.beats) || 4;
  let ctx = null, timer = null, nextTime = 0, beat = 0, taps = [];

  function drawDots() {
    dots.innerHTML = "";
    for (let i = 0; i < beats; i++) dots.append(Object.assign(document.createElement("i"), { className: i === 0 ? "acc" : "" }));
  }
  function show() { bpmEl.textContent = bpm; localStorage.bpm = bpm; }
  function click(t, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 1400 : 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 0.7 : 0.4, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.07);
  }
  function schedule() {
    while (nextTime < ctx.currentTime + 0.15) {
      const b = beat % beats, t = nextTime;
      click(t, b === 0);
      setTimeout(() => { [...dots.children].forEach((d, i) => d.classList.toggle("on", i === b)); }, Math.max(0, (t - ctx.currentTime) * 1000));
      nextTime += 60 / bpm; beat++;
    }
  }
  function start() {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    beat = 0; nextTime = ctx.currentTime + 0.05;
    timer = setInterval(schedule, 25);
    startBtn.textContent = "■ Stopp"; startBtn.classList.add("on");
  }
  function stop() {
    clearInterval(timer); timer = null;
    [...dots.children].forEach((d) => d.classList.remove("on"));
    startBtn.textContent = "▶ Start"; startBtn.classList.remove("on");
  }
  const set = (v, silent) => { bpm = Math.max(30, Math.min(240, Math.round(v))); show(); if (!silent && api.onChange) api.onChange(bpm); };

  document.getElementById("metro-minus").onclick = () => set(bpm - 1);
  document.getElementById("metro-plus").onclick = () => set(bpm + 1);
  document.getElementById("metro-minus5").onclick = () => set(bpm - 5);
  document.getElementById("metro-plus5").onclick = () => set(bpm + 5);
  document.getElementById("metro-sig").onchange = (e) => { beats = Number(e.target.value); localStorage.beats = beats; drawDots(); beat = 0; };
  document.getElementById("metro-tap").onclick = () => {
    const now = performance.now();
    taps = taps.filter((t) => now - t < 2500); taps.push(now);
    if (taps.length >= 2) set(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
  };
  startBtn.onclick = () => (timer ? stop() : start());
  document.getElementById("metro-sig").value = beats;
  drawDots(); show();

  // Einzählen: n Klicks im aktuellen Tempo, danach done()
  let ci = null;
  function countIn(n, tick, done) {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    let i = 0;
    const step = () => {
      click(ctx.currentTime + 0.01, i === 0);
      tick(n - i);
      if (++i >= n) { ci = setTimeout(() => { ci = null; done(); }, 60000 / bpm); return; }
      ci = setTimeout(step, 60000 / bpm);
    };
    step();
  }
  const cancelCountIn = () => { clearTimeout(ci); ci = null; };

  const api = {
    countIn, cancelCountIn, onChange: null,
    setBpm: (v) => set(v, true),
    get beats() { return beats; },
    begin() { panel.hidden = false; if (!timer) start(); },
    end() { if (timer) stop(); },
    get counting() { return ci !== null; },
    get bpm() { return bpm; },
    get running() { return !!timer; },
    get open() { return !panel.hidden; },
    toggle() { panel.hidden = !panel.hidden; if (panel.hidden) stop(); },
  };
  return api;
})();
