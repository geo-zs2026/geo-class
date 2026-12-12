/* 厄尔尼诺与拉尼娜 · 交互模型
   主视图：赤道太平洋三维块状剖面（120°E → 80°W）；第二视图：全球影响地球
   状态 s ∈ [-1, 1]：-1 拉尼娜 / 0 正常年份 / 1 厄尔尼诺，所有图形随 s 连续变化 */
(function () {
  'use strict';
  const $ = (q) => document.querySelector(q);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const gauss = (x, w) => Math.exp(-(x / w) * (x / w));
  const G = window.EN;
  const FBY = Object.fromEntries(G.FOCUS.map((f) => [f.id, f]));

  // ------------------------------------------------------------------ 状态
  const LAYERS0 = { trade: true, current: true, thermo: true, upwell: true, walker: true, weather: true, fish: true, so: false, labels: true };
  const S = {
    s: 0, sTarget: 0, sDragging: false, view: 'block', sst: 'abs',
    layers: Object.assign({}, LAYERS0), focus: null, hl: null, step: -1,
    speed: 1, paused: false, time: 0, cycle: null, p: null,
  };
  const ALPHA = {}; for (const k of Object.keys(LAYERS0)) ALPHA[k] = LAYERS0[k] ? 1 : 0;

  // 由 s 推出各要素强度
  function params(s) {
    const sp = Math.max(s, 0), sn = Math.max(-s, 0);
    return {
      s, sp, sn,
      tw: 1 - 0.8 * sp + 0.5 * sn,               // 信风强度
      up: 1 - 0.85 * sp + 0.5 * sn,              // 上升流强度
      xr: -4.3 + 5.3 * sp - 0.25 * sn,           // 沃克环流上升区位置
      wE: 1 - 0.88 * sp + 0.5 * sn,              // 东向环流强度（厄尔尼诺时显著减弱）
      wW: sp,                                    // 厄尔尼诺时向西的分支
      tilt: 0.28 * (1 - 0.82 * sp + 0.45 * sn),  // 海平面东西倾斜
      dW: 1.45 - 0.33 * sp + 0.2 * sn,            // 温跃层深度（西）
      dE: 0.3 + 0.5 * sp - 0.18 * sn,           // 温跃层深度（东）
    };
  }

  // ------------------------------------------------------------------ 渲染器
  const stage = $('#stage'), canvas = $('#scene');
  // 部分旧电脑关闭了硬件加速。无法创建绘图上下文时，由课堂工具显示离线视频。
  const attrs = { antialias: true, alpha: true };
  const context = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
  if (!context) return;
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...attrs });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 200);
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 4; controls.maxDistance = 26;
  scene.add(new THREE.AmbientLight(0xffffff, 0.62));
  const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(3, 8, 6); scene.add(sun);

  // 星空
  {
    const n = 900, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(70 + Math.random() * 40); p.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fb3d6, size: 0.25, transparent: true, opacity: 0.55, depthWrite: false })));
  }

  // ------------------------------------------------------------------ 颜色（柔和的海温色带 + 发散型距平色带）
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const ABS = [[2, '#06142e'], [8, '#0b2752'], [14, '#123d78'], [18, '#1a5a9a'], [21, '#1f7fae'], [23, '#2aa3a8'], [24.5, '#5fbf9a'], [26, '#b9d28a'], [27, '#ecd27a'], [28, '#f2a65a'], [29, '#e4704e'], [30, '#c2454f'], [31, '#8e2a55']].map(([v, h]) => [v, hex(h)]);
  const ANOM = [[-3, '#24539e'], [-2, '#3f7cc4'], [-1, '#8db8e0'], [-0.3, '#d6e6f2'], [0, '#f1efe9'], [0.3, '#f6dccb'], [1, '#efa47e'], [2, '#d9634d'], [3, '#a8303f']].map(([v, h]) => [v, hex(h)]);
  function sample(stops, v, out) {
    if (v <= stops[0][0]) { out[0] = stops[0][1][0]; out[1] = stops[0][1][1]; out[2] = stops[0][1][2]; return out; }
    for (let i = 1; i < stops.length; i++) {
      if (v <= stops[i][0]) {
        const a = stops[i - 1], b = stops[i], t = (v - a[0]) / (b[0] - a[0]);
        out[0] = lerp(a[1][0], b[1][0], t); out[1] = lerp(a[1][1], b[1][1], t); out[2] = lerp(a[1][2], b[1][2], t); return out;
      }
    }
    const l = stops[stops.length - 1][1]; out[0] = l[0]; out[1] = l[1]; out[2] = l[2]; return out;
  }
  const cTmp = [0, 0, 0];
  function palTex(stops, lo, hi) {
    const n = 256, d = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { sample(stops, lerp(lo, hi, i / (n - 1)), cTmp); d[i * 4] = cTmp[0] * 255; d[i * 4 + 1] = cTmp[1] * 255; d[i * 4 + 2] = cTmp[2] * 255; d[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
  const PAL = { abs: { tex: palTex(ABS, 2, 31), lo: 2, hi: 31 }, anom: { tex: palTex(ANOM, -3.5, 3.5), lo: -3.5, hi: 3.5 } };

  // ------------------------------------------------------------------ 太平洋块状剖面：坐标与物理场（示意）
  const X0 = -5, X1 = 5, Z0 = -1.6, Z1 = 1.6, DEP = 2.2;   // z 正方向为南，1 单位 ≈ 10° 纬度
  const xOfLon = (lonE) => -5 + (lonE - 120) / 16;
  const XL = -6.8, XR = 6.8, LATK = 7.5;   // 全块范围；z = -纬度 / 7.5（±12°）
  const lonOfX = (x) => 120 + (x + 5) * 16, latOfZ = (z) => -z * LATK;
  const U = (x) => clamp((x - X0) / (X1 - X0), 0, 1);
  // 正常年份（气候平均）海表温度，示意但按实测量级校准：
  // 西太平洋暖池 ≈29.5℃；赤道上 28℃ 等温线约在日界线附近；赤道东太平洋冷舌 ≈24℃；秘鲁沿岸（上升流）≈20℃
  function sstNormal(u, z) {
    const eq = gauss(z, 0.7), f = Math.pow(ss(0.08, 0.98, u), 0.85);
    return 29.7 - 5.4 * f * (0.45 + 0.55 * eq) - (1.8 * ss(0.8, 1, u) + 2.6 * ss(0.94, 1, u)) * ss(-0.3, 0.9, z) - 0.4 * (z / 1.6) * (z / 1.6);
  }
  // 厄尔尼诺距平：赤道中东太平洋显著增温（Niño3.4 区平均 ≈ +2.6℃），秘鲁沿岸增温更明显，西太平洋略偏冷
  function anomEN(u, z) { return 3.3 * ss(0.2, 0.6, u) * (1 - 0.12 * ss(0.8, 1, u)) * gauss(z, 1.1) + (1.2 * ss(0.8, 1, u) + 2.0 * ss(0.94, 1, u)) * ss(-0.3, 0.9, z) - 0.5 * (1 - ss(0, 0.25, u)) - 0.5 * (1 - ss(0, 0.32, u)) * (1 - gauss(z, 1.0)); }
  // 拉尼娜距平：赤道中东太平洋偏冷（Niño3.4 区平均 ≈ −1.6℃），西太平洋略偏暖
  function anomLN(u, z) { return -2.1 * ss(0.22, 0.6, u) * gauss(z, 1.0) - 1.0 * ss(0.9, 1, u) * ss(-0.3, 0.9, z) + 0.5 * (1 - ss(0, 0.3, u)); }
  const anomAt = (u, z, P) => P.sp * anomEN(u, z) + P.sn * anomLN(u, z);
  // Niño3.4 区（5°N–5°S，170°W–120°W）平均距平。场对两种异常强度线性，采样只需做一次。
  function areaMean(field) {
    let sum = 0, weight = 0;
    for (let j = 0; j <= 6; j++) {
      const lat = lerp(-5, 5, j / 6), w = Math.cos(lat * Math.PI / 180);
      for (let i = 0; i <= 10; i++) {
        sum += field(U(xOfLon(lerp(190, 240, i / 10))), -lat / LATK) * w;
        weight += w;
      }
    }
    return sum / weight;
  }
  const meanEN = areaMean(anomEN), meanLN = areaMean(anomLN);
  function nino34(P) { return P.sp * meanEN + P.sn * meanLN; }
  const thermoD = (u, P) => P.dW + (P.dE - P.dW) * Math.pow(u, 1.4);
  function tProfile(u, depth, P) {
    const Ts = sstNormal(u, 0) + anomAt(u, 0, P), D = thermoD(u, P);
    const f = 0.5 - 0.5 * Math.tanh(((depth - D) / 0.18) * 1.5);
    const Tup = Ts - 1.2 * depth / Math.max(D, 0.2);
    const Tdn = 15 - 9 * Math.pow(clamp((depth - D) / (DEP - D + 0.01), 0, 1), 0.8);
    return Tdn + (Tup - Tdn) * f;
  }
  function seaH(x, z, t, P) {
    return (0.5 - U(x)) * P.tilt * (1 - ss(5.0, 6.2, Math.abs(x))) + 0.008 * Math.sin(1.7 * x + 1.3 * t) * Math.cos(2.1 * z - 0.9 * t) + 0.004 * Math.sin(4.3 * x - 2.0 * t + z * 3);
  }
  // 剖面色带、温跃层虚线和流线共用从当地海面到槽底的深度坐标。
  const sectionY = (h, depth) => lerp(h, -DEP, depth / DEP);
  const atDepth = (x, depth, P) => sectionY(seaH(x, Z1, S.time, P), depth);
  // 28℃ 等温线在赤道附近的位置（暖池东界）
  function iso28X(P) {
    let prev = null;
    for (let i = 0; i <= 80; i++) { const x = lerp(X0, X1, i / 80), T = sstNormal(U(x), 0.3) + anomAt(U(x), 0.3, P); if (prev !== null && prev >= 28 && T < 28) return x; prev = T; }
    return null;
  }

  const block = new THREE.Group(); scene.add(block);
  const globe = new THREE.Group(); scene.add(globe); globe.visible = false;

  // ------------------------------------------------------------------ 真实海岸线地形（Natural Earth）＋ 程序化高程与地表
  // 范围：x ∈ [XL, XR] ≈ 91°E → 51°W，z ∈ [Z0, Z1] = 12°N → 12°S
  function hash2(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }
  function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1, n = 0; for (let k = 0; k < o; k++) { s += a * vnoise(x * f, y * f); n += a; f *= 2.03; a *= 0.5; } return s / n; }
  const ridged = (x, y) => { let s = 0, a = 0.5, f = 1, n = 0; for (let k = 0; k < 5; k++) { s += a * (1 - Math.abs(2 * vnoise(x * f, y * f) - 1)); n += a; f *= 2.1; a *= 0.5; } return s / n; };

  const MW = 1088, MH = 256;
  function rasterLand(blur) {
    const c = document.createElement('canvas'); c.width = MW; c.height = MH; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, MW, MH);
    if (blur) g.filter = `blur(${blur}px)`;
    g.fillStyle = '#fff';
    const L0 = lonOfX(XL), L1 = lonOfX(XR), la0 = latOfZ(Z0), la1 = latOfZ(Z1);
    for (const off of [0, 360]) {
      g.beginPath();
      for (const r of window.LAND_RINGS) {
        for (let i = 0; i < r.length; i += 2) {
          const px = (r[i] + off - L0) / (L1 - L0) * MW, py = (la0 - r[i + 1]) / (la0 - la1) * MH;
          i ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.closePath();
      }
      g.fill();
    }
    const d = g.getImageData(0, 0, MW, MH).data, out = new Float32Array(MW * MH);
    for (let i = 0; i < MW * MH; i++) out[i] = d[i * 4] / 255;
    return out;
  }
  const maskS = rasterLand(1.1), maskW = rasterLand(10);
  function mAt(m, x, z) {
    const fx = clamp((x - XL) / (XR - XL), 0, 1) * (MW - 1), fy = clamp((z - Z0) / (Z1 - Z0), 0, 1) * (MH - 1);
    const i = Math.floor(fx), j = Math.floor(fy), i1 = Math.min(i + 1, MW - 1), j1 = Math.min(j + 1, MH - 1), tx = fx - i, ty = fy - j;
    return lerp(lerp(m[j * MW + i], m[j * MW + i1], tx), lerp(m[j1 * MW + i], m[j1 * MW + i1], tx), ty);
  }
  // 每一行南美太平洋海岸的位置（用于安第斯山、秘鲁沿岸荒漠）
  const coastX = new Float32Array(MH);
  for (let j = 0; j < MH; j++) {
    coastX[j] = 99;
    for (let i = Math.floor((xOfLon(268) - XL) / (XR - XL) * MW); i < MW; i++) if (maskS[j * MW + i] > 0.5) { coastX[j] = XL + i / MW * (XR - XL); break; }
  }
  const CC = (h) => new THREE.Color(h);
  const COL = {
    sand: CC('#d9c89c'), forest: CC('#2b6131'), forest2: CC('#3f7a39'), moss: CC('#5f7146'), rock: CC('#7c7262'), rockHi: CC('#9a9081'),
    snow: CC('#f3f6fa'), desert: CC('#d2ad74'), desert2: CC('#b98d57'), dry: CC('#9c8a5e'), amazon: CC('#2a5f2e'),
  };
  const cA = new THREE.Color(), cB = new THREE.Color();
  // 返回 { e: 高程, c: 颜色 } 或 null（海洋）
  function elevAt(x, z) {
    const m = mAt(maskS, x, z);
    if (m < 0.5) return null;
    const inl = mAt(maskW, x, z), lon = lonOfX(x), lat = latOfZ(z);
    const n = fbm(x * 2.4 + 11, z * 2.4 + 5), r = ridged(x * 1.1 + 3, z * 1.1 + 9), sm = fbm(x * 0.9 + 3, z * 1.6 + 7, 4);
    const coastE = ss(0.5, 0.8, m);
    let e, c = cA;
    if (lon < 200) {                         // 印度尼西亚、新几内亚、菲律宾、澳大利亚北部
      const mtn = Math.pow(ss(0.42, 1, inl), 1.4) * (0.45 + 0.65 * r);
      e = 0.012 + 0.018 * coastE + 0.16 * mtn + 0.015 * n;
      const dryAus = lat < -10.5 ? 0.7 : 0;   // 澳大利亚北部稀树草原较干
      c.copy(COL.forest).lerp(COL.forest2, n);
      if (dryAus) c.lerp(COL.dry, dryAus * (0.6 + 0.4 * n));
      c.lerp(COL.moss, ss(0.08, 0.13, e)); c.lerp(COL.rock, ss(0.13, 0.18, e) * 0.7);
    } else {                                 // 中美洲、南美洲
      const row = clamp(Math.round((z - Z0) / (Z1 - Z0) * (MH - 1)), 0, MH - 1);
      const dd = (x - coastX[row]) * 16;     // 距太平洋海岸的经度差（°）
      if (lat > 7.2 && lon < 284) {          // 中美洲地峡
        e = 0.015 + 0.12 * ss(0.4, 1, inl) * (0.5 + 0.6 * r) + 0.015 * n;
        c.copy(COL.forest).lerp(COL.forest2, n).lerp(COL.moss, ss(0.08, 0.13, e));
      } else {
        const ridge = gauss(dd - 3.9 + 0.8 * Math.sin(lat * 0.4), 3.3);
        e = 0.012 + 0.02 * coastE + 0.46 * ridge * (0.6 + 0.55 * sm) * (0.85 + 0.15 * r) + 0.02 * n * ss(0, 5, dd) + 0.015;
        const desert = (lat < -3 ? 1 : ss(-6, -1, -lat)) * (1 - ss(1.8, 3.4, dd));   // 秘鲁沿岸热带沙漠（寒流 + 下沉气流）
        const jungle = ss(5.5, 8.5, dd);                                            // 安第斯山以东：亚马孙雨林
        c.copy(COL.dry).lerp(COL.forest2, ss(-2, 1, lat) * (1 - jungle) * 0.8);
        c.lerp(COL.desert, desert).lerp(COL.desert2, desert * n * 0.6);
        c.lerp(COL.amazon, jungle).lerp(COL.forest, jungle * n * 0.5);
        c.lerp(COL.rock, ss(0.14, 0.26, e) * (1 - jungle * 0.6)); c.lerp(COL.rockHi, ss(0.28, 0.38, e)); c.lerp(COL.snow, ss(0.4, 0.47, e + 0.04 * n));
      }
    }
    if (e < 0.03) c.lerp(COL.sand, (1 - coastE) * 0.85);
    c.multiplyScalar(0.92 + 0.16 * n);
    return { e, c: [c.r, c.g, c.b] };
  }
  const seaBase = (x, P) => (0.5 - U(x)) * P.tilt * (1 - ss(5.0, 6.2, Math.abs(x)));

  const TNX = 544, TNY = 128;
  const terrGeo = new THREE.PlaneGeometry(XR - XL, Z1 - Z0, TNX, TNY); terrGeo.rotateX(-Math.PI / 2);
  const tPos = terrGeo.attributes.position.array, tN = terrGeo.attributes.position.count;
  const tE = new Float32Array(tN), tLand = new Uint8Array(tN), tCol = new Float32Array(tN * 3);
  for (let i = 0; i < tN; i++) {
    const r = elevAt(tPos[i * 3], tPos[i * 3 + 2]);
    if (r) { tE[i] = r.e; tLand[i] = 1; tCol.set(r.c, i * 3); } else { tE[i] = -0.035; tCol.set([COL.sand.r, COL.sand.g, COL.sand.b], i * 3); }
    tPos[i * 3 + 1] = tE[i] + seaBase(tPos[i * 3], params(0)) + (tLand[i] ? 0.012 : 0);
  }
  {
    const old = terrGeo.index.array, idx = [];
    for (let k = 0; k < old.length; k += 3) { const a = old[k], b = old[k + 1], c = old[k + 2]; if (tLand[a] || tLand[b] || tLand[c]) idx.push(a, b, c); }
    terrGeo.setIndex(idx);
  }
  terrGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  terrGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  block.add(terrain);
  let terrTilt = 0;
  function updateTerrain(P) {
    if (Math.abs(P.tilt - terrTilt) < 0.002) return; terrTilt = P.tilt;
    for (let i = 0; i < tN; i++) tPos[i * 3 + 1] = tE[i] + seaBase(tPos[i * 3], P) + (tLand[i] ? 0.012 : 0);
    terrGeo.attributes.position.needsUpdate = true;
  }
  // 剖面正面（12°S）各列是否为陆地及其高程
  const FNX = 200, FNY = 70;
  const frontLand = new Float32Array(FNX + 1).fill(NaN);
  const landTexData = new Uint8Array((FNX + 1) * 4);
  for (let i = 0; i <= FNX; i++) { const r = elevAt(lerp(XL, XR, i / FNX), Z1 - 0.02); if (r) frontLand[i] = r.e; landTexData[i * 4 + 3] = 255; }
  // 只保留连续较宽的陆地（南美洲），零碎小岛/半岛尖端按海洋处理，免得剖面上出现细柱
  for (let i = 0; i <= FNX;) {
    if (isNaN(frontLand[i])) { i++; continue; }
    let j = i; while (j <= FNX && !isNaN(frontLand[j])) j++;
    if (j - i < 10) for (let k = i; k < j; k++) frontLand[k] = NaN; else for (let k = i; k < j; k++) landTexData[k * 4] = 255;
    i = j;
  }
  const landTex = new THREE.DataTexture(landTexData, FNX + 1, 1, THREE.RGBAFormat); landTex.needsUpdate = true;
  landTex.magFilter = landTex.minFilter = THREE.LinearFilter;

  // 陆地断面：表土 → 风化层 → 随山体弯曲的沉积岩层 → 花岗岩基底（示意）
  const LAND_GLSL = `
    float lh21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float lvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(lh21(i), lh21(i + vec2(1.0, 0.0)), f.x), mix(lh21(i + vec2(0.0, 1.0)), lh21(i + vec2(1.0, 1.0)), f.x), f.y); }
    float lfbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * lvn(p); p *= 2.03; a *= 0.5; } return s; }
    vec3 landSection(vec2 p, float d, float top){
      float n = lfbm(p * vec2(7.0, 11.0)), g = lvn(p * vec2(70.0, 110.0)), g2 = lvn(p * vec2(23.0, 37.0));
      // 沉积岩层：受安第斯山抬升而向上拱起（背斜），并带轻微起伏
      float band = (p.y - top * 0.62) * 8.5 + (n - 0.5) * 0.9;
      float id = floor(band), b = fract(band), k = lh21(vec2(id, 7.0));
      vec3 strata = k < 0.25 ? vec3(0.76, 0.62, 0.44) : (k < 0.5 ? vec3(0.62, 0.46, 0.32) : (k < 0.75 ? vec3(0.83, 0.71, 0.52) : vec3(0.55, 0.37, 0.27)));
      strata *= 0.86 + 0.22 * n + 0.08 * (g - 0.5);
      strata *= 0.78 + 0.22 * smoothstep(0.0, 0.07, b);                      // 层理面（细暗线）
      // 风化层与表土
      vec3 regolith = mix(vec3(0.62, 0.45, 0.28), vec3(0.72, 0.55, 0.34), g2) * (0.9 + 0.2 * g);
      vec3 soil = mix(vec3(0.30, 0.22, 0.14), vec3(0.40, 0.30, 0.18), g) ;
      // 花岗岩基底（山根更深）
      vec3 granite = mix(vec3(0.40, 0.39, 0.41), vec3(0.60, 0.57, 0.56), n) * (0.82 + 0.36 * g);
      granite = mix(granite, vec3(0.75, 0.66, 0.60), step(0.93, g) * 0.6);   // 长石斑点
      float baseY = -1.25 - 0.45 * top + 0.15 * (n - 0.5);
      vec3 c = strata;
      c = mix(c, granite, smoothstep(baseY + 0.03, baseY - 0.03, p.y));
      float rd = 0.07 + 0.05 * n;
      c = mix(regolith, c, smoothstep(rd - 0.02, rd + 0.02, d));
      c = mix(soil, c, smoothstep(0.018, 0.032, d));
      // 裂隙
      // 深度变暗 + 顶边高光
      c *= 1.0 - 0.38 * clamp(-p.y / 2.2, 0.0, 1.0);
      c += vec3(0.9, 0.85, 0.7) * (1.0 - smoothstep(0.0, 0.006, d)) * 0.25;
      return c;
    }`;
  // 背面与左右侧面（岩层 / 深海）
  const wallMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, extensions: { derivatives: true },
    vertexShader: 'attribute vec3 color; attribute float landf; attribute float top; attribute float hc; varying vec3 vC; varying float vL; varying float vTop; varying float vH; varying vec3 vW; void main(){ vC=color; vL=landf; vTop=top; vH=hc; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vC; varying float vL; varying float vTop; varying float vH; varying vec3 vW;
      ${LAND_GLSL}
      void main(){ if (vL < 0.5) { gl_FragColor = vec4(vC, 1.0); return; }
        gl_FragColor = vec4(landSection(vec2(vH, vW.y), max(vTop - vW.y, 0.0), vTop), 1.0); }`,
  });
  function wall(n, ptFn, axis) {
    const pos = [], col = [], idx = [], lf = [], tp = [], hc = [];
    const sea = [new THREE.Color('#071630'), new THREE.Color('#123a6b')];
    for (let i = 0; i <= n; i++) {
      const [x, z] = ptFn(i / n), r = elevAt(x, z), top = r ? r.e + 0.012 : 0.0;
      pos.push(x, top, z, x, -DEP, z);
      col.push(sea[1].r, sea[1].g, sea[1].b, sea[0].r * 0.7, sea[0].g * 0.7, sea[0].b * 0.7);
      lf.push(r ? 1 : 0, r ? 1 : 0); tp.push(top, top); const h = axis === 'x' ? x : z; hc.push(h, h);
      if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('landf', new THREE.Float32BufferAttribute(lf, 1)); g.setAttribute('top', new THREE.Float32BufferAttribute(tp, 1)); g.setAttribute('hc', new THREE.Float32BufferAttribute(hc, 1)); g.setIndex(idx);
    block.add(new THREE.Mesh(g, wallMat));
  }
  wall(400, (t) => [lerp(XL, XR, t), Z0 + 0.003], 'x');
  wall(160, (t) => [XL + 0.003, lerp(Z0, Z1, t)], 'z');
  wall(160, (t) => [XR - 0.003, lerp(Z0, Z1, t)], 'z');

  function addBlend(m) { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }
  // ---- 海面：带波纹法线、菲涅尔反光、太阳高光和等温线的水面着色器
  const SUN = new THREE.Vector3(-0.35, 0.75, 0.55).normalize();
  const ISO_GLSL = `
    float isoLines(float v, float stepV, float mainV, float w, out float mainL){
      float fw = max(fwidth(v), 1e-5);
      float on = step(2e-4, fwidth(v));
      float f = fract(v / stepV); float d = min(f, 1.0 - f) * stepV;
      mainL = (1.0 - smoothstep(fw * 1.0, fw * 2.4, abs(v - mainV))) * on;
      return (1.0 - smoothstep(fw * 0.3 * w, fw * 1.2 * w, d)) * on;
    }`;
  const waterU = { uPal: { value: PAL.abs.tex }, uLo: { value: 2 }, uHi: { value: 31 }, uTime: { value: 0 }, uSun: { value: SUN }, uStep: { value: 1 }, uMain: { value: 28 } };
  const surfMat = new THREE.ShaderMaterial({
    uniforms: waterU, side: THREE.DoubleSide, extensions: { derivatives: true },
    vertexShader: 'attribute float val; varying float vVal; varying vec3 vW; void main(){ vVal=val; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `
      uniform sampler2D uPal; uniform float uLo, uHi, uTime, uStep, uMain; uniform vec3 uSun;
      varying float vVal; varying vec3 vW;
      ${ISO_GLSL}
      float wav(vec2 p){
        return sin(p.x*3.1+uTime*1.3)*0.5 + sin(p.y*4.3-uTime*1.1+p.x*1.7)*0.35
             + sin((p.x+p.y)*7.7+uTime*2.1)*0.18 + sin((p.x*0.6-p.y)*13.0-uTime*2.7)*0.08;
      }
      void main(){
        vec2 p = vW.xz; float e = 0.015;
        float h0 = wav(p), hx = wav(p + vec2(e, 0.0)), hz = wav(p + vec2(0.0, e));
        vec3 n = normalize(vec3(-(hx - h0) / e * 0.045, 1.0, -(hz - h0) / e * 0.045));
        vec3 v = normalize(cameraPosition - vW);
        vec3 c = texture2D(uPal, vec2(clamp((vVal - uLo) / (uHi - uLo), 0.0, 1.0), 0.5)).rgb;
        c = mix(vec3(0.015, 0.06, 0.14), c, 0.86);
        float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        c = mix(c, vec3(0.32, 0.48, 0.7), fr * 0.25);
        float sp = pow(max(dot(reflect(-uSun, n), v), 0.0), 140.0);
        float sp2 = pow(max(dot(reflect(-uSun, n), v), 0.0), 18.0);
        c += vec3(1.0, 0.95, 0.85) * (sp * 0.5 + sp2 * 0.05);
        c *= 0.9 + 0.1 * dot(n, normalize(vec3(0.3, 1.0, 0.2)));
        float mainL, m2; float l1 = isoLines(vVal, uStep, uMain, 1.0, mainL); float l2 = isoLines(vVal, uStep * 2.0, uMain, 1.6, m2);
        c = mix(c, vec3(1.0), l1 * 0.2);
        c = mix(c, vec3(1.0), l2 * 0.5);
        c = mix(c, vec3(1.0, 0.97, 0.88), mainL * 0.95);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const surfGeo = new THREE.PlaneGeometry(XR - XL, Z1 - Z0, 220, 52); surfGeo.rotateX(-Math.PI / 2);
  const surfN = surfGeo.attributes.position.count;
  surfGeo.setAttribute('val', new THREE.BufferAttribute(new Float32Array(surfN), 1));
  const surfBase = Float32Array.from(surfGeo.attributes.position.array);
  const surf = new THREE.Mesh(surfGeo, surfMat);
  block.add(surf);

  // ---- 正面（赤道剖面）：像海洋断面图一样的平滑色带 + 等温线 + 近海面透光
  const frontU = { uPal: waterU.uPal, uLo: waterU.uLo, uHi: waterU.uHi, uTime: waterU.uTime, uStep: { value: 2 }, uLand: { value: landTex } };
  const frontMat = new THREE.ShaderMaterial({
    uniforms: frontU, side: THREE.DoubleSide, extensions: { derivatives: true },
    vertexShader: 'attribute float val; attribute float dep; varying float vVal; varying float vDep; varying vec3 vW; void main(){ vVal=val; vDep=dep; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `
      uniform sampler2D uPal, uLand; uniform float uLo, uHi, uTime, uStep;
      varying float vVal; varying float vDep; varying vec3 vW;
      ${ISO_GLSL}
      ${LAND_GLSL}
      void main(){
        float land = texture2D(uLand, vec2((vW.x + 6.8) / 13.6, 0.5)).r;
        if (land > 0.5) {
          float top = (vW.y + vDep * ${DEP.toFixed(2)}) / max(1.0 - vDep, 0.0001);
          gl_FragColor = vec4(landSection(vec2(vW.x, vW.y), max(top - vW.y, 0.0), top), 1.0); return;
        }
        vec3 c = texture2D(uPal, vec2(clamp((vVal - uLo) / (uHi - uLo), 0.0, 1.0), 0.5)).rgb;
        c *= 1.0 - 0.32 * vDep;
        c += vec3(0.85, 0.95, 1.0) * (1.0 - smoothstep(0.0, 0.25, vDep)) * 0.06;
        c += vec3(1.0) * (1.0 - smoothstep(0.0, 0.012, vDep)) * 0.35;
        float mainL; float l = isoLines(vVal, uStep, -99.0, 1.0, mainL);
        c = mix(c, vec3(1.0), l * 0.16);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const frontGeo = new THREE.BufferGeometry();
  {
    const n = (FNX + 1) * (FNY + 1), idx = [], dep = new Float32Array(n);
    frontGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    frontGeo.setAttribute('val', new THREE.BufferAttribute(new Float32Array(n), 1));
    for (let j = 0; j <= FNY; j++) for (let i = 0; i <= FNX; i++) dep[j * (FNX + 1) + i] = j / FNY;
    frontGeo.setAttribute('dep', new THREE.BufferAttribute(dep, 1));
    for (let j = 0; j < FNY; j++) for (let i = 0; i < FNX; i++) {
      const a = j * (FNX + 1) + i, b = a + 1, c = a + FNX + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    frontGeo.setIndex(idx);
  }
  const front = new THREE.Mesh(frontGeo, frontMat);
  block.add(front);
  // 背面、底面
  {
    const m = new THREE.MeshBasicMaterial({ color: 0x0a1b3e, side: THREE.DoubleSide });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(XR - XL, DEP), m); back.position.set(0, -DEP / 2, Z0); block.add(back);
    const bot = new THREE.Mesh(new THREE.PlaneGeometry(XR - XL, Z1 - Z0), m); bot.rotation.x = -Math.PI / 2; bot.position.set(0, -DEP, 0); block.add(bot);
  }
  // 温跃层虚线
  const thermoPts = new Float32Array((FNX + 1) * 3);
  const thermoGeo = new THREE.BufferGeometry(); thermoGeo.setAttribute('position', new THREE.BufferAttribute(thermoPts, 3));
  const thermoMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.12, gapSize: 0.07, transparent: true, opacity: 0.95, depthTest: false });
  const thermoLine = new THREE.Line(thermoGeo, thermoMat); thermoLine.renderOrder = 5; block.add(thermoLine);
  // 赤道线
  const eqPts = new Float32Array(61 * 3);
  const eqGeo = new THREE.BufferGeometry(); eqGeo.setAttribute('position', new THREE.BufferAttribute(eqPts, 3));
  const eqLine = new THREE.Line(eqGeo, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.1, gapSize: 0.1, transparent: true, opacity: 0.45 }));
  block.add(eqLine);
  // Niño3.4 区边框（5°N–5°S，170°W–120°W）
  const ninoPts = new Float32Array(161 * 3), ninoGeo = new THREE.BufferGeometry(); ninoGeo.setAttribute('position', new THREE.BufferAttribute(ninoPts, 3));
  const ninoLine = new THREE.Line(ninoGeo, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.85 })); ninoLine.renderOrder = 4;
  block.add(ninoLine);

  // 边框（玻璃感细线）
  {
    const e = [XL, -DEP, Z1, XR, -DEP, Z1, XL, -DEP, Z1, XL, 0.05, Z1, XR, -DEP, Z1, XR, 0.05, Z1];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(e, 3));
    block.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.28 })));
  }

  // ------------------------------------------------------------------ 流线（短线段，头亮尾暗，叠加混合）
  function makeStreaks(n) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 6), col = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.LineSegments(g, addBlend(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })));
    m.frustumCulled = false; m.renderOrder = 4; block.add(m);
    return { g, pos, col, m, n, set(i, hx, hy, hz, tx, ty, tz, r, gg, b, tailK = 0) {
      pos[i * 6] = hx; pos[i * 6 + 1] = hy; pos[i * 6 + 2] = hz; pos[i * 6 + 3] = tx; pos[i * 6 + 4] = ty; pos[i * 6 + 5] = tz;
      col[i * 6] = r; col[i * 6 + 1] = gg; col[i * 6 + 2] = b; col[i * 6 + 3] = r * tailK; col[i * 6 + 4] = gg * tailK; col[i * 6 + 5] = b * tailK;
    }, upd() { g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; } };
  }

  // ---- 沃克环流：发光的流动管线（亮段沿气流方向移动）
  const WY0 = 0.42, WY1 = 2.35, WZ = -0.35;
  function loopPt(xa, xb, t, o, out) {
    const cx = (xa + xb) / 2, a = Math.max(0.06, Math.abs(xb - xa) / 2 - o * 0.2);
    const cy = (WY0 + WY1) / 2, b = (WY1 - WY0) / 2 - o * 0.17;
    const dir = xa < xb ? -1 : 1, th = -Math.PI / 2 + dir * 2 * Math.PI * t;
    const c = Math.cos(th), s = Math.sin(th);
    out[0] = cx + a * Math.sign(c) * Math.pow(Math.abs(c), 0.32);
    out[1] = cy + b * Math.sign(s) * Math.pow(Math.abs(s), 0.32);
    return out;
  }
  const TUBE_VS = 'varying vec2 vUv; varying float vY; void main(){ vUv=uv; vY=(modelMatrix*vec4(position,1.0)).y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
  const TUBE_FS = `uniform float uPhase, uAlpha, uN, uGlow; varying vec2 vUv; varying float vY;
    void main(){
      float f = fract((vUv.x - uPhase) * uN);
      float head = smoothstep(0.0, 0.88, f) * (1.0 - smoothstep(0.88, 1.0, f));
      // 沿环流位置上色：t≈0.25 上升支（湿润，白）→ 0.5 高空（浅蓝）→ 0.75 下沉支（增温干燥，橙）→ 1.0 近地面信风（黄）
      float t = fract(vUv.x);
      float wR = max(0.0, cos((t - 0.25) * 6.2832)), wT = max(0.0, cos((t - 0.5) * 6.2832)), wS = max(0.0, cos((t - 0.75) * 6.2832)), wB = max(0.0, cos(t * 6.2832));
      wR = pow(wR, 2.0); wT = pow(wT, 2.0); wS = pow(wS, 2.0); wB = pow(wB, 2.0);
      vec3 c = (vec3(0.9, 0.97, 1.0) * wR + vec3(0.55, 0.8, 1.0) * wT + vec3(1.0, 0.55, 0.22) * wS + vec3(1.0, 0.84, 0.3) * wB) / (wR + wT + wS + wB + 1e-4);
      float a = uGlow > 0.5 ? (0.04 + 0.16 * head) : (0.16 + 0.84 * pow(head, 1.5));
      gl_FragColor = vec4(c, a * uAlpha);
    }`;
  function makeTube() {
    const mk = (glow) => {
      const u = { uPhase: { value: 0 }, uAlpha: { value: 1 }, uN: { value: 12 }, uGlow: { value: glow ? 1 : 0 } };
      const m = new THREE.Mesh(new THREE.BufferGeometry(), addBlend(new THREE.ShaderMaterial({ uniforms: u, vertexShader: TUBE_VS, fragmentShader: TUBE_FS, transparent: true, depthWrite: false })));
      m.frustumCulled = false; block.add(m); return { m, u };
    };
    return { core: mk(false), glow: mk(true), key: '', len: 1, phase: 0 };
  }
  const walkerE = makeTube(), walkerW = makeTube();
  const coneGeo = new THREE.ConeGeometry(0.085, 0.24, 14); coneGeo.rotateZ(-Math.PI / 2);   // 指向 +x
  function makeCones() { const arr = []; for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: [0xffd65a, 0xeaf6ff, 0x9fd0ff, 0xff9a4a][k], transparent: true, depthWrite: false })); block.add(m); arr.push(m); } return arr; }
  const conesE = makeCones(), conesW = makeCones();
  const tmp2 = [0, 0], tmp3 = [0, 0];
  function stepWalker(T, cones, xa, xb, strength, alpha, dt) {
    const a = Math.abs(xb - xa) / 2, show = alpha > 0.02 && a > 0.4;
    T.core.m.visible = T.glow.m.visible = show;
    cones.forEach((m) => m.visible = show);
    if (!show) return;
    const key = xa.toFixed(2) + '|' + xb.toFixed(2);
    if (key !== T.key) {
      T.key = key; const pts = [];
      for (let k = 0; k < 220; k++) { loopPt(xa, xb, k / 220, 0, tmp2); pts.push(new THREE.Vector3(tmp2[0], tmp2[1], WZ)); }
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      T.core.m.geometry.dispose(); T.glow.m.geometry.dispose();
      T.core.m.geometry = new THREE.TubeGeometry(curve, 300, 0.035, 8, true);
      T.glow.m.geometry = new THREE.TubeGeometry(curve, 300, 0.1, 10, true);
      T.len = curve.getLength(); T.core.u.uN.value = T.glow.u.uN.value = Math.max(3, Math.round(T.len / 0.6));
    }
    T.phase = (T.phase + dt * 0.5 * Math.max(strength, 0.1) / T.len) % 1;
    T.core.u.uPhase.value = T.glow.u.uPhase.value = T.phase;
    T.core.u.uAlpha.value = T.glow.u.uAlpha.value = alpha;
    const ths = [0.0, 0.25, 0.5, 0.75];
    cones.forEach((m, k) => {
      loopPt(xa, xb, ths[k], 0, tmp2); loopPt(xa, xb, ths[k] + 0.01, 0, tmp3);
      m.position.set(tmp2[0], tmp2[1], WZ);
      m.rotation.set(0, 0, Math.atan2(tmp3[1] - tmp2[1], tmp3[0] - tmp2[0]));
      m.material.opacity = alpha * 0.95;
    });
  }

  // ---- 信风箭头（细长、尾部渐隐，平铺在海面上）
  const arrowShape = new THREE.Shape();
  [[-0.5, -0.032], [0.24, -0.032], [0.22, -0.12], [0.5, 0], [0.22, 0.12], [0.24, 0.032], [-0.5, 0.032]].forEach(([x, y], i) => i ? arrowShape.lineTo(x, y) : arrowShape.moveTo(x, y));
  const arrowGeo = new THREE.ShapeGeometry(arrowShape); arrowGeo.rotateX(-Math.PI / 2);
  const ARROW_VS = 'varying float vX; void main(){ vX=position.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
  const ARROW_FS = 'uniform vec3 uColor; uniform float uOpacity; varying float vX; void main(){ float a=smoothstep(-0.5,0.15,vX)*uOpacity; gl_FragColor=vec4(mix(uColor*0.8,uColor+0.15,smoothstep(-0.2,0.5,vX)), a); }';
  const arrows = [];
  for (const z of [-1.05, 1.05]) for (const x of [-3.8, -2.3, -0.8, 0.7, 2.2, 3.7]) {
    const grp = new THREE.Group();
    const m = new THREE.Mesh(arrowGeo, new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color('#ffd43b') }, uOpacity: { value: 1 } }, vertexShader: ARROW_VS, fragmentShader: ARROW_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 3; grp.add(m); block.add(grp); arrows.push({ grp, m, x, z });
  }
  const C_EAST = new THREE.Color('#ffd84d'), C_WEST = new THREE.Color('#ff7b54');
  function windAt(x, z, P) {
    const uw = -P.tw + P.sp * 1.7 * gauss(x + 2.6, 1.6);
    const vw = (z < 0 ? 1 : -1) * 0.38 * Math.max(P.tw, 0.15);
    return [uw, vw];
  }
  function stepArrows(P, alpha) {
    for (const A of arrows) {
      const [uw, vw] = windAt(A.x, A.z, P), mag = Math.hypot(uw, vw);
      const L = clamp(0.35 + 0.8 * mag, 0.35, 1.6);
      A.grp.position.set(A.x, seaH(A.x, A.z, S.time, P) + 0.05, A.z);
      A.grp.rotation.y = Math.atan2(-vw, uw);
      A.m.scale.set(L, 1, 1 + 0.3 * Math.min(mag, 1.4));
      A.m.material.uniforms.uColor.value.copy(uw > 0.05 ? C_WEST : C_EAST);
      A.m.material.uniforms.uOpacity.value = alpha * clamp(mag * 1.1, 0.15, 0.95);
      A.grp.visible = alpha > 0.02;
    }
  }

  // ---- 表层洋流（海面流线）
  const cur = makeStreaks(200);
  cur.x = new Float32Array(cur.n); cur.z = new Float32Array(cur.n); cur.ph = new Float32Array(cur.n);
  for (let i = 0; i < cur.n; i++) { cur.x[i] = lerp(X0, X1, Math.random()); cur.z[i] = lerp(-1.4, 1.4, Math.random()); cur.ph[i] = Math.random() * 6.28; }
  // 信风减弱后，沿赤道先出现向东的暖水回流。两侧的信风洋流仍偏西。
  function surfaceFlow(P, z) {
    const west = -0.42 * P.tw * (0.35 + 0.65 * gauss(z, 0.9));
    return west + 0.58 * ss(0.15, 0.53, P.sp) * gauss(z, 0.72);
  }
  function stepCurrent(P, alpha, dt) {
    for (let i = 0; i < cur.n; i++) {
      let x = cur.x[i]; const z = cur.z[i];
      const vx = surfaceFlow(P, z);
      x += vx * dt;
      if (x < X0 + 0.05) { x = X1 - 0.05 - 0.2 * Math.random(); cur.z[i] = lerp(-1.5, 1.5, Math.random()); }
      else if (x > X1 - 0.05) { x = X0 + 0.05 + 0.2 * Math.random(); cur.z[i] = lerp(-1.5, 1.5, Math.random()); }
      cur.x[i] = x;
      const tl = Math.sign(vx || -1) * (0.18 + Math.abs(vx) * 0.9);
      const k = alpha * (vx > 0 ? 0.68 : 0.4) * ss(0, 0.5, Math.min(x - X0, X1 - x)) * clamp(Math.abs(vx) * 4, 0.2, 1) * (0.7 + 0.3 * Math.sin(S.time * 2 + cur.ph[i]));
      const y = seaH(x, z, S.time, P) + 0.018;
      cur.set(i, x, y, z, x - tl, y, z, 0.85 * k, 0.95 * k, 1.0 * k);
    }
    cur.upd();
  }

  // ---- 上升流（剖面正面上的流线）
  const upw = makeStreaks(200);
  upw.t = new Float32Array(upw.n); upw.x0 = new Float32Array(upw.n);
  for (let i = 0; i < upw.n; i++) { upw.t[i] = Math.random(); upw.x0[i] = lerp(3.7, 4.95, Math.random()); }
  function upPath(t, x0, P, out) {
    const rise = ss(0, 0.6, t);
    out[0] = x0 - 0.2 * rise - Math.max(0, (t - 0.6) / 0.4) * 2.4;
    out[1] = atDepth(out[0], lerp(1.75, 0.07, rise), P);
    return out;
  }
  function stepUpwell(P, alpha, dt) {
    const st = Math.max(P.up, 0.05);
    for (let i = 0; i < upw.n; i++) {
      upw.t[i] = (upw.t[i] + dt * 0.16 * st) % 1;
      const t = upw.t[i];
      upPath(t, upw.x0[i], P, tmp2); upPath(Math.max(0, t - 0.045), upw.x0[i], P, tmp3);
      const k = alpha * clamp(P.up / 1.1, 0, 1) * (t > 0.85 ? (1 - t) / 0.15 : 1) * ss(0, 0.08, t) * 0.9;
      upw.set(i, tmp2[0], tmp2[1], Z1 + 0.02, tmp3[0], tmp3[1], Z1 + 0.02, 0.37 * k, 0.88 * k, 1.0 * k);
    }
    upw.upd();
  }

  // ---- 云雨：柔和的积雨云（底部灰暗、顶部砧状铺开）+ 雨幕 + 雨丝
  // 云团纹理：分形噪声做出花椰菜状边缘，自带左上方受光的明暗
  function puffTexture(seed) {
    const N = 192, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    const img = g.createImageData(N, N), d = img.data, ox = seed * 17.31, oy = seed * 9.17;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i / N - 0.5) * 2, v = (j / N - 0.5) * 2, r = Math.hypot(u, v * 1.08);
      const n = fbm(u * 2.3 + ox, v * 2.3 + oy, 5), nd = fbm(u * 6 + ox, v * 6 + oy, 3);
      let a = (n * 1.45 - 0.2) - r * r * 1.15;
      a = ss(0.0, 0.32, a);
      const lit = clamp(0.8 + 0.42 * (-v * 0.75 - u * 0.35) * (1 - r * 0.4) + 0.18 * (nd - 0.5), 0.5, 1.08);
      const k = (j * N + i) * 4, L = clamp(lit, 0, 1) * 255;
      d[k] = L; d[k + 1] = L; d[k + 2] = Math.min(255, L * 1.03 + 4); d[k + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; return t;
  }
  const PUFFS = [0, 1, 2, 3, 4, 5].map(puffTexture);
  // 积雨云：平底 → 塔状云体 → 顶部向东（高空气流方向）铺开成云砧
  function makeCloud(anvil) {
    const grp = new THREE.Group(), items = [];
    let seed = anvil ? 1 : 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const add = (x, y, z, s, sy) => {
      const mat = new THREE.SpriteMaterial({ map: PUFFS[items.length % PUFFS.length], transparent: true, depthWrite: false });
      const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.set(s, s * sy, 1); grp.add(sp);
      items.push({ sp, mat, y, x0: x, ph: rnd() * 6.28 });
    };
    for (let i = 0; i < 16; i++) add((rnd() - 0.5) * 1.5, 0.05 + rnd() * 0.12, (rnd() - 0.5) * 0.5, 0.75 + rnd() * 0.35, 0.62);
    const tN = anvil ? 22 : 9, tH = anvil ? 1.0 : 0.42;
    for (let i = 0; i < tN; i++) { const y = 0.18 + rnd() * tH, w = anvil ? 0.95 * (1 - 0.35 * y / tH) : 0.9; add((rnd() - 0.5) * w, y, (rnd() - 0.5) * 0.45, 0.62 + rnd() * 0.3, 0.92); }
    if (anvil) for (let i = 0; i < 16; i++) add(-0.7 + rnd() * 2.5, 1.15 + rnd() * 0.12, (rnd() - 0.5) * 0.5, 0.7 + rnd() * 0.35, 0.42);
    const top = anvil ? 1.27 : 0.6;
    items.forEach((it) => { it.k = clamp(it.y / top, 0, 1); });
    items.sort((p, q) => p.sp.position.z - q.sp.position.z).forEach((it, i) => it.sp.renderOrder = 6 + i * 0.001);
    block.add(grp); return { grp, items };
  }
  function curtainTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
    for (let i = 0; i < 70; i++) { const x = 10 + Math.random() * 108; g.strokeStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.12})`; g.lineWidth = 1 + Math.random() * 2.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 8, 40 + Math.random() * 216); g.stroke(); }
    g.globalCompositeOperation = 'destination-in';
    const m = g.createLinearGradient(0, 0, 0, 256); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.75, 'rgba(0,0,0,0.6)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(0, 0, 128, 256);
    const h = g.createLinearGradient(0, 0, 128, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.2, 'rgba(0,0,0,1)'); h.addColorStop(0.8, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = h; g.fillRect(0, 0, 128, 256);
    return new THREE.CanvasTexture(c);
  }
  const CURTAIN = curtainTexture();
  const mkCurtain = () => { const m = new THREE.SpriteMaterial({ map: CURTAIN, color: 0xb8cdf0, transparent: true, depthWrite: false }); const s = new THREE.Sprite(m); block.add(s); return s; };
  const hazeTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })();
  const mkHaze = () => { const m = addBlend(new THREE.SpriteMaterial({ map: hazeTex, color: 0xff8a3d, transparent: true, depthWrite: false })); const s = new THREE.Sprite(m); s.renderOrder = 2; block.add(s); return s; };
  const hazeE = mkHaze(), hazeW = mkHaze();
  const cloudA = makeCloud(true), cloudB = makeCloud(false), curtainA = mkCurtain(), curtainB = mkCurtain();
  const rain = makeStreaks(300);
  rain.y = new Float32Array(rain.n); rain.w = new Uint8Array(rain.n); rain.ox = new Float32Array(rain.n); rain.oz = new Float32Array(rain.n);
  for (let i = 0; i < rain.n; i++) { rain.y[i] = Math.random() * 2; rain.ox[i] = (Math.random() - 0.5) * 1.1; rain.oz[i] = (Math.random() - 0.5) * 0.6; rain.w[i] = Math.random() < 0.72 ? 0 : 1; }
  const CBOT = new THREE.Color(0.46, 0.51, 0.6), CMID = new THREE.Color(0.86, 0.89, 0.94), CTOP = new THREE.Color(1, 1, 1), cMix = new THREE.Color();
  function paintCloud(C, opacity, dark) {
    C.grp.visible = opacity > 0.02;
    if (!C.grp.visible) return;
    for (const it of C.items) {
      const k = it.k;
      if (k < 0.5) cMix.copy(CBOT).lerp(CMID, k / 0.5); else cMix.copy(CMID).lerp(CTOP, (k - 0.5) / 0.5);
      cMix.multiplyScalar(1 - dark * (1 - k) * 0.45);
      it.mat.color.copy(cMix); it.mat.opacity = opacity;
      it.sp.position.x = it.x0 + Math.sin(S.time * 0.22 + it.ph) * 0.025;
    }
  }
  function stepWeather(P, alpha, dt) {
    const hw = ALPHA.walker * 0.32;
    hazeE.position.set(4.5, 1.35, WZ - 0.05); hazeE.scale.set(1.3, 2.6, 1); hazeE.material.opacity = hw * clamp(P.wE, 0, 1.2) * (1 - ss(0.3, 0.8, P.sp)); hazeE.visible = hazeE.material.opacity > 0.01;
    hazeW.position.set(-4.6, 1.35, WZ - 0.05); hazeW.scale.set(1.3, 2.6, 1); hazeW.material.opacity = hw * ss(0.3, 0.8, P.sp); hazeW.visible = hazeW.material.opacity > 0.01;
    const xa = clamp(P.xr, -4.6, 4.0), sa = 0.85 + 0.25 * P.sn;
    cloudA.grp.position.set(xa + 0.1, 2.4, WZ); cloudA.grp.scale.setScalar(sa * 1.2);
    paintCloud(cloudA, alpha, 0.3 + 0.5 * P.sn);
    const bB = alpha * ss(0.35, 0.85, P.sp);
    cloudB.grp.position.set(4.45, 2.1, WZ + 0.15); cloudB.grp.scale.setScalar(1.0);
    paintCloud(cloudB, bB, 0.6);
    curtainA.position.set(xa + 0.1, 1.22, WZ + 0.05); curtainA.scale.set(1.25 * sa, 2.2, 1); curtainA.material.opacity = alpha * 0.55; curtainA.visible = alpha > 0.02;
    curtainB.position.set(4.45, 1.05, WZ + 0.2); curtainB.scale.set(0.9, 1.9, 1); curtainB.material.opacity = bB * 0.55; curtainB.visible = bB > 0.02;
    for (let i = 0; i < rain.n; i++) {
      let y = rain.y[i] - dt * 2.6;
      if (y < 0.08) { y = 2.25 + Math.random() * 0.15; rain.w[i] = Math.random() < 0.72 ? 0 : 1; rain.ox[i] = (Math.random() - 0.5) * (rain.w[i] ? 0.75 : 1.15 * sa); }
      rain.y[i] = y;
      const cx = (rain.w[i] ? 4.45 : xa + 0.1) + rain.ox[i] - (2.25 - y) * 0.06, z = WZ + rain.oz[i];
      const k = alpha * 0.5 * (rain.w[i] ? ss(0.35, 0.85, P.sp) : 1) * ss(0.08, 0.4, y);
      rain.set(i, cx, y, z, cx + 0.012, y + 0.16, z, 0.7 * k, 0.82 * k, 1.0 * k, 0.1);
    }
    rain.upd();
  }

  // ------------------------------------------------------------------ 海面/剖面几何与数值
  let colorKey = '';
  function updateSurface(P) {
    const pos = surfGeo.attributes.position.array, t = S.time;
    for (let i = 0; i < surfN; i++) { const x = surfBase[i * 3], z = surfBase[i * 3 + 2]; pos[i * 3 + 1] = seaH(x, z, t, P); }
    surfGeo.attributes.position.needsUpdate = true;
    const fp = frontGeo.attributes.position.array;
    for (let i = 0; i <= FNX; i++) {
      const x = lerp(XL, XR, i / FNX), h = isNaN(frontLand[i]) ? seaH(x, Z1, t, P) : frontLand[i] + seaBase(x, P) + 0.012;
      for (let j = 0; j <= FNY; j++) { const k = (j * (FNX + 1) + i) * 3; fp[k] = x; fp[k + 1] = sectionY(h, j / FNY * DEP); fp[k + 2] = Z1; }
      const tx = clamp(x, X0, X1);
      thermoPts[i * 3] = tx; thermoPts[i * 3 + 1] = atDepth(tx, thermoD(U(tx), P), P); thermoPts[i * 3 + 2] = Z1 + 0.012;
    }
    frontGeo.attributes.position.needsUpdate = true;
    thermoGeo.attributes.position.needsUpdate = true; thermoLine.computeLineDistances();
    for (let i = 0; i <= 60; i++) { const x = lerp(XL, XR, i / 60); eqPts[i * 3] = x; eqPts[i * 3 + 1] = seaH(x, 0, t, P) + 0.02; eqPts[i * 3 + 2] = 0; }
    eqGeo.attributes.position.needsUpdate = true; eqLine.computeLineDistances();
    waterU.uTime.value = t;
    {
      const xa = xOfLon(190), xb = xOfLon(240), za = -5 / 7.5, zb = 5 / 7.5, cs = [[xa, za], [xb, za], [xb, zb], [xa, zb], [xa, za]];
      for (let i = 0; i <= 160; i++) { const k = Math.min(3, Math.floor(i / 40)), f = (i - k * 40) / 40, x = lerp(cs[k][0], cs[k + 1][0], f), z = lerp(cs[k][1], cs[k + 1][1], f); ninoPts[i * 3] = x; ninoPts[i * 3 + 1] = seaH(x, z, t, P) + 0.02; ninoPts[i * 3 + 2] = z; }
      ninoGeo.attributes.position.needsUpdate = true; ninoLine.computeLineDistances();
      ninoLine.visible = S.layers.labels && (S.sst === 'anom' || S.step === 4);
    }
    updateTerrain(P);

    const key = S.sst + P.s.toFixed(3);
    if (key === colorKey) return; colorKey = key;
    const anom = S.sst === 'anom', P0 = params(0), pal = PAL[S.sst];
    waterU.uPal.value = pal.tex; waterU.uLo.value = pal.lo; waterU.uHi.value = pal.hi;
    waterU.uStep.value = anom ? 0.5 : 1; waterU.uMain.value = anom ? (P.s < 0 ? -0.5 : 0.5) : 28;  // 加亮示意等值线，判定事件仍需检查区域平均及持续时间。
    frontU.uStep.value = anom ? 1 : 2;
    const sv = surfGeo.attributes.val.array;
    for (let i = 0; i < surfN; i++) { const u = U(surfBase[i * 3]), z = surfBase[i * 3 + 2], a = anomAt(u, z, P); const carib = ss(5.0, 5.4, surfBase[i * 3]) * ss(-0.2, -0.6, z); sv[i] = anom ? a * (1 - carib) : lerp(sstNormal(u, z) + a, 27.6, carib); }
    surfGeo.attributes.val.needsUpdate = true;
    const fv = frontGeo.attributes.val.array;
    for (let i = 0; i <= FNX; i++) {
      const u = U(lerp(XL, XR, i / FNX));
      for (let j = 0; j <= FNY; j++) { const d = (j / FNY) * DEP, T = tProfile(u, d, P); fv[j * (FNX + 1) + i] = anom ? clamp(T - tProfile(u, d, P0), -3.5, 3.5) : T; }
    }
    frontGeo.attributes.val.needsUpdate = true;
  }

  // ------------------------------------------------------------------ 全球影响地球
  const GR = 2.3;
  const texCanvas = document.createElement('canvas'); texCanvas.width = 2048; texCanvas.height = 1024;
  const fieldCanvas = document.createElement('canvas'); fieldCanvas.width = 512; fieldCanvas.height = 256;
  const globeTex = new THREE.CanvasTexture(texCanvas); globeTex.anisotropy = 4;
  const globeMesh = new THREE.Mesh(new THREE.SphereGeometry(GR, 128, 80), new THREE.MeshBasicMaterial({ map: globeTex }));
  globe.add(globeMesh);
  globe.rotation.y = Math.PI / 2;   // 180° 经线朝向镜头（太平洋居中）
  {
    const halo = new THREE.Mesh(new THREE.SphereGeometry(GR * 1.08, 64, 40), new THREE.ShaderMaterial({
      uniforms: {}, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float d=clamp(abs(dot(vN,vV))/0.45,0.0,1.0); float a=pow(d,3.0)*0.5; gl_FragColor=vec4(0.35,0.65,1.0,a); }',
    }));
    globe.add(halo);
  }
  const winL = (L, a, b, e) => ss(a - e, a, L) * (1 - ss(b, b + e, L));
  function gSstBase(lat, L) {
    let T = Math.max(-1.5, 28.8 - 0.0042 * lat * lat);
    T += -3.6 * gauss(lat + 1, 6) * winL(L, 205, 285, 20);
    T += -3.0 * gauss(lat + 15, 12) * winL(L, 268, 290, 5);
    T += -3.0 * gauss(lat + 22, 10) * winL(L, 3, 15, 5);
    T += -2.5 * gauss(lat - 32, 10) * winL(L, 228, 245, 6);
    T += -2.0 * gauss(lat - 25, 8) * winL(L, 338, 350, 5);
    T += 0.8 * gauss(lat, 14) * winL(L, 95, 165, 15);
    T += 2.0 * gauss(lat - 38, 6) * winL(L, 285, 320, 10);
    return T;
  }
  function gAnom(lat, L, P) {
    const en = 3.0 * gauss(lat + 1, 8) * winL(L, 175, 282, 18) * (0.55 + 0.45 * ss(180, 260, L)) + 1.3 * gauss(lat + 8, 10) * winL(L, 265, 285, 5)
      - 0.8 * (gauss(lat - 22, 8) + gauss(lat + 22, 8)) * winL(L, 135, 195, 20) + 0.5 * gauss(lat, 14) * winL(L, 45, 100, 10);
    const ln = -1.9 * gauss(lat + 1, 7) * winL(L, 180, 280, 18) - 0.6 * gauss(lat + 8, 10) * winL(L, 265, 285, 5)
      + 0.5 * (gauss(lat - 22, 8) + gauss(lat + 22, 8)) * winL(L, 135, 195, 20) + 0.3 * gauss(lat, 10) * winL(L, 100, 150, 10);
    return P.sp * en + P.sn * ln;
  }
  const landPath = new Path2D();
  for (const r of window.LAND_RINGS) {
    for (let i = 0; i < r.length; i += 2) {
      const x = (r[i] + 180) / 360 * 2048, y = (90 - r[i + 1]) / 180 * 1024;
      i ? landPath.lineTo(x, y) : landPath.moveTo(x, y);
    }
    landPath.closePath();
  }
  // 太平洋剖面和球面共用同一片海温场，区外逐渐过渡到全球示意场。
  // 三种状态的场只在第一次切换到地球时计算，拖动时仅插值和查表。
  const fw = fieldCanvas.width, fh = fieldCanvas.height, fctx = fieldCanvas.getContext('2d');
  let globeKey = '', globeFields, img;
  function initGlobeFields() {
    const en = params(1), ln = params(-1);
    globeFields = new Float32Array(fw * fh * 3);
    img = fctx.createImageData(fw, fh);
    for (let j = 0; j < fh; j++) {
      const lat = 90 - (j + 0.5) / fh * 180;
      for (let i = 0; i < fw; i++) {
        const lon = -180 + (i + 0.5) / fw * 360, L = lon < 0 ? lon + 360 : lon;
        const u = U(xOfLon(L)), z = -lat / LATK;
        const w = winL(L, 120, 280, 6) * (1 - ss(12, 17, Math.abs(lat)));
        const k = (j * fw + i) * 3;
        globeFields[k] = lerp(gSstBase(lat, L), w ? sstNormal(u, z) : 0, w);
        globeFields[k + 1] = lerp(gAnom(lat, L, en), w ? anomEN(u, z) : 0, w);
        globeFields[k + 2] = lerp(gAnom(lat, L, ln), w ? anomLN(u, z) : 0, w);
      }
    }
  }
  function drawGlobe(P) {
    const key = S.sst + P.s.toFixed(3) + S.layers.labels;
    if (key === globeKey) return; globeKey = key;
    if (!globeFields) initGlobeFields();
    const d = img.data, anom = S.sst === 'anom', pal = PAL[S.sst], rgb = pal.tex.image.data;
    for (let i = 0, k = 0; i < d.length; i += 4, k += 3) {
      const a = P.sp * globeFields[k + 1] + P.sn * globeFields[k + 2];
      const v = anom ? a : globeFields[k] + a;
      const offset = 4 * Math.round(255 * clamp((v - pal.lo) / (pal.hi - pal.lo), 0, 1));
      d[i] = rgb[offset]; d[i + 1] = rgb[offset + 1]; d[i + 2] = rgb[offset + 2]; d[i + 3] = 255;
    }
    fctx.putImageData(img, 0, 0);
    const c = texCanvas.getContext('2d');
    c.imageSmoothingEnabled = true; c.drawImage(fieldCanvas, 0, 0, 2048, 1024);
    c.fillStyle = anom ? '#8d9484' : '#7d8f62'; c.fill(landPath);
    c.lineWidth = 1.5; c.strokeStyle = 'rgba(0,0,0,.45)'; c.stroke(landPath);
    c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 1.2;
    for (let lo = -180; lo <= 180; lo += 30) { const x = (lo + 180) / 360 * 2048; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 1024); c.stroke(); }
    for (let la = -60; la <= 60; la += 30) { const y = (90 - la) / 180 * 1024; c.beginPath(); c.moveTo(0, y); c.lineTo(2048, y); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 512); c.lineTo(2048, 512); c.stroke();
    globeTex.needsUpdate = true;
    if (!S.layers.labels) return;
    // Niño 3.4 区（5°N–5°S，170°W–120°W）
    const bx0 = (-170 + 180) / 360 * 2048, bx1 = (-120 + 180) / 360 * 2048, by0 = (90 - 5) / 180 * 1024, by1 = (90 + 5) / 180 * 1024;
    c.setLineDash([12, 8]); c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.strokeRect(bx0, by0, bx1 - bx0, by1 - by0); c.setLineDash([]);
    c.font = 'bold 26px "Microsoft YaHei", sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'center';
    c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 6; c.fillText('Niño 3.4 区', (bx0 + bx1) / 2, by0 - 12); c.shadowBlur = 0;
  }
  function globeLocal(lat, lon, r) {
    const p = lat * Math.PI / 180, l = lon * Math.PI / 180;
    return new THREE.Vector3(r * Math.cos(p) * Math.cos(l), r * Math.sin(p), -r * Math.cos(p) * Math.sin(l));
  }

  // ------------------------------------------------------------------ HTML 标注
  const labelBox = $('#labels'), labels = [];
  function addLabel(cls, html, posFn, visFn, opts = {}) {
    const el = document.createElement('div'); el.className = 'lb hide ' + cls; el.innerHTML = typeof html === 'function' ? '' : html;
    labelBox.appendChild(el);
    const L = { el, html, posFn, visFn, last: '', alpha: 0, opts }; labels.push(L); return L;
  }
  const P_ = () => S.p;
  const onBlock = () => S.view === 'block';
  const lab = () => ALPHA.labels > 0.5;
  const sh = (x, z, dy = 0) => new THREE.Vector3(x, seaH(x, z, S.time, P_()) + dy, z);
  // 地名
  const geoAt = (lonE, lat, dy) => () => { const x = xOfLon(lonE), z = -lat / LATK, r = elevAt(x, z); return new THREE.Vector3(x, (r ? r.e : 0) + seaBase(x, S.p) + dy, z); };
  addLabel('geo', '印度尼西亚', geoAt(113.5, 0.5, 0.35), () => onBlock() && lab());
  addLabel('geo', '新几内亚', geoAt(142, -5, 0.5), () => onBlock() && lab());
  addLabel('geo', '澳大利亚', geoAt(134, -11.5, 0.3), () => onBlock() && lab());
  addLabel('geo', '南美洲', geoAt(300, -6, 0.35), () => onBlock() && lab());
  addLabel('geo', '秘鲁', geoAt(282.5, -9.5, 0.25), () => onBlock() && lab());
  addLabel('geo', '安第斯山脉', geoAt(287, -3, 0.5), () => onBlock() && lab() && (isFocus('upwell') || S.step < 0));
  addLabel('ocean', '西太平洋', () => sh(-2.6, -1.3, 0.05), () => onBlock() && lab());
  addLabel('ocean', '东太平洋', () => sh(2.4, -1.3, 0.05), () => onBlock() && lab());
  [[100, '100°E'], [120, '120°E'], [150, '150°E'], [180, '180°'], [210, '150°W'], [240, '120°W'], [270, '90°W'], [300, '60°W']].forEach(([lon, t]) =>
    addLabel('lon', t, () => new THREE.Vector3(xOfLon(lon), -DEP - 0.14, Z1), () => onBlock() && lab()));
  [[-10 / LATK, '10°N'], [0, '赤道'], [10 / LATK, '10°S']].forEach(([z, t]) => addLabel('lon', t, () => sh(-4.85, z, 0.04), () => onBlock() && lab()));
  addLabel('lon', '前侧剖面：表示赤道附近海水温度的垂直分布（深度放大示意）', () => new THREE.Vector3(-2.2, -DEP - 0.4, Z1), () => onBlock() && lab());
  // 关键要素
  const hlOn = (k) => ALPHA[k] > 0.5;
  addLabel('key', '西太平洋暖池', () => sh(-3.5, 0.15, 0.08), () => onBlock() && lab() && S.p.sp < 0.55 && (hlOn('current') || isFocus('warm')), { brief: '西部暖池' });
  addLabel('key', '暖水东移 ➜', () => sh(0.6, 0.35, 0.08), () => onBlock() && lab() && surfaceFlow(S.p, 0) > 0 && hlOn('current'), { priority: 5 });
  addLabel('key', '海平面偏高', () => sh(-4.4, Z1, 0.18), () => onBlock() && lab() && S.p.tilt > 0.12 && (isFocus('warm') || isFocus('thermo') || S.step === 1));
  addLabel('key', '⬆ 冷水上涌', () => new THREE.Vector3(4.1, -1.0, Z1 + 0.02), () => onBlock() && lab() && hlOn('upwell') && S.p.up > 0.45, { color: '#7fe8ff' });
  addLabel('key', '上升流减弱', () => new THREE.Vector3(4.1, -1.0, Z1 + 0.02), () => onBlock() && lab() && hlOn('upwell') && S.p.up <= 0.45, { color: '#ffb38f' });
  // 等温线数值标注：沿赤道附近一行找出每条等温线的位置
  let isoKey = '', isoPos = {};
  function isoAt(level) {
    const key = S.sst + S.s.toFixed(3);
    if (key !== isoKey) {
      isoKey = key; isoPos = {};
      const anom = S.sst === 'anom', zr = anom ? 0 : 0.12, lv = anom ? [-1.5, -1, -0.5, 0.5, 1, 2, 3] : [22, 24, 26, 28];
      let prev = null, px = 0;
      for (let i = 0; i <= 160; i++) {
        const x = lerp(X0 + 0.1, X1 - 0.05, i / 160), u = U(x), v = anom ? anomAt(u, zr, S.p) : sstNormal(u, zr) + anomAt(u, zr, S.p);
        if (prev !== null) for (const L of lv) if (!(L in isoPos) && (prev - L) * (v - L) <= 0 && prev !== v) isoPos[L] = { x: lerp(px, x, (L - prev) / (v - prev)), z: zr };
        prev = v; px = x;
      }
    }
    return isoPos[level];
  }
  const isoTxt = (L, anom) => anom ? `${L > 0 ? '+' : ''}${L}℃` : `${L}℃${L === 28 ? ' · 暖池边界' : ''}`;
  [22, 24, 26, 28].forEach((L) => addLabel('iso' + (L === 28 ? ' main' : ''), isoTxt(L, false), () => { const p = isoAt(L); return sh(p.x, p.z, 0.03); },
    () => onBlock() && lab() && S.sst === 'abs' && !!isoAt(L)));
  [-1.5, -1, -0.5, 0.5, 1, 2, 3].forEach((L) => addLabel('iso' + (Math.abs(L) === 0.5 ? ' main' : ''), isoTxt(L, true), () => { const p = isoAt(L); return sh(p.x, p.z, 0.03); },
    () => onBlock() && lab() && S.sst === 'anom' && !!isoAt(L)));
  addLabel('iso nino', 'Niño3.4 区', () => sh(xOfLon(215), -5 / LATK, 0.05), () => onBlock() && lab() && (S.sst === 'anom' || S.step === 4), { priority: 4 });
  addLabel('key', '温跃层', () => new THREE.Vector3(-2.6, atDepth(-2.6, thermoD(U(-2.6), S.p), S.p) + 0.12, Z1 + 0.02), () => onBlock() && lab() && hlOn('thermo'));
  addLabel('key', '暖水层', () => new THREE.Vector3(-3.9, -0.4, Z1 + 0.02), () => onBlock() && lab() && hlOn('thermo') && (isFocus('thermo') || S.step >= 0), { color: '#ffd9a0' });
  addLabel('key', '冷水层', () => new THREE.Vector3(-1.0, -1.85, Z1 + 0.02), () => onBlock() && lab() && hlOn('thermo') && (isFocus('thermo') || S.step >= 0), { color: '#9fd0ff' });
  addLabel('key', '东北信风', () => sh(1.45, -1.05, 0.32), () => onBlock() && lab() && hlOn('trade') && S.p.tw > 0.45, { color: '#ffd43b' });
  addLabel('key', '东南信风', () => sh(1.45, 1.05, 0.32), () => onBlock() && lab() && hlOn('trade') && S.p.tw > 0.45, { color: '#ffd43b' });
  addLabel('key', '信风减弱', () => sh(1.45, 1.05, 0.32), () => onBlock() && lab() && hlOn('trade') && S.p.tw <= 0.45, { color: '#ffd43b' });
  addLabel('key', '西风异常', () => sh(-2.6, 0, 0.32), () => onBlock() && lab() && hlOn('trade') && S.p.sp > 0.4, { color: '#ff9a6b' });
  addLabel('key', '沃克环流', () => new THREE.Vector3((S.p.xr + 4.5) / 2, WY1 + 0.22, WZ), () => onBlock() && lab() && hlOn('walker') && S.p.sp < 0.6, { color: '#cfe8ff', priority: 4 });
  addLabel('key', '沃克环流减弱、上升区东移', () => new THREE.Vector3((S.p.xr - 4.6) / 2, WY1 + 0.25, WZ), () => onBlock() && lab() && hlOn('walker') && S.p.sp >= 0.6, { color: '#cfe8ff', brief: '上升区东移', priority: 4 });
  addLabel('key', '🌧 上升冷却 · 成云致雨', () => new THREE.Vector3(clamp(S.p.xr, -4.6, 4) + 1.55, 2.75, WZ), () => onBlock() && lab() && (hlOn('walker') || hlOn('weather')), { color: '#9fd0ff', brief: '上升多雨' });
  addLabel('key', '☀ 下沉增温 · 干燥少雨', () => new THREE.Vector3(4.5, 1.25, WZ), () => onBlock() && lab() && hlOn('walker') && S.p.sp < 0.5, { color: '#ffb38f', brief: '下沉少雨' });
  addLabel('key', '🌧 秘鲁沿岸暴雨', () => new THREE.Vector3(4.6, 2.75, WZ), () => onBlock() && lab() && hlOn('weather') && S.p.sp > 0.55, { color: '#9fd0ff' });
  addLabel('key', '☀ 下沉增温 · 干旱', () => new THREE.Vector3(-4.6, 1.25, WZ), () => onBlock() && lab() && hlOn('walker') && S.p.sp > 0.55, { color: '#ffb38f', brief: '下沉少雨' });
  addLabel('key', '🐟 秘鲁渔场', () => sh(4.15, 0.95, 0.42), () => onBlock() && lab() && hlOn('fish'), { color: '#7fe8ff' });
  addLabel('key', '鱼群减少 · 海鸟觅食困难', () => sh(3.6, 1.35, 0.22), () => onBlock() && lab() && hlOn('fish') && S.p.sp > 0.55, { color: '#ffb38f' });
  // 鱼群（秘鲁鳀，3D 模型）与海鸟 —— 鱼的多少随上升流强弱变化
  const fishGeo = (() => {
    const body = new THREE.SphereGeometry(0.5, 16, 10), bp = body.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), t = x < 0 ? 1 - 1.15 * (-x) : 1 - 0.35 * x * x * 4;
      bp.setXYZ(i, x, bp.getY(i) * 0.24 * Math.max(t, 0.22), bp.getZ(i) * 0.15 * Math.max(t, 0.22));
    }
    body.computeVertexNormals();
    const B = body.toNonIndexed(), P = Array.from(B.attributes.position.array), N = Array.from(B.attributes.normal.array), C = [];
    const back = new THREE.Color('#2f5878'), side = new THREE.Color('#9fc4dc'), belly = new THREE.Color('#eef5fa'), eye = new THREE.Color('#0d1520'), c = new THREE.Color();
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], k = y / 0.06;
      if (k > 0.15) c.copy(side).lerp(back, Math.min(1, (k - 0.15) * 1.6)); else c.copy(belly).lerp(side, Math.max(0, (k + 0.6) / 0.75));
      if (Math.abs(k - 0.05) < 0.12 && x < 0.3) c.lerp(new THREE.Color('#d8f0ff'), 0.6);          // 银色侧线
      if (x > 0.33 && x < 0.4 && k > 0.05 && k < 0.5 && Math.abs(z) > 0.02) c.copy(eye);            // 眼睛
      C.push(c.r, c.g, c.b);
    }
    const fin = new THREE.Color('#7f9fb8');
    const tri = (a, b, d) => { P.push(...a, ...b, ...d); for (let k = 0; k < 3; k++) { N.push(0, 0, 1); C.push(fin.r, fin.g, fin.b); } };
    tri([-0.44, 0, 0], [-0.66, 0.12, 0], [-0.58, 0, 0]); tri([-0.44, 0, 0], [-0.58, 0, 0], [-0.66, -0.12, 0]);   // 叉形尾鳍
    tri([0.06, 0.05, 0], [-0.12, 0.05, 0], [-0.05, 0.12, 0]);                                                      // 背鳍
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    return g;
  })();
  const fishMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x9fb8cc, side: THREE.DoubleSide, transparent: true });
  const SCHOOLS = [[3.75, 0.55, 0.3], [4.3, 1.15, 0.26], [4.35, 0.3, 0.22], [3.55, 1.3, 0.24]];
  const PER = 22, NF = SCHOOLS.length * PER;
  const fishIM = new THREE.InstancedMesh(fishGeo, fishMat, NF); fishIM.frustumCulled = false; fishIM.renderOrder = 3; block.add(fishIM);
  const fishSeed = Array.from({ length: NF }, (_, i) => ({ r: 0.35 + 0.65 * Math.sqrt(((i * 0.618) % 1)), a: i * 2.399, y: ((i * 0.37) % 1), sp: 0.8 + ((i * 0.53) % 1) * 0.5, rank: ((i * 0.7548) % 1) }));
  // 鱼群阴影：在水面下的一团暗色，让鱼群“在水里”
  const shadowTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(10,40,70,0.55)'); gr.addColorStop(1, 'rgba(10,40,70,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv); })();
  const schoolShadows = SCHOOLS.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; block.add(m); return m; });
  // 跃出水面的鱼 + 水花圈
  const ringTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); x.strokeStyle = 'rgba(235,250,255,0.9)'; x.lineWidth = 5; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.stroke(); return new THREE.CanvasTexture(cv); })();
  const jumpers = [0, 1, 2].map((k) => { const m = new THREE.Mesh(fishGeo, fishMat); m.scale.setScalar(0.17); block.add(m);
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 3; block.add(ring);
    return { m, ring, ph: k * 1.7 }; });
  // 海鸟（鲣鸟、鹈鹕以鳀鱼为食）
  const birdMat = new THREE.MeshLambertMaterial({ color: 0xf4f7fa, side: THREE.DoubleSide, transparent: true });
  const tipMat = new THREE.MeshLambertMaterial({ color: 0x2a3440, side: THREE.DoubleSide, transparent: true });
  const wingGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.07, 0, 0, -0.07, 0.5, 0, -0.05, 0, 0, 0.07, 0.5, 0, -0.05, 0.42, 0, 0.06], 3)); g.computeVertexNormals(); return g; })();
  const tipGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0.42, 0, 0.06, 0.5, 0, -0.05, 0.72, 0, 0.02], 3)); g.computeVertexNormals(); return g; })();
  const bodyGeo = new THREE.SphereGeometry(0.09, 10, 6); bodyGeo.scale(1, 0.8, 2.6);
  const birds = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.Group(), body = new THREE.Mesh(bodyGeo, birdMat); g.add(body);
    const wings = [1, -1].map((sd) => { const w = new THREE.Group(); w.add(new THREE.Mesh(wingGeo, birdMat), new THREE.Mesh(tipGeo, tipMat)); w.scale.set(sd, 1, 1); g.add(w); return w; });
    g.scale.setScalar(0.2); block.add(g);
    return { g, wings, cx: 3.7 + (i % 3) * 0.4, cz: 0.4 + Math.floor(i / 3) * 0.45, r: 0.3 + (i % 4) * 0.1, h: 0.55 + (i % 5) * 0.12, ph: i * 1.3, dir: i % 2 ? 1 : -1 };
  });
  const fM = new THREE.Matrix4(), fQ = new THREE.Quaternion(), fE = new THREE.Euler(), fP = new THREE.Vector3(), fS = new THREE.Vector3();
  function stepFish(P, a, t) {
    const abund = clamp((P.up - 0.12) / 0.95, 0, 1);              // 上升流越强，鱼越多
    const show = a > 0.02 && S.view === 'block';
    fishIM.visible = show; fishMat.opacity = Math.min(1, a * 1.1);
    schoolShadows.forEach((m) => m.visible = show);
    if (show) {
      SCHOOLS.forEach(([cx0, cz0, R], si) => {
        // 鱼群沿“8”字形路线整体游动，鱼头朝同一方向
        const w = 0.16 + si * 0.025, ph = si * 1.9, sg = si % 2 ? 1 : -1;
        const cx = cx0 + 0.28 * Math.sin(sg * w * t + ph), cz = cz0 + 0.16 * Math.sin(2 * (sg * w * t + ph));
        const vx = 0.28 * Math.cos(sg * w * t + ph) * sg, vz = 0.32 * Math.cos(2 * (sg * w * t + ph)) * sg;
        const hd = Math.atan2(-vz, vx), ch = Math.cos(hd), sn = Math.sin(hd);
        const sh0 = schoolShadows[si]; sh0.position.set(cx, seaH(cx, cz, t, P) + 0.004, cz); sh0.rotation.z = hd;
        const k0 = 0.4 + 0.6 * abund; sh0.scale.set(R * 3.2 * k0, R * 1.9 * k0, 1); sh0.material.opacity = a * abund;
        for (let j = 0; j < PER; j++) {
          const i = si * PER + j, f = fishSeed[i];
          const vis = clamp((abund - f.rank) * 6 + 1, 0, 1);
          const ox = (f.r * 2 - 1.35) * R * 1.25 + 0.03 * Math.sin(t * 1.3 + i), oz = Math.sin(f.a) * R * 0.55 * (1.1 - 0.5 * Math.abs(f.r * 2 - 1.35)) + 0.025 * Math.cos(t * 1.1 + i * 1.7);
          const x = cx + ox * ch + oz * sn, z = cz - ox * sn + oz * ch;
          fP.set(x, seaH(x, z, t, P) + 0.008 + f.y * 0.012, z);
          fE.set(0, hd + 0.18 * Math.sin(t * 0.9 + i * 0.7), 0.05 * Math.sin(t * 9 * f.sp + i)); fE.order = 'YXZ'; fQ.setFromEuler(fE);
          const sc = 0.14 * (0.85 + 0.3 * f.y) * vis; fS.set(sc, sc, sc);
          fM.compose(fP, fQ, fS); fishIM.setMatrixAt(i, fM);
        }
      });
      fishIM.instanceMatrix.needsUpdate = true;
    }
    // 跃鱼
    jumpers.forEach((J, k) => {
      const period = 4.2, tt = (t + J.ph * period) % (period * 1.0), jt = tt / 0.9;
      const [cx, cz] = SCHOOLS[k], x0 = cx - 0.15, z0 = cz;
      const on = show && abund > 0.35 + k * 0.15;
      J.m.visible = on && jt < 1; J.ring.visible = on && jt < 2.2;
      if (!on) return;
      const x = x0 + 0.3 * Math.min(jt, 1), base = seaH(x, z0, t, P);
      J.m.position.set(x, base + 0.32 * Math.sin(Math.PI * Math.min(jt, 1)), z0);
      J.m.rotation.set(0, 0, 1.2 * (0.5 - Math.min(jt, 1)));
      const rt = Math.max(0, jt - 0.92) / 1.3, rs = 0.05 + rt * 0.35;
      J.ring.position.set(x0 + 0.3, base + 0.006, z0); J.ring.scale.set(rs, rs, 1); J.ring.material.opacity = a * (jt < 0.92 ? 0 : (1 - rt));
    });
    // 海鸟：鱼多时成群盘旋、俯冲；厄尔尼诺时离开
    const nb = abund * birds.length;
    birds.forEach((B, i) => {
      const v = clamp(nb - i, 0, 1), on = show && v > 0.02;
      B.g.visible = on; if (!on) return;
      const ang = B.ph + t * 0.45 * B.dir, dive = Math.max(0, Math.sin(t * 0.37 + B.ph * 2.1)) ** 12;
      const x = B.cx + Math.cos(ang) * B.r, z = B.cz + Math.sin(ang) * B.r * 0.7;
      B.g.position.set(x, seaH(x, z, t, P) + B.h * (1 - 0.8 * dive) + (1 - v) * 0.8, z);
      B.g.rotation.set(0, Math.atan2(-Math.sin(ang) * B.dir, Math.cos(ang) * 0.7 * B.dir), 0.35 * B.dir);
      const flap = dive > 0.3 ? -0.9 : 0.55 * Math.sin(t * 7 + i) * (0.5 + 0.5 * Math.sin(t * 0.6 + i) ** 2);
      B.wings.forEach((w, k) => w.rotation.z = flap * (k ? -1 : 1));
      birdMat.opacity = tipMat.opacity = Math.min(1, a * 1.1);
    });
  }
  // 南方涛动
  const presHTML = (name, high) => `<b style="background:${high ? '#3d8bff' : '#ff6b4a'}">${high ? 'H' : 'L'}</b>${name} · ${high ? '气压偏高' : '气压偏低'}`;
  addLabel('pres', () => presHTML('达尔文', stateClass(S.s) === 'en'), geoAt(131, -11.8, 0.3), () => onBlock() && lab() && hlOn('so'));
  addLabel('pres', () => presHTML('塔希提（图外）', stateClass(S.s) !== 'en'), () => sh(xOfLon(210.5), Z1, 0.25), () => onBlock() && lab() && hlOn('so'));
  // 全球影响
  const tmpV = new THREE.Vector3(), camDir = new THREE.Vector3();
  for (const im of G.IMPACTS) {
    const local = globeLocal(im.lat, im.lon, GR * 1.01);
    im.L = addLabel('imp ' + im.k, `${im.ic} <b>${im.name}</b><small>${im.t}</small>`,
      () => globe.localToWorld(local.clone()),
      () => {
        if (S.view !== 'globe' || !lab() || stateClass(S.s) !== (im.sign > 0 ? 'en' : 'ln')) return false;
        globe.localToWorld(tmpV.copy(local)); camDir.copy(camera.position).sub(tmpV).normalize();
        return tmpV.normalize().dot(camDir) > 0.25;
      });
  }
  const globeTitles = { en: '厄尔尼诺 · 可能影响', ln: '拉尼娜 · 可能影响', nm: '正常年份 · 拖动滑块对比' };
  const globeStyles = { en: 'background:rgba(194,64,31,.85)', ln: 'background:rgba(31,99,201,.85)', nm: 'background:rgba(44,122,107,.85)' };
  addLabel('state', () => globeTitles[stateClass(S.s)], () => new THREE.Vector3(0, GR + 0.55, 0),
    () => S.view === 'globe' && lab(), { style: () => globeStyles[stateClass(S.s)] });

  const projV = new THREE.Vector3();
  // 优先显示讲解对象。标注不得遮住图例、步骤框和控制条，空间不够时先舍去次要地名。
  const DECL = { state: 6, pres: 5, key: 3, imp: 3, main: 2.5, geo: 2, iso: 1.5, ocean: 1, lon: 0.5 };
  const obstacles = [$('#legend'), $('#statebar'), $('#stepper'), $('#penbar')];
  const placed = [];
  function updateLabels() {
    const w = stage.clientWidth, h = stage.clientHeight, todo = [];
    const compact = w < 580 || h < 360, limited = w < 860 || h < 450;
    const budget = compact ? (S.view === 'globe' ? 5 : 7) : limited ? 14 : 30;
    placed.length = 0;
    const sr = stage.getBoundingClientRect();
    for (const box of obstacles) {
      if (box.id === 'legend' && S.step >= 0) continue;
      const r = box.getBoundingClientRect();
      if (r.width && r.height) placed.push({ x: r.x - sr.x + r.width / 2, y: r.y - sr.y + r.height / 2, hw: r.width / 2, hh: r.height / 2 });
    }
    for (const L of labels) {
      if (L.pr === undefined) {
        L.pr = L.opts.priority || Math.max(...Array.from(L.el.classList, (k) => DECL[k] || 0));
      }
      if (!L.visFn() || (compact && L.pr < 3) || (limited && L.pr < 1)) {
        L.el.classList.add('hide'); L.oy = 0; continue;
      }
      if (typeof L.html === 'function' || L.opts.brief) {
        const s = typeof L.html === 'function' ? L.html() : (limited ? L.opts.brief : L.html);
        if (s !== L.last) { L.el.innerHTML = s; L.last = s; L.wh = null; }
      }
      if (L.opts.style) { const st = L.opts.style(); if (st !== L.lastStyle) { L.el.style.cssText += ';' + st; L.lastStyle = st; } }
      if (L.opts.color && !L.colored) { L.el.style.color = L.opts.color; L.colored = true; }
      projV.copy(L.posFn()).project(camera);
      if (Math.abs(projV.z) > 1 || Math.abs(projV.x) > 1 || Math.abs(projV.y) > 1) { L.el.classList.add('hide'); continue; }
      L.sx = (projV.x + 1) / 2 * w; L.sy = (1 - projV.y) / 2 * h;
      todo.push(L);
    }
    todo.sort((a, b) => b.pr - a.pr);
    const hit = (x, y, hw, hh) => placed.some((r) => Math.abs(r.x - x) < r.hw + hw && Math.abs(r.y - y) < r.hh + hh);
    let count = 0;
    for (const L of todo) {
      if (count >= budget) { L.el.classList.add('hide'); continue; }
      if (!L.wh) L.wh = [L.el.offsetWidth / 2 + 3, L.el.offsetHeight / 2 + 2];
      const [hw, hh] = L.wh, st = hh * 2 + 1;
      const x = clamp(L.sx, hw, w - hw);
      const tries = L.pr >= 3 ? [0, -st, st, -2 * st, 2 * st] : [0];
      const ty = tries.find((d) => L.sy + d > hh && L.sy + d < h - hh && !hit(x, L.sy + d, hw, hh));
      if (ty === undefined || hw * 2 > w || (L.pr < 3 && Math.abs(x - L.sx) > 8)) { L.el.classList.add('hide'); continue; }
      L.oy = L.el.classList.contains('hide') ? ty : (L.oy || 0) + (ty - (L.oy || 0)) * 0.3;
      placed.push({ x, y: L.sy + ty, hw, hh }); count++;
      L.el.style.transform = `translate(${x.toFixed(1)}px,${(L.sy + L.oy).toFixed(1)}px) translate(-50%,-50%)`;
      L.el.classList.remove('hide');
    }
  }
  // ------------------------------------------------------------------ 图层透明度（单独演示 / 形成过程时突出相关图层）
  const isFocus = (id) => S.focus === id;
  function layerTarget(k) {
    if (k === 'labels') return S.layers.labels ? 1 : 0;
    const hl = S.focus ? FBY[S.focus].layers : (S.hl && S.hl.length ? S.hl : null);
    if (hl) return hl.includes(k) ? 1 : (S.layers[k] ? 0.12 : 0);
    return S.layers[k] ? 1 : 0;
  }
  function updateAlphas(dt) {
    for (const k of Object.keys(ALPHA)) {
      const t = layerTarget(k), d = t - ALPHA[k];
      ALPHA[k] = Math.abs(d) < 0.01 ? t : ALPHA[k] + d * Math.min(1, dt * 5);
    }
    thermoMat.opacity = 0.95 * ALPHA.thermo; thermoLine.visible = ALPHA.thermo > 0.02;
  }

  // ------------------------------------------------------------------ 相机
  const POSES = {
    def: { pos: [0.6, 3.9, 12.6], tgt: [0, 0.3, 0] },
    trade: { pos: [0, 8.2, 6.8], tgt: [0, -0.2, 0] },
    warm: { pos: [-3.2, 3.0, 8.0], tgt: [-2.4, -0.4, 0.6] },
    upwell: { pos: [4.6, 1.5, 7.6], tgt: [3.4, -0.7, 1.2] },
    thermo: { pos: [0, 0.2, 10.4], tgt: [0, -1.0, 1.6] },
    walker: { pos: [0, 2.4, 11.2], tgt: [0, 0.9, 0] },
    so: { pos: [0.6, 3.9, 12.6], tgt: [0, 0.3, 0] },
    globe: { pos: [0, 1.4, 7.6], tgt: [0, 0, 0] },
  };
  // 手机竖屏按可用宽度退后，横屏按扣去底栏后的高度取景。地球与长条剖面分别适配。
  let usableScale = 1;
  const fitScale = () => S.view === 'globe'
    ? Math.max(1.16 * usableScale, 0.98 / camera.aspect)
    : Math.max(usableScale, 1.66 / camera.aspect + 0.16);
  function pose(key) {
    const p = POSES[key] || POSES.def, f = fitScale(), tgt = new THREE.Vector3(...p.tgt);
    return { pos: new THREE.Vector3(...p.pos).sub(tgt).multiplyScalar(f).add(tgt), tgt };
  }
  let camTween = null;
  function tweenCam(p, dur = 1.1) { camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: p.pos, t1: p.tgt, t: 0, dur }; }
  function applyControlLimits() {
    if (S.view === 'block') { controls.minAzimuthAngle = -1.2; controls.maxAzimuthAngle = 1.2; controls.maxPolarAngle = 1.62; controls.minDistance = 4; controls.maxDistance = Math.max(26, 18 * fitScale()); }
    else { controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity; controls.maxPolarAngle = Math.PI; controls.minDistance = 3.2; controls.maxDistance = Math.max(16, 11 * fitScale()); }
  }

  // ------------------------------------------------------------------ 视图切换
  let globeIn = 0;
  function setView(v, camKey) {
    if (S.view !== v) { S.view = v; globeIn = 0; }
    block.visible = v === 'block'; globe.visible = v === 'globe';
    $('#lgSym').hidden = v === 'globe';
    $('#lgSym').style.display = v === 'globe' ? 'none' : '';
    applyControlLimits();
    document.querySelectorAll('#segView button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    tweenCam(pose(camKey || (v === 'globe' ? 'globe' : (S.focus || 'def'))));
    renderInfo(true);
  }

  // ------------------------------------------------------------------ 状态控制
  const slider = $('#stateSlider');
  function setStateTarget(v, instant) { S.sTarget = clamp(v, -1, 1); if (instant) S.s = S.sTarget; }
  // 滑块展示的是空间分布示意。用区均距平选教学情景，真实事件还需持续观测。
  function stateClass(s) {
    const i = s >= 0 ? s * meanEN : -s * meanLN;
    const displayed = Number(i.toFixed(2));
    return displayed >= 0.5 ? 'en' : displayed <= -0.5 ? 'ln' : 'nm';
  }
  const stateButtons = document.querySelectorAll('#segState button');
  const stateNames = { en: '厄尔尼诺', ln: '拉尼娜', nm: '正常年份' };
  const stateCodes = { en: 1, ln: -1, nm: 0 };
  function updateReadout() {
    const P = S.p, idx = nino34(P), cls = stateClass(S.s);
    const east = surfaceFlow(P, 0) > 0;
    const key = cls + idx.toFixed(2) + east;
    if (key !== updateReadout.k) {
      updateReadout.k = key;
      $('#statebar').dataset.st = cls;
      const chain = {
        nm: ['信风较强', '暖水向西堆积', '秘鲁沿岸冷水上涌', '西雨东干'],
        en: ['信风减弱', east ? '暖水向东回流' : '暖水西流减弱', '上升流减弱', '东部多雨风险上升'],
        ln: ['信风增强', '暖水向西堆积', '上升流增强', '西部多雨风险上升'],
      }[cls];
      $('#stateReadout').innerHTML = `<div class="chain ${cls}">${chain.map((c) => `<span>${c}</span>`).join('<i>→</i>')}</div>` +
        `<div class="idx">Niño3.4 区距平 ≈ <b>${idx > 0 ? '+' : ''}${idx.toFixed(2)}℃</b> · <span class="${cls}">${stateNames[cls]}示意</span><small> 单幅图不能判定事件</small></div>`;
      stateButtons.forEach((b) => {
        const active = +b.dataset.s === stateCodes[cls];
        b.classList.toggle('on', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }
    if (!S.sDragging) slider.value = S.s;
  }
  function manualState(s, dragging = false) {
    if (S.step >= 0) closeSteps();
    stopCycle();
    S.sDragging = dragging;
    setStateTarget(s, dragging);
  }
  slider.addEventListener('input', () => manualState(+slider.value, true));
  slider.addEventListener('change', () => { S.sDragging = false; });
  slider.addEventListener('pointercancel', () => { S.sDragging = false; });
  stateButtons.forEach((b) => b.onclick = () => manualState(+b.dataset.s));
  // 自动循环：正常 → 厄尔尼诺 → 正常 → 拉尼娜 → …
  const CYC = [0, 1, 0, -1];
  function stopCycle() {
    if (S.cycle) S.sTarget = S.s;
    S.cycle = null;
    $('#cyclePlay').textContent = '▶';
    $('#cyclePlay').setAttribute('aria-pressed', 'false');
  }
  $('#cyclePlay').onclick = () => {
    if (S.cycle) { stopCycle(); return; }
    if (S.step >= 0) closeSteps();
    const i = S.s > 0.05 ? 2 : S.s < -0.05 ? 0 : 1;
    S.sDragging = false;
    S.cycle = { i, hold: 0 }; setStateTarget(CYC[i]);
    $('#cyclePlay').textContent = '❚❚';
    $('#cyclePlay').setAttribute('aria-pressed', 'true');
  };
  // ------------------------------------------------------------------ 单独演示
  function setFocus(id, keepCam) {
    S.focus = id || null; S.hl = null;
    syncToggles();
    document.querySelectorAll('#listFocus button').forEach((b) => b.classList.toggle('on', b.dataset.id === S.focus));
    if (S.focus && S.view !== 'block') setView('block', S.focus);
    else if (!keepCam && S.view === 'block') tweenCam(pose(S.focus || 'def'));
    renderInfo(true);
  }
  G.FOCUS.forEach((f) => {
    const b = document.createElement('button'); b.dataset.id = f.id;
    b.style.setProperty('--fc', f.color); b.innerHTML = `<i style="background:${f.color}"></i>${f.name}`;
    b.onclick = () => { if (S.step >= 0) closeSteps(); setFocus(S.focus === f.id ? null : f.id); };
    $('#listFocus').appendChild(b);
  });
  $('#btnClearFocus').onclick = () => { if (S.step >= 0) closeSteps(); setFocus(null); };

  // ------------------------------------------------------------------ 讲解面板
  const info = $('#infoPanel');
  let infoKey = '';
  function renderInfo(force) {
    const c = stateClass(S.s), onset = c === 'en' && surfaceFlow(params(S.s), 0) <= 0;
    const key = (S.focus || '') + '|' + c + '|' + S.view + '|' + onset;
    if (!force && key === infoKey) return; infoKey = key;
    let h = '<div class="info">';
    if (S.focus) {
      const f = FBY[S.focus];
      h += `<h2><i style="background:${f.color}"></i>${f.name}</h2><div class="badges">${f.badges.map((b) => `<span>${b}</span>`).join('')}</div><dl>`;
      for (const [t, d] of f.dl) h += `<dt>${t}</dt><dd>${d}</dd>`;
      h += '</dl><p class="src">提示：拖动底部滑块，观察它在厄尔尼诺 / 拉尼娜时如何变化。</p>';
      h += '<button class="replay" id="infoBack">← 返回总览</button>';
    } else {
      const T = {
        nm: ['正常年份', '#40b39b', ['信风较强', '西暖东冷', '西太平洋多雨'], '正常年份，<b>信风</b>把赤道太平洋表层暖水吹向西边：西太平洋形成<b>暖池</b>、多雨；东太平洋（秘鲁沿岸）<b>冷水上涌</b>，干燥少雨、渔业丰富。'],
        en: ['厄尔尼诺', '#ff8a3d', ['信风减弱', '中东太平洋增温', '上升区东移'], onset
          ? '信风减弱，表层暖水向西流动的速度下降，赤道中东太平洋海温偏高。继续向右拖动，观察赤道附近何时出现向东的回流。'
          : '<b>厄尔尼诺</b>（西班牙语“圣婴”）期间，信风减弱，暖水东移，赤道中东太平洋海温<b>异常升高</b>。上升流减弱，沃克环流减弱、上升区东移，可能影响全球多地气候。'],
        ln: ['拉尼娜', '#4dabf7', ['信风增强', '东太平洋异常降温', '与厄尔尼诺相反'], '<b>拉尼娜</b>（"圣女"）：信风增强，赤道中东太平洋海温<b>异常降低</b>，上升流更强，沃克环流增强，与厄尔尼诺相反。'],
      }[c];
      h += `<h2><i style="background:${T[1]}"></i>${T[0]}</h2><div class="badges">${T[2].map((b) => `<span>${b}</span>`).join('')}</div>`;
      h += `<div class="intro">${T[3]}</div>`;
      if (S.view === 'globe') h += '<div class="card"><h4>🌐 全球影响</h4><p>标签展示各地可能出现的变化，具体影响会随季节和事件而变化。选择“海温距平”，可观察偏暖（红）和偏冷（蓝）的海区。</p></div>';
      h += '<div class="card"><h4>三种状态对比</h4><p>以下为常见情况，实际影响因地区、季节和事件而异。</p><table class="cmp"><tr><th></th><th>正常</th><th>厄尔尼诺</th><th>拉尼娜</th></tr>';
      for (const r of G.COMPARE) h += `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="en">${r[2]}</td><td class="ln">${r[3]}</td></tr>`;
      h += '</table></div>';
      h += `<div class="card"><h4>对我国的影响</h4><div class="china"><div><b style="color:#ffb38f">${G.CHINA.en[0]}</b>${G.CHINA.en[1]}</div><div><b style="color:#9fd0ff">${G.CHINA.ln[0]}</b>${G.CHINA.ln[1]}</div></div></div>`;
      h += '<div class="card"><h4>怎样判定一次事件？</h4><p>先算出 <b>Niño3.4 区</b>（5°N–5°S，170°W–120°W）的平均海表温度与常年同期的差值。按我国 <a href="https://std.samr.gov.cn/gfs/search/gfsDetailed?id=995B6B3BFBABE80EE05397BE0A0AFB6A" target="_blank" rel="noopener">GB/T 33666—2017</a>，指数的 <b>3 个月滑动平均</b>连续至少 <b>5 个月</b>达到 +0.5℃ 或以上，判定为厄尔尼诺事件。连续至少 5 个月达到 −0.5℃ 或以下，判定为拉尼娜事件。</p><p>滑块只演示不同强度下的空间分布，没有时间序列。</p></div>';
      h += `<div class="card live"><h4>${G.LIVE.title}</h4>${G.LIVE.paras.map((p) => `<p>${p}</p>`).join('')}<div class="src">来源　${G.LIVE.src.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join('、')}</div><a class="livebtn" href="${G.LIVE.liveUrl}" target="_blank" rel="noopener" title="${G.LIVE.liveTip}">🌐 查看实时海温</a><div class="src">${G.LIVE.liveTip}。</div></div>`;
    }
    h += '</div>';
    info.innerHTML = h;
    const back = $('#infoBack'); if (back) back.onclick = () => setFocus(null);
  }

  // ------------------------------------------------------------------ 形成过程
  const STEP_CAM = ['trade', 'def', 'walker', 'def', 'def', 'globe', 'def'];
  function applyStep(i) {
    const st = G.STEPS[i]; S.step = i;
    stopCycle(); S.focus = null; document.querySelectorAll('#listFocus button').forEach((b) => b.classList.remove('on'));
    S.hl = st.hl; S.sDragging = false; setStateTarget(st.s); syncToggles();
    $('#stepTitle').textContent = st.title; $('#stepText').innerHTML = st.text;
    $('#stepDots').querySelectorAll('span').forEach((d, k) => d.classList.toggle('on', k === i));
    $('#stepPrev').disabled = i === 0; $('#stepNext').textContent = i === G.STEPS.length - 1 ? '完成 ✓' : '下一步 ›';
    if (st.view !== S.view) setView(st.view, STEP_CAM[i]); else tweenCam(pose(STEP_CAM[i]));
    renderInfo(true);
  }
  function openSteps() { $('#stepper').classList.remove('hidden'); applyStep(0); }
  function closeSteps() { S.step = -1; S.hl = null; $('#stepper').classList.add('hidden'); syncToggles(); renderInfo(true); }
  G.STEPS.forEach((s, i) => { const d = document.createElement('span'); d.title = s.title; d.onclick = () => applyStep(i); $('#stepDots').appendChild(d); });
  $('#btnSteps').onclick = () => { setFocus(null, true); openSteps(); };
  $('#stepPrev').onclick = () => { if (S.step > 0) applyStep(S.step - 1); };
  $('#stepNext').onclick = () => { if (S.step < G.STEPS.length - 1) applyStep(S.step + 1); else closeSteps(); };
  $('#stepClose').onclick = () => closeSteps();
  // 讲解框：按住标题栏拖动，四角缩放，双击复位
  (() => {
    const box = $('#stepper'), head = box.querySelector('.stephead');
    let drag = null;
    const place = (x, y) => {
      const W = stage.clientWidth, H = stage.clientHeight, w = box.offsetWidth, h = box.offsetHeight;
      x = clamp(x, 4, Math.max(4, W - w - 4)); y = clamp(y, 4, Math.max(4, H - h - 4));
      box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.transform = 'none';
    };
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = box.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: sr.left, sy: sr.top };
      head.setPointerCapture(e.pointerId); box.classList.add('dragging'); e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => { if (drag) place(e.clientX - drag.sx - drag.dx, e.clientY - drag.sy - drag.dy); });
    const end = () => { drag = null; box.classList.remove('dragging'); };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
    head.addEventListener('dblclick', (e) => { if (e.target.closest('button')) return; box.style.left = box.style.top = box.style.transform = ''; applySize(1, null); });
    new ResizeObserver(() => { if (box.style.transform === 'none') place(box.offsetLeft, box.offsetTop); }).observe(stage);
    let sz = 1, wPx = null;
    try {
      sz = clamp(+localStorage.getItem('enStepZoom') || 1, 0.6, 2.2);
      wPx = +localStorage.getItem('enStepWidth') || null;
    } catch (e) { /* 禁止本地存储时使用默认讲解框 */ }
    const applySize = (z, w) => {
      sz = clamp(z, 0.6, 2.2); box.style.setProperty('--sz', sz);
      wPx = w ? clamp(w, 260, stage.clientWidth - 8) : null;
      box.style.width = wPx ? wPx + 'px' : '';
      try { localStorage.setItem('enStepZoom', sz); wPx ? localStorage.setItem('enStepWidth', wPx) : localStorage.removeItem('enStepWidth'); } catch (e) {}
    };
    applySize(sz, wPx);
    box.querySelectorAll('.rz').forEach((hd) => {
      hd.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const sr = stage.getBoundingClientRect(), r = box.getBoundingClientRect();
        const st = { mode: hd.dataset.rz, x: e.clientX, y: e.clientY, w: r.width, h: r.height, z: sz, left: r.left - sr.left, top: r.top - sr.top, right: r.right - sr.left, bottom: r.bottom - sr.top };
        box.style.left = st.left + 'px'; box.style.top = st.top + 'px'; box.style.transform = 'none';
        box.classList.add('resizing'); hd.setPointerCapture(e.pointerId);
        const move = (ev) => {
          const dx = ev.clientX - st.x, dy = ev.clientY - st.y, m = st.mode;
          if (m === 'e' || m === 'w') { applySize(sz, st.w + (m === 'e' ? dx : -dx)); if (m === 'w') box.style.left = (st.right - box.offsetWidth) + 'px'; return; }
          const sx = m.includes('e') ? 1 : -1, sy = m.includes('s') ? 1 : -1;
          const grow = (dx * sx * st.w + dy * sy * st.h) / (st.w * st.w + st.h * st.h);
          const f = clamp(1 + grow, 0.6 / st.z, 2.2 / st.z);
          applySize(st.z * f, st.w * f);
          const w = box.offsetWidth, h = box.offsetHeight;
          box.style.left = (sx > 0 ? st.left : st.right - w) + 'px'; box.style.top = (sy > 0 ? st.top : st.bottom - h) + 'px';
        };
        const up = () => { hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); box.classList.remove('resizing'); place(box.offsetLeft, box.offsetTop); };
        hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
      });
    });
    box.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); const f = e.deltaY < 0 ? 1.1 : 1 / 1.1; applySize(sz * f, wPx ? wPx * f : null); if (box.style.transform === 'none') place(box.offsetLeft, box.offsetTop); }, { passive: false });
    $('#stepFold').onclick = () => { const f = box.classList.toggle('folded'); $('#stepFold').textContent = f ? '▢' : '—'; };
  })();

  // ------------------------------------------------------------------ 其他 UI
  function syncToggles() {
    document.querySelectorAll('#toggles input').forEach((i) => {
      const a = layerTarget(i.dataset.l);
      i.checked = a > 0.5;
      i.indeterminate = a > 0 && !i.checked;
    });
  }
  document.querySelectorAll('#toggles input').forEach((i) => i.onchange = () => {
    const k = i.dataset.l, checked = i.checked;
    if (k !== 'labels') {
      if (S.step >= 0) closeSteps();
      if (S.focus) setFocus(null, true);
    }
    S.layers[k] = checked;
    syncToggles();
  });
  $('#speed').oninput = (e) => { S.speed = +e.target.value; $('#speedVal').textContent = S.speed.toFixed(1) + '×'; };
  document.querySelectorAll('#segView button').forEach((b) => b.onclick = () => { if (S.step >= 0) closeSteps(); if (b.dataset.v === 'globe') setFocus(null, true); setView(b.dataset.v); });
  function setSst(m) {
    S.sst = m; document.querySelectorAll('#segSst button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    const anom = m === 'anom', stops = anom ? ANOM : ABS;
    const lo = stops[0][0], hi = stops[stops.length - 1][0];
    const pct = (v) => ((v - lo) / (hi - lo) * 100).toFixed(2) + '%';
    const colors = stops.map(([v, c]) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')}) ${pct(v)}`);
    $('#cbar').style.background = `linear-gradient(90deg,${colors.join(',')})`;
    const ticks = anom ? [-3, -1.5, 0, 1.5, 3] : [2, 10, 18, 25, 31];
    const tickBox = $('#cticks');
    tickBox.style.position = 'relative'; tickBox.style.height = '1.4em';
    tickBox.innerHTML = ticks.map((v) => {
      const edge = v === lo ? '≤' : v === hi ? '≥' : '';
      const shift = v === lo ? 0 : v === hi ? -100 : -50;
      const label = (anom && v > 0 ? '+' : '') + String(v).replace('-', '−');
      return `<span style="position:absolute;left:${pct(v)};transform:translateX(${shift}%)">${edge}${label}</span>`;
    }).join('');
    $('#lgTitle').textContent = anom ? '海温距平 (℃) · 相对常年' : '海温 (℃) · 示意';
  }
  document.querySelectorAll('#segSst button').forEach((b) => b.onclick = () => setSst(b.dataset.m));
  $('#btnReset').onclick = () => {
    S.focus = null; S.sDragging = false; S.paused = false; S.speed = 1;
    $('#speed').value = 1; $('#speedVal').textContent = '1.0×';
    globe.rotation.y = Math.PI / 2;
    closeSteps(); stopCycle(); S.layers = Object.assign({}, LAYERS0); syncToggles(); setSst('abs');
    setStateTarget(0); document.querySelectorAll('#listFocus button').forEach((b) => b.classList.remove('on'));
    setView('block', 'def');
  };
  $('#btnLeft').onclick = () => { $('#leftPanel').classList.toggle('open'); info.classList.remove('open'); };
  $('#btnRight').onclick = () => { info.classList.toggle('open'); $('#leftPanel').classList.remove('open'); };

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === 'Space') { e.preventDefault(); if (S.step >= 0) closeSteps(); if (S.focus) setFocus(null, true); setView(S.view === 'block' ? 'globe' : 'block'); }
    else if (e.key === 'Escape') { if (!$('#quiz').classList.contains('hidden')) $('#quiz').classList.add('hidden'); else if (S.step >= 0) closeSteps(); else setFocus(null); }
    else if (e.key === 'ArrowRight' && S.step >= 0) { e.preventDefault(); $('#stepNext').click(); }
    else if (e.key === 'ArrowLeft' && S.step >= 0) { e.preventDefault(); $('#stepPrev').click(); }
    else if (e.key === '1' || e.key === '2' || e.key === '3') manualState(+e.key - 2);
  });

  // ------------------------------------------------------------------ 两侧面板：拖动调宽 / 收起展开
  (() => {
    const layout = document.querySelector('.layout');
    const KEY = 'enPanelW', MIN = 190, SNAP = 110, STAGE_MIN = 420;
    let st = {};
    try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
    const curW = (side) => (side === 'l' ? $('#leftPanel') : info).getBoundingClientRect().width;
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    function apply() {
      for (const side of ['l', 'r']) {
        const v = side === 'l' ? '--lw' : '--rw';
        if (st[side]) layout.style.setProperty(v, st[side] + 'px'); else layout.style.removeProperty(v);
        layout.classList.toggle(side + 'c', !!st[side + 'c']);
        const closed = !!st[side + 'c'];
        layout.querySelector('.gutter.' + side + ' .knob').textContent = side === 'l' ? (closed ? '›' : '‹') : (closed ? '‹' : '›');
      }
    }
    function maxW(side) { const other = side === 'l' ? (st.rc ? 0 : curW('r')) : (st.lc ? 0 : curW('l')); return Math.max(MIN, Math.min(640, layout.clientWidth - other - STAGE_MIN)); }
    function toggle(side) { st[side + 'c'] = !st[side + 'c']; save(); apply(); }
    layout.querySelectorAll('.gutter').forEach((g) => {
      const side = g.dataset.side, tip = g.querySelector('.wtip');
      g.querySelector('.knob').addEventListener('click', (e) => { e.stopPropagation(); if (!g.moved) toggle(side); });
      g.querySelector('.knob').addEventListener('pointerdown', (e) => e.stopPropagation());
      g.addEventListener('dblclick', (e) => { if (e.target.closest('.knob')) return; delete st[side]; delete st[side + 'c']; save(); apply(); });
      g.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); g.setPointerCapture(e.pointerId);
        const r = layout.getBoundingClientRect();
        g.classList.add('drag'); document.body.classList.add('colresize'); g.moved = false;
        const move = (ev) => {
          let w = side === 'l' ? ev.clientX - r.left : r.right - ev.clientX; g.moved = true;
          if (w < SNAP) { st[side + 'c'] = true; tip.textContent = '松开收起'; }
          else { st[side + 'c'] = false; w = Math.round(Math.min(maxW(side), Math.max(MIN, w))); st[side] = w; tip.textContent = w + ' px'; }
          apply();
        };
        const up = () => {
          g.classList.remove('drag'); document.body.classList.remove('colresize');
          g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
          save(); setTimeout(() => { g.moved = false; }, 0);
        };
        g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      });
    });
    window.addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('input,textarea')) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === '[' || e.code === 'BracketLeft') toggle('l'); else if (e.key === ']' || e.code === 'BracketRight') toggle('r');
    });
    window.addEventListener('resize', () => { for (const s2 of ['l', 'r']) if (st[s2] && st[s2] > maxW(s2)) { st[s2] = maxW(s2); apply(); } });
    apply();
    window.__panels = { st, apply, toggle };
  })();

  // ------------------------------------------------------------------ 尺寸
  let lastSize = [0, 0, 0];
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const bottom = Math.min($('#statebar').offsetHeight + 16, h * 0.4);
    // 默认位置的步骤框参与构图。横屏手机在左侧单独显示步骤框。
    const guide = $('#stepper');
    const top = guide.offsetHeight && guide.offsetLeft >= 0
      ? Math.min(guide.offsetHeight + 15, h * 0.35) : (w < 600 && h > 460 ? 42 : 0);
    if (!w || !h || (w === lastSize[0] && h === lastSize[1] && bottom === lastSize[2] && top === lastSize[3])) return;
    const f0 = lastSize[0] ? fitScale() : 0;
    if (w !== lastSize[0] || h !== lastSize[1]) renderer.setSize(w, h, false);
    lastSize = [w, h, bottom, top];
    usableScale = h / Math.max(h - bottom - top, 0.45 * h);
    camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);
    applyControlLimits();
    if (f0) {
      const ratio = fitScale() / f0;
      camera.position.sub(controls.target).multiplyScalar(ratio).add(controls.target);
      if (camTween) {
        camTween.p0.sub(camTween.t0).multiplyScalar(ratio).add(camTween.t0);
        camTween.p1.sub(camTween.t1).multiplyScalar(ratio).add(camTween.t1);
      }
    }
    labels.forEach((L) => { L.wh = null; });
  }
  const stageObserver = new ResizeObserver(resize);
  stageObserver.observe(stage);
  stageObserver.observe($('#statebar'));
  stageObserver.observe($('#stepper'));
  resize();

  // ------------------------------------------------------------------ 主循环
  { const p = pose('def'); camera.position.copy(p.pos); controls.target.copy(p.tgt); }
  applyControlLimits(); setSst('abs'); syncToggles();
  S.p = params(0); renderInfo(true);
  let last = performance.now();
  function frame(now) {
    const realDt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    const dt = S.paused ? 0 : realDt * S.speed;
    S.time += dt;

    // 状态过渡
    if (!S.sDragging && S.s !== S.sTarget) {
      const d = S.sTarget - S.s, st = (S.cycle ? dt : realDt) * 0.6;
      S.s = Math.abs(d) <= st ? S.sTarget : S.s + Math.sign(d) * st;
    }
    if (S.cycle && S.s === S.sTarget) {
      S.cycle.hold += dt;
      if (S.cycle.hold > 2.6) { S.cycle.i = (S.cycle.i + 1) % CYC.length; S.cycle.hold = 0; setStateTarget(CYC[S.cycle.i]); }
    }
    const P = S.p = params(S.s);
    updateReadout(); renderInfo(false);
    updateAlphas(realDt);

    if (camTween) {
      camTween.t += realDt / camTween.dur; const k = ease(Math.min(1, camTween.t));
      camera.position.lerpVectors(camTween.p0, camTween.p1, k); controls.target.lerpVectors(camTween.t0, camTween.t1, k);
      if (camTween.t >= 1) camTween = null;
    }
    controls.enabled = !camTween;
    controls.update();

    if (S.view === 'block') {
      updateSurface(P);
      stepWalker(walkerE, conesE, P.xr, 4.5, P.wE, ALPHA.walker * clamp(P.wE, 0, 1.3) / 1.3 * 1.15, dt);
      stepWalker(walkerW, conesW, P.xr, -4.6, P.wW, ALPHA.walker * ss(0.15, 0.7, P.wW), dt);
      stepArrows(P, ALPHA.trade);
      stepCurrent(P, ALPHA.current, dt);
      stepUpwell(P, ALPHA.upwell, dt);
      stepWeather(P, ALPHA.weather, dt);
      stepFish(P, ALPHA.fish, S.time);
    } else {
      stepFish(P, 0, S.time);
      drawGlobe(P);
      globeIn = Math.min(1, globeIn + realDt * 2.2); const gs = 0.75 + 0.25 * ease(globeIn); globe.scale.setScalar(gs);
      if (!camTween && S.step < 0 && !controls._dragging) globe.rotation.y += dt * 0.02;
    }
    renderer.render(scene, camera);
    updateLabels();
    requestAnimationFrame(frame);
  }
  canvas.addEventListener('pointerdown', () => { controls._dragging = true; });
  window.addEventListener('pointerup', () => { controls._dragging = false; });
  requestAnimationFrame(frame);

  window.__app = {
    S, ALPHA, camera, controls, renderer, scene, globe, params, nino34, stateClass, sstNormal, anomAt, isoAt,
    thermoD, tProfile, seaH, seaBase, windAt, surfaceFlow, atDepth, sectionY, ABS, sample,
    setStateTarget, setView, setFocus, applyStep, closeSteps, setSst, stopCycle,
  };
})();
