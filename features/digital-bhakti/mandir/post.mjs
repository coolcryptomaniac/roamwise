/* Cinematic post-processing for the mandir, hand-written (three's EffectComposer is not vendored and
   bare imports would break the page CSP). HDR scene → bright-pass → separable blur (bloom) → radial
   light shafts from the sanctum glow → exposure + ACES filmic → warm split-tone → vignette → grain.
   Skipped automatically in WebXR and phone-stereo (each eye renders directly) and on low-power devices. */
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BRIGHT = `uniform sampler2D tDiffuse; uniform float threshold; varying vec2 vUv;
void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.8, l), 1.0); }`;
const BLUR = `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
void main(){ vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
  s += texture2D(tDiffuse, vUv + dir * 1.3846).rgb * 0.316216; s += texture2D(tDiffuse, vUv - dir * 1.3846).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv + dir * 3.2308).rgb * 0.070270; s += texture2D(tDiffuse, vUv - dir * 3.2308).rgb * 0.070270;
  gl_FragColor = vec4(s, 1.0); }`;
const COMP = `uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloom; uniform float exposure; uniform float vignette;
uniform float grain; uniform float time; uniform float rays; uniform vec2 sun; uniform vec3 warm; uniform vec3 cool; varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
void main(){
  vec3 c = texture2D(tScene, vUv).rgb, b = texture2D(tBloom, vUv).rgb;
  vec2 d = (vUv - sun) * (1.0 / 28.0); vec2 p = vUv; float w = 1.0; vec3 r = vec3(0.0);
  for (int i = 0; i < 28; i++) { p -= d; r += texture2D(tBloom, p).rgb * w; w *= 0.95; }
  c += b * bloom + r * (rays / 28.0);
  c = aces(c * exposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(cool, warm, smoothstep(0.05, 0.75, l));
  c = pow(c, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5; c *= 1.0 - vignette * dot(q, q) * 1.6;
  c += (hash(vUv * 512.0) - 0.5) * grain;
  gl_FragColor = vec4(c, 1.0); }`;

export function createPost(THREE, renderer, low) {
  const hf = { type: THREE.HalfFloatType };
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, Object.assign({ samples: low ? 0 : 4 }, hf));
  const a = new THREE.WebGLRenderTarget(1, 1, Object.assign({ depthBuffer: false }, hf)), b = a.clone();
  const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const bright = mat(BRIGHT, { tDiffuse: { value: null }, threshold: { value: 0.85 } });
  const blur = mat(BLUR, { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } });
  const comp = mat(COMP, { tScene: { value: sceneRT.texture }, tBloom: { value: a.texture }, bloom: { value: 0.6 }, exposure: { value: 1 }, vignette: { value: 0.4 },
    grain: { value: 0.035 }, time: { value: 0 }, rays: { value: 0.4 }, sun: { value: new THREE.Vector2(0.5, 0.6) },
    warm: { value: new THREE.Vector3(1.04, 1.0, 0.93) }, cool: { value: new THREE.Vector3(0.94, 0.98, 1.06) } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp), fsScene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; fsScene.add(quad);
  const size = new THREE.Vector2(), sunV = new THREE.Vector3();
  function pass(material, target) { quad.material = material; renderer.setRenderTarget(target); renderer.render(fsScene, cam); }
  return {
    uniforms: comp.uniforms,
    setSize(w, h) {
      const pr = renderer.getPixelRatio(); sceneRT.setSize(Math.floor(w * pr), Math.floor(h * pr));
      a.setSize(Math.max(1, Math.floor(w * pr / 4)), Math.max(1, Math.floor(h * pr / 4))); b.setSize(a.width, a.height);
    },
    /* look: {bloom, exposure, vignette, grain, rays}; glowAt: world position the light shafts radiate from */
    render(scene, camera, look, glowAt, t) {
      const u = comp.uniforms; u.bloom.value = look.bloom; u.exposure.value = look.exposure; u.vignette.value = look.vignette;
      u.grain.value = look.grain; u.time.value = t % 100; sunV.copy(glowAt).project(camera);
      const onScreen = sunV.z < 1 && Math.abs(sunV.x) < 1.4 && Math.abs(sunV.y) < 1.4;
      u.rays.value = onScreen ? look.rays : 0; u.sun.value.set(sunV.x * 0.5 + 0.5, sunV.y * 0.5 + 0.5);
      renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
      bright.uniforms.tDiffuse.value = sceneRT.texture; pass(bright, a);
      for (let i = 0; i < 2; i++) {
        blur.uniforms.tDiffuse.value = a.texture; blur.uniforms.dir.value.set((i + 1) / a.width, 0); pass(blur, b);
        blur.uniforms.tDiffuse.value = b.texture; blur.uniforms.dir.value.set(0, (i + 1) / a.height); pass(blur, a);
      }
      renderer.getSize(size); pass(comp, null);
    },
    dispose() { [sceneRT, a, b].forEach(t => t.dispose()); [bright, blur, comp].forEach(m => m.dispose()); quad.geometry.dispose(); }
  };
}
