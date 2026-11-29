/* Immersive mandir sound. Every sound is synthesised on the device with Web Audio: no recordings,
   no downloads, no network. Sources are placed in 3-D (HRTF) so the ghanta is heard above and to the
   side, the shankh in front, and the drone fills the sanctum. Starts only after a user tap. */
(function (root) {
  'use strict';
  // Measured-style inharmonic partial ratios for a cast bronze temple bell (hum, prime, tierce, quint, nominal...).
  var BELL = [[0.5, 0.55, 7], [1, 1, 5], [1.183, 0.5, 4], [1.506, 0.35, 3.2], [2, 0.45, 2.6], [2.514, 0.22, 1.8], [3.011, 0.15, 1.3], [4.166, 0.08, 0.9]];
  function Engine() { this.ctx = null; this.master = null; this.verb = null; this.drone = null; this.muted = false; this.sources = {}; }
  Engine.prototype.supported = function () { return !!(root.AudioContext || root.webkitAudioContext); };
  Engine.prototype.start = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx; }
    var A = root.AudioContext || root.webkitAudioContext; if (!A) return null;
    var c = this.ctx = new A(); this.master = c.createGain(); this.master.gain.value = 0.9;
    var comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(3.2, 2.4); // stone sanctum: long, dark tail
    var wet = c.createGain(); wet.gain.value = 0.32; this.verb.connect(wet); wet.connect(this.master);
    return c;
  };
  Engine.prototype.impulse = function (seconds, decay) {
    var c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate);
    for (var ch = 0; ch < 2; ch += 1) { var d = b.getChannelData(ch), lp = 0;
      for (var i = 0; i < n; i += 1) { lp += ((Math.random() * 2 - 1) - lp) * 0.35; d[i] = lp * Math.pow(1 - i / n, decay); } }
    return b;
  };
  /* A positioned bus: dry through an HRTF panner, plus a reverb send. */
  Engine.prototype.bus = function (name, x, y, z) {
    if (this.sources[name]) return this.sources[name];
    var c = this.ctx, p = c.createPanner(), g = c.createGain(), send = c.createGain();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.rolloffFactor = 0.9;
    this.place(p, x, y, z); g.connect(p); p.connect(this.master); g.connect(send); send.gain.value = 0.8; send.connect(this.verb);
    this.sources[name] = { gain: g, panner: p }; return this.sources[name];
  };
  Engine.prototype.place = function (p, x, y, z) {
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
  };
  /* Keeps the listener at the camera so turning your head in VR turns the soundstage. */
  Engine.prototype.listen = function (pos, fwd, up) {
    if (!this.ctx) return; var l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z; l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
    } else if (l.setPosition) { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  };
  Engine.prototype.bell = function (strength, at) {
    if (!this.ctx || this.muted) return; var c = this.ctx, t = c.currentTime, s = Math.max(0.05, Math.min(1, strength || 0.7));
    var bus = this.bus('bell', at ? at.x : 0.6, at ? at.y : 2.3, at ? at.z : -1.2), base = 392 * (0.98 + Math.random() * 0.04);
    BELL.forEach(function (p) {
      var o = c.createOscillator(), g = c.createGain(); o.frequency.value = base * p[0]; o.detune.value = (Math.random() - 0.5) * 6;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p[1] * 0.16 * s, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p[2] * (0.5 + s * 0.6)); o.connect(g); g.connect(bus.gain); o.start(t); o.stop(t + p[2] + 0.1);
    });
    this.click(bus, t, s);
  };
  Engine.prototype.click = function (bus, t, s) { // clapper impact transient
    var c = this.ctx, b = c.createBuffer(1, 400, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < 400; i += 1) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / 400, 3);
    var n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = b; f.type = 'highpass'; f.frequency.value = 2500; g.gain.value = 0.25 * s;
    n.connect(f); f.connect(g); g.connect(bus.gain); n.start(t);
  };
  /* Shankh: a breathy harmonic tone with a rising-then-settling pitch and formant filter. */
  Engine.prototype.shankh = function (seconds) {
    if (!this.ctx || this.muted) return; var c = this.ctx, t = c.currentTime, d = Math.max(1.5, Math.min(6, seconds || 3.5));
    var bus = this.bus('shankh', 0, 1.5, -2.4), o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.setValueAtTime(196, t); o.frequency.linearRampToValueAtTime(233, t + 0.4); o.frequency.linearRampToValueAtTime(220, t + d);
    o2.frequency.value = 440; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2.2;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.5); g.gain.setValueAtTime(0.18, t + d - 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    var vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 5.2; vg.gain.value = 3; vib.connect(vg); vg.connect(o.frequency);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(bus.gain); [o, o2, vib].forEach(function (x) { x.start(t); x.stop(t + d + 0.1); });
  };
  /* Manjira / jhanj: two small cymbals, bright metallic partials, very short. */
  Engine.prototype.manjira = function () {
    if (!this.ctx || this.muted) return; var c = this.ctx, t = c.currentTime, bus = this.bus('manjira', -0.8, 1.2, -0.6);
    [2093, 2793, 3520, 4699, 6272].forEach(function (fq, i) {
      var o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = fq * (1 + (Math.random() - 0.5) * 0.01);
      g.gain.setValueAtTime(0.03 / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); o.connect(g); g.connect(bus.gain); o.start(t); o.stop(t + 1);
    });
  };
  /* Tanpura-style drone on Sa–Pa–Sa'–Sa with slow plucks and jawari-like brightness. tonic in Hz. */
  Engine.prototype.droneOn = function (tonic) {
    if (!this.ctx || this.drone) return; var c = this.ctx, self = this, sa = tonic || 130.81, bus = this.bus('drone', 0, 1.4, -1.8);
    var notes = [sa * 1.5 / 2, sa, sa, sa / 2], i = 0, out = c.createGain(); out.gain.value = 0.0001; out.connect(bus.gain);
    out.gain.exponentialRampToValueAtTime(0.5, c.currentTime + 3);
    function pluck() {
      var t = c.currentTime, f = notes[i % 4]; i += 1;
      [1, 2, 3, 4, 5, 6].forEach(function (h) {
        var o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * h; o.detune.value = (Math.random() - 0.5) * 4;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 / Math.pow(h, 0.7), t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 4.6);
      });
    }
    pluck(); self.drone = { timer: root.setInterval(pluck, 1150), out: out };
  };
  Engine.prototype.droneOff = function () {
    if (!this.drone) return; var d = this.drone, c = this.ctx; root.clearInterval(d.timer); this.drone = null;
    d.out.gain.cancelScheduledValues(c.currentTime); d.out.gain.setValueAtTime(Math.max(0.0001, d.out.gain.value), c.currentTime);
    d.out.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1.5);
  };
  Engine.prototype.mute = function (m) { this.muted = !!m; if (this.master) this.master.gain.value = m ? 0 : 0.9; };
  Engine.prototype.stop = function () {
    this.droneOff(); if (this.ctx) { try { this.ctx.close(); } catch (e) { /* already closed */ } }
    this.ctx = null; this.sources = {}; this.master = null; this.verb = null;
  };
  root.RWMandir = root.RWMandir || {}; root.RWMandir.Audio = Engine; root.RWMandir.BELL_PARTIALS = BELL;
})(typeof window !== 'undefined' ? window : globalThis);
