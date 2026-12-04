import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ───────────────────────── パラメータ ─────────────────────────
// URL クエリで上書き可（例: ?lines=20000&seed=7&opacity=0.08）
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);

const P = {
  seed: num('seed', 3),
  lines: num('lines', 14000), // 繊維の本数
  steps: num('steps', 120), // 1 本あたりの分割数
  opacity: num('opacity', 0.042), // 1 本の明るさ（加算合成）
  R0: 1.0, // 瞳孔の半径
  length: 1.95, // 繊維の基準長（外径 ≒ R0 + length）
  spin: num('spin', 0.015), // Z 軸まわりの自転 [rad/s]
  wave: num('wave', 1), // 煙のゆらぎの振れ幅（0 で静止）
  flow: num('flow', 1), // 煙が流れる速さ
};

// ───────────────────────── 乱数 / ノイズ ─────────────────────────
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(P.seed * 7919 + 1);

// 3D simplex noise（Stefan Gustavson 版を元にした実装）。戻り値はおおよそ [-1, 1]
const perm = new Uint8Array(512);
{
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const G3 = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1,
  1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
]);
function nz(x, y, z) {
  const s = (x + y + z) / 3;
  const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
  const t = (i + j + k) / 6;
  const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
  let i1, j1, k1, i2, j2, k2;
  if (x0 >= y0) {
    if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
    else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
  } else {
    if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
  }
  const x1 = x0 - i1 + 1 / 6, y1 = y0 - j1 + 1 / 6, z1 = z0 - k1 + 1 / 6;
  const x2 = x0 - i2 + 1 / 3, y2 = y0 - j2 + 1 / 3, z2 = z0 - k2 + 1 / 3;
  const x3 = x0 - 0.5, y3 = y0 - 0.5, z3 = z0 - 0.5;
  const ii = i & 255, jj = j & 255, kk = k & 255;
  let n = 0, a, g;
  a = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
  if (a > 0) { g = (perm[ii + perm[jj + perm[kk]]] % 12) * 3; a *= a; n += a * a * (G3[g] * x0 + G3[g + 1] * y0 + G3[g + 2] * z0); }
  a = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
  if (a > 0) { g = (perm[ii + i1 + perm[jj + j1 + perm[kk + k1]]] % 12) * 3; a *= a; n += a * a * (G3[g] * x1 + G3[g + 1] * y1 + G3[g + 2] * z1); }
  a = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
  if (a > 0) { g = (perm[ii + i2 + perm[jj + j2 + perm[kk + k2]]] % 12) * 3; a *= a; n += a * a * (G3[g] * x2 + G3[g + 1] * y2 + G3[g + 2] * z2); }
  a = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
  if (a > 0) { g = (perm[ii + 1 + perm[jj + 1 + perm[kk + 1]]] % 12) * 3; a *= a; n += a * a * (G3[g] * x3 + G3[g + 1] * y3 + G3[g + 2] * z3); }
  return 32 * n;
}
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ───────────────────────── 繊維の生成 ─────────────────────────
// 瞳孔の縁から放射状に出た線を、ノイズの流れ場で外側へ流す。
// 接線方向の流れが収束する場所で線が束になり、布のひだのような帯ができる。
// 外周ではカールノイズを足して、煙のようにほつれた毛先を作る。
function buildFibers() {
  const N = P.steps, V = N + 1;
  const pos = new Float32Array(P.lines * V * 3);
  const alpha = new Float32Array(P.lines * V);
  const prm = new Float32Array(P.lines * V * 2); // (t, 位相)
  const idx = new Uint32Array(P.lines * N * 2);
  const TAU = Math.PI * 2, e = 0.012;
  const psi = (x, y) => nz(x * 2.1, y * 2.1, 5.5) + 0.45 * nz(x * 4.6, y * 4.6, 8.2);

  let made = 0, guard = 0;
  while (made < P.lines && guard++ < P.lines * 20) {
    const th0 = rand() * TAU;
    const c0 = Math.cos(th0), s0 = Math.sin(th0);

    // 角度ごとの密度ムラ（暗い切れ目）
    const dens = 0.3 + 0.7 * sstep(-0.55, 0.25, nz(c0 * 1.7, s0 * 1.7, 7.1));
    if (rand() > dens) continue;

    // 角度ごとの長さムラ（外周のギザギザ）＋ 短い毛
    let len = P.length * (0.9 + 0.13 * nz(c0 * 1.4, s0 * 1.4, 3.3) + 0.06 * nz(c0 * 4.5, s0 * 4.5, 1.7));
    if (rand() < 0.07) len *= 0.3 + 0.55 * rand();
    const ds = len / N;

    const rStart = P.R0 + 0.012 * rand() + 0.01 * Math.sin(th0 * 170);
    let x = rStart * c0, y = rStart * s0, dth = 0;
    const base = P.opacity * (0.35 + 0.65 * rand()) * (rand() < 0.04 ? 2.4 : 1);
    const phase = rand() * TAU;
    const o = made * V;

    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const r = Math.hypot(x, y), rx = x / r, ry = y / r;

      // 接線方向の流れ（束を作る）
      const f = nz(x * 0.6, y * 0.6, 0.3) + 0.75 * nz(rx * 2.6, ry * 2.6, r * 0.55 + 11) +
        0.15 * nz(x * 2.3, y * 2.3, 2.9);
      const tang = f * 0.4 * sstep(0.0, 0.22, t);

      // 外周のカール
      const env2 = Math.pow(sstep(0.62, 1.0, t), 1.5);
      let cx = 0, cy = 0;
      if (env2 > 0.001) {
        cx = (psi(x, y + e) - psi(x, y - e)) / (2 * e);
        cy = -(psi(x + e, y) - psi(x - e, y)) / (2 * e);
      }
      const k = 0.2 * env2;

      // 奥行き：ゆるいうねり＋「横に流れた量」で帯を捻る
      const z = sstep(0, 0.3, t) * (0.34 * nz(x * 0.75, y * 0.75, 20) + 0.55 * dth * r) +
        0.22 * env2 * nz(x * 2.1, y * 2.1, 9.4);

      // 出発角度に紐づく横ずれ。隣り合う線が追い越し合い、布を折り返したような明るい縁ができる
      const off = sstep(0.04, 0.6, t) * (0.3 * nz(c0 * 3.1, s0 * 3.1, t * 0.4 + 40) +
        0.1 * nz(c0 * 7.3, s0 * 7.3, t * 0.7 + 60)) * (0.6 + 0.6 * t);
      const co = Math.cos(off), so = Math.sin(off);

      const v = (o + i) * 3;
      pos[v] = x * co - y * so; pos[v + 1] = x * so + y * co; pos[v + 2] = z + 0.8 * off * r;
      alpha[o + i] = base * sstep(0, 0.02, t) * (1 - sstep(0.86, 1, t)) * (1 - 0.3 * t);
      prm[(o + i) * 2] = t; prm[(o + i) * 2 + 1] = phase;
      if (i < N) { const s = (made * N + i) * 2; idx[s] = o + i; idx[s + 1] = o + i + 1; }

      const vx = rx * (1 - 0.35 * env2) - ry * tang + cx * k;
      const vy = ry * (1 - 0.35 * env2) + rx * tang + cy * k;
      x += vx * ds; y += vy * ds;
      dth += ((-ry * vx + rx * vy) * ds) / r;
    }
    made++;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  g.setAttribute('aPrm', new THREE.BufferAttribute(prm, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setDrawRange(0, made * N * 2);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  return g;
}

// ───────────────────────── シーン ─────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const dpr = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr);
renderer.setClearColor(0x000000, 1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

const material = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uWave: { value: P.wave },
    uFlow: { value: P.flow },
    uGain: { value: 1 }, // 線は常に 1px なので、表示サイズに比例して明るさを補う（fit で更新）
  },
  vertexShader: /* glsl */ `
    attribute float aAlpha;
    attribute vec2 aPrm;
    uniform float uTime, uWave, uFlow;
    varying float vAlpha;

    // 3D simplex noise (Ian McEwan / Ashima Arts, MIT)
    vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
    float snoise(vec3 v) {
      const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod(i, 289.0);
      vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      vec3 ns = (1.0 / 7.0) * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0) * 2.0 + 1.0;
      vec4 s1 = floor(b1) * 2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }
    // 互いに無相関な 3 成分のノイズベクトル
    vec3 nvec(vec3 q) {
      return vec3(snoise(q), snoise(q + vec3(31.4, -17.2, 9.7)), snoise(q + vec3(-11.3, 23.9, -40.1)));
    }

    void main() {
      vec3 p = position;
      float t = aPrm.x;
      float r = length(p.xy);
      vec2 rhat = p.xy / max(r, 1e-4);

      // 乱流の模様を瞳孔から外側へ流す（煙が立ちのぼる向き）。
      // 位置ベースなので隣り合う繊維は一緒に動き、面としてたなびく。
      float tm = uTime * uFlow;
      vec3 q = vec3(p.xy - rhat * tm * 0.22, p.z + tm * 0.07);
      vec3 d = nvec(q * 0.75) * 0.20          // 大きなうねり
             + nvec(q * 1.9 + 7.0) * 0.075;   // 細かい渦
      // 根元（瞳孔の縁）は固定し、外へ行くほど大きく流される
      float w = pow(t, 1.35) * uWave;
      p.xy += d.xy * w;
      p.z += d.z * w * 1.5;
      // 外向きにゆっくり伸び縮みさせて、たなびきを出す
      p.xy += rhat * w * 0.10 * snoise(vec3(q.xy * 0.6, tm * 0.12 + 5.0));

      // 濃淡のムラを外へ流し、毛先ほど消えたり現れたりさせる
      float puff = 0.5 + 0.5 * snoise(vec3((p.xy - rhat * tm * 0.3) * 1.3, tm * 0.1 + aPrm.y * 0.02));
      vAlpha = aAlpha * mix(1.0, 0.25 + 1.1 * puff, smoothstep(0.1, 0.9, t) * min(uWave, 1.0));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uGain;
    varying float vAlpha;
    void main() { gl_FragColor = vec4(vec3(1.0), vAlpha * uGain); }`,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const iris = new THREE.LineSegments(buildFibers(), material);
scene.add(iris);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 3;
controls.maxDistance = 40;

function fit(resetCamera) {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  material.uniforms.uGain.value = (Math.min(w, h) * dpr) / 800;
  if (resetCamera) {
    // 外径（≒3.0）が短辺の 85% 前後に収まる距離
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect);
    camera.position.set(0, 0, 3.0 / half / 0.85);
    controls.update();
  }
}
fit(true);
window.addEventListener('resize', () => fit(false));

document.getElementById('status').style.opacity = 0;

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  material.uniforms.uTime.value += dt;
  iris.rotation.z += dt * P.spin;
  controls.update();
  renderer.render(scene, camera);
});
