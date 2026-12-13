/* 地面观测台。世界单位为米，正东为 +X，天顶为 +Y，正北为 -Z。
 * 杆顶为太阳视运动的观测点，太阳球到杆顶的距离只用于展示方向。
 */
(function () {
  'use strict';
  EM.makeGround = function (parent, box) {
    const T = THREE;
    const PI = Math.PI, TAU = PI * 2, rad = PI / 180;
    const V = (x, y, z) => new T.Vector3(x, y, z);
    const C = c => new T.Color(c);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const polar = (a, r, y) => V(Math.sin(a) * r, y, -Math.cos(a) * r);
    function direction(alt, az) {
      const el = alt * rad;
      return polar(az * rad, Math.cos(el), Math.sin(el));
    }
    function add(obj) { parent.add(obj); return obj; }
    const plain = (color, extra) => new T.MeshBasicMaterial({ color, ...extra });
    const matte = color => new T.MeshLambertMaterial({ color });
    function mesh(geometry, material, y = 0) {
      const m = add(new T.Mesh(geometry, material));
      m.position.y = y;
      return m;
    }
    function drum(top, bottom, y, h, material, n = 128) {
      return mesh(new T.CylinderGeometry(top, bottom, h, n), material, y);
    }
    function ring(r, thickness, y, color) {
      const m = mesh(new T.RingGeometry(r - thickness, r, 160), plain(color, { side: T.DoubleSide }), y);
      m.rotation.x = -PI / 2;
      return m;
    }

    const skyLight = add(new T.HemisphereLight(0xc9efff, 0x738ab1, 0.85));
    const direct = add(new T.DirectionalLight(0xffebab, 1.1));
    // 固定种子只用于布置景物，切换季节、时刻和视图时保持同一片山林。
    let seed = 49193;
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    // 雪峰、岩石与松树合并为一份三角网格，避免每棵树单独绘制。
    function landscape() {
      const xyz = [], rgb = [];
      function face(a, b, c, tint, k = 1) {
        const col = C(tint).multiplyScalar(k);
        for (const p of [a, b, c]) { xyz.push(p.x, p.y, p.z); rgb.push(col.r, col.g, col.b); }
      }
      function strip(a, b, color) {
        for (let i = 0; i < a.length; i++) {
          const j = (i + 1) % a.length;
          face(a[i], b[i], b[j], color, 0.77 + rand() * 0.24);
          face(a[i], b[j], a[j], color, 0.82 + rand() * 0.24);
        }
      }
      const loop = (n, fn) => Array.from({ length: n }, (_, i) => fn(TAU * i / n, i));
      const coast = loop(80, a => polar(a, 5.1 + rand() * 0.42, -1.01 + rand() * 0.26));
      const cliffs = loop(80, a => polar(a, 4.82 + 0.32 * rand(), -0.46 + 0.35 * rand()));
      const grass = loop(80, a => polar(a, 4.35 + rand() * 0.28, -0.43 + 0.17 * rand()));
      strip(loop(80, a => polar(a, 3.45 + rand() * 0.69, -1.48 - rand() * 0.3)), coast, 0x253954);
      strip(coast, cliffs, 0x49607a);
      strip(cliffs, grass, 0x368278);
      strip(grass, loop(80, a => polar(a, 3.77, -0.32)), 0x5aa28b);
      // 西北侧的微缩雪山。其余方位保持低矮，不挡住盘面。
      for (const [az, h] of [[-1.28, 0.6], [-1.07, 0.92], [-0.88, 1.52], [-0.68, 0.88], [-0.45, 1.32], [-0.21, 0.81], [0, 0.45]]) {
        const peak = polar(az, 4.82, h - 0.27);
        const foot = loop(6, a => polar(az + 0.19 * Math.cos(a), 4.78 + Math.sin(a) * 0.57, -0.38));
        const snow = foot.map(p => peak.clone().lerp(p, 0.18 + rand() * 0.21));
        strip(foot, snow, 0x627d95);
        snow.forEach((q, i) => face(q, snow[(i + 1) % 6], peak, h > 0.8 ? 0xe8f4ff : 0x8da9bb, 0.74 + rand() * 0.26));
      }
      function pine(a, r, y, h) {
        const p = polar(a, r, y);
        const circle = (height, radius) => loop(5, angle => polar(angle, radius * h, height * h).add(p));
        strip(circle(-0.1, 0.043), circle(0.38, 0.033), 0x4e5047);
        const colors = rand() < 0.18 ? [0xa8642d, 0xce9541, 0xf7bc62] : [0x17494d, 0x236662, 0x418f77];
        for (let tier = 0; tier < 3; tier++) {
          const rim = circle(0.22 + 0.22 * tier, 0.26 - tier * 0.055);
          const tip = p.clone().add(V(0, (0.67 + 0.2 * tier) * h, 0));
          rim.forEach((q, i) => face(q, rim[(i + 1) % rim.length], tip, colors[tier], 0.7 + 0.4 * rand()));
        }
      }
      for (let i = 0; i < 61; i++) {
        const angle = rand() * TAU;
        if (Math.sin(6 * angle) < -0.62) continue;
        const back = Math.max(0, Math.cos(angle + 0.8));
        pine(angle, 4.38 + rand() * 0.48, -0.42, 0.35 + (0.29 + back * 0.62) * rand());
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      return mesh(geo, plain(0xffffff, { vertexColors: true, side: T.DoubleSide }));
    }
    const island = landscape();
    // 铜边刻度盘。所有刻度使用与标杆相同的比例，圆环每隔半米画一圈。
    const radius = 4, shadowLimit = 3.91, poleTop = V(0, 1, 0), orbitR = 3.15;
    const darkMetal = matte(0x20354c), brass = matte(0xf6b755);
    drum(4.04, 4.19, -0.32, 0.5, darkMetal);
    drum(4.09, 4.09, -0.37, 0.04, plain(0x42daf0));
    drum(4.035, 4.05, -0.124, 0.19, brass);
    function dialMap() {
      const el = document.createElement('canvas');
      el.width = el.height = 2048;
      const g = el.getContext('2d'); g.translate(1024, 1024);
      function circle(r, color, w) {
        g.beginPath(); g.arc(0, 0, r, 0, TAU); g.strokeStyle = color; g.lineWidth = w; g.stroke();
      }
      const bg = g.createRadialGradient(0, 0, 0, 0, 0, 1024);
      bg.addColorStop(0, '#28536d'); bg.addColorStop(0.78, '#1c425c'); bg.addColorStop(0.87, '#163952'); bg.addColorStop(1, '#0c283f');
      g.fillStyle = bg; g.fillRect(-1024, -1024, 2048, 2048);
      for (let k = 1; k <= 7; k++) {
        if (k % 2) g.setLineDash([7, 10]);
        circle(k * 128, k % 2 ? '#426882' : '#6896ac', k % 2 ? 2 : 3);
        g.setLineDash([]);
      }
      circle(1005, '#f0ba60', 5); circle(913, '#739ab1', 3);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 360; i += 2) {
        const major = i % 30 === 0, axis = i % 90 === 0;
        g.save(); g.rotate(i * rad);
        if (major) {
          g.fillStyle = axis ? '#6397af' : '#355e76';
          g.fillRect(-2, -891, 4, 847);
        }
        g.fillStyle = i === 0 ? '#ffb95b' : major ? '#ffe0a1' : '#88c8d9';
        g.fillRect(major ? -4 : -2, -989, major ? 8 : 4, major ? 62 : i % 10 === 0 ? 45 : 23);
        if (major && !axis) {
          g.font = 'bold 40px Arial';
          g.fillText(i + '°', 0, -845);
        }
        if (axis) {
          g.beginPath(); g.moveTo(0, -954); g.lineTo(25, -866); g.lineTo(0, -885); g.lineTo(-25, -866); g.closePath(); g.fill();
        }
        g.restore();
      }
      // 从南侧观看时，距离数字朝向观测者。
      g.fillStyle = '#b4dce9'; g.font = 'bold 39px Arial';
      for (let m = 1; m <= 3; m++) g.fillText(m + ' m', 74, m * 256 - 31);
      const map = new T.CanvasTexture(el);
      map.anisotropy = 4;
      return map;
    }
    const dial = mesh(new T.CircleGeometry(radius, 160), plain(0xffffff, { map: dialMap() }));
    dial.rotation.x = -PI / 2;
    ring(4.018, 0.026, 0.009, 0xfdd184);
    ring(0.18, 0.012, 0.012, 0x8beaf6);
    drum(0.084, 0.111, 0.036, 0.072, brass, 32);
    drum(0.054, 0.054, 0.505, 0.96, matte(0xfff8d3), 32);
    for (let i = 1; i < 10; i++) drum(0.056, 0.056, i / 10, i === 5 ? 0.046 : 0.023, darkMetal, 24);
    drum(0.061, 0.061, 0.971, 0.058, plain(0xffc15c), 24);

    const mint = 0x4cf5da, gold = 0xffc458, up = V(0, 1, 0);
    const sun = mesh(new T.SphereGeometry(0.185, 32, 20), plain(0xffe8a1));
    EM.glow(sun, 0xffa93a, 2.15);
    EM.glow(sun, 0xfff2b2, 0.91);

    // 地平圈位于杆顶。日行轨迹只绘制当天在地平线以上的部分。
    const horizon = EM.line(parent, EM.path(u => polar(TAU * u, orbitR, 1), 240), 0x79ddf8, 0.46, 0.104);
    const daylight = add(new T.Group());
    function dynamicLine(group, color, opacity, count = 2) {
      const obj = EM.line(group, Array.from({ length: count }, () => V(0, 0, 0)), color, opacity);
      obj.frustumCulled = false;
      const pos = obj.geometry.attributes.position;
      obj.trace = fn => {
        for (let i = 0; i < count; i++) {
          const p = fn(i / (count - 1));
          pos.setXYZ(i, p.x, p.y, p.z);
        }
        pos.needsUpdate = true;
      };
      return obj;
    }
    const track = dynamicLine(daylight, gold, 0.95, 193);
    const trackArrows = [0.24, 0.76].map(u => {
      const a = new T.Mesh(new T.ConeGeometry(0.055, 0.168, 14), plain(gold));
      daylight.add(a); return { obj: a, u };
    });
    const dotGeometry = new T.SphereGeometry(0.039, 10, 8);
    const dots = new T.InstancedMesh(dotGeometry, plain(0xffdc84), 25);
    daylight.add(dots); dots.frustumCulled = false;
    const risePos = V(), setPos = V(), noonPos = V();
    let lastLat, lastDecl;
    function updateTrack(s) {
      if (s.lat === lastLat && s.decl === lastDecl) return;
      lastLat = s.lat; lastDecl = s.decl;
      daylight.visible = s.solar.length > 0.001 && s.solar.noon > 0.00001;
      if (!daylight.visible) return;
      const start = s.solar.rise ?? 0, end = s.solar.set ?? 1440;
      const at = t => {
        const {alt, az} = EM.solar(s.lat, s.decl, t);
        return direction(alt, az).multiplyScalar(orbitR).add(poleTop);
      };
      const sample = u => at(start + u * (end - start));
      track.trace(sample);
      risePos.copy(sample(0)); setPos.copy(sample(1)); noonPos.copy(sample(0.5));
      trackArrows.forEach(({obj, u}) => {
        obj.visible = end - start > 110;
        obj.position.copy(sample(u));
        obj.quaternion.setFromUnitVectors(up, sample(u + 0.001).sub(sample(u - 0.001)).normalize());
      });
      const matrix = new T.Matrix4();
      dots.count = 0;
      for (let t = Math.ceil(start / 60) * 60; t < end; t += 60) {
        const factor = t === 720 ? 1.82 : t % 180 === 0 ? 1.24 : 0.8;
        matrix.makeScale(factor, factor, factor).setPosition(at(t));
        dots.setMatrixAt(dots.count++, matrix);
      }
      dots.instanceMatrix.needsUpdate = true;
    }

    // 射向杆顶的光线及其延长线在地面与影端相交。水平辅助线和弧线表示太阳高度角。
    const rays = add(new T.Group());
    const ray = dynamicLine(rays, 0xffe693, 1);
    const extended = dynamicLine(rays, 0xffd37e, 0.6);
    const level = dynamicLine(rays, 0x9fe7fa, 0.75);
    const angle = dynamicLine(rays, 0xffc552, 1, 40);
    const lightArrow = new T.Mesh(new T.ConeGeometry(0.06, 0.19, 14), plain(0xffe391));
    rays.add(lightArrow);
    const shadow = mesh(new T.BoxGeometry(0.118, 0.006, 1), plain(0x020a14, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const tip = ring(0.092, 0.028, 0.015, mint);
    const beyond = mesh(new T.ConeGeometry(0.109, 0.22, 12), plain(mint));
    const shadowEnd = V();
    function updateLight(s) {
      const { alt, az } = s.solar;
      const d = direction(alt, az);
      const daylightMix = smooth(-8, 20, alt), twilight = 1 - smooth(0, 16, Math.abs(alt));
      island.material.color.copy(C(0x465a99)).lerp(C(0xf3fbff), daylightMix).lerp(C(0xf59877), 0.41 * twilight);
      dial.material.color.copy(C(0x92b9e4)).lerp(C(0xffffff), daylightMix);
      skyLight.intensity = 0.59 + 0.32 * daylightMix;
      direct.position.copy(d).multiplyScalar(10);
      direct.color.copy(C(0xff9054)).lerp(C(0xfff8d6), daylightMix);
      direct.intensity = alt > 0 ? 0.92 * smooth(0, 21, alt) : 0;
      track.material.opacity = 0.43 + 0.57 * daylightMix;
      horizon.material.opacity = daylight.visible ? 0.45 : 0.64;
      const above = alt > 1e-7;
      sun.visible = above;
      rays.visible = above && s.layers.rays;
      shadow.visible = tip.visible = beyond.visible = false;
      shadowEnd.set(0, 0, 0);
      if (!above) return 0;
      sun.material.color.copy(C(0xff853e)).lerp(C(0xffefad), daylightMix);
      sun.position.copy(d).multiplyScalar(orbitR).add(poleTop);
      // 高为 1 米，地平面上的影长为 cot(太阳高度)，方位与太阳相反。
      const length = 1 / Math.tan(alt * rad);
      const full = length <= shadowLimit, shown = Math.min(shadowLimit, length);
      const along = polar((az + 180) * rad, 1, 0);
      shadowEnd.copy(along).multiplyScalar(shown);
      shadow.visible = shown > 0.1;
      shadow.scale.z = shown;
      shadow.rotation.y = -az * rad;
      shadow.position.copy(shadowEnd).multiplyScalar(0.5); shadow.position.y = 0.007;
      tip.visible = full && shown >= 0.12;
      tip.position.copy(shadowEnd); tip.position.y = 0.015;
      beyond.visible = !full;
      beyond.position.copy(shadowEnd); beyond.position.y = 0.018;
      beyond.quaternion.setFromUnitVectors(up, along);
      if (rays.visible) {
        lightArrow.position.copy(poleTop).addScaledVector(d, 1.64);
        lightArrow.quaternion.setFromUnitVectors(up, d.clone().negate());
        ray.trace(t => t ? sun.position : poleTop);
        // 影子很长时光线在盘沿上方截断，不能把截断点当成实际影端。
        extended.visible = shown > 0.12;
        extended.trace(t => t ? V(shadowEnd.x, full ? 0 : 1 - shown / length, shadowEnd.z) : poleTop);
        level.visible = angle.visible = alt < 89.95;
        level.trace(t => t ? polar(az * rad, 1.21, 1) : poleTop);
        angle.trace(t => direction(alt * t, az).multiplyScalar(0.83).add(poleTop));
      }
      return length;
    }

    // 文字跟随世界坐标投影。优先保留太阳高度、影长和方位，再安排日出日落时刻。
    const names = ['北', '东', '南', '西'];
    const compass = names.map((name, i) => ({
      pos: polar(i * PI / 2, 3.54, 0.03),
      el: EM.tag(box, i ? 'mint' : 'gold', name)
    }));
    const sunTag = EM.tag(box, 'gold', ''), shadowTag = EM.tag(box, 'mint', '');
    const poleTag = EM.tag(box, '', '1 米杆');
    const rise = EM.tag(box, 'gold', ''), set = EM.tag(box, 'gold', ''), noon = EM.tag(box, 'gold', '正午');
    const allTags = [sunTag, shadowTag, poleTag, rise, set, noon, ...compass.map(c => c.el)];
    const used = [];
    let w, h;
    function label(el, p, camera, dx, dy, important = false) {
      const v = p.clone().project(camera);
      if (Math.abs(v.z) > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return;
      const cx = (v.x + 1) * w / 2, cy = (1 - v.y) * h / 2;
      const rx = 10 + [...el.textContent].reduce((len, ch) => len + (ch.charCodeAt(0) > 255 ? 7 : 4), 0);
      const offsets = [[dx, dy], [-dx, -dy]];
      const away = (cx >= w / 2 ? 1 : -1) * (rx + 13);
      if (el === shadowTag) offsets.unshift([away, 0], [away, 21], [away, -21]);
      if (important) offsets.push([away, 0], [-away, 0], [0, 32], [0, -32]);
      for (const [a, b] of offsets) {
        const x = clamp(cx + a, rx + 4, w - rx - 4), y = cy + b;
        if (y < 16 || y > h - 16 || (x - rx < 170 && y < 75)) continue;
        if (used.some(r => Math.abs(x - r.x) < rx + r.rx + 2 && Math.abs(y - r.y) < r.ry + 15)) continue;
        used.push({ x, y, rx, ry: 14 });
        EM.place(el, p, camera, true, x - cx, y - cy);
        return;
      }
    }
    function setText(el, str) { if (el.textContent !== str) el.textContent = str; }
    return (s, camera) => {
      updateTrack(s);
      const len = updateLight(s);
      const {alt, length, noon: highest} = s.solar;
      w = box.clientWidth; h = box.clientHeight;
      used.length = 0;
      for (const el of allTags) el.hidden = true;
      if (!s.layers.labels) return;
      const small = w < 550;
      // 贴近正午的短影很容易被文字挡住，先给杆和整条影子留出位置。
      function reserve(p, radius) {
        const v = p.clone().project(camera);
        used.push({ x: (v.x + 1) * w / 2, y: (1 - v.y) * h / 2, rx: radius, ry: radius });
      }
      for (let i = 0; i <= 4; i++) {
        reserve(V(0, i / 4, 0), 4);
        if (sun.visible) reserve(shadowEnd.clone().multiplyScalar(i / 4), 5);
      }
      if (sun.visible) {
        reserve(sun.position, 10);
        setText(sunTag, '太阳高度 ' + alt.toFixed(1) + '°');
        label(sunTag, sun.position, camera, 0, -27, true);
        const distance = len < 0.00001 ? '0' : len < 0.01 ? '不足 0.01' : len > 999 ? '超过 999' : len.toFixed(2);
        setText(shadowTag, '影长 ' + distance + ' 米' + (len > shadowLimit ? ' · 超出台面' : ''));
        label(shadowTag, shadowEnd, camera, 0, 23, true);
      } else {
        const text = highest < -1e-6 ? '极夜 · 正午太阳高度 ' + highest.toFixed(1) + '°' :
          alt > -1e-6 ? '太阳位于地平线上' : '太阳在地平线下 · 无日影';
        setText(sunTag, text);
        label(sunTag, poleTop, camera, 0, -43, true);
      }
      for (const c of compass) label(c.el, c.pos, camera, 0, 0, true);
      label(poleTag, V(0, 0.52, 0), camera, 44, 0);
      if (daylight.visible && s.solar.rise != null && s.solar.set != null) {
        setText(rise, '日出' + (small ? '' : ' ' + EM.clock(s.solar.rise)));
        setText(set, '日落' + (small ? '' : ' ' + EM.clock(s.solar.set)));
        label(rise, risePos, camera, 0, -20, true);
        label(set, setPos, camera, 0, -20, true);
      }
      if (daylight.visible && !small && length > 2 && Math.abs(s.minute - 720) > 100) {
        label(noon, noonPos, camera, 0, -20);
      }
    };
  };
})();
