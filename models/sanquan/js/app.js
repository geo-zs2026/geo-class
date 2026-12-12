/* =====================================================================
 * 三圈环流与气压带、风带 —— 交互模型主程序
 * 立体（球面）与平面（等经纬度展开 + 纬向剖面）之间连续形变
 * ===================================================================== */
(function () {
  'use strict';
  const G = window.GEO;
  const D2R = Math.PI / 180;
  const HC = 0.30;              // 环流剖面高度（相对地球半径，已夸大）
  const $ = (s) => document.querySelector(s);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const hexRGB = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const PBY = Object.fromEntries(G.PRESSURE.map(p => [p.id, p]));
  const WBY = Object.fromEntries(G.WIND.map(w => [w.id, w]));
  const CBY = Object.fromEntries(G.CELLS.map(c => [c.id, c]));

  // ------------------------------------------------------------------ 状态
  const S = {
    morph: 0, morphTarget: 0, e: 0, k: 1, morphDragging: false,
    rot: 0, rotDisp: 0,
    month: 4, seasonOn: false, delta: 0, seasonPlaying: false,
    hemi: 'G', focus: null, focusTime: 0, speed: 1, paused: false, time: 0,
    layers: { pressure: true, winds: true, arrows: true, cells: true, labels: true, grid: true, tropics: false, rotate: false, weather: true },
    view: null, step: -1, camAz: 0, silZ: 0.2, silR: 0.98,
    geoKey: ''
  };
  const FULL_VIEW = () => ({ cells: 'three', cellSet: new Set(['low', 'mid', 'high']), pressureSet: new Set(['eq', 'sth', 'spl', 'ph']), winds: true, deflect: false, singleFade: false });
  S.view = FULL_VIEW();

  // ------------------------------------------------------------------ 渲染器
  const stage = $('#stage');
  const canvas = $('#scene');
  // 部分旧电脑关闭了硬件加速。无法创建绘图上下文时，由课堂工具显示离线视频。
  const attrs = { antialias: true, alpha: true };
  const context = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
  if (!context) return;
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...attrs });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 200);
  scene.add(camera);
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.7;
  controls.maxDistance = 160;
  controls.rotateSpeed = 0.6;

  scene.add(new THREE.AmbientLight(0xffffff, 0.72));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55);
  sun.position.set(-2, 2, 3);
  camera.add(sun);

  const earthGroup = new THREE.Group(); scene.add(earthGroup);
  const cellGroup = new THREE.Group(); scene.add(cellGroup);

  // ------------------------------------------------------------------ 坐标映射
  // 球面 ↔ 平面：以曲率 k 弯曲（k=1 单位球，k→0 平面），正面中心点固定
  function surf(lon, lat, h, o, i) {
    const k = Math.max(S.k, 1e-4), rho = 1 / k;
    const lam = lon * D2R * k, phi = lat * D2R * k, r = rho + h, cp = Math.cos(phi);
    o[i] = r * cp * Math.sin(lam);
    o[i + 1] = r * Math.sin(phi);
    o[i + 2] = r * cp * Math.cos(lam) - rho + 1;
  }
  // 纬向剖面坐标（cellGroup 局部）：球面时位于侧缘经线平面，平面时位于地图右侧（side=-1 为左侧）
  const PX0 = Math.PI + 0.32, PW = 1.75;
  function prof(side, lat, h, o, i) {
    // 球面时剖面放在相机可见轮廓（silhouette）所在平面，使“地面线”与地球边缘重合
    const e = S.e, r = S.silR + h, a = lat * D2R;
    const sx = side * r * Math.cos(a), sy = r * Math.sin(a);
    const px = side > 0 ? PX0 + (h / HC) * PW : -Math.PI - 0.08 - h * 1.2;
    o[i] = lerp(sx, px, e); o[i + 1] = lerp(sy, a, e); o[i + 2] = lerp(S.silZ, 1, e);
  }
  const _t = [0, 0, 0];
  const v3 = (arr) => new THREE.Vector3(arr[0], arr[1], arr[2]);

  // 当前（含季节移动）纬度范围
  function pressRange(id, H) {
    const p = PBY[id], d = S.delta, s = H === 'S' ? -1 : 1;
    if (id === 'eq') return [-p.half + d, p.half + d];
    if (id === 'ph') { const lo = s * (90 - p.half) + d; return s > 0 ? [lo, 90] : [-90, lo]; }
    const c = s * p.center + d; return [c - p.half, c + p.half];
  }
  function windRange(id, H) {
    const w = WBY[id], d = S.delta, s = H === 'S' ? -1 : 1;
    const a = s * w.lat0 + d, b = s * w.lat1 + d; return [Math.min(a, b), Math.max(a, b)];
  }
  const pCenter = (id, H) => { const r = pressRange(id, H); return id === 'ph' ? (H === 'S' ? -90 : 90) : (r[0] + r[1]) / 2; };

  // ------------------------------------------------------------------ 地球
  function makeEarthTexture() {
    const W = 4096, H = 2048, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#1b3a5e'); grd.addColorStop(0.5, '#0f3d6e'); grd.addColorStop(1, '#1b3a5e');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    const X = (lon) => (lon + 180) / 360 * W, Y = (lat) => (90 - lat) / 180 * H;
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 2;
    for (let lon = -180; lon <= 180; lon += 15) { g.beginPath(); g.moveTo(X(lon), 0); g.lineTo(X(lon), H); g.stroke(); }
    for (let lat = -75; lat <= 75; lat += 15) { g.beginPath(); g.moveTo(0, Y(lat)); g.lineTo(W, Y(lat)); g.stroke(); }
    g.fillStyle = '#6d8a62'; g.strokeStyle = 'rgba(225,240,205,0.7)'; g.lineWidth = 2.4; g.lineJoin = 'round';
    for (const ring of window.LAND_RINGS) {
      g.beginPath();
      for (let i = 0; i < ring.length; i += 2) { const x = X(ring[i]), y = Y(ring[i + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.fill(); g.stroke();
    }
    // 南极洲底边填满
    g.fillStyle = '#c9d6e3'; g.fillRect(0, Y(-86), W, H - Y(-86));
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }
  const NX = 180, NY = 90;
  const earthGeo = new THREE.BufferGeometry();
  const ePos = new Float32Array((NX + 1) * (NY + 1) * 3), eNor = new Float32Array(ePos.length), eUV = new Float32Array((NX + 1) * (NY + 1) * 2);
  const eIdx = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const n = j * (NX + 1) + i; eUV[n * 2] = i / NX; eUV[n * 2 + 1] = j / NY; }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; eIdx.push(a, b, d, a, d, c); }
  earthGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  earthGeo.setAttribute('normal', new THREE.BufferAttribute(eNor, 3));
  earthGeo.setAttribute('uv', new THREE.BufferAttribute(eUV, 2));
  earthGeo.setIndex(eIdx);
  const earth = new THREE.Mesh(earthGeo, new THREE.MeshLambertMaterial({ map: makeEarthTexture() }));
  earth.frustumCulled = false;
  earthGroup.add(earth);
  function updateEarth() {
    const k = Math.max(S.k, 1e-4);
    for (let j = 0; j <= NY; j++) {
      const lat = -90 + 180 * j / NY;
      for (let i = 0; i <= NX; i++) {
        const lon = -180 + 360 * i / NX, n = (j * (NX + 1) + i) * 3;
        surf(lon, lat, 0, ePos, n);
        const lam = lon * D2R * k, phi = lat * D2R * k, cp = Math.cos(phi);
        eNor[n] = cp * Math.sin(lam); eNor[n + 1] = Math.sin(phi); eNor[n + 2] = cp * Math.cos(lam);
      }
    }
    earthGeo.attributes.position.needsUpdate = true; earthGeo.attributes.normal.needsUpdate = true;
    earthGeo.computeBoundingSphere();
  }

  // 大气辉光
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 128, 80, 128, 128, 128);
    r.addColorStop(0, 'rgba(90,170,255,0.55)'); r.addColorStop(0.35, 'rgba(70,140,255,0.18)'); r.addColorStop(1, 'rgba(40,90,200,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }));
  glow.scale.set(3.2, 3.2, 1); glow.renderOrder = -1; scene.add(glow);

  // 星空
  (() => {
    const n = 1500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(60 + Math.random() * 30); p.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const st = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fb8e8, size: 0.18, transparent: true, opacity: 0.6, depthWrite: false }));
    scene.add(st); S.stars = st;
  })();

  // ------------------------------------------------------------------ 点云着色器（粒子）
  const pointMat = (depthTest) => new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 } },
    vertexShader: `attribute float size; attribute vec4 rgba; varying vec4 vC; uniform float uScale;
      void main(){ vC=rgba; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uScale*(3.4/max(-mv.z,0.1)); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec4 vC; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard; float a=vC.a*smoothstep(0.5,0.15,d); gl_FragColor=vec4(vC.rgb,a); }`,
    transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending
  });
  function makeCloud(cap, parent, depthTest, order) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 4), siz = new Float32Array(cap);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('rgba', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(siz, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = pointMat(depthTest);
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = order || 0;
    parent.add(pts);
    const cl = {
      n: 0, mat,
      begin() { this.n = 0; },
      push(x, y, z, r, g, b, a, s) {
        if (this.n >= cap || a <= 0.003) return; const n = this.n++;
        pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
        col[n * 4] = r; col[n * 4 + 1] = g; col[n * 4 + 2] = b; col[n * 4 + 3] = a; siz[n] = s;
      },
      end() {
        geo.setDrawRange(0, this.n);
        geo.attributes.position.needsUpdate = geo.attributes.rgba.needsUpdate = geo.attributes.size.needsUpdate = true;
      }
    };
    return cl;
  }
  const windCloud = makeCloud(9000, earthGroup, true, 3);
  const vertCloud = makeCloud(4000, earthGroup, true, 4);
  const trackCloud = makeCloud(8000, earthGroup, true, 6);
  const cellCloud = makeCloud(4000, cellGroup, false, 12);

  // ------------------------------------------------------------------ 可渲染对象注册（用于聚焦淡化）
  const items = [];   // {kind,id,hemi, alpha, target, mats:[{m,base}], visible(), update()}
  function reg(it) { it.alpha = 1; it.target = 1; items.push(it); return it; }
  function setAlpha(it, a) { for (const mm of it.mats) mm.m.opacity = mm.base * a; }

  // ------------------------------------------------------------------ 纬线（0/30/60、回归线、极圈、太阳直射）
  function latLine(lat, color, opacity, dashed, h) {
    const n = 181, p = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = dashed ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.035, gapSize: 0.025, depthWrite: false })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const line = new THREE.Line(g, m); line.frustumCulled = false; line.renderOrder = 2;
    earthGroup.add(line);
    const o = { line, lat, h: h || 0.003, update() {
      for (let i = 0; i < n; i++) surf(-180 + i * 2, this.lat, this.h, p, i * 3);
      g.attributes.position.needsUpdate = true; if (dashed) line.computeLineDistances();
    } };
    return o;
  }
  const gridLines = [[0, 0xffffff, 0.75, false], [30, 0xffffff, 0.35, true], [-30, 0xffffff, 0.35, true], [60, 0xffffff, 0.35, true], [-60, 0xffffff, 0.35, true]].map(a => latLine(a[0], a[1], a[2], a[3]));
  const tropicLines = [[23.44], [-23.44], [66.56], [-66.56]].map(a => latLine(a[0], 0xffe066, 0.7, true, 0.004));
  const sunLine = latLine(0, 0xffb703, 1, false, 0.006);

  // ------------------------------------------------------------------ 气压带（色带）
  const HEMIS = ['N', 'S'];
  const bands = [];
  G.PRESSURE.forEach(p => {
    const hs = p.id === 'eq' ? ['G'] : HEMIS;
    hs.forEach(H => {
      const NL = 120, NB = 8, verts = (NL + 1) * (NB + 1);
      const pos = new Float32Array(verts * 3), idx = [];
      for (let j = 0; j < NB; j++) for (let i = 0; i < NL; i++) { const a = j * (NL + 1) + i, b = a + 1, c = a + NL + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 1;
      earthGroup.add(mesh);
      // 边线
      // 两条边线各有 NL 个独立线段，每段需要两个三维顶点。
      const eg = new THREE.BufferGeometry(), ep = new Float32Array(2 * NL * 2 * 3);
      eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
      const emat = new THREE.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.9, depthWrite: false });
      const edge = new THREE.LineSegments(eg, emat); edge.frustumCulled = false; edge.renderOrder = 2; earthGroup.add(edge);
      const it = reg({
        kind: 'pressure', id: p.id, hemi: H, mesh, edge, mats: [{ m: mat, base: 0.46 }, { m: emat, base: 0.9 }],
        visible() { return S.layers.pressure && S.view.pressureSet.has(p.id); },
        update() {
          const [lo, hi] = pressRange(p.id, H);
          for (let j = 0; j <= NB; j++) { const lat = lerp(lo, hi, j / NB); for (let i = 0; i <= NL; i++) surf(-180 + 360 * i / NL, lat, 0.004, pos, (j * (NL + 1) + i) * 3); }
          geo.attributes.position.needsUpdate = true; geo.computeBoundingSphere();
          let q = 0;
          for (const lat of [lo, hi]) {
            if (Math.abs(lat) >= 89.9) continue;
            for (let i = 0; i < NL; i++) { surf(-180 + 360 * i / NL, lat, 0.0045, ep, q); surf(-180 + 360 * (i + 1) / NL, lat, 0.0045, ep, q + 3); q += 6; }
          }
          eg.setDrawRange(0, q / 3); eg.attributes.position.needsUpdate = true;
        }
      });
      mesh.userData.item = it;
      bands.push(it);
    });
  });

  // ------------------------------------------------------------------ 风向箭头
  const arrowSets = [];
  G.WIND.forEach(w => HEMIS.forEach(H => {
    const NA = 12, pos = new Float32Array(NA * 9 * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.MeshBasicMaterial({ color: w.color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; earthGroup.add(mesh);
    const dir = w.dir[H], dl = Math.hypot(dir[0], dir[1]), u = dir[0] / dl, v = dir[1] / dl;
    const it = reg({
      kind: 'wind', id: w.id, hemi: H, mesh, mats: [{ m: mat, base: 0.95 }],
      visible() { return S.layers.arrows && S.view.winds; },
      update() {
        const [lo, hi] = windRange(w.id, H), lat0 = (lo + hi) / 2;
        const L = 11, sw = 1.0, hw = 3.0, hl = 4.2;
        const shape = [[-L / 2, -sw], [L / 2 - hl, -sw], [L / 2 - hl, sw], [-L / 2, -sw], [L / 2 - hl, sw], [-L / 2, sw], [L / 2 - hl, -hw], [L / 2, 0], [L / 2 - hl, hw]];
        let q = 0;
        for (let a = 0; a < NA; a++) {
          const lon0 = -165 + a * 30;
          for (const [al, ac] of shape) {
            const dlat = al * v + ac * u, lat = lat0 + dlat;
            const dlon = (al * u - ac * v) / lerp(Math.max(Math.cos(lat * D2R), 0.2), 1, S.e);   // 平面图中保持箭头视觉角度
            surf(lon0 + dlon, lat, 0.012, pos, q); q += 3;
          }
        }
        geo.attributes.position.needsUpdate = true; geo.computeBoundingSphere();
      }
    });
    mesh.userData.item = it;
    arrowSets.push(it);
  }));

  // ------------------------------------------------------------------ 风带粒子
  const windGroups = [];
  G.WIND.forEach(w => HEMIS.forEach(H => {
    const N = 190, P = [];
    const dir = w.dir[H], dl = Math.hypot(dir[0], dir[1]);
    for (let i = 0; i < N; i++) P.push({ lon: Math.random() * 360 - 180, lat: 0, life: 0, max: 1, init: false });
    windGroups.push(reg({ kind: 'wind', id: w.id, hemi: H, w, P, u: dir[0] / dl, v: dir[1] / dl, col: hexRGB(w.color), mats: [],
      visible() { return S.layers.winds && S.view.winds; } }));
  }));
  function stepWinds(dt) {
    windCloud.begin();
    const sp = 7.5;
    for (const g of windGroups) {
      const vis = g.alpha > 0.01;
      const [lo, hi] = windRange(g.w.id, g.hemi);
      for (const p of g.P) {
        if (!p.init || p.lat < lo || p.lat > hi || p.life > p.max) {
          p.lon = Math.random() * 360 - 180; p.lat = lo + Math.random() * (hi - lo);
          p.life = 0; p.max = 2.2 + Math.random() * 2.8; p.init = true;
          if (!p.first) { p.life = Math.random() * p.max; p.first = true; }
        }
        const cl = lerp(Math.max(Math.cos(p.lat * D2R), 0.25), 1, S.e);
        p.lat += g.v * sp * dt; p.lon += g.u * sp * dt / cl; p.life += dt;
        if (p.lon > 180) p.lon -= 360; if (p.lon < -180) p.lon += 360;
        if (!vis) continue;
        const fade = Math.min(1, p.life / 0.5, (p.max - p.life) / 0.5) * g.alpha;
        for (let j = 0; j < 7; j++) {
          const tb = j * 0.075;
          surf(p.lon - g.u * sp * tb / cl, p.lat - g.v * sp * tb, 0.01, _t, 0);
          const f = 1 - j / 7, wm = j === 0 ? 0.55 : 0;
          windCloud.push(_t[0], _t[1], _t[2], lerp(g.col[0], 1, wm), lerp(g.col[1], 1, wm), lerp(g.col[2], 1, wm), 0.9 * fade * f, 2.2 + 2.6 * f);
        }
      }
    }
    windCloud.end();
  }

  // ------------------------------------------------------------------ 三圈环流剖面
  function buildLoop(rise, sink) {
    // 返回沿气流方向的闭合路径：上升 → 高空 → 下沉 → 近地面
    const dir = Math.sign(sink - rise), inset = 2.6, hB = 0.035, hT = HC - 0.012, SC = 25 / HC;
    const lr = rise + dir * inset, ls = sink - dir * inset;
    const C = [[lr, hB * SC], [lr, hT * SC], [ls, hT * SC], [ls, hB * SC]];
    const rad = Math.min(6, Math.abs(ls - lr) / 3);
    const raw = [], cornerAt = [];
    for (let c = 0; c < 4; c++) {
      const P = C[(c + 3) % 4], Q = C[c], Nx = C[(c + 1) % 4];
      const d1 = [P[0] - Q[0], P[1] - Q[1]], l1 = Math.hypot(...d1), d2 = [Nx[0] - Q[0], Nx[1] - Q[1]], l2 = Math.hypot(...d2);
      const r = Math.min(rad, l1 / 2.2, l2 / 2.2);
      const a = [Q[0] + d1[0] / l1 * r, Q[1] + d1[1] / l1 * r], b = [Q[0] + d2[0] / l2 * r, Q[1] + d2[1] / l2 * r];
      for (let s = 0; s <= 8; s++) { const t = s / 8, mt = 1 - t; raw.push([mt * mt * a[0] + 2 * mt * t * Q[0] + t * t * b[0], mt * mt * a[1] + 2 * mt * t * Q[1] + t * t * b[1]]); if (s === 4) cornerAt.push(raw.length - 1); }
    }
    raw.push(raw[0]);
    const cum = [0];
    for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const L = cum[cum.length - 1], M = 200, lat = new Float32Array(M), h = new Float32Array(M);
    let k = 0;
    for (let m = 0; m < M; m++) {
      const s = m / M * L; while (cum[k + 1] < s) k++;
      const t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1);
      lat[m] = lerp(raw[k][0], raw[k + 1][0], t); h[m] = lerp(raw[k][1], raw[k + 1][1], t) / SC;
    }
    const cs = cornerAt.map(i => cum[i] / L);   // 4 个转角的位置（0..1）
    return { lat, h, M, cs };
  }
  function sampleLoop(loop, s) {
    s = ((s % 1) + 1) % 1; const f = s * loop.M, i = Math.floor(f), j = (i + 1) % loop.M, t = f - i;
    return [lerp(loop.lat[i], loop.lat[j], t), lerp(loop.h[i], loop.h[j], t)];
  }
  function branchOf(loop, s) { // 0 上升 1 高空 2 下沉 3 近地面
    const c = loop.cs; s = ((s % 1) + 1) % 1;
    if (s >= c[0] && s < c[1]) return 0; if (s >= c[1] && s < c[2]) return 1; if (s >= c[2] && s < c[3]) return 2; return 3;
  }

  const cellViews = [];
  function cellLats(def, H) {
    const s = H === 'S' ? -1 : 1, d = S.delta;
    const f = (lat) => Math.abs(lat) >= 90 ? s * 90 : s * lat + d;
    return [f(def.rise), f(def.sink)];
  }
  const SINGLE = { id: 'single', name: '单圈环流', rise: 0, sink: 90, color: '#c3a6ff' };
  [...G.CELLS, SINGLE].forEach(def => HEMIS.forEach(H => {
    const M = 200;
    // 填充
    const fp = new Float32Array((M + 1) * 3), fi = [];
    for (let m = 0; m < M; m++) fi.push(M, m, (m + 1) % M);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setIndex(fi);
    const fm = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const fill = new THREE.Mesh(fg, fm); fill.renderOrder = 10; fill.frustumCulled = false; cellGroup.add(fill);
    // 环线（带状）
    const rp = new Float32Array((M + 1) * 2 * 3), ri = [];
    for (let m = 0; m < M; m++) { const a = m * 2; ri.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setIndex(ri);
    const rm = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const ribbon = new THREE.Mesh(rg, rm); ribbon.renderOrder = 11; ribbon.frustumCulled = false; cellGroup.add(ribbon);
    // 箭头
    const ap = new Float32Array(4 * 3 * 3);
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
    const am = new THREE.MeshBasicMaterial({ color: new THREE.Color(def.color).lerp(new THREE.Color('#ffffff'), 0.35), transparent: true, opacity: 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const arrows = new THREE.Mesh(ag, am); arrows.renderOrder = 13; arrows.frustumCulled = false; cellGroup.add(arrows);
    const it = reg({
      kind: 'cell', id: def.id, hemi: H, def, fill, mats: [{ m: fm, base: 0.16 }, { m: rm, base: 0.85 }, { m: am, base: 1 }],
      col: hexRGB(def.color), loop: null, P: new Float32Array(M * 3),
      visible() {
        if (!S.layers.cells) return false;
        if (def.id === 'single') return S.view.cells === 'single';
        return S.view.cells === 'three' && S.view.cellSet.has(def.id);
      },
      update() {
        const [rise, sink] = cellLats(def, H);
        const lp = this.loop = buildLoop(rise, sink);
        const P = this.P; let cx = 0, cy = 0, cz = 0;
        for (let m = 0; m < M; m++) { prof(1, lp.lat[m], lp.h[m], P, m * 3); cx += P[m * 3]; cy += P[m * 3 + 1]; cz += P[m * 3 + 2]; }
        for (let m = 0; m < M * 3; m++) fp[m] = P[m];
        fp[M * 3] = cx / M; fp[M * 3 + 1] = cy / M; fp[M * 3 + 2] = cz / M;
        fg.attributes.position.needsUpdate = true;
        // 剖面随球面展开而平移，射线拾取也要使用新的包围球。
        fg.computeBoundingSphere();
        const w = lerp(0.011, 0.028, S.e) * (def.id === 'single' ? 1.3 : 1);
        for (let m = 0; m <= M; m++) {
          const a = (m % M) * 3, pr = ((m - 1 + M) % M) * 3, nx = ((m + 1) % M) * 3;
          let tx = P[nx] - P[pr], ty = P[nx + 1] - P[pr + 1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
          rp[m * 6] = P[a] - ty * w / 2; rp[m * 6 + 1] = P[a + 1] + tx * w / 2; rp[m * 6 + 2] = P[a + 2];
          rp[m * 6 + 3] = P[a] + ty * w / 2; rp[m * 6 + 4] = P[a + 1] - tx * w / 2; rp[m * 6 + 5] = P[a + 2];
        }
        rg.attributes.position.needsUpdate = true;
        const as = lerp(0.045, 0.085, S.e);
        for (let b = 0; b < 4; b++) {
          const c0 = lp.cs[b], c1 = b < 3 ? lp.cs[b + 1] : lp.cs[0] + 1, sm = (c0 + c1) / 2;
          const s0 = sampleLoop(lp, sm - 0.004), s1 = sampleLoop(lp, sm + 0.004), sc = sampleLoop(lp, sm);
          const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
          prof(1, s0[0], s0[1], A, 0); prof(1, s1[0], s1[1], B, 0); prof(1, sc[0], sc[1], C, 0);
          let tx = B[0] - A[0], ty = B[1] - A[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
          const o = b * 9;
          ap[o] = C[0] + tx * as; ap[o + 1] = C[1] + ty * as; ap[o + 2] = C[2];
          ap[o + 3] = C[0] - tx * as * 0.7 - ty * as * 0.75; ap[o + 4] = C[1] - ty * as * 0.7 + tx * as * 0.75; ap[o + 5] = C[2];
          ap[o + 6] = C[0] - tx * as * 0.7 + ty * as * 0.75; ap[o + 7] = C[1] - ty * as * 0.7 - tx * as * 0.75; ap[o + 8] = C[2];
        }
        ag.attributes.position.needsUpdate = true;
      }
    });
    fill.userData.item = it;
    cellViews.push(it);
  }));
  // 地面线与对流层顶（剖面）
  const profLines = [];
  [[0, 0xdfe8f5, 0.9, false], [HC + 0.004, 0x9fb3d6, 0.5, true]].forEach(([h, c, o, dashed]) => {
    const n = 181, p = new Float32Array(n * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = dashed ? new THREE.LineDashedMaterial({ color: c, transparent: true, opacity: o, dashSize: 0.04, gapSize: 0.03, depthTest: false })
      : new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false });
    const l = new THREE.Line(g, m); l.renderOrder = 9; l.frustumCulled = false; cellGroup.add(l);
    profLines.push({ l, m, base: o, update() { for (let i = 0; i < n; i++) prof(1, -90 + i, h, p, i * 3); g.attributes.position.needsUpdate = true; if (dashed) l.computeLineDistances(); } });
  });
  function stepCells(dt) {
    cellCloud.begin();
    const t = S.time * 0.07;
    for (const c of cellViews) {
      if (c.alpha < 0.01 || !c.loop) continue;
      const n = c.def.id === 'single' ? 46 : 30, foc = isFocus(c);
      for (let i = 0; i < n; i++) {
        const s = i / n + t * (c.def.id === 'single' ? 0.6 : 1);
        for (let j = 0; j < 4; j++) {
          const sp = sampleLoop(c.loop, s - j * 0.004); prof(1, sp[0], sp[1], _t, 0);
          const f = 1 - j / 4;
          cellCloud.push(_t[0], _t[1], _t[2], lerp(c.col[0], 1, 0.45), lerp(c.col[1], 1, 0.45), lerp(c.col[2], 1, 0.45), 0.95 * f * c.alpha, (foc ? 4.4 : 3.4) * (0.5 + 0.5 * f) * (1 + S.e * 0.4));
        }
      }
      if (foc) { // 领头粒子
        // 与讲解的第一步同步。低纬从上升支开始，中、高纬从下沉支开始。
        const start = c.loop.cs[c.id === 'low' ? 0 : 2];
        const s = (start + S.focusTime * 0.085 + 1e-6) % 1, sp = sampleLoop(c.loop, s); prof(1, sp[0], sp[1], _t, 0);
        cellCloud.push(_t[0], _t[1], _t[2], 1, 1, 1, 1, 13 * (1 + S.e * 0.4));
        cellCloud.push(_t[0], _t[1], _t[2], c.col[0], c.col[1], c.col[2], 0.6, 24 * (1 + S.e * 0.4));
        c.leaderBranch = branchOf(c.loop, s); c.leaderPos = sp;
      }
    }
    cellCloud.end();
  }

  // ------------------------------------------------------------------ 垂直气流（气压带单独演示）
  const vertP = Array.from({ length: 900 }, () => ({ lon: Math.random() * 360 - 180, f: Math.random(), r: Math.random(), q: Math.random() }));
  function stepVertical() {
    vertCloud.begin();
    const fo = S.focus;
    if (fo && fo.kind === 'pressure' && S.e < 0.98) {
      const p = PBY[fo.id], up = p.kind === 'low', col = hexRGB(p.color);
      const hs = fo.id === 'eq' ? ['G'] : (S.hemi === 'G' ? HEMIS : [S.hemi]);
      const per = Math.floor(vertP.length / hs.length);
      hs.forEach((H, hi) => {
        const [lo, hiL] = pressRange(fo.id, H);
        for (let i = 0; i < per; i++) {
          const q = vertP[hi * per + i];
          let ph = (q.f + S.time * 0.22 * (0.7 + q.q * 0.6)) % 1; if (!up) ph = 1 - ph;
          const lat = lerp(lo, hiL, q.r), hh = 0.01 + ph * 0.26;
          const fade = Math.sin(Math.PI * ph) * (1 - S.e);
          for (let j = 0; j < 5; j++) {
            const hj = hh - (up ? 1 : -1) * j * 0.012;
            surf(q.lon, lat, hj, _t, 0);
            vertCloud.push(_t[0], _t[1], _t[2], lerp(col[0], 1, 0.5), lerp(col[1], 1, 0.5), lerp(col[2], 1, 0.5), 0.85 * fade * (1 - j / 5), 3 * (1 - j / 6));
          }
        }
      });
    }
    vertCloud.end();
  }

  // ------------------------------------------------------------------ 云雨天气：上升 → 冷却 → 凝结成云 → 降水
  function makeCloudTex(kind) {
    const W = 256, H = kind === 'cb' ? 256 : 128, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // [x, y, r]（以画布宽为单位）
    const puffs = kind === 'cb'
      ? [[.5, .9, .2], [.32, .86, .16], [.68, .86, .16], [.5, .66, .17], [.42, .5, .14], [.58, .48, .14], [.5, .34, .13],   // 塔状对流
        [.5, .2, .1], [.3, .19, .1], [.7, .19, .1], [.17, .2, .07], [.83, .2, .07]]                                          // 顶部砧状
      : kind === 'cu'
        ? [[.3, .34, .17], [.5, .27, .22], [.7, .34, .17], [.18, .4, .11], [.82, .4, .11], [.42, .4, .15], [.6, .41, .15]]
        : [[.2, .3, .12], [.38, .26, .14], [.56, .25, .15], [.74, .28, .13], [.86, .32, .09], [.12, .33, .08], [.5, .33, .14]];
    for (const [x, y, r] of puffs) {
      const X = x * W, Y = y * W, R = r * W;
      const gr = g.createRadialGradient(X - R * .35, Y - R * .4, R * .1, X, Y, R);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.7, 'rgba(232,238,246,.98)'); gr.addColorStop(1, 'rgba(200,212,228,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(X, Y, R, 0, Math.PI * 2); g.fill();
    }
    // 云底偏暗（雨云）
    g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(0, H * .35, 0, H);
    sh.addColorStop(0, 'rgba(90,105,130,0)'); sh.addColorStop(1, kind === 'cu' ? 'rgba(90,105,130,.35)' : 'rgba(70,85,110,.55)');
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
    const t = new THREE.CanvasTexture(c); t.userData = { aspect: H / W }; return t;
  }
  const CLOUD_TEX = { cb: makeCloudTex('cb'), cu: makeCloudTex('cu'), st: makeCloudTex('st') };
  const rainCloud = makeCloud(3000, earthGroup, true, 9);
  const profRain = makeCloud(1500, cellGroup, false, 15);
  const surfCloudSets = [], profCloudSets = [];
  // 地表云：赤道低压带（对流积云）、副极地低压带（锋面层状云）
  [['eq', 'G', 34, 'cu', 0.17], ['spl', 'N', 24, 'st', 0.16], ['spl', 'S', 24, 'st', 0.16]].forEach(([id, H, n, tex, size]) => {
    const it = reg({ kind: 'pressure', id, hemi: H, mats: [], visible() { return S.layers.weather && S.view.pressureSet.has(id); } });
    const list = [];
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: CLOUD_TEX[tex], transparent: true, depthWrite: false, opacity: 0 }));
      sp.renderOrder = 8; sp.visible = false; earthGroup.add(sp);
      list.push({ sp, lon: Math.random() * 360 - 180, r: Math.random(), t: Math.random(), dur: 7 + Math.random() * 5, size: size * (0.7 + Math.random() * 0.6), seed: Math.random() });
    }
    surfCloudSets.push({ id, H, it, list, aspect: CLOUD_TEX[tex].userData.aspect, conv: tex === 'cu' });
  });
  // 剖面云：赤道上升支顶部的积雨云，60° 上升支的锋面云
  [['eq', 'G', 'cb', 0, 0.68, 0.26], ['spl', 'N', 'st', 60, 0.62, 0.22], ['spl', 'S', 'st', -60, 0.62, 0.22]].forEach(([id, H, tex, lat, hf, w]) => {
    const it = reg({ kind: 'pressure', id, hemi: H, mats: [], visible() { return S.layers.weather && S.layers.cells && S.view.cells === 'three' && S.view.pressureSet.has(id); } });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: CLOUD_TEX[tex], transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
    sp.renderOrder = 14; cellGroup.add(sp);
    profCloudSets.push({ id, H, it, sp, lat, hf, w, aspect: CLOUD_TEX[tex].userData.aspect, drops: Array.from({ length: 46 }, () => [Math.random(), Math.random(), Math.random()]) });
  });
  function stepClouds(dt) {
    rainCloud.begin(); profRain.begin();
    const sc = lerp(1, 2.3, S.e);
    for (const g of surfCloudSets) {
      const a = Math.min(1, g.it.alpha), [lo, hi] = pressRange(g.id, g.H), focus = S.focus && S.focus.kind === 'pressure' && S.focus.id === g.id;
      for (const c of g.list) {
        c.t += dt / c.dur * (focus ? 1.6 : 1);
        if (c.t > 1) { c.t -= 1; c.lon = Math.random() * 360 - 180; c.r = Math.random(); }
        if (a < 0.01) { c.sp.visible = false; continue; }
        const grow = smooth(0, 0.4, c.t), life = smooth(0, 0.18, c.t) * (1 - smooth(0.78, 1, c.t));
        const lat = lerp(lo + 0.8, hi - 0.8, c.r);
        const h = (g.conv ? 0.03 + 0.05 * grow : 0.04) * (focus ? 1.2 : 1);   // 对流云随上升气流抬升长高
        surf(c.lon, lat, h, _t, 0); c.sp.position.set(_t[0], _t[1], _t[2]);
        const s = c.size * (g.conv ? 0.45 + 0.55 * grow : 1) * sc * (focus ? 1.2 : 1);
        c.sp.scale.set(s, s * g.aspect * (g.conv ? 0.8 + 0.5 * grow : 1), 1);
        c.sp.material.opacity = 0.92 * a * life; c.sp.visible = c.sp.material.opacity > 0.01;
        // 成熟阶段降雨
        if (c.t > 0.38 && c.t < 0.86 && S.e < 0.85) {
          for (let k = 0; k < 6; k++) {
            const ph = (S.time * 1.4 + k / 6 + c.seed) % 1, dl = (k - 2.5) * 0.45, dn = ((k * 7 + c.seed * 13) % 5 - 2) * 0.5;
            surf(c.lon + dn, lat + dl * 0.6, h * (1 - ph) * 0.85, _t, 0);
            rainCloud.push(_t[0], _t[1], _t[2], 0.55, 0.78, 1, 0.8 * a * (1 - S.e), 2.4);
          }
        }
      }
    }
    for (const g of profCloudSets) {
      const a = Math.min(1, g.it.alpha);
      g.sp.visible = a > 0.01; if (!g.sp.visible) continue;
      const lat = (g.id === 'eq' ? 0 : g.lat) + S.delta, h = HC * g.hf;
      prof(1, lat, h, _t, 0); g.sp.position.set(_t[0], _t[1], _t[2]);
      const bob = 1 + 0.035 * Math.sin(S.time * 1.7 + g.lat), s = g.w * lerp(1, 2.1, S.e) * bob;
      g.sp.scale.set(s, s * g.aspect, 1); g.sp.material.opacity = 0.9 * a;
      const base = h - HC * (g.id === 'eq' ? 0.2 : 0.07);
      for (const d of g.drops) {
        const ph = (d[1] + S.time * (0.7 + d[2] * 0.4)) % 1, la = lat + (d[0] - 0.5) * 9;
        for (let j = 0; j < 3; j++) {
          prof(1, la, Math.max(0.004, base * (1 - ph) + j * 0.008), _t, 0);
          profRain.push(_t[0], _t[1], _t[2], 0.55, 0.8, 1, 0.75 * a * (1 - j / 3), 2.6 * (1 - j / 4) * lerp(1, 1.3, S.e));
        }
      }
    }
    rainCloud.end(); profRain.end();
  }

  // ------------------------------------------------------------------ 偏转轨迹（地转偏向力）
  const tracks = { list: [], t: 0 };
  function clearTracks() { tracks.list = []; tracks.mode = null; }
  function integrate(lon0, lat0, h, vSign, eSign, maxDeg, totalLat, rampEnd) {
    const n = 140, pts = [];
    const th = (i) => maxDeg * D2R * smooth(0, rampEnd, i / n);
    let sum = 0; for (let i = 0; i < n; i++) sum += Math.cos(th(i));
    const ds = totalLat / sum; let lon = lon0, lat = lat0; pts.push([lon, lat, h]);
    // 先记录局部东西、南北位移，渲染时再按当月纬度和地图展开程度换算经差。
    for (let i = 0; i < n; i++) { const a = th(i); lat += vSign * Math.cos(a) * ds; lon += eSign * Math.sin(a) * ds; pts.push([lon, lat, h]); }
    return pts;
  }
  function addTrack(pts, ghost, color) {
    if (ghost) { // 直线路径按经纬度插值加密
      const a = pts[0], b = pts[pts.length - 1], n = 60, q = [];
      for (let i = 0; i <= n; i++) q.push([lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n), lerp(a[2], b[2], i / n)]);
      pts = q;
    }
    tracks.list.push({ path: pts, pts: pts.map(p => p.slice()), ghost, col: hexRGB(color || '#ffffff') });
  }
  function frontLon() { return (S.camAz - S.rotDisp) / D2R; }
  function buildTracks(mode, arg) {
    clearTracks(); tracks.mode = mode; tracks.t = 0;
    if (mode === 'aloft') {
      HEMIS.forEach(H => {
        const s = H === 'N' ? 1 : -1;
        [-50, -15, 20].forEach(lon => {
          const lat0 = s * 3;
          addTrack([[lon, lat0, 0.16], [lon, s * 62, 0.16]], true);
          addTrack(integrate(lon, lat0, 0.16, s, 1, 90, 27, 1.0), false, '#ff9ecb');
        });
      });
    } else if (mode === 'wind') {
      const w = WBY[arg];
      const hs = S.hemi === 'G' ? HEMIS : [S.hemi];
      hs.forEach(H => {
        const [lo, hi] = windRange(w.id, H), fromC = pCenter(w.from, H), toC = pCenter(w.to, H);
        const vS = Math.sign(toC - fromC), eS = Math.sign(w.dir[H][0]);
        const start = (vS > 0 ? lo + 0.5 : hi - 0.5) - S.delta, total = (hi - lo) - 1.5;
        [-31, 4, 39].forEach(off => {
          const lon = off - eS * 12;
          addTrack([[lon, start, 0.014], [lon, start + vS * total, 0.014]], true);
          addTrack(integrate(lon, start, 0.014, vS, eS, 45, total, 0.5), false, w.color);
        });
      });
    }
    updateTracksGeo();
  }
  function updateTracksGeo() {
    // 轨迹以年平均风带为基准，月份变化不打断领头粒子的进度。
    for (const tr of tracks.list) {
      let lon = tr.path[0][0];
      for (let i = 0; i < tr.path.length; i++) {
        const lat = tr.path[i][1] + S.delta;
        if (i) lon += (tr.path[i][0] - tr.path[i - 1][0]) / lerp(Math.max(Math.cos(lat * D2R), 0.2), 1, S.e);
        tr.pts[i][0] = lon; tr.pts[i][1] = lat;
      }
    }
  }
  function stepTracks(dt) {
    trackCloud.begin();
    if (tracks.list.length) {
      // 偏转示意始终位于观测者正面，与地表随自转经过的风带粒子区分。
      const lon0 = frontLon();
      tracks.t += dt * 0.3;
      const cyc = tracks.t % 1.4, prog = Math.min(1, cyc);
      for (const tr of tracks.list) {
        const n = tr.pts.length;
        if (tr.ghost) {
          for (let i = 0; i < n; i++) {
            if (i % 6 >= 3) continue;
            const q = tr.pts[i]; surf(lon0 + q[0], q[1], q[2], _t, 0);
            trackCloud.push(_t[0], _t[1], _t[2], 0.9, 0.9, 0.95, 0.65, 2.8);
          }
          continue;
        }
        const k = Math.max(1, Math.floor(prog * (n - 1)));
        for (let i = 0; i < n; i += 2) {
          const q = tr.pts[i]; surf(lon0 + q[0], q[1], q[2] + 0.002, _t, 0);
          trackCloud.push(_t[0], _t[1], _t[2], tr.col[0], tr.col[1], tr.col[2], i <= k ? 0.95 : 0.17, 4.5);
        }
        const q = tr.pts[k]; surf(lon0 + q[0], q[1], q[2] + 0.004, _t, 0);
        trackCloud.push(_t[0], _t[1], _t[2], 1, 1, 1, 1, 9);
        trackCloud.push(_t[0], _t[1], _t[2], tr.col[0], tr.col[1], tr.col[2], 0.7, 15);
      }
    }
    trackCloud.end();
  }

  // ------------------------------------------------------------------ 示意地点
  const siteMeshes = G.SITES.map(st => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.022, 24), new THREE.MeshBasicMaterial({ color: 0xffd43b, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 8; earthGroup.add(m); return { st, m };
  });
  function updateSites() {
    for (const s of siteMeshes) {
      surf(s.st.lon, s.st.lat, 0.008, _t, 0); s.m.position.set(_t[0], _t[1], _t[2]);
      surf(s.st.lon, s.st.lat, 1, _t, 0); const n = new THREE.Vector3(_t[0], _t[1], _t[2]).sub(s.m.position);
      s.m.lookAt(s.m.position.clone().add(n));
    }
  }
  function controllingBelt(lat) {
    const H = lat >= 0 ? 'N' : 'S';
    for (const p of G.PRESSURE) { const [a, b] = pressRange(p.id, p.id === 'eq' ? 'G' : H); if (lat >= a && lat <= b) return { kind: 'pressure', o: p, H }; }
    for (const w of G.WIND) { const [a, b] = windRange(w.id, H); if (lat >= a && lat <= b) return { kind: 'wind', o: w, H }; }
    return null;
  }

  // ------------------------------------------------------------------ HTML 标注
  const labelsEl = $('#labels');
  const labels = [];
  function addLabel(cls, html, posFn, visFn, anchor) {
    const el = document.createElement('div'); el.className = 'lb hide ' + cls; el.innerHTML = html; labelsEl.appendChild(el);
    const L = { el, cls, posFn, visFn, anchor: anchor || 'c', html }; labels.push(L); return L;
  }
  const tmpV = new THREE.Vector3();
  function earthWorld(lon, lat, h) { surf(lon, lat, h, _t, 0); return earthGroup.localToWorld(tmpV.set(_t[0], _t[1], _t[2])); }
  function cellWorld(side, lat, h) { prof(side, lat, h, _t, 0); return cellGroup.localToWorld(tmpV.set(_t[0], _t[1], _t[2])); }
  function facing(world, lon, lat) {
    if (S.e > 0.6) return true;
    surf(lon, lat, 0, _t, 0); const p = earthGroup.localToWorld(new THREE.Vector3(_t[0], _t[1], _t[2]));
    surf(lon, lat, 0.5, _t, 0); const q = earthGroup.localToWorld(new THREE.Vector3(_t[0], _t[1], _t[2]));
    const n = q.sub(p).normalize(); const c = camera.position.clone().sub(p).normalize();
    return n.dot(c) > 0.12;
  }
  // 气压带标注（剖面左侧）
  G.PRESSURE.forEach(p => {
    const hs = p.id === 'eq' ? ['G'] : HEMIS;
    hs.forEach(H => {
      const badge = `<b style="background:${p.color}">${p.kind === 'low' ? '低' : '高'}</b>`;
      const WX = { eq: '🌧', sth: '☀', spl: '🌧', ph: '❄' };
      const L = addLabel('press', badge + p.name + `<i class="wx">${WX[p.id]}</i>`, () => {
        let lat = pCenter(p.id, H); if (p.id === 'ph') lat = (H === 'S' ? -1 : 1) * lerp(80, 89, S.e);
        return cellWorld(-1, lat, lerp(0.07, 0.02, S.e));
      }, () => S.layers.labels && S.layers.pressure && S.view.pressureSet.has(p.id), 'r');
      L.item = { kind: 'pressure', id: p.id, hemi: H }; L.el.style.borderColor = p.color + '99';
      L.compact = p.short;
    });
  });
  // 风带标注（正面）
  G.WIND.forEach(w => HEMIS.forEach(H => {
    const L = addLabel('wind', w.names[H], () => { const r = windRange(w.id, H); return earthWorld(frontLon() + lerp(-30, -60, S.e), (r[0] + r[1]) / 2, 0.02); },
      () => S.layers.labels && S.view.winds && (S.layers.winds || S.layers.arrows), 'c');
    L.el.style.color = w.color; L.item = { kind: 'wind', id: w.id, hemi: H };
    L.compact = w.id === 'trade' ? w.names[H].replace('带', '') : w.name;
    L.lonLat = () => { const r = windRange(w.id, H); return [frontLon() + lerp(-30, -60, S.e), (r[0] + r[1]) / 2]; };
  }));
  // 天气说明（地表正面，单独演示时出现）
  const WXTXT = { eq: '🌧 对流雨', sth: '☀ 晴朗干燥', spl: '🌧 锋面雨', ph: '❄ 寒冷干燥' };
  G.PRESSURE.forEach(p => (p.id === 'eq' ? ['G'] : HEMIS).forEach(H => {
    const latOf = () => p.id === 'ph' ? (H === 'S' ? -84 : 84) : pCenter(p.id, H);
    const L = addLabel('wxl', WXTXT[p.id], () => earthWorld(frontLon() + lerp(30, 90, S.e), latOf(), 0.1),
      () => S.layers.labels && S.layers.weather && !!S.focus && S.view.pressureSet.has(p.id) && relevance({ kind: 'pressure', id: p.id, hemi: H }) > 0.62, 'c');
    L.lonLat = () => [frontLon() + lerp(30, 90, S.e), latOf()];
    L.el.style.borderColor = p.color;
  }));
  // 屏幕像素 → 平面世界单位（平面模式，地图位于 z=1）
  const pxU = (px) => px * 2 * Math.max(camera.position.z - 1, 0.1) * Math.tan(camera.fov * D2R / 2) / (Math.max(stage.clientHeight, 1) * camera.zoom);
  // 剖面：赤道上升成云致雨的四个步骤（单独演示赤道低压带或低纬环流时）
  [['① 地面受热，空气膨胀', 16], ['② 空气上升，气温降低', 6], ['③ 水汽凝结，形成积雨云', -6], ['④ 云滴增大，降下对流雨', -16]].forEach(([txt, dl], i) => {
    const L = addLabel('proc', txt, () => S.e < 0.5 ? cellWorld(1, S.delta + dl, HC + 0.12) : cellWorld(1, -90, 0).add(new THREE.Vector3(-0.15, -pxU(44 + i * 25), 0)),
      () => S.layers.labels && S.layers.weather && S.layers.cells && !!S.focus && ((S.focus.kind === 'pressure' && S.focus.id === 'eq') || (S.focus.kind === 'cell' && S.focus.id === 'low')), 'l');
    L.el.style.transitionDelay = (i * 0.25) + 's';
    L.compact = ['① 地面受热', '② 上升冷却', '③ 凝结成云', '④ 对流雨'][i];
  });
  // 环流名称（剖面内）
  G.CELLS.forEach(c => HEMIS.forEach(H => {
    const L = addLabel('cell', c.name, () => { const [a, b] = cellLats(c, H); return cellWorld(1, (a + b) / 2, HC * 0.52); },
      () => S.layers.labels && S.layers.cells && S.view.cells === 'three' && S.view.cellSet.has(c.id), 'c');
    L.el.style.color = c.color; L.item = { kind: 'cell', id: c.id, hemi: H };
  }));
  HEMIS.forEach(H => {
    const L = addLabel('cell', '单圈环流', () => cellWorld(1, (H === 'S' ? -1 : 1) * 45, HC * 0.52), () => S.layers.labels && S.layers.cells && S.view.cells === 'single', 'c');
    L.el.style.color = '#c3a6ff';
  });
  // 纬度刻度（剖面右侧）
  [-90, -60, -30, 0, 30, 60, 90].forEach(lat => {
    addLabel('tick', lat === 0 ? '0°' : Math.abs(lat) + '°' + (lat > 0 ? 'N' : 'S'), () => cellWorld(1, lat, HC + lerp(0.06, 0.03, S.e)), () => S.layers.labels && S.layers.cells, 'l');
  });
  addLabel('tick', '地面', () => cellWorld(1, -90, 0).add(new THREE.Vector3(0, -0.2, 0)), () => S.layers.labels && S.layers.cells && S.e > 0.85, 'c');
  addLabel('tick', '对流层顶（示意）', () => cellWorld(1, -90, HC).add(new THREE.Vector3(0, -0.2, 0)), () => S.layers.labels && S.layers.cells && S.e > 0.85, 'c');
  // 太阳直射点
  const sunLabel = addLabel('sun', '', () => earthWorld(frontLon() - 28, sunLine.lat, 0.02), () => S.seasonOn && S.layers.labels, 'c');
  // 地点
  const siteLabels = siteMeshes.map(s => {
    const L = addLabel('site', '', () => earthWorld(s.st.lon, s.st.lat, 0.03), () => S.seasonOn && S.layers.labels, 'b');
    L.el.dataset.city = s.st.id;
    L.lonLat = () => [s.st.lon, s.st.lat]; return L;
  });
  // 单独演示时的分支提示
  const branchLabel = addLabel('branch', '', () => {
    const c = focusedCell(); if (!c || !c.leaderPos) return new THREE.Vector3(0, 0, 0);
    return cellWorld(1, c.leaderPos[0], c.leaderPos[1] + 0.05);
  }, () => S.layers.labels && !!focusedCell(), 'b');
  const noteLabel = addLabel('note', '', () => S.noteFn ? S.noteFn() : new THREE.Vector3(), () => S.layers.labels && !!S.noteText, 'c');
  function focusedCell() {
    if (!S.focus || S.focus.kind !== 'cell') return null;
    return cellViews.find(c => c.def.id === S.focus.id && (S.hemi === 'G' ? c.hemi === 'N' : c.hemi === S.hemi) && c.alpha > 0.5) || null;
  }

  // 先为控件、地点和选中要素留出空间。相同纬度的文字只横向让位，避免暗示纬度变化。
  const labelObstacles = [$('#legend'), $('#seasonbar'), $('#stepper'), $('#penbar')].filter(Boolean);
  const labelRank = { site: 10, branch: 8, note: 7, proc: 6, press: 5, wind: 4, cell: 4, sun: 3, wxl: 2, tick: 1 };
  function updateLabels() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const frame = stage.getBoundingClientRect(), occupied = [], visible = [];
    for (const el of labelObstacles) {
      if (el.id === 'legend' && S.step >= 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.height) occupied.push({ x: r.left - frame.left, y: r.top - frame.top, w: r.width, h: r.height });
    }
    for (const L of labels) {
      L.placed = false;
      let vis = L.visFn();
      if (vis && L.item) vis = relevance(L.item) > 0.3;
      if (!vis) continue;
      const p = L.posFn(); if (!p) continue;
      if (L.lonLat && S.e < 0.6 && !(L.cls === 'wind' && L.item.id === 'polar' && Math.abs(camera.position.y) < camera.position.length() * 0.21)) { const ll = L.lonLat(); if (!facing(p, ll[0], ll[1])) continue; }
      const v = p.clone().project(camera);
      if (Math.abs(v.z) > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      L.x = (v.x + 1) / 2 * w; L.y = (1 - v.y) / 2 * h;
      L.w = L.el.offsetWidth; L.h = L.el.offsetHeight;
      L.rank = L.item && isFocus(L.item) ? 9 : labelRank[L.cls];
      visible.push(L);
    }
    visible.sort((a, b) => b.rank - a.rank);
    for (const L of visible) {
      const x = L.x - (L.anchor === 'r' ? L.w : L.anchor === 'l' ? 0 : L.w / 2);
      const y = L.y - (L.anchor === 'b' ? L.h + 5 : L.h / 2);
      const positions = [[x, y]];
      // 极地投影在屏幕上压缩，沿极点方向外移少量空间，让两个半球的高压都能读到。
      if (L.cls === 'press' && L.item.id === 'ph') {
        const sign = L.item.hemi === 'N' ? -1 : 1;
        for (const offset of [8, 16, 24]) positions.push([x - 14, y + sign * offset]);
      }
      if (L.cls === 'wind' && L.item.id === 'polar') {
        const sign = L.item.hemi === 'N' ? -1 : 1;
        positions.push([x + 40, y + sign*6], [x + 30, y + sign*14]);
      }
      if (L.anchor === 'b') positions.push([x, L.y + 5], [L.x + 8, L.y - L.h / 2], [L.x - L.w - 8, L.y - L.h / 2]);
      else if (L.rank >= 7 || L.cls === 'wind') positions.push([L.x - L.w - 5, y], [L.x + 5, y]);
      for (const [left, top] of positions) {
        const a = { x: clamp(left, 4, w - L.w - 4), y: top, w: L.w, h: L.h };
        if (a.y < 2 || a.y + a.h > h - 2 || a.w > w - 8) continue;
        if (occupied.some(b => a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2)) continue;
        occupied.push(a);
        L.el.style.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px)`;
        L.placed = true; break;
      }
    }
    for (const L of labels) L.el.classList.toggle('hide', !L.placed);
  }

  // ------------------------------------------------------------------ 聚焦（单独演示）
  function isFocus(it) {
    const f = S.focus; if (!f) return false;
    return it.kind === f.kind && it.id === f.id && hemiOK(it.hemi);
  }
  function hemiOK(H) { return S.hemi === 'G' || H === 'G' || H === S.hemi; }
  const CELL_WIND = { low: 'trade', mid: 'west', high: 'polar' };
  function relevance(it) {
    let r = 1;
    const f = S.focus;
    if (f) {
      if (it.kind === f.kind && it.id === f.id) r = 1;
      else if (f.kind === 'pressure') {
        if (it.kind === 'wind' && (WBY[it.id].from === f.id || WBY[it.id].to === f.id)) r = 0.85;
        else if (it.kind === 'cell' && it.id !== 'single') { const c = CBY[it.id]; const lat = PBY[f.id].center; r = (c.rise === lat || c.sink === lat) ? 0.5 : 0.1; }
        else r = 0.1;
      } else if (f.kind === 'wind') {
        const w = WBY[f.id];
        if (it.kind === 'pressure' && (it.id === w.from || it.id === w.to)) r = 0.6;
        else if (it.kind === 'cell' && CELL_WIND[it.id] === f.id) r = 0.5;
        else r = 0.08;
      } else if (f.kind === 'cell') {
        const c = CBY[f.id];
        if (it.kind === 'pressure' && (PBY[it.id].center === c.rise || PBY[it.id].center === c.sink)) r = 0.65;
        else if (it.kind === 'wind' && CELL_WIND[f.id] === it.id) r = 0.65;
        else r = 0.1;
      }
    }
    if (!hemiOK(it.hemi)) r *= 0.12;
    return r;
  }
  function updateAlphas(dt) {
    const pulse = 0.75 + 0.25 * Math.sin(S.time * 4);
    for (const it of items) {
      let tgt = it.visible() ? relevance(it) : 0;
      if (it.kind === 'cell' && S.view.singleFade && it.def.id === 'single') tgt *= 0.3;
      if (S.focus && isFocus(it) && it.kind === 'pressure') tgt *= pulse * 1.35;
      if (tracks.list.length && it.P && it.kind === 'wind') tgt *= 0.4;   // 偏转演示时淡化背景粒子
      it.alpha += (tgt - it.alpha) * Math.min(1, dt * 6);
      if (Math.abs(it.alpha - tgt) < 0.002) it.alpha = tgt;
      setAlpha(it, it.alpha);
      const show = it.alpha > 0.004;
      if (it.mesh) it.mesh.visible = show;
      if (it.edge) it.edge.visible = show;
      if (it.kind === 'cell') for (const mm of it.mats) mm.m.visible = show;
    }
  }

  // ------------------------------------------------------------------ 相机
  function sphereCamDist() {
    const a = stage.clientWidth / Math.max(stage.clientHeight, 1), vf = camera.fov * D2R / 2;
    const extent = stage.clientWidth < 560 ? 1.93 : 2.25;
    const dv = 1.42 / Math.tan(vf), dh = extent / (Math.tan(vf) * a);
    return Math.max(dv, dh) + 0.3;
  }
  function planeCam() {
    // 取景时把左侧气压带标注、右侧纬度刻度所占的像素宽度计入
    const cw = Math.max(stage.clientWidth, 300), ch = Math.max(stage.clientHeight, 200), a = cw / ch, tv = Math.tan(camera.fov * D2R / 2);
    const L = -Math.PI - 0.1, R = PX0 + PW * 1.04, padL = cw < 740 ? 82 : 168, padR = 46, padV = 46;
    const Wneed = (R - L) / Math.max(0.3, 1 - (padL + padR) / cw);
    const Hneed = Math.PI * 1.04 / Math.max(0.3, 1 - 2 * padV / ch);
    const d = Math.max(Hneed / 2 / tv, Wneed / 2 / (tv * a));
    const ppu = cw / (2 * d * tv * a);
    const cx = (L - padL / ppu + R + padR / ppu) / 2;
    return { pos: new THREE.Vector3(cx, 0.02, 1 + d), tgt: new THREE.Vector3(cx, 0.02, 1) };
  }
  function spherePose(elevDeg, az) {
    const d = sphereCamDist(), el = (elevDeg || 0) * D2R, a = az || 0;
    return { pos: new THREE.Vector3(d * Math.cos(el) * Math.sin(a), d * Math.sin(el), d * Math.cos(el) * Math.cos(a)), tgt: new THREE.Vector3(0, 0, 0) };
  }
  let camTween = null;
  function tweenCam(pose, dur) { camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pose.pos, t1: pose.tgt, t: 0, dur: dur || 1.2 }; }
  let sphereSaved = null;
  function setMorphTarget(v) {
    if (v === S.morphTarget) return;
    if (S.morph < 0.01 && v === 1) sphereSaved = { pos: camera.position.clone(), tgt: controls.target.clone() };
    S.morphTarget = v;
    S.rot = ((S.rot % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    // 滑杆已拖到端点时没有剩余动画，此时必须立即释放鼠标和触屏控制。
    morphCam = S.morph === v ? null : { from: { pos: camera.position.clone(), tgt: controls.target.clone() }, to: v ? planeCam() : (sphereSaved || spherePose(8, 0)), m0: S.morph };
    camTween = null;
    syncViewButtons();
  }
  let morphCam = null;

  // ------------------------------------------------------------------ 几何刷新
  function refreshGeometry(force) {
    const key = S.k.toFixed(5) + '|' + S.delta.toFixed(3) + '|' + sunLine.lat.toFixed(2);
    if (!force && key === S.geoKey) return;
    S.geoKey = key;
    // 季节移动只影响环流、气压带、风带和直射纬线，地形和经纬网无需每帧重算。
    if (force || S.surfaceK !== S.k) {
      S.surfaceK = S.k;
      updateEarth();
      for (const l of gridLines) l.update();
      for (const l of tropicLines) l.update();
      updateSites();
    }
    for (const b of bands) b.update();
    for (const a of arrowSets) a.update();
    for (const c of cellViews) c.update();
    for (const l of profLines) l.update();
    sunLine.update();
    updateTracksGeo();
  }

  // ------------------------------------------------------------------ 季节
  const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
  function updateSeason() {
    const m = S.month;
    S.delta = S.seasonOn ? 5 * Math.sin(2 * Math.PI * (m - 4) / 12) : 0;
    const day = (m - 1) * 30.44 + 1;
    const decl = 23.44 * Math.sin(2 * Math.PI * (day - 80) / 365.25);
    sunLine.lat = decl;
    const mi = Math.floor(m) - 1;
    const sh = S.delta > 0.4 ? `北移约 ${S.delta.toFixed(1)}°` : S.delta < -0.4 ? `南移约 ${(-S.delta).toFixed(1)}°` : '接近年平均位置';
    const latitude = Math.abs(decl).toFixed(1) + '°' + (decl >= 0 ? 'N' : 'S');
    const readout = S.seasonOn ? `${MONTHS[mi]} · 太阳直射 ${latitude} · 气压带风带${sh}（示意）` : '年平均位置（勾选“季节移动”后可拖动月份）';
    if ($('#seasonReadout').textContent !== readout) $('#seasonReadout').textContent = readout;
    const sun = S.compact ? `☀ ${latitude}` : `☀ 太阳直射纬度 ${latitude}`;
    if (sunLabel.el.textContent !== sun) sunLabel.el.textContent = sun;
    siteLabels.forEach((L, i) => {
      const st = G.SITES[i], cb = controllingBelt(st.lat);
      const nm = cb ? (cb.kind === 'wind' ? WBY[cb.o.id].names[cb.H].replace(/（.*）/, '') : cb.o.name) : '';
      const html = S.compact
        ? `${st.name.split('（')[0]} · <small>${cb && cb.kind === 'pressure' ? cb.o.short : nm}</small>`
        : `${st.name}<br><small>${st.climate}｜当前受 <b>${nm}</b> 控制</small>`;
      if (L.html !== html) { L.html = html; L.el.innerHTML = html; }
    });
    $('#seasonbar').classList.toggle('off', !S.seasonOn);
  }

  // ------------------------------------------------------------------ 信息面板
  const info = $('#infoPanel');
  const arrowSVG = (u, v, color) => {
    const L = 22, a = Math.atan2(-v, u);
    return `<svg width="64" height="54" viewBox="-32 -27 64 54"><circle r="24" fill="none" stroke="rgba(255,255,255,.15)"/><text x="0" y="-15" fill="#8aa" font-size="8" text-anchor="middle">N</text>
      <g transform="rotate(${a / D2R})"><line x1="${-L / 2 - 4}" y1="0" x2="${L / 2}" y2="0" stroke="${color}" stroke-width="3"/><path d="M${L / 2 + 6} 0 L${L / 2 - 2} -6 L${L / 2 - 2} 6Z" fill="${color}"/></g></svg>`;
  };
  function renderInfo() {
    const f = S.focus;
    let h = '';
    if (!f) {
      h = `<div class="info">
        <h2>三圈四带 · 总览</h2>
        <p class="intro"><b>三圈</b>：由于地表受热不均和地转偏向力的共同作用，每个半球形成<b>低纬环流、中纬环流、高纬环流</b>三个闭合环流圈。</p>
        <p class="intro"><b>四带</b>：三圈环流使每个半球近地面形成<b>四个气压带</b>——赤道低气压带、副热带高气压带、副极地低气压带、极地高气压带（赤道低压带南北半球共有，全球共<b>七个</b>气压带）。</p>
        <p class="intro">相邻高、低压带之间形成<b>风带</b>：信风带、西风带、极地东风带（全球共<b>六个</b>）。</p>
        <div class="card"><h4>规律速记</h4><div class="formula">
          ① 高低气压带<b>相间</b>分布，以赤道为中心南北对称<br>
          ② 风由<b>高压带</b>吹向<b>低压带</b><br>
          ③ 地转偏向力：<b>北半球右偏，南半球左偏</b><br>
          ④ 热力形成：<b>赤道低压、极地高压</b>；动力形成：<b>副热带高压、副极地低压</b><br>
          ⑤ 随太阳直射点移动：北半球<b>夏季北移、冬季南移</b></div></div>
        <div class="card"><h4>一览表</h4><table>
          <tr><th>纬度</th><th>气压带</th><th>成因</th><th>气流</th></tr>
          ${G.PRESSURE.map(p => `<tr><td>${p.id === 'eq' ? '0°' : p.center + '°'}</td><td style="color:${p.color}">${p.name}</td><td>${p.cause.replace('原因', '')}</td><td>${p.motion}</td></tr>`).join('')}
        </table><table>
          <tr><th>风带</th><th>北半球</th><th>南半球</th></tr>
          ${G.WIND.map(w => `<tr><td style="color:${w.color}">${w.name}</td><td>${w.names.N.replace(/.*（|）/g, '').replace('东北信风带', '东北风')}</td><td>${w.names.S.replace(/.*（|）/g, '').replace('东南信风带', '东南风')}</td></tr>`).join('')}
        </table></div>
        <div class="card"><h4>怎么用</h4><div class="formula">左侧点选任一“圈”或“带”即可<b>单独演示</b>：其余要素淡出，并播放该带专属动画（上升/下沉气流、地转偏向力偏转过程、环流路径逐段讲解）。顶部可在<b>立体 ↔ 平面</b>之间连续切换。</div></div>
      </div>`;
    } else if (f.kind === 'pressure') {
      const p = PBY[f.id];
      h = `<div class="info"><h2><i style="background:${p.color}"></i>${p.name}</h2>
        <div class="badges"><span class="${p.kind}">${p.kind === 'low' ? '低气压带' : '高气压带'}</span><span class="hot">${p.cause}</span><span>气流${p.motion}</span><span>${p.id === 'eq' ? '南北半球共有' : '南北半球各一'}</span></div>
        <dl><dt>位置</dt><dd>${p.lat}</dd><dt>形成</dt><dd>${p.formation}</dd><dt>天气特点</dt><dd>${p.weather}</dd><dt>对气候的影响</dt><dd>${p.climate}</dd>
        <dt>演示看点</dt><dd>${p.kind === 'low' ? '近地面气流从两侧<b>辐合</b>，在此<b>上升</b>；空气上升时<b>冷却</b>，水汽<b>凝结成云</b>，云长高后<b>降水</b>（' + (p.id === 'eq' ? '积雨云、对流雨' : '锋面云系、锋面雨') + '）。' : '高空气流在此<b>下沉</b>，下沉时<b>增温</b>，水汽难以凝结，<b>无云少雨</b>；近地面气流向两侧<b>辐散</b>。'}剖面中对应环流的${p.kind === 'low' ? '上升' : '下沉'}支被突出显示。</dd></dl>
        <button class="replay" data-replay>⟲ 重新播放演示</button></div>`;
    } else if (f.kind === 'wind') {
      const w = WBY[f.id];
      h = `<div class="info"><h2><i style="background:${w.color}"></i>${w.name}</h2>
        <div class="badges"><span class="high">${PBY[w.from].name}</span><span>→</span><span class="low">${PBY[w.to].name}</span></div>
        <div class="hemiwind"><div>北半球<b style="color:${w.color}">${w.names.N.replace(/盛行西风带|极地东风带/, '').replace(/[（）]/g, '') || w.names.N}</b>${arrowSVG(w.dir.N[0], w.dir.N[1], w.color)}</div>
        <div>南半球<b style="color:${w.color}">${w.names.S.replace(/盛行西风带|极地东风带/, '').replace(/[（）]/g, '') || w.names.S}</b>${arrowSVG(w.dir.S[0], w.dir.S[1], w.color)}</div></div>
        <dl><dt>位置</dt><dd>${w.lat}</dd><dt>形成</dt><dd>${w.formation}</dd><dt>性质</dt><dd>${w.weather}</dd><dt>对气候的影响</dt><dd>${w.climate}</dd>
        <dt>怎么看偏转</dt><dd>白色虚线表示不考虑偏转时沿经线的路径。跟着白点沿彩色轨迹走，比较气流相对原方向的变化，<b>北半球向右偏，南半球向左偏</b>。近地面有摩擦力，风向与等压线斜交。</dd>
        <dt>风从哪里来</dt><dd>箭头指向气流的去向，风向按<b>来向</b>命名。${w.id === 'west' ? '北半球的西南风吹向东北，南半球的西北风吹向东南。' : '北半球的东北风吹向西南，南半球的东南风吹向西北。'}</dd></dl>
        <button class="replay" data-replay>⟲ 重新播放偏转过程</button></div>`;
    } else if (f.kind === 'cell') {
      const c = CBY[f.id];
      h = `<div class="info"><h2><i style="background:${c.color}"></i>${c.name}</h2>
        <div class="badges"><span>${c.lat0}°～${c.lat1}°</span><span class="${c.rise === 0 || c.rise === 60 ? 'low' : ''}">${c.rise}° 附近上升</span><span class="high">${c.sink}° 附近下沉</span></div>
        <dl><dt>环流路径（跟随白色领头粒子）</dt><dd><ol id="cellSteps">${c.steps.map(s => `<li>${s}</li>`).join('')}</ol></dd>
        <dt>形成过程</dt><dd>${c.desc}</dd><dt>对应的气压带、风带</dt><dd>${c.result}</dd></dl>
        <button class="replay" data-replay>⟲ 重新播放</button></div>`;
    }
    info.innerHTML = h;
    const rb = info.querySelector('[data-replay]');
    if (rb) rb.onclick = () => setFocus(S.focus, true);
  }
  function updateCellStepHighlight() {
    const c = focusedCell(), ol = document.getElementById('cellSteps');
    if (!c || !ol || c.leaderBranch == null) { if (branchLabel.el.textContent) branchLabel.el.textContent = ''; return; }
    // 路径分支 0上升 1高空 2下沉 3近地面 → 文字顺序（上升起点的环流从上升开始，下沉起点的从下沉开始）
    const def = c.def, order = def.id === 'low' ? [0, 1, 2, 3] : [2, 3, 0, 1];
    const idx = order.indexOf(c.leaderBranch);
    [...ol.children].forEach((li, i) => li.classList.toggle('on', i === idx));
    const label = ['上升', '高空气流', '下沉', '近地面气流'][c.leaderBranch];
    if (branchLabel.el.textContent !== label) branchLabel.el.textContent = label;
  }

  function setFocus(f, replay) {
    const same = f && S.focus && f.kind === S.focus.kind && f.id === S.focus.id;
    if (same && !replay) f = null;
    S.focus = f; S.focusTime = 0; S.noteText = ''; S.noteFn = null;
    clearTracks();
    if (f && f.kind === 'wind') buildTracks('wind', f.id);
    if (f && S.step >= 0) closeSteps(true);
    if (f) {
      // 确保相关图层可见
      if (f.kind === 'pressure') S.layers.pressure = true;
      if (f.kind === 'cell') S.layers.cells = true;
      if (f.kind === 'wind') { if (!S.layers.winds && !S.layers.arrows) S.layers.winds = true; }
      syncToggles();
      if (S.morphTarget === 0) {
        const tbl = { eq: 0, sth: 22, spl: 38, ph: 58, trade: 14, west: 30, polar: 50, low: 12, mid: 28, high: 45 };
        let el = tbl[f.id] || 0; if (S.hemi === 'S') el = -el; else if (S.hemi === 'G') el *= 0.55;
        if (f.kind === 'cell') {
          const c = CBY[f.id], s = S.hemi === 'S' ? -1 : 1;
          const ty = S.hemi === 'G' ? 0 : s * Math.sin((c.lat0 + c.lat1) / 2 * D2R) * 0.85;
          const d = sphereCamDist() * (S.hemi === 'G' ? 0.9 : 0.6), tx = S.hemi === 'G' ? 0.38 : 0.62;
          tweenCam({ pos: new THREE.Vector3(tx, ty, d), tgt: new THREE.Vector3(tx, ty, 0) }, 1.3);
        } else if (f.kind === 'pressure' && f.id === 'eq') {
          const p = spherePose(el, 0), sh = new THREE.Vector3(0.45, 0, 0);   // 右移给成云致雨的分步标注留位置
          p.pos.add(sh); p.tgt.add(sh); tweenCam(p, 1.3);
        } else tweenCam(spherePose(el, 0), 1.3);
      }
    }
    syncFocusButtons(); renderInfo();
  }

  // ------------------------------------------------------------------ 形成过程
  function applyStep(i) {
    S.step = i;
    const st = G.STEPS[i].state;
    const v = FULL_VIEW();
    v.cells = st.cells === 'single' || st.cells === 'single-fade' ? 'single' : 'three';
    v.singleFade = st.cells === 'single-fade';
    v.cellSet = new Set(Array.isArray(st.cells) ? st.cells : []);
    v.pressureSet = new Set(Array.isArray(st.pressure) ? st.pressure : []);
    v.winds = !!st.winds;
    S.view = v;
    S.focus = null; clearTracks(); syncFocusButtons();
    S.layers.cells = true; S.layers.pressure = true;
    if (S.rotUser === undefined) S.rotUser = S.seasonOn ? S.rotBeforeSeason : S.layers.rotate;   // 记住进入讲解前的自转设置
    S.layers.rotate = !!st.rotate;
    syncToggles();
    if (st.deflect) {
      buildTracks('aloft');
      S.noteText = '白虚线为原方向，粉色轨迹向东偏';
      S.noteFn = () => earthWorld(frontLon() - 20, 52, 0.18);
    } else { S.noteText = ''; S.noteFn = null; }
    noteLabel.el.textContent = S.noteText;
    if (st.season) { setSeason(true); if (!S.seasonPlaying) toggleSeasonPlay(); } else setSeason(false);
    if (!st.season && S.morphTarget === 0) tweenCam(spherePose(st.deflect ? 12 : 6, st.deflect ? 0.25 : 0), 1.2);
    $('#stepTitle').textContent = G.STEPS[i].title;
    $('#stepText').innerHTML = G.STEPS[i].text;
    [...$('#stepDots').children].forEach((d, j) => d.classList.toggle('on', j === i));
    $('#stepPrev').disabled = i === 0;
    $('#stepNext').textContent = i === G.STEPS.length - 1 ? '完成 ✓' : '下一步 ›';
    renderInfo();
  }
  function openSteps() { $('#stepper').classList.remove('hidden'); applyStep(0); }
  function closeSteps(keepFocus) {
    $('#stepper').classList.add('hidden'); S.step = -1; S.view = FULL_VIEW(); S.noteText = ''; S.noteFn = null;
    if (tracks.mode === 'aloft') clearTracks();
    setSeason(false);
    if (S.rotUser !== undefined) { S.layers.rotate = S.rotUser; S.rotUser = undefined; syncToggles(); }
    if (!keepFocus) renderInfo();
  }

  // ------------------------------------------------------------------ 拾取
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const tip = $('#tooltip');
  function pick(ev) {
    const r = canvas.getBoundingClientRect();
    mouse.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const cellHits = ray.intersectObjects(cellViews.filter(c => c.alpha > 0.3 && c.def.id !== 'single').map(c => c.fill));
    if (cellHits.length) return cellHits[0].object.userData.item;
    const earthHit = ray.intersectObject(earth);
    const objs = [...arrowSets, ...bands].filter(b => b.alpha > 0.3).map(b => b.mesh);
    const hits = ray.intersectObjects(objs);
    if (hits.length && (!earthHit.length || hits[0].distance <= earthHit[0].distance + 0.02)) return hits[0].object.userData.item;
    // 箭头之间的粒子也属于风带。用地表纹理纬度补充拾取，展开和季移后仍与画面一致。
    if (earthHit.length && S.view.winds && (S.layers.winds || S.layers.arrows)) {
      const lat = earthHit[0].uv.y * 180 - 90;
      const wind = windGroups.find(g => {
        if (relevance(g) <= 0.3) return false;
        const [lo, hi] = windRange(g.id, g.hemi);
        return lat >= lo && lat <= hi;
      });
      if (wind) return wind;
    }
    return null;
  }
  const nameOf = (it) => it.kind === 'pressure' ? PBY[it.id].name + (it.hemi === 'G' ? '' : it.hemi === 'N' ? '（北）' : '（南）')
    : it.kind === 'wind' ? WBY[it.id].names[it.hemi] : (it.def.name + (it.hemi === 'N' ? '（北半球）' : '（南半球）'));
  let downXY = null;
  canvas.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5) return;
    const it = pick(e); if (it) setFocus({ kind: it.kind, id: it.id });
  });
  let hoverT = 0;
  canvas.addEventListener('pointermove', e => {
    const now = performance.now(); if (now - hoverT < 50) return; hoverT = now;
    const it = pick(e); const r = stage.getBoundingClientRect();
    if (it) { tip.textContent = nameOf(it) + ' · 点击单独演示'; tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 10) + 'px'; tip.style.opacity = 1; canvas.style.cursor = 'pointer'; }
    else { tip.style.opacity = 0; canvas.style.cursor = ''; }
  });
  canvas.addEventListener('pointerleave', () => { tip.style.opacity = 0; });

  // ------------------------------------------------------------------ UI
  function mkBtn(container, kind, id, color, text, tag) {
    const b = document.createElement('button'); b.dataset.kind = kind; b.dataset.id = id;
    b.innerHTML = `<i style="background:${color}"></i>${text}${tag ? `<span class="tag ${tag.c}">${tag.t}</span>` : ''}`;
    b.onclick = () => setFocus({ kind, id }); container.appendChild(b);
  }
  G.CELLS.forEach(c => mkBtn($('#listCells'), 'cell', c.id, c.color, c.name));
  G.PRESSURE.forEach(p => mkBtn($('#listPressure'), 'pressure', p.id, p.color, p.short, { c: p.kind, t: p.kind === 'low' ? '低' : '高' }));
  G.WIND.forEach(w => mkBtn($('#listWind'), 'wind', w.id, w.color, w.name));
  $('#listPressure').querySelectorAll('button').forEach(b => b.title = PBY[b.dataset.id].name);
  function syncFocusButtons() {
    document.querySelectorAll('.btns button').forEach(b => b.classList.toggle('on', !!S.focus && b.dataset.kind === S.focus.kind && b.dataset.id === S.focus.id));
  }
  $('#btnClearFocus').onclick = () => { setFocus(null); if (S.morphTarget === 0) tweenCam(spherePose(8, 0)); };
  document.querySelectorAll('#segHemi button').forEach(b => b.onclick = () => {
    S.hemi = b.dataset.h; document.querySelectorAll('#segHemi button').forEach(x => x.classList.toggle('on', x === b));
    if (S.focus) setFocus(S.focus, true);
    else if (S.morphTarget === 0) tweenCam(spherePose(S.hemi === 'N' ? 30 : S.hemi === 'S' ? -30 : 8, 0));
  });
  function syncToggles() { document.querySelectorAll('#toggles input').forEach(i => i.checked = !!S.layers[i.dataset.l]); }
  document.querySelectorAll('#toggles input').forEach(i => i.onchange = () => { S.layers[i.dataset.l] = i.checked; });
  $('#speed').oninput = (e) => { S.speed = +e.target.value; $('#speedVal').textContent = S.speed.toFixed(Number.isInteger(S.speed * 10) ? 1 : 2) + '×'; };
  function syncViewButtons() { document.querySelectorAll('#segView button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.morphTarget)); }
  document.querySelectorAll('#segView button').forEach(b => b.onclick = () => setMorphTarget(+b.dataset.v));
  const ms = $('#morphSlider');
  ms.addEventListener('input', () => {
    if (!S.morphDragging) { S.morphDragging = true; if (S.morph < 0.01) sphereSaved = { pos: camera.position.clone(), tgt: controls.target.clone() }; }
    S.morph = S.morphTarget = +ms.value; morphCam = null; camTween = null;
    const a = sphereSaved || spherePose(8, 0), b = planeCam(), e = ease(S.morph);
    camera.position.lerpVectors(a.pos, b.pos, e); controls.target.lerpVectors(a.tgt, b.tgt, e);
  });
  ms.addEventListener('change', () => { S.morphDragging = false; const v = S.morph > 0.5 ? 1 : 0; S.morphTarget = -1; setMorphTarget(v); });
  $('#btnReset').onclick = () => {
    setFocus(null); closeSteps(); S.hemi = 'G'; document.querySelectorAll('#segHemi button').forEach(x => x.classList.toggle('on', x.dataset.h === 'G'));
    S.layers = { pressure: true, winds: true, arrows: true, cells: true, labels: true, grid: true, tropics: false, rotate: false, weather: true }; syncToggles();
    S.paused = false; S.speed = 1; $('#speed').value = '1'; $('#speedVal').textContent = '1.0×';
    S.month = 4; $('#month').value = '4'; setSeason(false); S.rot = 0; sphereSaved = null;
    if (S.morphTarget === 0) tweenCam(spherePose(8, 0)); else tweenCam(planeCam());
  };
  $('#btnLeft').onclick = () => { $('#leftPanel').classList.toggle('open'); $('#infoPanel').classList.remove('open'); };
  $('#btnRight').onclick = () => { $('#infoPanel').classList.toggle('open'); $('#leftPanel').classList.remove('open'); };
  $('#btnSteps').onclick = () => { setFocus(null); openSteps(); };
  $('#stepPrev').onclick = () => { if (S.step > 0) applyStep(S.step - 1); };
  $('#stepNext').onclick = () => { if (S.step < G.STEPS.length - 1) applyStep(S.step + 1); else closeSteps(); };
  $('#stepClose').onclick = () => closeSteps();
  // 形成过程面板：按住标题栏拖动（鼠标/触屏），双击标题栏回到默认位置
  (() => {
    const box = $('#stepper'), head = box.querySelector('.stephead');
    let drag = null;
    const place = (x, y) => {
      const W = stage.clientWidth, H = stage.clientHeight, w = box.offsetWidth, h = box.offsetHeight;
      x = clamp(x, 4, Math.max(4, W - w - 4)); y = clamp(y, 4, Math.max(4, H - h - 4));   // 始终完整留在画面内
      box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.transform = 'none';
    };
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      const r = box.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: sr.left, sy: sr.top };
      head.setPointerCapture(e.pointerId); box.classList.add('dragging'); e.preventDefault();
    });
    head.addEventListener('pointermove', e => { if (drag) place(e.clientX - drag.sx - drag.dx, e.clientY - drag.sy - drag.dy); });
    const end = () => { drag = null; box.classList.remove('dragging'); };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
    head.addEventListener('dblclick', e => { if (e.target.closest('button')) return; box.style.left = box.style.top = box.style.transform = ''; applySize(1, null); });
    // 窗口或两侧面板宽度变化时，讲解框保持在舞台内
    new ResizeObserver(() => { if (box.style.transform === 'none') place(box.offsetLeft, box.offsetTop); }).observe(document.getElementById('stage'));
    // 放大/缩小：用鼠标拖四个角等比缩放（字号随之变化），拖左右边只改宽度；Ctrl+滚轮也可缩放；记住上次大小
    // 部分浏览器禁止本地文件访问存储，此时沿用默认字号与自动宽度。
    let sz = 1, wPx = null;
    try {
      sz = clamp(Number(localStorage.getItem('stepZoom')) || 1, 0.6, 2.2);
      wPx = Number(localStorage.getItem('stepWidth')) || null;
    } catch (e) { /* 本次使用默认值 */ }
    const applySize = (z, w) => {
      sz = clamp(z, 0.6, 2.2); box.style.setProperty('--sz', sz);
      wPx = w ? clamp(w, 260, stage.clientWidth - 8) : null;
      box.style.width = wPx ? wPx + 'px' : '';
      try { localStorage.setItem('stepZoom', sz); wPx ? localStorage.setItem('stepWidth', wPx) : localStorage.removeItem('stepWidth'); } catch (e) {}
    };
    applySize(sz, wPx);
    box.querySelectorAll('.rz').forEach(hd => {
      hd.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        const sr = stage.getBoundingClientRect(), r = box.getBoundingClientRect();
        const st = { mode: hd.dataset.rz, x: e.clientX, y: e.clientY, w: r.width, h: r.height, z: sz,
          left: r.left - sr.left, top: r.top - sr.top, right: r.right - sr.left, bottom: r.bottom - sr.top };
        box.style.left = st.left + 'px'; box.style.top = st.top + 'px'; box.style.transform = 'none';
        box.classList.add('resizing'); hd.setPointerCapture(e.pointerId);
        const move = ev => {
          const dx = ev.clientX - st.x, dy = ev.clientY - st.y, m = st.mode;
          if (m === 'e' || m === 'w') {           // 只改宽度，文字重新排版
            const w = st.w + (m === 'e' ? dx : -dx);
            applySize(sz, w);
            if (m === 'w') box.style.left = (st.right - box.offsetWidth) + 'px';
            return;
          }
          // 角：按对角线方向的位移等比缩放
          const sx = m.includes('e') ? 1 : -1, sy = m.includes('s') ? 1 : -1;
          const grow = (dx * sx * st.w + dy * sy * st.h) / (st.w * st.w + st.h * st.h);   // 投影到对角线
          const f = clamp(1 + grow, 0.6 / st.z, 2.2 / st.z);
          applySize(st.z * f, st.w * f);
          const w = box.offsetWidth, h = box.offsetHeight;
          box.style.left = (sx > 0 ? st.left : st.right - w) + 'px';
          box.style.top = (sy > 0 ? st.top : st.bottom - h) + 'px';
        };
        const up = () => { hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); box.classList.remove('resizing'); place(box.offsetLeft, box.offsetTop); };
        hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
      });
    });
    box.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); const f = e.deltaY < 0 ? 1.1 : 1 / 1.1; applySize(sz * f, wPx ? wPx * f : null); if (box.style.transform === 'none') place(box.offsetLeft, box.offsetTop); }, { passive: false });
    $('#stepFold').onclick = () => { const f = box.classList.toggle('folded'); $('#stepFold').textContent = f ? '▢' : '—'; };
  })();
  G.STEPS.forEach((s, i) => { const d = document.createElement('span'); d.title = s.title; d.onclick = () => applyStep(i); $('#stepDots').appendChild(d); });

  // 季节控制
  MONTHS.forEach(m => { const s = document.createElement('span'); s.textContent = m.replace('月', ''); $('#monthTicks').appendChild(s); });
  function setSeason(on) {
    if (on && S.step >= 0 && !G.STEPS[S.step].state.season) closeSteps();
    if (on && !S.seasonOn) {
      // 初次观察季节时固定地球，镜头朝向两座城市。仍可手动旋转或重新开启自转。
      S.rotBeforeSeason = S.layers.rotate;
      S.layers.rotate = false; S.rot = 0; syncToggles();
      const pose = spherePose(10, 15 * D2R);
      if (S.morphTarget === 0) tweenCam(pose, 1);
      else sphereSaved = pose;
    } else if (!on && S.seasonOn) {
      if (S.seasonPlaying) toggleSeasonPlay();
      if (S.step < 0) { S.layers.rotate = S.rotBeforeSeason; syncToggles(); }
    }
    S.seasonOn = on; $('#seasonOn').checked = on;
    for (const L of siteMeshes) L.m.visible = on;
    updateSeason();
  }
  function setSeasonMonth(m) {
    if (!Number.isFinite(Number(m))) return;
    if (S.seasonPlaying) toggleSeasonPlay();
    S.month = clamp(Number(m), 1, 12.99); $('#month').value = S.month;
    setSeason(true);
  }
  $('#seasonOn').onchange = (e) => setSeason(e.target.checked);
  $('#month').oninput = (e) => setSeasonMonth(e.target.value);
  function toggleSeasonPlay() { S.seasonPlaying = !S.seasonPlaying; $('#seasonPlay').textContent = S.seasonPlaying ? '❚❚' : '▶'; }
  $('#seasonPlay').onclick = toggleSeasonPlay;

  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' && (e.target.closest('input,textarea,select,[contenteditable]') || !$('#quiz').classList.contains('hidden'))) return;
    if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); setMorphTarget(S.morphTarget ? 0 : 1); }
    else if (e.key === 'Escape') { if (!$('#quiz').classList.contains('hidden')) $('#quiz').classList.add('hidden'); else if (S.step >= 0) closeSteps(); else setFocus(null); }
    else if (e.key === 'ArrowRight' && S.step >= 0) { e.preventDefault(); $('#stepNext').click(); }
    else if (e.key === 'ArrowLeft' && S.step >= 0) { e.preventDefault(); $('#stepPrev').click(); }
  });

  // ------------------------------------------------------------------ 两侧面板：拖动调宽 / 收起展开
  (() => {
    const layout = document.querySelector('.layout');
    const KEY = 'panelW';
    const MIN = 190, SNAP = 110, STAGE_MIN = 420;
    let st = {};
    try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
    const defW = (side) => parseFloat(getComputedStyle(layout).getPropertyValue(side === 'l' ? '--lw' : '--rw')) || (side === 'l' ? 268 : 330);
    const curW = (side) => (side === 'l' ? $('#leftPanel') : $('#infoPanel')).getBoundingClientRect().width;
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    function apply() {
      for (const side of ['l', 'r']) {
        const v = side === 'l' ? '--lw' : '--rw';
        if (st[side]) layout.style.setProperty(v, st[side] + 'px'); else layout.style.removeProperty(v);
        layout.classList.toggle(side + 'c', !!st[side + 'c']);
        const k = layout.querySelector('.gutter.' + side + ' .knob');
        const closed = !!st[side + 'c'];
        k.textContent = side === 'l' ? (closed ? '›' : '‹') : (closed ? '‹' : '›');
      }
    }
    function maxW(side) {   // 保证中间舞台至少 STAGE_MIN 宽
      const other = side === 'l' ? (st.rc ? 0 : curW('r')) : (st.lc ? 0 : curW('l'));
      return Math.max(MIN, Math.min(640, layout.clientWidth - other - STAGE_MIN));
    }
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
          let w = side === 'l' ? ev.clientX - r.left : r.right - ev.clientX;
          g.moved = true;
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
    // 快捷键 [ ] 收起/展开左右面板
    window.addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('input,textarea')) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === '[' || e.code === 'BracketLeft') toggle('l'); else if (e.key === ']' || e.code === 'BracketRight') toggle('r');
    });
    // 窗口变小时，保存的宽度可能挤压舞台：自动收窄
    window.addEventListener('resize', () => { for (const s2 of ['l', 'r']) if (st[s2] && st[s2] > maxW(s2)) { st[s2] = maxW(s2); apply(); } });
    apply();
    window.__panels = { st, apply, toggle, defW };
  })();

  // ------------------------------------------------------------------ 尺寸
  let lastSize = [0, 0];
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    // 投屏和分步讲解时给南北两端留出空间，偏移投影中心，拾取仍使用同一个相机。
    const box = $('#stepper');
    const top = box.offsetHeight && box.offsetLeft >= 0 ? Math.min(box.offsetHeight + 15, h * 0.35) : 0;
    const bottom = Math.min($('#seasonbar').offsetHeight + 13, h * 0.32);
    const extent = w < 560 ? 1.93 : 2.25;
    const available = Math.max(0.4, (h - top - bottom) / h);
    camera.zoom = Math.min(1, available * Math.max(1, extent * h / (w * 1.42)));
    camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);
    if (w === lastSize[0] && h === lastSize[1]) return;
    lastSize = [w, h];
    const compact = w < 740 || h < 500;
    if (compact !== S.compact) {
      S.compact = compact;
      for (const L of labels) if (L.compact) L.el.innerHTML = compact ? L.compact : L.html;
      updateSeason();
    }
    renderer.setSize(w, h, false); camera.aspect = w / Math.max(h, 1); camera.updateProjectionMatrix();
    // 窗口变化时重新适配视距（保持当前视角方向）
    if (!morphCam && !S.morphDragging) {
      camTween = null;
      if (S.morph === 0) {
        const dir = camera.position.clone().sub(controls.target); if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        controls.target.set(0, 0, 0); camera.position.copy(dir.normalize().multiplyScalar(sphereCamDist()));
      } else if (S.morph === 1) { const p = planeCam(); camera.position.copy(p.pos); controls.target.copy(p.tgt); }
    }
  }
  const stageObserver = new ResizeObserver(resize);
  stageObserver.observe(stage);
  stageObserver.observe($('#stepper'));
  stageObserver.observe($('#seasonbar'));
  resize();

  // ------------------------------------------------------------------ 主循环
  const initPose = spherePose(8, 0);
  camera.position.copy(initPose.pos); controls.target.copy(initPose.tgt);
  setSeason(false);
  renderInfo(); syncToggles();
  let last = performance.now();
  function frame(now) {
    const realDt = Math.min(0.3, Math.max(0, (now - last) / 1000)); last = now;
    const rdt = Math.min(0.05, realDt);   // 粒子等模拟步长上限，避免跳变
    const dt = S.paused ? 0 : rdt * S.speed;
    S.time += dt; S.focusTime += dt;

    // 立体 ↔ 平面
    if (!S.morphDragging && S.morph !== S.morphTarget && S.morphTarget >= 0) {
      const dir = Math.sign(S.morphTarget - S.morph);
      S.morph = clamp(S.morph + dir * realDt / 1.8, 0, 1);
      if ((dir > 0 && S.morph >= S.morphTarget) || (dir < 0 && S.morph <= S.morphTarget)) S.morph = S.morphTarget;
      ms.value = S.morph;
      if (morphCam) {
        const span = Math.abs(S.morphTarget - morphCam.m0) || 1, prog = ease(clamp(Math.abs(S.morph - morphCam.m0) / span, 0, 1));
        camera.position.lerpVectors(morphCam.from.pos, morphCam.to.pos, prog);
        controls.target.lerpVectors(morphCam.from.tgt, morphCam.to.tgt, prog);
        if (S.morph === S.morphTarget) morphCam = null;
      }
    }
    S.e = ease(S.morph); S.k = 1 - S.e;
    const flat = S.morph > 0.001;
    controls.enableRotate = !flat;
    controls.enabled = !morphCam && !S.morphDragging;
    controls.screenSpacePanning = true;

    // 季节播放
    if (dt && S.seasonPlaying && S.seasonOn) { S.month += dt * 1.3; if (S.month >= 13) S.month -= 12; $('#month').value = S.month; updateSeason(); }

    // 自转
    if (S.layers.rotate && !flat) S.rot += dt * 0.12;
    S.rotDisp = S.rot * (1 - S.e);
    earthGroup.rotation.y = S.rotDisp;

    // 相机补间
    if (camTween) {
      camTween.t += realDt / camTween.dur; const p = ease(Math.min(1, camTween.t));
      camera.position.lerpVectors(camTween.p0, camTween.p1, p); controls.target.lerpVectors(camTween.t0, camTween.t1, p);
      if (camTween.t >= 1) camTween = null;
    }
    controls.update();
    S.camAz = Math.atan2(camera.position.x, camera.position.z) * (1 - S.e);
    cellGroup.rotation.y = S.camAz;
    {
      const cv = camera.position.clone();
      const dist = cv.length(), horiz = Math.hypot(cv.x, cv.z) / Math.max(dist, 1e-6);
      const z = clamp(horiz / Math.max(dist, 1.05), 0, 0.6);
      if (Math.abs(z - S.silZ) > 0.002) { S.silZ = z; S.silR = Math.sqrt(1 - z * z); S.geoKey = ''; }
    }

    refreshGeometry();
    updateAlphas(rdt);
    for (const l of gridLines) l.line.visible = S.layers.grid;
    for (const l of tropicLines) l.line.visible = S.layers.tropics;
    sunLine.line.visible = S.seasonOn;
    for (const pl of profLines) pl.l.visible = S.layers.cells;
    for (const s of siteMeshes) { s.m.visible = S.seasonOn; const sc = 1 + 0.35 * Math.sin(S.time * 5); s.m.scale.set(sc, sc, sc); }
    glow.material.opacity = 1 - S.e; glow.visible = S.e < 0.99;
    S.stars.material.opacity = 0.6 * (1 - S.e * 0.7);

    const ps = lerp(1, 1.9, S.e);
    windCloud.mat.uniforms.uScale.value = vertCloud.mat.uniforms.uScale.value = ps;
    trackCloud.mat.uniforms.uScale.value = Math.max(ps, camera.position.distanceTo(controls.target) / 4.5) * renderer.getPixelRatio();
    cellCloud.mat.uniforms.uScale.value = profRain.mat.uniforms.uScale.value = lerp(1, 1.6, S.e);
    rainCloud.mat.uniforms.uScale.value = ps;
    stepWinds(dt); stepCells(dt); stepVertical(); stepClouds(dt); stepTracks(dt);
    renderer.render(scene, camera);
    updateCellStepHighlight();
    updateLabels();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__app = { S, setFocus, setMorphTarget, applyStep, camera, controls, planeCam, renderer, scene,
    setSeason, setSeasonMonth, controllingBelt, toggleSeasonPlay };
})();
