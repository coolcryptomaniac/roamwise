/* Immersive mandir engine: render loop, physics hookup, touch/drag/gyro look-around, WebXR headsets
   and a phone-in-viewer (Cardboard-style) stereo mode. Loaded on demand from mandir/ui.js, so the
   Bhakti page stays light until someone taps "Enter the mandir". Everything is self-hosted (CSP 'self'). */
import * as THREE from '../../../vendor/kala3d/three/build/three.module.min.js';
import { build, softTex } from './scene.mjs';
import { createPost } from './post.mjs';
import { createVision, loadTextures } from './vision.mjs';

const PH = window.RWMandir.physics;
const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const lowPower = () => (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

export async function xrSupported() {
  try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (e) { return false; }
}

export async function mount(host, temple, hooks, lookInit) {
  const H = hooks || {}, low = lowPower(), D = window.RWMandir.director;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' }); } catch (e) { throw new Error('webgl'); }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.xr.enabled = true; renderer.domElement.className = 'mandir-canvas';
  renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', (H.label || 'Immersive mandir') + ' — drag to look around, tap the bell, the deity or the thali');
  renderer.domElement.setAttribute('role', 'img'); host.appendChild(renderer.domElement);

  const tex = await loadTextures(THREE, temple.style, import.meta.url, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const scene = new THREE.Scene(), built = build(THREE, temple, tex), A = built.anchors; scene.userData.renderer = renderer; scene.add(built.group);
  const vision = createVision(THREE, scene, built, temple, tex), post = low ? null : createPost(THREE, renderer, low);
  let lookOpts = Object.assign({}, lookInit || {}), spec = D.direct(Object.assign({ style: temple.style, deity: temple.deity }, lookOpts)); vision.apply(spec);
  if (tex.profile && H.onCredit) H.onCredit(tex.profile.credit, tex.profile.page);
  const glowAt = new THREE.Vector3();
  const rig = new THREE.Group(); rig.position.set(0, 0, 3.0); scene.add(rig);
  const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 60); camera.position.set(0, 1.55, 0); rig.add(camera);
  if (temple.pano) new THREE.TextureLoader().load(temple.pano, tx => {
    tx.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.MeshBasicMaterial({ map: tx, side: THREE.BackSide }));
    s.scale.x = -1; s.rotation.y = Math.PI; scene.add(s); built.walls.visible = false; scene.fog = null;
  });

  // --- physics bodies -------------------------------------------------------------------------
  const bell = new PH.Bell(), thali = new PH.Thali(), smoke = new PH.Smoke({ on: false }), stream = new PH.Stream();
  const petals = new PH.Petals({ colliders: built.colliders.filter(c => !c.moving), max: reduce() ? 120 : 240 });
  const flames = A.diyas.map((d, i) => new PH.Flame(i + 2)), thaliFlame = new PH.Flame(9);
  const petalMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.055, 0.04), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), petals.max);
  const PC = [new THREE.Color(0xff9f1c), new THREE.Color(0xd7263d), new THREE.Color(0xfff4e0)]; petalMesh.count = 0; petalMesh.frustumCulled = false; scene.add(petalMesh);
  const smokeTex = softTex(THREE, 'rgba(200,200,210,0.55)'), puffs = smoke.pool.map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); scene.add(s); return s; });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 6, 4), new THREE.MeshStandardMaterial({ color: 0xd6f2ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.85 }), stream.max);
  drops.count = 0; drops.frustumCulled = false; scene.add(drops);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

  // --- scene state driven by actions -------------------------------------------------------------
  const st = { halo: 0, boost: 0, dim: 0, tilt: 0, tiltUntil: 0, cloth: 0, aarti: false, aartiBeat: 0, circleTurns: 0, time: 0 };
  function act(name) {
    const now = st.time;
    switch (name) {
      case 'glow': st.halo = 1; break;
      case 'bead': st.halo = Math.max(st.halo, 0.45); break;
      case 'flowers': petals.shower(40, 0, 2.7, -1.9, 1.1); break;
      case 'flowers-small': petals.shower(14, 0, 2.2, -2.1, 0.6); break;
      case 'water': st.tiltUntil = now + 1.4; break;
      case 'abhishek': st.tiltUntil = now + 6; break;
      case 'cloth': st.cloth = 1; break;
      case 'thread': A.thread.visible = true; break;
      case 'tilak': A.tilak.visible = true; st.halo = 0.7; break;
      case 'incense': smoke.on = true; break;
      case 'diya': st.boost = 1; break;
      case 'prasad': A.prasad.visible = true; break;
      case 'leaf': A.leaf.visible = true; break;
      case 'circle': st.circleTurns = thali.turns + 3; thali.circle(true); break;
      case 'bell': bell.pull(4.2); break;
      case 'shankh': if (H.shankh) H.shankh(); st.halo = 1; break;
      case 'aarti': st.aarti = true; thali.circle(true); smoke.on = true; st.boost = 1; break;
      case 'dhyana': st.dim = 1; break;
      case 'stop': st.aarti = false; st.circleTurns = 0; thali.circle(false); break;
      case 'reset': ['thread', 'tilak', 'prasad', 'leaf'].forEach(k => { A[k].visible = false; }); st.cloth = 0; smoke.on = false; petals.clear(); st.boost = 0; break;
      default: return false;
    }
    return true;
  }

  // --- input: drag to look, tap bell / deity / thali, drag the thali in circles -----------------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), look = { yaw: 0, pitch: -0.08 }, el = renderer.domElement;
  let drag = null, gyro = null, stereo = false;
  function hit(clientX, clientY) {
    const r = el.getBoundingClientRect(); ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); return pick();
  }
  function pick() {
    const hits = ray.intersectObjects([A.bell.mesh, A.deity, A.thali], true); if (!hits.length) return null;
    let o = hits[0].object; while (o) { if (o === A.bell.mesh) return 'bell'; if (o === A.thali) return 'thali'; if (o === A.deity) return 'deity'; o = o.parent; }
    return null;
  }
  function tap(what, side) {
    if (what === 'bell') { bell.pull(side > 0 ? 3.6 : -3.6); return true; }
    if (what === 'deity') { petals.shower(22, 0, 2.5, -1.95, 0.8); st.halo = 0.8; if (H.onOffer) H.onOffer(); return true; }
    return false;
  }
  function thaliAngle(clientX, clientY) {
    const c = A.thaliCenter.clone().project(camera), r = el.getBoundingClientRect();
    return Math.atan2(-(((clientY - r.top) / r.height) * 2 - 1) - c.y, (((clientX - r.left) / r.width) * 2 - 1) - c.x);
  }
  el.addEventListener('pointerdown', ev => {
    H.wake && H.wake(); const what = hit(ev.clientX, ev.clientY); el.setPointerCapture(ev.pointerId);
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: 0, what, a: what === 'thali' ? thaliAngle(ev.clientX, ev.clientY) : 0, acc: thali.angle };
  });
  el.addEventListener('pointermove', ev => {
    if (!drag || drag.id !== ev.pointerId) return; const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.what === 'thali') {
      const a = thaliAngle(ev.clientX, ev.clientY); let d = a - drag.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      drag.acc += d; drag.a = a; thali.drive(drag.acc);
    } else if (!gyro) { look.yaw -= dx * 0.005; look.pitch = Math.max(-1.1, Math.min(1.1, look.pitch - dy * 0.004)); }
    drag.x = ev.clientX; drag.y = ev.clientY;
  });
  el.addEventListener('pointerup', ev => {
    if (!drag || drag.id !== ev.pointerId) return; if (drag.moved < 12) tap(drag.what, ev.clientX - el.getBoundingClientRect().left - el.clientWidth * 0.6); drag = null;
  });
  el.addEventListener('pointercancel', () => { drag = null; });

  // Gyroscope look-around (also used by the stereo viewer). Standard device-orientation → quaternion.
  const zee = new THREE.Vector3(0, 0, 1), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), q0 = new THREE.Quaternion();
  function onOrient(e) { if (e.alpha == null) return; gyro.last = e; if (gyro.base == null) gyro.base = e.alpha; }
  async function setGyro(on) {
    if (!on) { if (gyro) window.removeEventListener('deviceorientation', onOrient); gyro = null; return false; }
    const D = window.DeviceOrientationEvent; if (!D) return false;
    if (typeof D.requestPermission === 'function') { try { if (await D.requestPermission() !== 'granted') return false; } catch (e) { return false; } }
    gyro = { last: null, base: null }; window.addEventListener('deviceorientation', onOrient); return true;
  }
  function applyGyro() {
    const e = gyro.last; if (!e) return; const deg = Math.PI / 180, orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * deg;
    e3.set(e.beta * deg, (e.alpha - gyro.base) * deg, -e.gamma * deg, 'YXZ'); camera.quaternion.setFromEuler(e3); camera.quaternion.multiply(q1);
    camera.quaternion.multiply(q0.setFromAxisAngle(zee, -orient));
  }

  // --- WebXR headsets (Quest, Pico, Android XR, Vision Pro browsers) ----------------------------
  let xrSession = null;
  const controllers = [0, 1].map(i => {
    const c = renderer.xr.getController(i); rig.add(c);
    c.addEventListener('selectstart', () => {
      m4.identity().extractRotation(c.matrixWorld); ray.ray.origin.setFromMatrixPosition(c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(m4);
      const what = pick(); if (what === 'thali') { c.userData.thali = true; c.userData.a = null; } else if (!tap(what, i ? 1 : -1)) act(st.aarti ? 'stop' : 'aarti');
    });
    c.addEventListener('selectend', () => { c.userData.thali = false; });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1.5)]), new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5 }));
    c.add(line); return c;
  });
  async function enterVR() {
    if (!navigator.xr) return false;
    const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(s); xrSession = s; camera.position.set(0, 0, 0);
    s.addEventListener('end', () => { xrSession = null; camera.position.set(0, 1.55, 0); H.onXR && H.onXR(false); }); H.onXR && H.onXR(true); return true;
  }
  async function setStereo(on) {
    stereo = !!on; if (stereo) { await setGyro(true); try { await host.requestFullscreen(); await screen.orientation.lock('landscape'); } catch (e) { /* optional */ } }
    else if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch (e) { /* ignore */ } }
    resize(); return stereo;
  }
  const stereoCam = new THREE.StereoCamera(); stereoCam.eyeSep = 0.064;

  // --- frame loop --------------------------------------------------------------------------------
  const clock = new THREE.Clock(), fwd = new THREE.Vector3(), up = new THREE.Vector3(), camPos = new THREE.Vector3(), flagBase = built.group.userData.flag;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1); st.time += dt;
    if (!xrSession) { if (gyro) applyGyro(); else camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ'); }
    bell.step(dt).forEach(s => { if (H.onStrike) H.onStrike(s, A.bell.pivot.getWorldPosition(v3)); });
    A.bell.pivot.rotation.z = bell.a; A.bell.clapper.rotation.z = bell.ca - bell.a;
    controllers.forEach(c => { if (!c.userData.thali) return; c.getWorldPosition(v3); const a = Math.atan2(v3.y - A.thaliCenter.y, v3.x - A.thaliCenter.x);
      if (c.userData.a != null) { let d = a - c.userData.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; thali.drive(thali.target + d); } c.userData.a = a; });
    const th = thali.step(dt); A.thali.position.set(th.x, th.y, 0); if (th.completed && H.onTurn) H.onTurn(thali.turns);
    if (st.circleTurns && thali.turns >= st.circleTurns && !st.aarti) { st.circleTurns = 0; thali.circle(false); }
    if (st.aarti) { st.aartiBeat += dt; if (st.aartiBeat > 0.75) { st.aartiBeat = 0; H.onBeat && H.onBeat(); } }
    A.diyas.forEach((d, i) => { const f = flames[i].step(dt, 0); d.userData.flame.scale.set(0.07, 0.15 * f.height, 1); d.userData.flame.material.rotation = f.lean;
      A.lights[i].intensity = (1.2 + st.boost * 1.2) * f.light * (1 - st.dim * 0.6) * spec.diyaBoost; });
    vision.step(dt);
    const tf = thaliFlame.step(dt, -th.lag); A.thaliFlame.userData.flame.scale.set(0.07, 0.15 * tf.height, 1); A.thaliFlame.userData.flame.material.rotation = tf.lean;
    A.thaliLight.intensity = (0.6 + st.boost * 1.4) * tf.light;
    st.boost = Math.max(0, st.boost - dt * 0.02); st.dim = Math.max(0, st.dim - dt * 0.06); st.halo = Math.max(0, st.halo - dt * 0.5);
    A.halo.material.emissiveIntensity = 0.5 + st.halo * 1.8; if (!reduce()) A.halo.rotation.z += dt * 0.15; A.key.intensity = 18 * (1 - st.dim * 0.55);
    st.cloth > A.cloth.material.opacity && (A.cloth.material.opacity = Math.min(st.cloth, A.cloth.material.opacity + dt * 0.6));
    // water: tilt kalash, pour while tilted
    st.tilt += ((st.time < st.tiltUntil ? 1 : 0) - st.tilt) * Math.min(1, dt * 3); A.kalash.rotation.z = -st.tilt * 0.9; stream.flow = st.tilt > 0.6 ? 1 : 0;
    const ds = stream.step(dt, A.spout.x, A.spout.y, A.spout.z, 0.62); drops.count = ds.length;
    ds.forEach((d, i) => { m4.makeTranslation(d.x, d.y, d.z); drops.setMatrixAt(i, m4); }); drops.instanceMatrix.needsUpdate = true;
    const ps = petals.step(dt); petalMesh.count = ps.length;
    ps.forEach((p, i) => { q.setFromEuler(e3.set(p.rx, p.ry, 0)); m4.compose(v3.set(p.x, p.y, p.z), q, one); petalMesh.setMatrixAt(i, m4); petalMesh.setColorAt(i, PC[p.kind]); });
    petalMesh.instanceMatrix.needsUpdate = true; if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
    smoke.step(dt, A.incense.x, A.incense.y, A.incense.z).forEach((p, i) => { const s = puffs[i]; s.visible = p.life > 0; if (!s.visible) return;
      s.position.set(p.x, p.y, p.z); s.scale.setScalar(p.s * 2); s.material.opacity = p.alpha || 0; });
    if (flagBase && !reduce()) { const pos = flagBase.geometry.attributes.position, b = flagBase.userData.base;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, b[i * 3 + 2] + Math.sin(st.time * 3 + b[i * 3] * 6) * 0.05 * (b[i * 3] + 0.45)); pos.needsUpdate = true; }
    camera.getWorldPosition(camPos); camera.getWorldDirection(fwd); up.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(q));
    H.listen && H.listen(camPos, fwd, up);
    if (stereo && !xrSession) {
      const size = renderer.getSize(new THREE.Vector2()); camera.updateMatrixWorld(); stereoCam.update(camera); renderer.setScissorTest(true);
      renderer.setScissor(0, 0, size.x / 2, size.y); renderer.setViewport(0, 0, size.x / 2, size.y); renderer.render(scene, stereoCam.cameraL);
      renderer.setScissor(size.x / 2, 0, size.x / 2, size.y); renderer.setViewport(size.x / 2, 0, size.x / 2, size.y); renderer.render(scene, stereoCam.cameraR);
      renderer.setScissorTest(false);
    } else if (post && !xrSession) { A.deity.getWorldPosition(glowAt); glowAt.y += 0.9; post.render(scene, camera, spec, glowAt, st.time); }
    else renderer.render(scene, camera);
  }
  function resize() {
    const w = host.clientWidth || 360, h = host.clientHeight || 420; renderer.setSize(w, h, false); if (post) post.setSize(w, h);
    camera.aspect = stereo ? w / 2 / h : w / h; camera.updateProjectionMatrix();
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; ro ? ro.observe(host) : window.addEventListener('resize', resize); resize();
  let running = false;
  function run(on) { if (on === running) return; running = on; renderer.setAnimationLoop(on ? frame : null); if (on) clock.getDelta(); }
  function vis() { if (!xrSession) run(!document.hidden); }
  document.addEventListener('visibilitychange', vis); run(true);

  return {
    act, enterVR, setStereo, get look() { return spec; },
    setLook(o) { lookOpts = Object.assign({}, o || {}); spec = D.direct(Object.assign({ style: temple.style, deity: temple.deity }, lookOpts)); vision.apply(spec); return spec; }, setGyro: async on => !!(await setGyro(on)), get stereo() { return stereo; }, get gyro() { return !!gyro; }, get turns() { return thali.turns; },
    dispose() {
      run(false); vision.dispose(); if (post) post.dispose(); document.removeEventListener('visibilitychange', vis); setGyro(false); if (ro) ro.disconnect(); if (xrSession) xrSession.end().catch(() => {});
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { if (x.map) x.map.dispose(); x.dispose(); }); });
      renderer.dispose(); renderer.domElement.remove();
    }
  };
}
