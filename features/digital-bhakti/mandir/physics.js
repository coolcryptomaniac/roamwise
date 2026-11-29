/* Immersive mandir physics. Pure maths: no DOM, no network, no randomness unless injected.
   Fixed-step integration (120 Hz sub-steps) so motion is identical on 30, 60, 90 or 120 Hz screens
   and inside a VR headset. Units are metres, seconds and radians. Used by mandir/engine.mjs. */
(function (root) {
  'use strict';
  var STEP = 1 / 120, G = 9.81;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function fixed(world, dt, fn) {
    world.acc = Math.min((world.acc || 0) + clamp(dt, 0, 0.1), 0.25);
    while (world.acc >= STEP) { fn(STEP); world.acc -= STEP; }
  }

  /* Smooth 1-D value noise; drives diya flicker and incense drift without per-frame jitter. */
  function noise(seed) {
    var h = function (i) { var x = Math.sin((i + seed * 101.3) * 127.1) * 43758.5453; return x - Math.floor(x); };
    return function (t) { var i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; };
  }

  /* Temple ghanta: damped physical pendulum (bell body) carrying a second pendulum (clapper).
     A strike is reported when the clapper meets the rim with enough relative speed. */
  function Bell(opts) {
    var o = opts || {};
    this.len = o.length || 0.28; this.clen = o.clapper || 0.12; this.damp = o.damping || 0.35; this.cdamp = o.clapperDamping || 0.3;
    this.rim = o.rim || 0.32; this.a = 0; this.v = 0; this.ca = 0; this.cv = 0; this.acc = 0; this.strikes = [];
  }
  Bell.prototype.pull = function (impulse) { this.v += clamp(Number(impulse) || 0, -8, 8); };
  Bell.prototype.step = function (dt) {
    var self = this;
    fixed(this, dt, function (h) {
      var wb = Math.sqrt(G / self.len), wc = Math.sqrt(G / self.clen);
      self.v += (-wb * wb * Math.sin(self.a) - self.damp * self.v) * h; self.a += self.v * h;
      self.cv += (-wc * wc * Math.sin(self.ca) - self.cdamp * self.cv) * h; self.ca += self.cv * h;
      var rel = self.ca - self.a;
      if (Math.abs(rel) > self.rim) {
        var speed = Math.abs(self.cv - self.v);
        self.ca = self.a + Math.sign(rel) * self.rim;
        var cv = self.cv; self.cv = self.v - (cv - self.v) * 0.35; // inelastic bounce off the rim
        if (speed > 0.6) self.strikes.push(clamp(speed / 6, 0.08, 1));
      }
    });
    var out = this.strikes; this.strikes = []; return out;
  };

  /* Marigold, rose and jasmine petals: Verlet particles with quadratic air drag, a gentle wind field,
     flutter torque and floor/plinth collision. Settled petals stay where they land (a pile forms). */
  function Petals(opts) {
    var o = opts || {};
    this.max = o.max || 240; this.floor = o.floor || 0; this.rnd = o.random || Math.random; this.list = []; this.acc = 0; this.t = 0;
    this.wind = noise(o.seed || 7); this.colliders = o.colliders || [];
  }
  Petals.prototype.shower = function (n, x, y, z, spread) {
    var r = this.rnd, s = spread || 0.5, i;
    for (i = 0; i < n; i += 1) {
      if (this.list.length >= this.max) { var oldest = this.list.findIndex(function (p) { return p.rest; }); this.list.splice(oldest < 0 ? 0 : oldest, 1); }
      var px = x + (r() - 0.5) * s, py = y + r() * 0.2, pz = z + (r() - 0.5) * s;
      this.list.push({ x: px, y: py, z: pz, ox: px - (r() - 0.5) * 0.01, oy: py + 0.004, oz: pz - (r() - 0.5) * 0.01,
        rx: r() * 6.28, ry: r() * 6.28, spin: (r() - 0.5) * 9, kind: Math.floor(r() * 3), rest: false, age: 0 });
    }
  };
  Petals.prototype.step = function (dt) {
    var self = this;
    fixed(this, dt, function (h) {
      self.t += h; var wx = (self.wind(self.t * 0.4) - 0.5) * 0.6, wz = (self.wind(self.t * 0.33 + 9) - 0.5) * 0.4;
      self.list.forEach(function (p) {
        p.age += h; if (p.rest) return;
        var vx = p.x - p.ox, vy = p.y - p.oy, vz = p.z - p.oz, sp = Math.sqrt(vx * vx + vy * vy + vz * vz) / h;
        var drag = 1 - clamp(2.2 * sp * h, 0, 0.2); // light petals reach ~0.6 m/s terminal speed
        var flutter = Math.sin(p.age * 7 + p.rx) * 0.35;
        p.ox = p.x; p.oy = p.y; p.oz = p.z;
        p.x += vx * drag + (wx + flutter) * h * h * 4; p.y += vy * drag - G * h * h * 0.9; p.z += vz * drag + wz * h * h * 4;
        p.rx += p.spin * h; p.ry += p.spin * 0.6 * h;
        var ground = self.floor;
        self.colliders.forEach(function (c) { // flat circular plinths and the thali
          var dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz < c.r * c.r && p.oy >= c.y - 0.01) ground = Math.max(ground, c.y);
        });
        if (p.y <= ground + 0.003) { p.y = ground + 0.003; p.rest = true; p.rx = 1.5708 + (p.rx % 0.4); }
      });
    });
    return this.list;
  };
  Petals.prototype.clear = function () { this.list = []; };

  /* Aarti thali: the hand circles clockwise (pradakshina direction). A critically damped spring
     follows the user's drag/gyro target, so the flame lags and trails naturally. */
  function Thali(opts) {
    var o = opts || {};
    this.radius = o.radius || 0.32; this.w = o.stiffness || 9; this.angle = 0; this.vel = 0; this.target = 0; this.auto = false;
    this.speed = o.speed || 1.6; this.acc = 0; this.turns = 0; this.lastTurn = 0;
  }
  Thali.prototype.drive = function (angle) { this.auto = false; this.target = angle; };
  Thali.prototype.circle = function (on) { this.auto = !!on; if (on) this.target = this.angle; };
  Thali.prototype.step = function (dt) {
    var self = this;
    fixed(this, dt, function (h) {
      if (self.auto) self.target -= self.speed * h; // negative = clockwise seen from the devotee
      self.vel += (self.w * self.w * (self.target - self.angle) - 2 * self.w * self.vel) * h; self.angle += self.vel * h;
    });
    var turns = Math.floor(-this.angle / (Math.PI * 2)), completed = turns > this.lastTurn; this.lastTurn = Math.max(this.lastTurn, turns);
    this.turns = Math.max(0, turns);
    return { x: Math.cos(this.angle) * this.radius, y: Math.sin(this.angle) * this.radius * 0.9, lag: clamp(Math.abs(this.vel) * 0.08, 0, 0.6), completed: completed };
  };

  /* Diya flame: height and lean from smooth noise plus the thali's motion. Intensity feeds a point light. */
  function Flame(seed) { this.n = noise(seed || 3); this.t = 0; }
  Flame.prototype.step = function (dt, lean) {
    this.t += dt; var f = this.n(this.t * 6), g = this.n(this.t * 2.3 + 40);
    return { height: 0.75 + f * 0.45, lean: clamp((g - 0.5) * 0.3 + (lean || 0), -0.7, 0.7), light: 0.8 + f * 0.4 };
  };

  /* Dhoop/agarbatti smoke: buoyant particles that rise, widen and curl, recycled from a fixed pool. */
  function Smoke(opts) {
    var o = opts || {};
    this.n = o.count || 48; this.rnd = o.random || Math.random; this.curl = noise(o.seed || 11); this.t = 0; this.pool = []; this.on = o.on !== false;
    for (var i = 0; i < this.n; i += 1) this.pool.push({ life: 0, max: 1, x: 0, y: -99, z: 0, s: 0 });
  }
  Smoke.prototype.step = function (dt, ox, oy, oz) {
    var self = this; this.t += dt;
    this.pool.forEach(function (p, i) {
      if (p.life <= 0) {
        if (!self.on || self.rnd() > dt * 14) return;
        p.max = 3 + self.rnd() * 2; p.life = p.max; p.x = ox; p.y = oy; p.z = oz; p.s = 0.02;
      }
      p.life -= dt; var age = 1 - p.life / p.max;
      p.y += (0.16 - age * 0.06) * dt; p.s = 0.02 + age * 0.16;
      p.x += (self.curl(self.t * 0.7 + i) - 0.5) * 0.12 * dt * (1 + age * 3); p.z += (self.curl(self.t * 0.5 + i + 50) - 0.5) * 0.1 * dt;
      p.alpha = Math.sin(Math.min(1, age) * Math.PI) * 0.22;
    });
    return this.pool;
  };

  /* Water stream for abhishek: ballistic droplets from the kalash lip. */
  function Stream(opts) { var o = opts || {}; this.rnd = o.random || Math.random; this.drops = []; this.flow = 0; this.max = o.max || 80; }
  Stream.prototype.step = function (dt, x, y, z, floorY) {
    var self = this;
    if (this.flow > 0 && this.drops.length < this.max) for (var k = 0; k < 3; k += 1) this.drops.push({ x: x, y: y, z: z, vx: 0.25 + self.rnd() * 0.05, vy: 0, vz: (self.rnd() - 0.5) * 0.02 });
    this.drops.forEach(function (d) { d.vy -= G * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; });
    this.drops = this.drops.filter(function (d) { return d.y > floorY; });
    return this.drops;
  };

  var api = { STEP: STEP, noise: noise, Bell: Bell, Petals: Petals, Thali: Thali, Flame: Flame, Smoke: Smoke, Stream: Stream, clamp: clamp };
  root.RWMandir = root.RWMandir || {}; root.RWMandir.physics = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
