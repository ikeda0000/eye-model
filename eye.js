import * as THREE from 'three';

// ───────────────────────── パラメータ ─────────────────────────
// URL クエリで上書き可（例: eye.html?lines=20000&seed=7&lift=1.5&angle=45）
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const DEG = Math.PI / 180;

const P = {
  seed: num('seed', 3),
  lines: num('lines', 14000), // 繊維の本数
  steps: num('steps', 100), // 1 本あたりの分割数
  opacity: num('opacity', 0.03), // 1 本の明るさ（加算合成）
  pupil: num('pupil', 22) * DEG, // 瞳孔の角半径（極からの角度）
  teeth: num('teeth', 0.025), // 瞳孔の縁の歯の高さ（瞳孔半径に対する比。0 で真円）
  reach: num('reach', 130) * DEG, // 繊維が届く角度の基準（90° = 赤道 = 眼球の真横）
  limit: num('limit', 140) * DEG, // これより後ろへは絶対に行かせない
  wave: num('wave', 1), // 煙のゆらぎの振れ幅（0 で静止）
  flow: num('flow', 1), // 煙が流れる速さ
  lift: num('lift', 1), // 毛先が球面から浮く量
  rim: num('rim', 0.7), // 裏を向いた繊維を消す強さ（0 で透けて見える）
  angle: num('angle', 35) * DEG, // カーソル追従の最大回転角
  follow: num('follow', 6), // 追従の速さ（大きいほど機敏）
  bundle: num('bundle', 1), // 繊維を帯にまとめる強さ（0 で一様）
  bands: num('bands', 2.3), // 帯の細かさ
  upper: num('upper', 1.8), // 上半分だけまとめる力を強める量（0 で上下同じ）
  size: num('size', 0.55), // 眼球の直径（画面の短辺に対する比）
  spin: num('spin', 0.01), // 視線軸まわりの自転 [rad/s]
  // ライトと陰影
  ambient: num('ambient', 0.45), // ライトが当たらない側の明るさ（0〜1）
  sheen: num('sheen', 0.35), // 繊維のつや（髪の照り）の強さ
  exposure: num('exposure', 1.5), // 全体の明るさ
  shadow: num('shadow', 0.7), // 重なりの陰の濃さ（0 で陰なし）
  sdepth: num('sdepth', 0.06), // どれだけ下に潜ると完全に陰になるか（眼球の半径 = 1）
  soff: num('soff', 2.5), // 陰をライトと反対側へずらす量 [半解像度の px]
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
// 眼球は半径 1、瞳孔は +Z 極。
// 極を中心に球面を平らに開いた平面（平面上の半径 = 極からの角度 φ × K）の上で、
// 瞳孔の縁から放射状に出た線をノイズの流れ場で外側へ流し、最後に球面へ巻き戻す。
// 接線方向の流れが収束する場所で線が束になり、外周ではカールノイズで煙のようにほつれる。
function buildFibers() {
  const N = P.steps, V = N + 1;
  // 本体の繊維に加えて、瞳孔の縁を一様に埋める短い繊維を足す。
  // 本体は角度ごとに密度ムラがあるため、それだけだと縁が欠けて瞳孔が角ばって見える。
  const TOTAL = P.lines + Math.round(P.lines * 0.3);
  const pos = new Float32Array(TOTAL * V * 3);
  const alpha = new Float32Array(TOTAL * V);
  const prm = new Float32Array(TOTAL * V * 2); // (t, 位相)
  const idx = new Uint32Array(TOTAL * N * 2);
  const TAU = Math.PI * 2, e = 0.012;
  const K = 2.0; // 展開平面の拡大率（ノイズの模様の細かさを決める）
  const R0 = P.pupil * K, LEN = (P.reach - P.pupil) * K;
  const BF = P.bands; // 帯の数を決める（大きいほど細い帯が多くなる）
  const psi = (x, y) => nz(x * 2.1, y * 2.1, 5.5) + 0.45 * nz(x * 4.6, y * 4.6, 8.2);

  let made = 0, guard = 0;
  while (made < TOTAL && guard++ < TOTAL * 20) {
    const isRim = made >= P.lines; // 縁を埋める短い繊維
    const th0 = rand() * TAU;
    const c0 = Math.cos(th0), s0 = Math.sin(th0);

    // 角度ごとの密度ムラ（暗い切れ目）。縁の繊維には付けない
    const dens = 0.3 + 0.7 * sstep(-0.55, 0.25, nz(c0 * 1.7, s0 * 1.7, 7.1));
    if (rand() > dens && !isRim) continue;

    // 角度ごとの長さムラ（毛先のギザギザ）＋ 短い毛
    let len = LEN * (0.9 + 0.13 * nz(c0 * 1.4, s0 * 1.4, 3.3) + 0.06 * nz(c0 * 4.5, s0 * 4.5, 1.7));
    if (rand() < 0.07) len *= 0.3 + 0.55 * rand();
    if (isRim) len = LEN * (0.03 + 0.09 * rand());
    const ds = len / N;

    // 出発点は真円の上に揃え、そこから瞳孔の内側へ細い歯を突き出す（櫛のような縁取り）。
    // 歯は 170 本・高さは瞳孔半径の数%で、ノイズで 1 本ずつ高さを変える。
    // 歯の高さを大きくしたり本数を減らしたりすると、縁が多角形に見えるので注意。
    const tooth = Math.pow(Math.abs(Math.cos(th0 * 85)), 6) *
      (0.45 + 0.55 * sstep(-0.6, 0.6, nz(c0 * 9, s0 * 9, 4.2)));
    const rStart = R0 * (1 - P.teeth * tooth) + 0.003 * rand();
    let x = rStart * c0, y = rStart * s0, dth = 0;
    let base = P.opacity * (0.35 + 0.65 * rand()) * (rand() < 0.04 ? 2.4 : 1);
    // 縁の短い毛は角度ごとに細かく明暗を付け、光の輪ではなく櫛で梳いた筋に見せる
    if (isRim) base *= 0.9 * (0.3 + 1.0 * sstep(-0.3, 0.5, nz(c0 * 25, s0 * 25, 13)));
    const phase = rand() * TAU;
    const o = made * V;

    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const r = Math.hypot(x, y), rx = x / r, ry = y / r;

      // 接線方向の流れ（ゆるい横流れ）
      const f = nz(x * 0.6, y * 0.6, 0.3) + 0.75 * nz(rx * 2.6, ry * 2.6, r * 0.55 + 11) +
        0.15 * nz(x * 2.3, y * 2.3, 2.9);
      // 帯にまとめる流れ：角度方向のポテンシャル U の谷へ繊維を寄せる。
      // 瞳孔の近くは連続した輪のまま、外へ行くほど谷に集まり、谷と谷の間が黒い隙間になる。
      // U は半径でゆっくり変わるので、帯は外へ向かってうねり、捻れる
      const thc = Math.atan2(y, x);
      const U = (a) => nz(Math.cos(a) * BF, Math.sin(a) * BF, 30 + r * 0.25) +
        0.5 * nz(Math.cos(a) * BF * 2.1, Math.sin(a) * BF * 2.1, 50 + r * 0.4);
      const dU = (U(thc + 0.01) - U(thc - 0.01)) / 0.02;
      // 上半分（ry > 0）だけまとめる力を強め、帯の間の隙間を広げる
      const upper = 1 + P.upper * sstep(-0.1, 0.7, ry);
      const conv = -P.bundle * upper * 0.065 * dU * sstep(0.06, 0.45, t) * r;
      const tang = f * 0.25 * sstep(0.0, 0.22, t) + conv;

      // 外周のカール
      const env2 = Math.pow(sstep(0.55, 1.0, t), 1.5);
      let cx = 0, cy = 0;
      if (env2 > 0.001) {
        cx = (psi(x, y + e) - psi(x, y - e)) / (2 * e);
        cy = -(psi(x + e, y) - psi(x - e, y)) / (2 * e);
      }
      const k = 0.3 * env2; // 毛先を布の裾のように巻き込ませる

      // 出発角度に紐づく横ずれ。隣り合う線が追い越し合い、布を折り返したような明るい縁ができる
      const off = sstep(0.04, 0.6, t) * (0.3 * nz(c0 * 3.1, s0 * 3.1, t * 0.4 + 40) +
        0.17 * nz(c0 * 9, s0 * 9, t * 0.7 + 60)) * (0.6 + 0.6 * t);
      const co = Math.cos(off), so = Math.sin(off);
      const px = x * co - y * so, py = x * so + y * co;

      // 球面からの浮き沈み：ゆるいうねり＋「横に流れた量」で帯を捻る
      const h = 0.1 * (sstep(0, 0.3, t) * (0.34 * nz(x * 0.75, y * 0.75, 20) + 0.55 * dth * r) +
        0.22 * env2 * nz(x * 2.1, y * 2.1, 9.4) + 0.8 * off * r);

      // 平面 → 球面（後ろ側へは回り込ませない）
      const phi = Math.min(Math.hypot(px, py) / K, P.limit);
      const th = Math.atan2(py, px);
      const rad = 1 + h, sp = Math.sin(phi);
      const v = (o + i) * 3;
      pos[v] = rad * sp * Math.cos(th); pos[v + 1] = rad * sp * Math.sin(th); pos[v + 2] = rad * Math.cos(phi);
      alpha[o + i] = isRim
        ? base * sstep(0, 0.015, t) * Math.pow(1 - t, 1.5)
        // 根元は全ての繊維が集まって白飛びしやすいので、少し暗くして 1 本ずつの線を見せる
        : base * sstep(0, 0.02, t) * (0.75 + 0.25 * sstep(0, 0.3, t)) * (1 - sstep(0.8, 1, t)) * (1 - 0.3 * t);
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
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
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

// ───────────────────────── シェーダ ─────────────────────────
// 2 回に分けて描く。
//  1. 前面パス: 画素ごとに「いちばん手前にある繊維の奥行き」を半解像度のバッファへ書く（MAX 合成）
//  2. 本番パス: 各繊維を、ライトの当たり方と「手前の繊維からどれだけ奥にいるか」で陰影を付けて描く
// 頂点の動き（煙のゆらぎ）は両パスで同じでないと影がずれるので、共通部分として 1 か所に書く。
const uniforms = {
  uTime: { value: 0 },
  uWave: { value: P.wave },
  uFlow: { value: P.flow },
  uLift: { value: P.lift },
  uRim: { value: P.rim },
  uOpacity: { value: P.opacity },
  uCamDist: { value: 7 }, // 奥行きを半精度バッファに収めるためのオフセット（fit で更新）
  uGain: { value: 1 }, // 線は常に 1px なので、表示サイズに比例して明るさを補う（fit で更新）
  uLightDir: { value: new THREE.Vector3(-0.55, 0.65, 0.55).normalize() }, // 左上手前（画面に固定）
  uAmbient: { value: P.ambient },
  uSheen: { value: P.sheen },
  uExposure: { value: P.exposure },
  uFront: { value: null }, // 前面パスの結果
  uTexel: { value: new THREE.Vector2(1, 1) },
  uShadow: { value: P.shadow },
  uShadowDepth: { value: P.sdepth },
  uShadowOffset: { value: P.soff },
};

const VERT_COMMON = /* glsl */ `
    attribute float aAlpha;
    attribute vec2 aPrm;
    uniform float uTime, uWave, uFlow, uLift, uRim, uCamDist;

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

        // 繊維 1 点ぶんの変形。p = 変形後の位置、n = 球面の法線、e = 瞳孔から遠ざかる向き
    // 戻り値は、その点の不透明度
    float displace(out vec3 p, out vec3 n, out vec3 e, out vec4 mv) {
      p = position;
      float t = aPrm.x;

      // 球面上の局所フレーム：n = 法線、e = 瞳孔から遠ざかる向き、b = 横向き
      n = normalize(p);
      float sinPhi = max(length(n.xy), 1e-4);
      vec2 dir = n.xy / sinPhi;                    // 瞳孔まわりの方位（cosθ, sinθ）
      float phi = atan(sinPhi, n.z);               // 瞳孔からの角度
      e = vec3(dir * n.z, -sinPhi);
      vec3 b = vec3(-dir.y, dir.x, 0.0);

      // 乱流の模様を瞳孔から外側へ流す（煙が立ちのぼる向き）。
      // 「方位 × (角度 − 時間)」の座標で引くので、いつまで流しても模様が細かく崩れない。
      // 位置ベースなので隣り合う繊維は一緒に動き、面としてたなびく。
      float tm = uTime * uFlow;
      vec3 q = vec3(dir * (0.55 + 0.75 * phi), phi * 1.5 - tm * 0.2);
      vec3 qs = q + vec3(tm * 0.021, -tm * 0.017, 0.0); // 模様そのものもゆっくり変える
      vec3 d = nvec(qs * 1.25) * 0.085          // 大きなうねり
             + nvec(qs * 3.1 + 7.0) * 0.03;     // 細かい渦

      // 根元（瞳孔の縁）は固定し、毛先ほど大きく流される
      float w = pow(t, 1.35) * uWave;
      p += (e * d.x + b * d.y) * w;
      // 球面から外へ浮かせる（内側へは潜らせない）
      p += n * w * uLift * (0.03 + 1.6 * sqrt(d.z * d.z + 0.0004));
      // 外向きにゆっくり伸び縮みさせて、たなびきを出す
      p += e * w * 0.05 * snoise(vec3(q.xy * 0.8, q.z * 0.6 + 5.0));

      // 濃淡のムラを外へ流し、毛先ほど消えたり現れたりさせる
      float puff = 0.5 + 0.5 * snoise(vec3(dir * (0.9 + 1.2 * phi), phi * 2.2 - tm * 0.3 + aPrm.y * 0.02));
      float a = aAlpha * mix(1.0, 0.25 + 1.1 * puff, smoothstep(0.1, 0.9, t) * min(uWave, 1.0));

      // 眼球が横を向いたとき、裏側へ回った繊維は透かさずに消す
      mv = modelViewMatrix * vec4(p, 1.0);
      float facing = dot(normalize(normalMatrix * n), normalize(-mv.xyz));
      a *= mix(1.0, smoothstep(-0.12, 0.3, facing), uRim);

      // 眼球（見えない球）の陰に入った繊維は描かない。瞳孔の穴から裏側の繊維が透けるのを防ぐ。
      // カメラからこの点へ向かう視線が、手前で球にぶつかるかどうかを調べる
      vec3 c = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float dist = length(mv.xyz);
      vec3 ray = mv.xyz / dist;
      float tca = dot(c, ray);
      float d2 = dot(c, c) - tca * tca;
      const float RS = 0.97; // 根元が球面上にあるので、少し小さい球で判定する
      if (d2 < RS * RS) {
        float hit = tca - sqrt(RS * RS - d2);
        a *= 1.0 - smoothstep(0.0, 0.08, dist - hit);
      }
      return a;
    }
    // 奥行き（手前ほど大きい）。半精度でも差が拾えるよう 2 前後の値にする
    float depthOf(vec4 mv) { return mv.z + uCamDist + 2.0; }
`;

// 1. 前面パス：いちばん手前の繊維の奥行きだけを残す
const frontMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: VERT_COMMON + /* glsl */ `
    varying float vAlpha, vDepth;
    void main() {
      vec3 p, n, e; vec4 mv;
      vAlpha = displace(p, n, e, mv);
      vDepth = depthOf(mv);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uOpacity;
    varying float vAlpha, vDepth;
    void main() {
      // ほとんど見えない毛先や裏側の繊維は、影を落とさない
      if (vAlpha < uOpacity * 0.15) discard;
      gl_FragColor = vec4(vDepth, 1.0, 0.0, 1.0); // r = 奥行き、g = 繊維がある（1）
    }`,
  depthTest: false,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.MaxEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
});

// 2. 本番パス：ライト＋重なりの陰影
const material = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: VERT_COMMON + /* glsl */ `
    uniform vec3 uLightDir;
    uniform float uAmbient, uSheen;
    varying float vAlpha, vDepth, vLit;
    void main() {
      vec3 p, n, e; vec4 mv;
      vAlpha = displace(p, n, e, mv);
      vDepth = depthOf(mv);

      // 拡散光：球の法線とライトの向き。少し回り込ませて、暗部が真っ黒にならないようにする
      vec3 nv = normalize(normalMatrix * normalize(p));
      float dif = clamp((dot(nv, uLightDir) + 0.3) / 1.3, 0.0, 1.0);
      // 繊維のつや（髪の毛の照り）：繊維の向きとハーフベクトルが直交するところが光る
      vec3 tv = normalize(normalMatrix * e);
      vec3 hv = normalize(uLightDir + normalize(-mv.xyz));
      float th = dot(tv, hv);
      float spec = pow(sqrt(max(1.0 - th * th, 0.0)), 60.0) * uSheen * dif;
      vLit = uAmbient + (1.0 - uAmbient) * dif + spec;

      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uGain, uExposure, uShadow, uShadowDepth, uShadowOffset;
    uniform vec3 uLightDir;
    uniform sampler2D uFront;
    uniform vec2 uTexel;
    varying float vAlpha, vDepth, vLit;

    void main() {
      // 自分より手前（ライト寄りに少しずらした位置）に、どれだけ高く繊維が重なっているか
      vec2 uv = gl_FragCoord.xy * uTexel * 0.5 + normalize(uLightDir.xy) * uShadowOffset * uTexel;
      // 前面マップはガウスぼかし済み（r = 手前の奥行き、g = 周囲で繊維がある割合）
      vec2 fm = texture2D(uFront, uv).rg;
      float front = fm.g > 0.02 ? fm.r : 0.0;
      // 手前の繊維の下に潜っているほど暗くする（いちばん上の繊維は明るいまま＝重なりが少し光る）。
      // わずかな高低差まで陰にすると全体が暗くなるので、はっきり潜った繊維だけを対象にする
      float occ = smoothstep(uShadowDepth * 0.2, uShadowDepth, front - vDepth);
      float shade = vLit * (1.0 - uShadow * occ) * uExposure;
      gl_FragColor = vec4(vec3(shade), vAlpha * uGain);
    }`,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

// 前面パスの描き先（半解像度・半精度浮動小数）
const frontRT = new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType,
  format: THREE.RGBAFormat,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  depthBuffer: false,
});
const blurRT = frontRT.clone();
uniforms.uFront.value = frontRT.texture;

// 前面マップのガウスぼかし（横→縦の 2 回）。陰の境目を滑らかにし、半解像度のブロックを消す。
// 繊維の無い画素は重み 0 にして、手前の高さが薄まらないようにする（g にカバー率を持ち回る）
const blurMaterial = new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tSrc;
    uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      float sumD = 0.0, sumC = 0.0, sumW = 0.0;
      for (int i = -6; i <= 6; i++) {
        float w = exp(-float(i * i) / 18.0);
        vec2 s = texture2D(tSrc, vUv + uStep * float(i)).rg;
        sumD += s.r * s.g * w; sumC += s.g * w; sumW += w;
      }
      gl_FragColor = vec4(sumC > 1e-4 ? sumD / sumC : 0.0, sumC / sumW, 0.0, 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
});
const blurScene = new THREE.Scene();
const blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const blurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
blurQuad.frustumCulled = false;
blurScene.add(blurQuad);
function blurFront() {
  const tx = uniforms.uTexel.value;
  blurMaterial.uniforms.tSrc.value = frontRT.texture;
  blurMaterial.uniforms.uStep.value.set(tx.x * 1.5, 0);
  renderer.setRenderTarget(blurRT);
  renderer.render(blurScene, blurCamera);
  blurMaterial.uniforms.tSrc.value = blurRT.texture;
  blurMaterial.uniforms.uStep.value.set(0, tx.y * 1.5);
  renderer.setRenderTarget(frontRT);
  renderer.render(blurScene, blurCamera);
}

// eye = 視線の向き（カーソル追従）、fibers = 視線軸まわりのゆっくりした自転
const eye = new THREE.Group();
const fibers = new THREE.LineSegments(buildFibers(), material);
eye.add(fibers);
scene.add(eye);

// ───────────────────────── カーソル追従 ─────────────────────────
const target = new THREE.Quaternion(); // 既定は正面
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
function lookAtPointer(ev) {
  const nx = THREE.MathUtils.clamp((ev.clientX / window.innerWidth) * 2 - 1, -1, 1);
  const ny = THREE.MathUtils.clamp(1 - (ev.clientY / window.innerHeight) * 2, -1, 1);
  euler.set(-ny * P.angle, nx * P.angle, 0);
  target.setFromEuler(euler);
}
const lookFront = () => target.identity();
window.addEventListener('pointermove', lookAtPointer);
window.addEventListener('pointerdown', lookAtPointer);
document.documentElement.addEventListener('pointerleave', lookFront);
window.addEventListener('pointercancel', lookFront);
window.addEventListener('pointerup', (ev) => { if (ev.pointerType !== 'mouse') lookFront(); });
window.addEventListener('blur', lookFront);

// ───────────────────────── レイアウト ─────────────────────────
function fit() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // 眼球の直径が短辺の P.size（既定 55%）前後に収まる距離
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect);
  camera.position.set(0, 0, 1 / half / P.size);
  // 眼球を大きく表示するほど線の間隔が開いて暗くなるので、表示サイズに比例して明るさを補う
  uniforms.uGain.value = ((Math.min(w, h) * dpr) / 800) * (P.size / 0.55);
  uniforms.uCamDist.value = camera.position.z;
  // 前面パスは半解像度で描く（1px の線が 2px 幅になり、陰が途切れにくい）
  const bw = Math.max(1, Math.round((w * dpr) / 2)), bh = Math.max(1, Math.round((h * dpr) / 2));
  frontRT.setSize(bw, bh);
  blurRT.setSize(bw, bh);
  uniforms.uTexel.value.set(1 / bw, 1 / bh);
}
fit();
window.addEventListener('resize', fit);

document.getElementById('status').style.opacity = 0;

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  material.uniforms.uTime.value += dt;
  fibers.rotation.z += dt * P.spin;
  eye.quaternion.slerp(target, 1 - Math.exp(-dt * P.follow));

  // 1. 前面パス（0 で消してから、手前の奥行きを MAX で重ねる）
  scene.overrideMaterial = frontMaterial;
  renderer.setRenderTarget(frontRT);
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  blurFront();
  // 2. 本番パス
  scene.overrideMaterial = null;
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
  renderer.render(scene, camera);
});
