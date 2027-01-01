/* Every sound is synthesised here; nothing is loaded. */
(function () {
  let ac = null, out, nb; const S = window.Sfx = { on: true };
  const ctx = () => { if (!S.on || !(navigator.userActivation?.hasBeenActive ?? true)) return null; try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); const g = ac.createGain(); g.gain.value = .7; out.connect(g).connect(ac.destination); nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (ac.state === 'suspended') ac.resume().catch(() => { }); return ac; } catch { return null; } };
  const noise = (t, dur, type, f0, f1, vol, q = 1, att = .005) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .02); return g; };
  const tone = (t, dur, type, f0, f1, vol, att = .005) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02); };
  const def = (n, f) => S[n] = (...a) => { const c = ctx(); if (c) f(c.currentTime, ...a); };
  def('grind', (t, d, k) => { for (let i = 0, n = Math.max(2, d / .11 | 0); i < n; i++) noise(t + i * d / n, d / n * 1.5, 'bandpass', 210 + Math.random() * 120 - k * 14, 150, .34, 1.4, .03); tone(t + d * .95, .14, 'sine', 95, 48, .3); });
  def('thud', t => { tone(t, .28, 'sine', 110, 38, .6); noise(t, .16, 'lowpass', 500, 120, .4); });
  def('crash', (t, k) => { tone(t, .5, 'sine', 120, 30, .85); noise(t, .45, 'lowpass', 3800, 220, .85); noise(t, .14, 'highpass', 2400, 1400, .3); for (let i = 0; i < 9 + k * 2; i++) { const u = t + .07 + Math.random() * .85; noise(u, .05 + Math.random() * .06, 'bandpass', 700 + Math.random() * 2400, 500, .24 * (1.1 - (u - t)), 5); } });
  def('swish', t => noise(t, .2, 'bandpass', 500, 2600, .3, 2, .1));
  def('beam', t => { tone(t, .5, 'sine', 420, 1250, .16, .05); tone(t, .5, 'triangle', 630, 1880, .09, .05); });
  def('zap', t => { for (let i = 0; i < 6; i++) { tone(t + i * .07, .08, 'sawtooth', 1500 - i * 130, 130, .1); noise(t + i * .07, .07, 'highpass', 3200, 1600, .18); } });
  def('neigh', t => noise(t, .3, 'bandpass', 380, 900, .16, 3, .08));
  def('rise', t => [262, 330, 392, 523, 659].forEach((f, i) => tone(t + i * .09, .9, 'triangle', f, f, .13, .02)));
  def('check', t => { tone(t, 1.1, 'triangle', 196, 194, .24); tone(t, .9, 'sine', 466, 462, .1); });
  def('toll', t => [0, .75, 1.5].forEach(d => { tone(t + d, 1.9, 'sine', 98, 97, .38); tone(t + d, 1.3, 'triangle', 233, 231, .13); tone(t + d, .7, 'sine', 587, 583, .06); }));
})();
