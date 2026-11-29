/* Procedural mandir builder (three.js r180, self-hosted). Geometry is generated from the temple's
   style + palette; nothing is downloaded except an optional self-hosted 360° pano. Coordinates: metres,
   devotee stands at z = +3, sanctum plinth at z = -2.2, floor at y = 0. */
export function build(THREE, t, tex) {
  tex = tex || {};
  const P = t.palette, g = new THREE.Group(), walls = new THREE.Group(), anchors = {}, colliders = [];
  const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.82, metalness: 0 }, o || {}));
  const brass = M(0xc9a043, { roughness: 0.32, metalness: 0.9 }), gold = M(0xf0c35a, { roughness: 0.25, metalness: 1, emissive: 0x2a1800 });
  const mesh = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); (parent || g).add(m); return m; };
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 28);
  g.add(walls);

  // Floor: tiled canvas texture so marble, stone and wood read correctly at any distance.
  const floorTex = tex.floor || tiles(THREE, P.floor, t.style), floor = mesh(new THREE.PlaneGeometry(30, 30), M(0xffffff, { map: floorTex, roughness: 0.7 }));
  floor.userData.noCast = true;
  floor.rotation.x = -Math.PI / 2;
  const sky = new THREE.Color(P.sky); g.userData.sky = sky;

  // Sanctum plinth (garbha-griha seat) — also a petal collider.
  const plinth = mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.42, 40), M(P.trim, { roughness: 0.6 }), 0, 0.21, -2.2);
  mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 40), M(P.wall), 0, 0.46, -2.2);
  colliders.push({ x: 0, z: -2.2, r: 0.85, y: 0.5 });

  // Deity — aniconic or symbolic forms only (sindoor shila, lingam, pindis, glyph plaques).
  const deity = new THREE.Group(); deity.position.set(0, 0.5, -2.2); g.add(deity); anchors.deity = deity;
  const halo = mesh(new THREE.RingGeometry(0.55, 0.62, 64), M(P.glow, { emissive: P.glow, emissiveIntensity: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), 0, 1.0, -0.35, deity);
  anchors.halo = halo;
  if (t.deity === 'hanuman') {
    // Sindoor-coated swayambhu shila with silver-foil eyes and a silver mukut, as in many hill shrines.
    const sh = new THREE.Shape(); sh.moveTo(-0.32, 0); sh.lineTo(0.32, 0); sh.lineTo(0.3, 0.7); sh.absarc(0, 0.7, 0.3, 0, Math.PI, false); sh.lineTo(-0.32, 0);
    const stele = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 4, curveSegments: 24 }), M(0xe2571b, { roughness: 0.42, emissive: 0x3a0f00 }), 0, 0, -0.12, deity);
    void stele; const silver = M(0xe8e8ee, { roughness: 0.2, metalness: 1, emissive: 0x222222 });
    [-0.1, 0.1].forEach(x => { const e = mesh(new THREE.SphereGeometry(0.065, 20, 12), silver, x, 0.72, 0.15, deity); e.scale.set(1.2, 0.8, 0.35);
      mesh(new THREE.SphereGeometry(0.022, 10, 8), M(0x111111), x, 0.72, 0.172, deity); });
    mesh(new THREE.ConeGeometry(0.16, 0.2, 6), silver, 0, 1.08, 0.02, deity);
    mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 24), silver, 0, 0.98, 0.02, deity).rotation.x = Math.PI / 2;
    const gada = new THREE.Group(); gada.position.set(0.52, 0, 0.05); gada.rotation.z = -0.12; deity.add(gada);
    mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.9, 12), gold, 0, 0.45, 0, gada); mesh(new THREE.SphereGeometry(0.13, 20, 16), gold, 0, 0.95, 0, gada);
    flag(THREE, g, M, -1.6, -2.6, 0xff7a00);
  } else if (t.deity === 'shiva') {
    mesh(lathe([[0, 0], [0.52, 0], [0.55, 0.06], [0.5, 0.14], [0.22, 0.16], [0.22, 0.16]]), M(0x3b3b40, { roughness: 0.35, metalness: 0.2 }), 0, 0, 0, deity);
    mesh(new THREE.BoxGeometry(0.16, 0.06, 0.5), M(0x3b3b40, { roughness: 0.35 }), 0, 0.1, 0.55, deity);
    mesh(lathe([[0, 0.14], [0.2, 0.14], [0.21, 0.5], [0.17, 0.7], [0, 0.76]]), M(0x26262a, { roughness: 0.2, metalness: 0.35 }), 0, 0, 0, deity);
    for (let i = 0; i < 3; i++) mesh(new THREE.BoxGeometry(0.32, 0.018, 0.01), M(0xf4f1ea), 0, 0.5 + i * 0.045, 0.2, deity);
    mesh(new THREE.SphereGeometry(0.03, 12, 8), M(0xc81e1e, { emissive: 0x500000 }), 0, 0.5 + 0.07, 0.205, deity);
    const tri = new THREE.Group(); tri.position.set(-0.55, 0, -0.1); deity.add(tri);
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 8), brass, 0, 0.75, 0, tri);
    [-0.12, 0, 0.12].forEach(x => mesh(new THREE.ConeGeometry(0.03, 0.22, 8), brass, x, 1.6, 0, tri));
    mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 20, Math.PI), brass, 0, 1.5, 0, tri).rotation.z = Math.PI;
  } else if (t.deity === 'devi') {
    [[-0.26, 0.5], [0, 0.62], [0.26, 0.5]].forEach(([x, h]) => {
      mesh(lathe([[0, 0], [0.13, 0.01], [0.15, h * 0.5], [0.1, h * 0.9], [0, h]]), M(0x7a5a46, { roughness: 0.5 }), x, 0, 0, deity);
      mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, 1.2), M(0xc0142a, { roughness: 0.7 }), x, h * 0.72, 0, deity);
      mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 16), gold, x, h + 0.02, 0, deity).rotation.x = Math.PI / 2;
    });
  } else {
    // Rama, Vishnu and Ganesha: gilded plaques carrying their name and the sacred syllable (no figurative idol).
    const text = t.deity === 'rama' ? ['श्री राम', 'जय सिया राम'] : t.deity === 'vishnu' ? ['श्री हरि', 'ॐ नमो नारायणाय'] : ['ॐ', 'श्री गणेशाय नमः'];
    const plaque = mesh(new THREE.PlaneGeometry(0.9, 1.1), new THREE.MeshStandardMaterial({ map: glyph(THREE, text, P.glow), roughness: 0.3, metalness: 0.6, emissive: 0x332200, emissiveMap: null }), 0, 0.72, -0.05, deity);
    mesh(new THREE.BoxGeometry(1.0, 1.2, 0.05), gold, 0, 0.72, -0.09, deity); anchors.plaque = plaque;
    if (t.deity === 'rama') { const bow = mesh(new THREE.TorusGeometry(0.55, 0.015, 6, 40, Math.PI * 0.9), gold, 0.62, 0.75, 0, deity); bow.rotation.z = -Math.PI * 0.45; }
  }
  const garland = mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 48, Math.PI), M(0xff9f1c, { roughness: 0.9 }), 0, 0.98, 0.32, deity); garland.rotation.z = Math.PI;
  anchors.cloth = mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.36, 24, 1, true), M(t.deity === 'shiva' ? 0xf8f5ee : t.deity === 'rama' ? 0xf4c430 : 0xc0142a, { side: THREE.DoubleSide, transparent: true, opacity: 0 }), 0, 0.2, 0, deity);
  anchors.thread = mesh(new THREE.TorusGeometry(0.3, 0.006, 4, 40), gold, 0, 0.45, 0.05, deity); anchors.thread.rotation.x = 1.2; anchors.thread.visible = false;
  anchors.tilak = mesh(new THREE.SphereGeometry(0.035, 12, 8), M(0xd7141a, { emissive: 0xd7141a, emissiveIntensity: 0.8 }), 0, t.deity === 'hanuman' ? 0.9 : 0.58, 0.3, deity); anchors.tilak.visible = false;

  // Diyas on the plinth, a kalash for abhishek, an incense stand and bhog plate.
  anchors.diyas = [-0.55, 0.55].map(x => diya(THREE, g, brass, x, 0.5, -1.55));
  anchors.kalash = new THREE.Group(); anchors.kalash.position.set(0.32, 1.15, -2.0); g.add(anchors.kalash);
  mesh(lathe([[0, 0], [0.09, 0.02], [0.12, 0.12], [0.06, 0.22], [0.08, 0.27], [0, 0.27]]), brass, 0, 0, 0, anchors.kalash);
  anchors.kalash.rotation.z = 0; anchors.spout = new THREE.Vector3(0.22, 1.36, -2.0);
  const stand = mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.9, 12), brass, -1.0, 0.45, -1.3); anchors.incense = new THREE.Vector3(-1.0, 1.2, -1.3);
  mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 4), M(0x5a2d0c), -1.0, 1.05, -1.3); void stand;
  anchors.prasad = new THREE.Group(); anchors.prasad.position.set(-0.32, 0.5, -1.6); anchors.prasad.visible = false; g.add(anchors.prasad);
  mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.02, 24), brass, 0, 0, 0, anchors.prasad);
  for (let i = 0; i < 7; i++) mesh(new THREE.SphereGeometry(0.035, 10, 8), M(t.deity === 'ganesha' ? 0xf6e7c1 : 0xe9a13b), Math.cos(i) * 0.08, 0.03, Math.sin(i) * 0.08, anchors.prasad);
  anchors.leaf = mesh(new THREE.CircleGeometry(0.08, 12), M(0x3f8f3a, { side: THREE.DoubleSide }), 0.0, 0.52, -1.5); anchors.leaf.rotation.x = -Math.PI / 2; anchors.leaf.visible = false;
  colliders.push({ x: -0.32, z: -1.6, r: 0.16, y: 0.52 });

  // Ghanta hanging from a chain at the sanctum door. Its pivot is what the physics swings.
  const pivot = new THREE.Group(); pivot.position.set(0.85, 2.55, -1.0); g.add(pivot);
  mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), brass, 0, -0.25, 0, pivot);
  const bell = mesh(lathe([[0, 0.3], [0.05, 0.3], [0.09, 0.22], [0.12, 0.06], [0.16, 0]], 32), M(0xb8872e, { roughness: 0.28, metalness: 1, side: THREE.DoubleSide }), 0, -0.82, 0, pivot);
  const clapper = new THREE.Group(); clapper.position.set(0, -0.53, 0); pivot.add(clapper);
  mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 6), brass, 0, -0.11, 0, clapper); mesh(new THREE.SphereGeometry(0.025, 10, 8), brass, 0, -0.23, 0, clapper);
  anchors.bell = { pivot, clapper, mesh: bell };

  // Aarti thali carried on a ring in front of the deity.
  const thali = new THREE.Group(); thali.position.set(0, 1.25, -1.1); g.add(thali); anchors.thaliCenter = thali.position.clone();
  const plate = new THREE.Group(); thali.add(plate); mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.02, 28), brass, 0, 0, 0, plate);
  plate.rotation.x = 0.35; anchors.thali = plate; anchors.thaliFlame = diya(THREE, plate, brass, 0, 0.02, 0, 0.6);
  colliders.push({ x: 0, z: -1.1, r: 0.15, y: 1.27, moving: true });

  // Architecture by style. Everything here is grouped in `walls` so a 360° pano can replace it.
  styleHall(THREE, t, walls, M, mesh, lathe, tex);
  // Lights: warm ambient + key light; diyas add flickering point lights in the engine.
  anchors.hemi = new THREE.HemisphereLight(0xfff1d6, 0x2a1a10, t.style === 'cave' ? 0.35 : 0.6); g.add(anchors.hemi);
  const key = new THREE.SpotLight(0xffe3b0, 18, 9, 0.6, 0.6, 1.4); key.position.set(0, 3.6, 0.6); key.target = deity; key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; g.add(key);
  anchors.lights = anchors.diyas.map(d => { const l = new THREE.PointLight(P.glow, 1.4, 4, 2); l.position.copy(d.position).add(new THREE.Vector3(0, 0.12, 0)); g.add(l); return l; });
  anchors.thaliLight = new THREE.PointLight(0xffb45a, 1.2, 3, 2); plate.add(anchors.thaliLight); anchors.thaliLight.position.y = 0.12;
  anchors.key = key;
  g.traverse(o => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = !o.userData.noCast; } });
  return { group: g, walls, anchors, colliders, sky };
}

function diya(THREE, parent, brass, x, y, z, scale) {
  const d = new THREE.Group(); d.position.set(x, y, z); d.scale.setScalar(scale || 1); parent.add(d);
  d.add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.06, 0.005], [0.07, 0.03], [0.05, 0.035]].map(p => new THREE.Vector2(p[0], p[1])), 20), brass));
  const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(THREE), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  f.scale.set(0.07, 0.15, 1); f.position.y = 0.11; d.add(f); d.userData.flame = f; return d;
}
let _flame = null;
function flameTex(THREE) {
  if (_flame) return _flame; const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 92, 2, 32, 80, 50); gr.addColorStop(0, '#fffbe6'); gr.addColorStop(0.25, '#ffd36b'); gr.addColorStop(0.6, '#ff7a1a88'); gr.addColorStop(1, '#ff3d0000');
  x.fillStyle = gr; x.beginPath(); x.moveTo(32, 4); x.quadraticCurveTo(62, 80, 32, 124); x.quadraticCurveTo(2, 80, 32, 4); x.fill(); return (_flame = new THREE.CanvasTexture(c));
}
export function softTex(THREE, color) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function tiles(THREE, base, style) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), col = '#' + base.toString(16).padStart(6, '0');
  x.fillStyle = col; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    x.fillStyle = (i + j) % 2 && style === 'nagara' ? '#c9b8a8' : 'rgba(0,0,0,' + (0.04 + ((i * 7 + j * 3) % 5) * 0.015) + ')';
    x.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);
  }
  if (style === 'home') { x.strokeStyle = '#ffffffaa'; x.lineWidth = 3; for (let r = 20; r < 120; r += 22) { x.beginPath(); x.arc(128, 128, r, 0, 7); x.stroke(); } }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(style === 'home' ? 1 : 10, style === 'home' ? 1 : 10); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}
function glyph(THREE, lines, glow) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 640; const x = c.getContext('2d');
  const gr = x.createRadialGradient(256, 300, 20, 256, 300, 360); gr.addColorStop(0, '#fff1c4'); gr.addColorStop(1, '#b47a1c'); x.fillStyle = gr; x.fillRect(0, 0, 512, 640);
  x.fillStyle = '#7a1010'; x.textAlign = 'center'; x.font = '700 150px "Noto Sans Devanagari", "Nirmala UI", sans-serif'; x.fillText(lines[0], 256, 330);
  x.font = '600 52px "Noto Sans Devanagari", "Nirmala UI", sans-serif'; x.fillText(lines[1], 256, 470); void glow;
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}
function flag(THREE, g, M, x, z, color) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 4.5, 8), M(0x8b5a2b)); pole.position.set(x, 2.25, z); g.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55, 12, 4), M(color, { side: THREE.DoubleSide, roughness: 1 }));
  cloth.position.set(x + 0.45, 4.15, z); g.add(cloth); g.userData.flag = cloth; cloth.userData.base = cloth.geometry.attributes.position.array.slice();
}
function styleHall(THREE, t, w, M, gmesh, lathe, tex) {
  const mesh = (geo, mat, x, y, z, parent) => gmesh(geo, mat, x, y, z, parent || w);
  const P = t.palette, trim = M(P.trim), roof = M(P.roof);
  // Learned seed texture (tileable albedo + normal) when available, flat palette colour otherwise.
  const wall = tex.wall ? M(0xffffff, { map: tex.wall, normalMap: tex.wallN || null, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88 }) : M(P.wall);
  const pillar = (x, z, h, sq) => {
    const p = new THREE.Group(); p.position.set(x, 0, z); w.add(p);
    if (sq) { mesh(new THREE.BoxGeometry(0.42, h, 0.42), wall, 0, h / 2, 0, p); [0.3, h - 0.3].forEach(y => mesh(new THREE.BoxGeometry(0.56, 0.18, 0.56), trim, 0, y, 0, p)); }
    else { mesh(new THREE.CylinderGeometry(0.2, 0.24, h, 16), wall, 0, h / 2, 0, p); for (let y = 0.4; y < h; y += 0.7) mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 16), trim, 0, y, 0, p).rotation.x = Math.PI / 2; }
  };
  if (t.style === 'hill') {
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, r = 7 + (i % 3); const tr = new THREE.Group(); tr.position.set(Math.cos(a) * r, 0, Math.sin(a) * r - 1); w.add(tr);
      mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 6), M(0x5b3a1e), 0, 0.6, 0, tr); for (let k = 0; k < 3; k++) mesh(new THREE.ConeGeometry(0.9 - k * 0.22, 1.4, 8), M(0x1f4d2b), 0, 1.4 + k * 0.8, 0, tr); }
    [-1.2, 1.2].forEach(x => pillar(x, -2.9, 2.6)); const r = mesh(new THREE.ConeGeometry(2.0, 1.1, 4), roof, 0, 3.15, -2.6); r.rotation.y = Math.PI / 4;
    mesh(new THREE.BoxGeometry(3.0, 2.6, 0.2), wall, 0, 1.3, -3.4);
    const river = mesh(new THREE.PlaneGeometry(30, 2.5), M(0x2b6c8f, { roughness: 0.15, metalness: 0.3 }), 0, 0.01, 6.5); river.rotation.x = -Math.PI / 2;
  } else if (t.style === 'cave') {
    const geo = new THREE.SphereGeometry(4.6, 48, 32), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pos, i), n = Math.sin(v.x * 2.1) * Math.cos(v.y * 1.7) * Math.sin(v.z * 2.3); v.multiplyScalar(1 + n * 0.12); pos.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals(); const rock = tex.wall && tex.wall.clone(), rockN = tex.wallN && tex.wallN.clone(); [rock, rockN].forEach(x => { if (x) x.repeat.set(7, 4); });
    const cave = mesh(geo, rock ? M(0xffffff, { map: rock, normalMap: rockN || null, side: THREE.BackSide, roughness: 1 }) : M(P.wall, { side: THREE.BackSide, roughness: 1 }), 0, 1.2, 0); cave.scale.set(1, 0.7, 1.3);
    const drape = mesh(new THREE.PlaneGeometry(3, 1.2, 10, 1), M(P.trim, { side: THREE.DoubleSide }), 0, 2.4, -2.9); drape.rotation.x = 0.2;
  } else if (t.style === 'dravida') {
    for (let z = 2.5; z >= -2.5; z -= 1.4) [-1.7, 1.7].forEach(x => pillar(x, z, 3.2, true));
    mesh(new THREE.BoxGeometry(4.2, 0.3, 7), trim, 0, 3.35, -0.5);
    for (let k = 0; k < 6; k++) mesh(new THREE.BoxGeometry(3.4 - k * 0.5, 0.6, 1.2 - k * 0.12), M(k % 2 ? P.roof : P.wall), 0, 3.8 + k * 0.6, -4.8);
    mesh(new THREE.BoxGeometry(5, 3.4, 0.3), wall, 0, 1.7, -3.6);
  } else if (t.style === 'home') {
    mesh(new THREE.BoxGeometry(6, 3.2, 0.2), wall, 0, 1.6, -3.0);
    const mandap = new THREE.Group(); mandap.position.set(0, 0, -2.2); w.add(mandap);
    [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]].forEach(([x, z]) => mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), roof, x, 1.1, z, mandap));
    const r = mesh(new THREE.ConeGeometry(1.45, 0.7, 4), roof, 0, 2.55, 0, mandap); r.rotation.y = Math.PI / 4;
  } else {
    // himalayan: open stone mandapa (pillars + flat slab roof) so the learned backdrop plate surrounds you.
    // nagara: open courtyard with a low sanctum wall; the plate's shikhara rises behind the garbha-griha.
    const sq = t.style === 'himalayan';
    [[-1.8, 1.6], [1.8, 1.6], [-1.8, -0.4], [1.8, -0.4], [-1.3, -2.9], [1.3, -2.9]].forEach(([x, z]) => pillar(x, z, 3.0, sq));
    if (sq) { mesh(new THREE.BoxGeometry(4.4, 0.35, 5.6), wall, 0, 3.2, -0.6); mesh(new THREE.BoxGeometry(4.8, 0.12, 6.0), trim, 0, 3.42, -0.6); }
    else { mesh(new THREE.BoxGeometry(3.6, 2.4, 0.3), wall, 0, 1.2, -3.6); [-2.5, 2.5].forEach(x => mesh(new THREE.BoxGeometry(0.3, 1.1, 7.5), wall, x, 0.55, -0.2));
      for (let k = 0; k < 4; k++) mesh(new THREE.BoxGeometry(3.6 - k * 0.5, 0.22, 0.4), trim, 0, 2.5 + k * 0.22, -3.6); }
  }
}
