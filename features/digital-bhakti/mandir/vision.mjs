/* Mandir Vision: the look layer on top of the procedural architecture.
   - loads the style's learned textures (tileable albedo + normal) and painterly backdrop plate,
   - draws a shader sky (zenith/horizon gradient, sun glow, stars) and image-based lighting from it,
   - places the plate on a curved backdrop, adds utsav decor and snowfall,
   - applies a director spec (mandir/director.js) to every light, the fog, the plate and the post grade. */
import { PROFILES } from './profiles.mjs';

const SKY_FRAG = `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float stars; varying vec3 vDir;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main(){ vec3 d = normalize(vDir); float y = max(d.y, 0.0);
  vec3 c = mix(horizon, top, pow(y, 0.55)); float s = max(dot(d, normalize(sunDir)), 0.0);
  c += sunColor * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.35);
  vec3 g = floor(d * 420.0); float st = step(0.9975, h(g)) * stars * smoothstep(0.05, 0.4, y);
  gl_FragColor = vec4(c + st, 1.0); }`;
const SKY_VERT = 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';

export function profileFor(style) { return PROFILES[style] || null; }

/* Resolves {wall, wallN, floor, plate} textures (missing ones are null; never throws). */
export function loadTextures(THREE, style, base, maxAniso) {
  const p = PROFILES[style]; if (!p) return Promise.resolve({});
  const L = new THREE.TextureLoader();
  const one = (rel, color, repeat) => rel ? new Promise(res => L.load(new URL(rel, base).href, t => {
    if (color) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; if (repeat) t.repeat.set(repeat, repeat); res(t);
  }, undefined, () => res(null))) : Promise.resolve(null);
  return Promise.all([one(p.albedo, true, 2), one(p.normal, false, 2), one(p.floor, true, 18), one(p.plate, true, 0)])
    .then(([wall, wallN, floor, plate]) => ({ wall, wallN, floor, plate, profile: p }));
}

export function createVision(THREE, scene, built, temple, tex) {
  const A = built.anchors, group = new THREE.Group(); scene.add(group);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, -1) }, sunColor: { value: new THREE.Color() }, stars: { value: 0 } } }));
  sky.renderOrder = -10; sky.frustumCulled = false; group.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 }); sun.shadow.bias = -0.0006; sun.target.position.set(0, 0, -1.5);
  group.add(sun, sun.target);
  let plate = null;
  if (tex.plate && tex.profile && tex.profile.plateArc) {
    const arc = tex.profile.plateArc * Math.PI / 180, r = 14, img = tex.plate.image, tiles = Math.max(1, Math.round(arc / 2.1));
    const h = Math.min(18, (r * arc / tiles) / (img.width / img.height));
    tex.plate.wrapS = THREE.MirroredRepeatWrapping; tex.plate.repeat.set(tiles, 1);
    plate = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 72, 1, true, Math.PI - arc / 2, arc), new THREE.MeshBasicMaterial({ map: tex.plate, side: THREE.BackSide, fog: true }));
    plate.position.y = h / 2 - 0.4; plate.scale.x = -1; group.add(plate);
  }
  const pmrem = new THREE.PMREMGenerator(scene.userData.renderer); let envRT = null;
  const envScene = new THREE.Scene(), envSky = sky.clone(); envSky.material = sky.material.clone(); envScene.add(envSky);
  let decor = null, snow = null;

  function buildDecor(spec) {
    if (decor) { decor.traverse(o => { if (o.geometry) o.geometry.dispose(); }); group.remove(decor); }
    decor = new THREE.Group(); group.add(decor); const d = spec.decor;
    const marigold = new THREE.MeshStandardMaterial({ color: 0xff9a1a, roughness: 0.85 }), leaf = new THREE.MeshStandardMaterial({ color: 0x2f7a32, roughness: 0.8 });
    if (d.toran) { // marigold toran hanging as a true catenary y = a·cosh(x/a)
      const span = 2.4, a = 1.6, sag = a * Math.cosh(span / 2 / a), n = 34, geo = new THREE.SphereGeometry(0.045, 8, 6);
      const m = new THREE.InstancedMesh(geo, marigold, n), mx = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { const x = -span / 2 + span * i / (n - 1); mx.makeTranslation(x, 2.75 - (sag - a * Math.cosh(x / a)), -1.0); m.setMatrixAt(i, mx); }
      decor.add(m);
      for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 4), leaf); const x = -1.0 + i * 0.25; l.position.set(x, 2.66 - (sag - a * Math.cosh(x / a)), -1.0); l.rotation.x = Math.PI; decor.add(l); }
    }
    if (d.diyaRow) {
      const brass = new THREE.MeshStandardMaterial({ color: 0xc98a3a, roughness: 0.6 }), bowl = new THREE.CylinderGeometry(0.05, 0.035, 0.03, 10);
      const flameMat = A.diyas[0].userData.flame.material;
      for (let i = 0; i < d.diyaRow; i++) {
        const ang = (i / (d.diyaRow - 1) - 0.5) * 2.6, x = Math.sin(ang) * 1.9, z = -2.2 + Math.cos(ang) * 1.9;
        const g = new THREE.Group(); g.position.set(x, 0.015, Math.min(z, 0.6)); g.add(new THREE.Mesh(bowl, brass));
        const f = new THREE.Sprite(flameMat); f.scale.set(0.06, 0.13, 1); f.position.y = 0.08; g.add(f); decor.add(g);
      }
    }
    if (d.rangoli) {
      const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), cols = ['#e63946', '#ffb703', '#2a9d8f', '#f4f1de', '#8338ec', '#fb8500'];
      for (let ring = 7; ring > 0; ring--) for (let k = 0; k < ring * 6; k++) {
        const a = k / (ring * 6) * Math.PI * 2, r = ring * 32; x.fillStyle = cols[(ring + k) % cols.length];
        x.beginPath(); x.ellipse(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 18, 9, a, 0, 7); x.fill();
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.7, 48), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.95 }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0.006, 1.2); m.receiveShadow = true; decor.add(m);
    }
    if (d.bilva) for (let i = 0; i < 5; i++) {
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.05, 6), leaf); l.rotation.set(-Math.PI / 2, 0, i); l.scale.set(1, 1.6, 1);
      l.position.set(-0.25 + i * 0.12, 0.66, -1.95 + (i % 2) * 0.05); decor.add(l);
    }
  }
  function buildSnow(on) {
    if (snow) { group.remove(snow); snow.geometry.dispose(); snow = null; } if (!on) return;
    const n = 900, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 26; pos[i * 3 + 1] = Math.random() * 10; pos[i * 3 + 2] = -14 + Math.random() * 18; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.045, transparent: true, opacity: 0.85, depthWrite: false })); group.add(snow);
  }

  let spec = null;
  return {
    get spec() { return spec; },
    apply(s) {
      spec = s; const u = sky.material.uniforms, el = s.sun.elevation * Math.PI / 180;
      u.top.value.setHex(s.sky[0]); u.horizon.value.setHex(s.sky[1]); u.sunColor.value.setHex(s.sun.color); u.stars.value = s.stars;
      u.sunDir.value.set(-0.45, Math.sin(el), -Math.cos(el)).normalize();
      sun.color.setHex(s.sun.color); sun.intensity = s.sun.intensity; sun.position.copy(u.sunDir.value).multiplyScalar(20);
      A.hemi.color.setHex(s.ambient.sky); A.hemi.groundColor.setHex(s.ambient.ground); A.hemi.intensity = s.ambient.intensity;
      scene.fog = new THREE.Fog(s.fog.color, s.fog.near, s.fog.far);
      if (plate) plate.material.color.setHex(s.plateTint);
      envSky.material.uniforms.top.value.copy(u.top.value); envSky.material.uniforms.horizon.value.copy(u.horizon.value);
      envSky.material.uniforms.sunDir.value.copy(u.sunDir.value); envSky.material.uniforms.sunColor.value.copy(u.sunColor.value);
      if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene, 0.02); scene.environment = envRT.texture;
      buildDecor(s); buildSnow(s.snow);
    },
    step(dt) {
      if (!snow) return; const p = snow.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * 0.7; if (y < 0) y += 10; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(y * 2 + i) * dt * 0.08); }
      p.needsUpdate = true;
    },
    dispose() { if (envRT) envRT.dispose(); pmrem.dispose(); buildSnow(false); }
  };
}
