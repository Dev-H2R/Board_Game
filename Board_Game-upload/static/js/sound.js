/* All audio is synthesised here with the Web Audio API: no sound files.
   - a soundtrack that speeds up and gains layers as the leader nears 100
   - stereo panning: hops come from where the token is, the spin circles you
   - an optional spoken commentator */
const Sound = (() => {
  let ctx, master, analyser, noise, timer, step = 0, nextTime = 0, heat = 0;
  const on = {fx: true, music: true, voice: true};

  function init() {
    try {
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain(); analyser = ctx.createAnalyser(); analyser.fftSize = 64;
        master.connect(analyser).connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      ctx.resume();
      return true;
    } catch (e) { return false; }
  }

  function output(pan, panTo, t, len) {
    if (!ctx.createStereoPanner) return master;
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, t);
    if (panTo !== undefined) p.pan.linearRampToValueAtTime(panTo, t + len);
    p.connect(master);
    return p;
  }
  function envelope(t, len, vol) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.012, len / 3));
    g.gain.exponentialRampToValueAtTime(.0001, t + len);
    return g;
  }
  function tone(freq, t, len, {type = "triangle", vol = .14, to, pan = 0} = {}) {
    const o = ctx.createOscillator(), g = envelope(t, len, vol);
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(g).connect(output(pan, undefined, t, len));
    o.start(t); o.stop(t + len);
  }
  function hiss(t, len, {freq = 3000, to, q = 1, vol = .2, pan = 0, panTo} = {}) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = envelope(t, len, vol);
    src.buffer = noise; src.loop = true;
    f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + len);
    src.connect(f).connect(g).connect(output(pan, panTo, t, len));
    src.start(t); src.stop(t + len);
  }
  const fx = play => (...args) => { if (on.fx && init()) play(ctx.currentTime, ...args); };

  /* ---------- soundtrack ---------- */
  const BASS = [110, 110, 130.8, 98];                       // A A C G
  const LEAD = [440, 0, 523.3, 0, 659.3, 587.3, 0, 523.3, 440, 0, 392, 0, 523.3, 0, 587.3, 0];
  function beat(t, i) {
    const len = 60 / (92 + heat * 60) / 2;
    const bass = BASS[Math.floor(i / 16) % 4];
    if (i % 4 === 0) tone(bass, t, len * 3, {vol: .11});
    if (LEAD[i % 16]) tone(LEAD[i % 16] * (heat > .7 ? 2 : 1), t, len * .9, {type: "square", vol: .022, pan: i % 8 < 4 ? -.35 : .35});
    if (heat > .35 && i % 2) hiss(t, .04, {freq: 8000, vol: .05});
    if (heat > .6 && i % 8 === 0) tone(120, t, .14, {type: "sine", vol: .25, to: 45});
    return len;
  }
  function startMusic() {
    if (!on.music || timer || !init()) return;
    nextTime = ctx.currentTime + .1;
    timer = setInterval(() => {
      if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + .05;
      while (nextTime < ctx.currentTime + .25) nextTime += beat(nextTime, step++);
    }, 80);
  }
  function stopMusic() { clearInterval(timer); timer = null; }
  document.addEventListener("visibilitychange", () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

  function say(text) {
    if (!on.voice || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.1;
      speechSynthesis.speak(u);
    } catch (e) { /* no voices on this device */ }
  }

  return {
    on, say, startMusic, stopMusic,
    unlock: init,
    analyser: () => analyser,
    setHeat: v => { heat = v; },
    dice: fx(t => { for (let i = 0; i < 9; i++) hiss(t + i * .07 + Math.random() * .02, .045, {freq: 1200 + Math.random() * 2500, q: 6, vol: .5}); }),
    hop: fx((t, square, pan) => tone(330 + square * 6, t, .09, {vol: .16, to: 500 + square * 7, pan})),
    bug: fx(t => { hiss(t, .9, {freq: 7000, to: 1500, q: 3, vol: .35}); tone(420, t + .1, .8, {type: "sawtooth", vol: .08, to: 60}); }),
    boost: fx(t => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, t + i * .09, .22, {vol: .15, pan: -.6 + i * .3}))),
    coffee: fx(t => { for (let i = 0; i < 10; i++) tone(250 + Math.random() * 500, t + i * .06, .05, {type: "sine", to: 900, vol: .14}); }),
    shield: fx(t => [880, 1318, 1760].forEach(f => tone(f, t, .5, {vol: .07}))),
    spin: fx(t => { hiss(t, .6, {freq: 300, to: 2400, vol: .3, pan: -1, panTo: 1}); hiss(t + .6, .6, {freq: 2400, to: 300, vol: .3, pan: 1, panTo: -1}); }),
    refactor: fx(t => { for (let i = 0; i < 16; i++) tone(100 + Math.random() * 1400, t + i * .055, .05, {type: "square", vol: .07, pan: Math.random() * 2 - 1}); }),
    win: fx(t => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + i * .15, .3, {type: "square", vol: .08})))
  };
})();
