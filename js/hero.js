/* 首页 3D 点阵地球：陆地点阵 + 气压带纬线 + 三大风带粒子 */
(function () {
  const host = document.getElementById('heroGlobe');
  if (!host || !window.THREE) return;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { host.classList.add('noGL'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 4.4);
  const world = new THREE.Group();
  world.rotation.z = 23.44 * Math.PI / 180;   // 地轴倾斜
  scene.add(world);
  const spin = new THREE.Group(); world.add(spin);

  const D = Math.PI / 180;
  const v3 = (lon, lat, r) => new THREE.Vector3(r * Math.cos(lat * D) * Math.sin(lon * D), r * Math.sin(lat * D), r * Math.cos(lat * D) * Math.cos(lon * D));

  // 海洋底球
  spin.add(new THREE.Mesh(new THREE.SphereGeometry(0.995, 64, 48),
    new THREE.MeshBasicMaterial({ color: 0x0a1f3c })));

  // 大气辉光
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.12, 64, 48), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float d = clamp(abs(dot(vN, vV)) / 0.45, 0.0, 1.0); float a = pow(d, 3.0) * 0.55; gl_FragColor = vec4(0.3,0.6,1.0, a); }'
  }));
  world.add(glow);

  // 陆地点阵：先把陆地多边形画到等距圆柱投影画布上，再按斐波那契球面采样
  const W = 1440, H = 720, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  for (const ring of window.LAND_RINGS || []) {
    g.beginPath();
    for (let i = 0; i < ring.length; i += 2) { const x = (ring[i] + 180) / 360 * W, y = (90 - ring[i + 1]) / 180 * H; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath(); g.fill();
  }
  g.fillRect(0, (90 + 86) / 180 * H, W, H);
  const img = g.getImageData(0, 0, W, H).data;
  const isLand = (lon, lat) => { const x = Math.min(W - 1, Math.floor((lon + 180) / 360 * W)), y = Math.min(H - 1, Math.floor((90 - lat) / 180 * H)); return img[(y * W + x) * 4] > 128; };
  const NP = 26000, pos = [], col = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  const cLand = new THREE.Color(0x8fd1a8), cIce = new THREE.Color(0xdbe8f5), cDry = new THREE.Color(0xe7c983), tmp = new THREE.Color();
  for (let i = 0; i < NP; i++) {
    const y = 1 - 2 * (i + 0.5) / NP, lat = Math.asin(y) / D;
    let lon = ((i * ga) / D) % 360; if (lon > 180) lon -= 360;
    if (!isLand(lon, lat)) continue;
    const p = v3(lon, lat, 1.002); pos.push(p.x, p.y, p.z);
    const al = Math.abs(lat);
    if (al > 62) tmp.copy(cIce); else if (al > 15 && al < 35) tmp.copy(cLand).lerp(cDry, 0.55); else tmp.copy(cLand);
    col.push(tmp.r, tmp.g, tmp.b);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  spin.add(new THREE.Points(lg, new THREE.PointsMaterial({ size: 0.019, vertexColors: true, transparent: true, opacity: 1, depthWrite: false })));

  // 气压带纬线：0° 低压(红)、30° 高压(蓝)、60° 低压(橙)、90° 高压
  const belts = [[0, 0xff6b4a], [30, 0x3d8bff], [-30, 0x3d8bff], [60, 0xff9a4a], [-60, 0xff9a4a]];
  for (const [lat, c] of belts) {
    const pts = []; for (let l = -180; l <= 180; l += 3) pts.push(v3(l, lat, 1.006));
    spin.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.55 })));
  }

  // 风带粒子（方向与湘教版一致：北半球信风东北、西风西南、极地东风东北；南半球对称）
  const WIND = [
    { a: 4, b: 27, u: -1, v: -0.55, c: 0xffd43b },   // 信风：向西、向赤道
    { a: 33, b: 57, u: 1, v: 0.45, c: 0x51cf66 },    // 西风：向东、向高纬
    { a: 63, b: 84, u: -1, v: -0.4, c: 0x74c0fc },   // 极地东风：向西、向低纬
  ];
  const NW = 1500, wp = new Float32Array(NW * 3), wc = new Float32Array(NW * 3), P = [];
  function seed(p, fresh) {
    const w = WIND[Math.floor(Math.random() * 3)], s = Math.random() < 0.5 ? 1 : -1;
    p.w = w; p.s = s; p.lon = Math.random() * 360 - 180;
    p.lat = s * (w.a + Math.random() * (w.b - w.a)); p.life = fresh ? Math.random() : 0; p.sp = 0.6 + Math.random() * 0.8;
  }
  for (let i = 0; i < NW; i++) { const p = {}; seed(p, true); P.push(p); }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
  wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
  const wm = new THREE.PointsMaterial({ size: 0.03, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  spin.add(new THREE.Points(wg, wm));
  const cc = new THREE.Color();
  function stepWind(dt) {
    for (let i = 0; i < NW; i++) {
      const p = P[i], w = p.w;
      p.life += dt * 0.22;
      if (p.life > 1 || Math.abs(p.lat) < w.a - 1 || Math.abs(p.lat) > w.b + 1) seed(p, false);
      p.lon += w.u * 9 * p.sp * dt / Math.max(0.3, Math.cos(p.lat * D));
      p.lat += p.s * w.v * 4 * p.sp * dt;
      if (p.lon > 180) p.lon -= 360; if (p.lon < -180) p.lon += 360;
      const q = v3(p.lon, p.lat, 1.03); wp[i * 3] = q.x; wp[i * 3 + 1] = q.y; wp[i * 3 + 2] = q.z;
      const f = Math.sin(Math.PI * Math.min(1, p.life));
      cc.set(w.c).multiplyScalar(f); wc[i * 3] = cc.r; wc[i * 3 + 1] = cc.g; wc[i * 3 + 2] = cc.b;
    }
    wg.attributes.position.needsUpdate = true; wg.attributes.color.needsUpdate = true;
  }

  // 交互：拖动旋转，带惯性
  let drag = false, lx = 0, ly = 0, vx = 0.12, tiltX = 0.18;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { drag = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    vx = (e.clientX - lx) * 0.25; spin.rotation.y += (e.clientX - lx) * 0.006;
    tiltX = Math.max(-0.6, Math.min(0.6, tiltX + (e.clientY - ly) * 0.004));
    lx = e.clientX; ly = e.clientY;
  });
  el.addEventListener('pointerup', () => { drag = false; });
  el.addEventListener('pointercancel', () => { drag = false; });

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    camera.position.z = w / h < 0.9 ? 4.4 / Math.max(0.62, w / h / 0.9) : 4.4;
  }
  new ResizeObserver(resize).observe(host); resize();

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true, last = performance.now();
  new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(host);
  spin.rotation.y = -1.2;
  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!visible || document.hidden) return;
    if (!drag) { vx += (0.12 - vx) * 0.02; spin.rotation.y += vx * dt * (reduce ? 0.2 : 1); }
    world.rotation.x += (tiltX - world.rotation.x) * 0.08;
    if (!reduce) stepWind(dt);
    renderer.render(scene, camera);
  })(last);
  stepWind(0);
  host.classList.add('ready');
})();
