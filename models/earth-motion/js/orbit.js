/* 公转演示 · 春分起算太阳黄经，季节点可切换为同一地球在不同日期的位置。 */
(() => {
  'use strict';
  const T = THREE, RAD = EM.rad, TAU = 2 * Math.PI;
  EM.makeOrbit = function (parent, box, chooseDay, seeTilt) {
    const R = 3.7, SUN = 0.74, EARTH = 0.616, REF = 0.365;
    const clock = { value: 0 };
    const seasons = EM.terms.map(([day, name], i) => ({ day, name, L: i * 90 }));
    function point(a, r = R, y = 0) {
      return new T.Vector3(-r * Math.sin(a), y, -r * Math.cos(a));
    }
    function lines(parent, points, color, opacity, kind = T.LineSegments) {
      const geo = new T.BufferGeometry().setFromPoints(points);
      const mat = new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      const obj = new kind(geo, mat);
      parent.add(obj);
      return obj;
    }

    // 日面用随球面连续变化的多尺度噪声表现颗粒和暗纹。光球边缘略暗，外沿镶亮。
    const sunMat = new T.ShaderMaterial({
      uniforms: { clock },
      vertexShader: `
        varying vec3 vP;
        varying vec3 vN;
        void main() {
          vP = normal;
          vN = normalMatrix * normal;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }`,
      fragmentShader: `
        uniform float clock;
        varying vec3 vP;
        varying vec3 vN;
        float hash3(vec3 p){
          vec3 q = fract(p * vec3(.32713,.69397,.23741) + p.zxy * .18379);
          return fract(dot(q + 2.7, q.yzx * q.yzx + 1.3) * 7.21);
        }
        float noise3(vec3 p) {
          vec3 i=floor(p), f=fract(p);
          f=f*f*(3.0-2.0*f);
          vec3 x=vec3(1.,0.,0.), y=x.zxy, z=x.yzx;
          return mix(
            mix(mix(hash3(i),hash3(i+x),f.x),mix(hash3(i+y),hash3(i+x+y),f.x),f.y),
            mix(mix(hash3(i+z),hash3(i+x+z),f.x),mix(hash3(i+y+z),hash3(i+x+y+z),f.x),f.y),
            f.z
          );
        }
        void main(){
          vec3 p=normalize(vP);
          float face=max(0., normalize(vN).z);
          float t=clock*.085;
          float swirl=noise3(p*4.1+vec3(0.,t,0.));
          vec3 q=p*9.0+swirl*1.35;
          float cloud=.53*noise3(q-t)+.28*noise3(q*2.3+t)+.19*noise3(q*5.1);
          float granule=noise3(q*10.7+vec3(t,0.,-t));
          float heat=clamp(.58*cloud+.23*granule+.44*pow(face,.55)-.09,0.,1.);
          vec3 c=mix(vec3(1.,.26,.025),vec3(1.,.75,.20),smoothstep(.08,.68,heat));
          c=mix(c,vec3(1.,.99,.82),smoothstep(.53,.92,heat));
          c+=vec3(.04,.42,.19)*(1.-smoothstep(.03,.27,face));
          gl_FragColor=vec4(c,1.);
        }`,
    });
    const sun = new T.Mesh(new T.SphereGeometry(SUN, 80, 48), sunMat);
    parent.add(sun);

    // 始终在可见日缘上绘制几道纤细的日珥。弧根贴近日面，亮度沿弧缓缓移动。
    const limb = new T.Mesh(new T.PlaneGeometry(3.05 * SUN, 3.05 * SUN), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { clock },
      vertexShader: `
        varying vec2 p;
        void main() {
          p=(uv-.5)*3.05;
          vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
          gl_Position=projectionMatrix*(center+vec4(position.xy,0.,0.));
        }`,
      fragmentShader: `
        uniform float clock;
        varying vec2 p;
        float loopLight(float a, float span, float lift, float phase) {
          float t=.52*clock+phase;
          a+=.038*sin(.53*t);
          vec2 n=vec2(cos(a),sin(a));
          vec2 q=vec2(dot(p,vec2(-n.y,n.x)),dot(p,n)-.96);
          q.x+=q.y*(.19+.22*cos(.68*t));
          q/=vec2(span,lift*(1.+.16*sin(t)));
          float d=abs(length(q)-1.)*span;
          float flow=.64+.26*cos(2.*q.x-t)+.10*sin(t*1.7);
          return flow*(.7*exp(-68.*d)+.22*exp(-19.*d));
        }
        void main() {
          float r=length(p);
          if(r<.97 || r>1.49) discard;
          float a=atan(p.y,p.x);
          float rays=.48+.21*cos(17.*a+.51*clock)+.17*sin(39.*a-.73*clock)+.14*cos(60.*a+.4*clock);
          float edge=exp(-max(r-1.,0.)*(16.+9.*rays))*(.28+.64*rays);
          float arches=loopLight(.47,.14,.27,0.)+loopLight(.52,.09,.20,.4)
                      +loopLight(2.15,.105,.18,3.)+loopLight(3.57,.15,.25,1.8)
                      +loopLight(5.1,.09,.16,4.);
          gl_FragColor=vec4(1.,.53,.12,min(1.,edge+arches)*smoothstep(.97,1.025,r));
        }`,
    }));
    parent.add(limb);

    // 本地生成透明光晕。日冕的细束固定随机种子，切换和重置时不会闪烁。
    function halo(solar) {
      const cv = document.createElement('canvas');
      const size = solar ? 512 : 128, c = size / 2, edge = c / 3.1;
      cv.width = cv.height = size;
      const ctx = cv.getContext('2d');
      ctx.translate(c, c);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, c);
      const color = solar ? '255,139,32' : '58,210,255';
      for (const [r, a] of [[0, 0.95], [0.31, 0.88], [0.35, 0.48], [0.43, 0.23], [0.6, 0.08], [0.8, 0.026], [1, 0]]) {
        g.addColorStop(r, 'rgba(' + color + ',' + a + ')');
      }
      ctx.fillStyle = g;
      ctx.fillRect(-c, -c, size, size);
      if (solar) {
        let seed = 491;
        const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 780; i++) {
          const reach = edge * (1.05 + Math.pow(rand(), 4) * 0.82);
          ctx.rotate(rand() * TAU);
          const glow = ctx.createLinearGradient(edge * 0.9, 0, reach, 0);
          glow.addColorStop(0, 'rgba(255,171,60,.20)');
          glow.addColorStop(1, 'rgba(244,102,12,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.moveTo(edge * 0.94, -1.6);
          ctx.quadraticCurveTo(edge * 1.09, -1.1, reach, rand() * 14 - 7);
          ctx.lineTo(edge * 0.94, 1.6);
          ctx.fill();
        }
      }
      const mat = new T.SpriteMaterial({
        map: new T.CanvasTexture(cv), transparent: true, depthWrite: false,
        opacity: solar ? 0.94 : 0.44, blending: T.AdditiveBlending,
      });
      const obj = new T.Sprite(mat);
      obj.scale.setScalar(6.2 * (solar ? SUN : EARTH));
      parent.add(obj);
      return obj;
    }
    const corona = halo(true), trackerGlow = halo(false);

    // 每 15° 一条刻度，二分二至的位置留给发光标记。
    const marks = [];
    for (let i = 0; i < 24; i++) {
      if (i % 6 === 0) continue;
      const a = TAU * i / 24;
      marks.push(point(a, R + 0.08), point(a, R + 0.174));
    }
    lines(parent, marks, 0xffda9d, 0.44);
    const ring = (r) => Array.from({ length: 256 }, (_, i) => point(TAU * i / 256, r));
    lines(parent, ring(R), 0xffd487, 0.66, T.LineLoop);

    // 轨迹贴在黄道面上，尾端和两侧平缓淡出，弧内细光沿公转方向前移。
    const tail = new T.Group();
    parent.add(tail);
    const trailGeo = new T.PlaneGeometry(1, 1, 104, 1);
    const coords = trailGeo.attributes.position, uv = trailGeo.attributes.uv;
    for (let i = 0; i < coords.count; i++) {
      const t = uv.getX(i), side = 2 * uv.getY(i) - 1;
      const p = point((t - 1) * 1.76, R + side * (0.065 + 0.13 * t));
      coords.setXYZ(i, p.x, p.y, p.z);
    }
    tail.add(new T.Mesh(trailGeo, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      side: T.DoubleSide, uniforms: { clock },
      vertexShader: `
        varying vec2 coord;
        void main() {
          coord=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform float clock;
        varying vec2 coord;
        void main() {
          float t=coord.x, r=abs(coord.y*2.-1.);
          float moving=pow(.5+.5*cos(12.*t-1.9*clock),6.);
          float halo=.30*exp(-4.5*r*r);
          float line=(.65+.24*moving)*exp(-74.*r*r);
          float alpha=(halo+line)*smoothstep(.02,.99,t);
          gl_FragColor=vec4(mix(vec3(.12,.63,.82),vec3(.43,1.,.79),t),alpha);
        }`,
    })));
    function arrow(parent, pos, dir, color, r, h) {
      const cone = new T.Mesh(new T.ConeGeometry(r, h, 18), new T.MeshBasicMaterial({ color }));
      cone.position.copy(pos);
      cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
      parent.add(cone);
      return cone;
    }
    for (const deg of [45, 135, 225, 315]) {
      const a = deg * RAD;
      const tangent = new T.Vector3(-Math.cos(a), 0, Math.sin(a));
      arrow(parent, point(a), tangent, 0xffdca3, 0.074, 0.244);
    }
    const sunlight = new T.Group();
    parent.add(sunlight);
    for (const x of [-0.2, 0, 0.2]) {
      lines(sunlight, [new T.Vector3(x, 0, -SUN), new T.Vector3(x, 0, -R + EARTH * 0.85)], 0xffd38c, x ? 0.29 : 0.51);
      arrow(sunlight, new T.Vector3(x, 0, -2.13), new T.Vector3(0, 0, -1), 0xffe2aa, 0.04, 0.135);
    }
    // 每束阳光上只有两个亮点，首尾淡入淡出，随光线整体转动。
    const seeds = [];
    for (let k = -1; k <= 1; k++) {
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 6; j++) seeds.push(k * 0.2, i * 0.5 + k * 0.13, j);
      }
    }
    const particles = new T.BufferGeometry();
    particles.setAttribute('position', new T.Float32BufferAttribute(seeds, 3));
    const flow = new T.Points(particles, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { clock, start: { value: SUN }, finish: { value: R - EARTH } },
      vertexShader: `
        uniform float clock, start, finish;
        varying float light;
        void main(){
          float t=fract(clock*.35+position.y-position.z*.012);
          float fall=exp(-position.z*.42);
          light=fall*smoothstep(0.,.16,t)*(1.-smoothstep(.87,1.,t));
          vec4 p=modelViewMatrix*vec4(position.x,0.,-mix(start,finish,t),1.);
          gl_Position=projectionMatrix*p;
          gl_PointSize=clamp(150./max(1.,-p.z),6.,16.)*(.65+.35*fall);
        }`,
      fragmentShader: `
        varying float light;
        void main(){
          vec2 d=gl_PointCoord-.5;
          float f=dot(d,d);
          gl_FragColor=vec4(1.,.76,.36,light*(.75*exp(-110.*f)+.32*exp(-18.*f)));
        }`,
    }));
    flow.frustumCulled = false;
    sunlight.add(flow);

    function world(radius, color) {
      const group = new T.Group(), axis = new T.Group(), mesh = EM.makePlanet();
      parent.add(group);
      group.add(mesh, axis);
      mesh.scale.setScalar(radius);
      const lo = new T.Vector3(0, -1.42 * radius, 0), hi = new T.Vector3(0, 1.62 * radius, 0);
      lines(axis, [lo, hi], color, 0.95);
      arrow(axis, hi, new T.Vector3(0, 1, 0), color, radius * 0.073, radius * 0.23);
      return { group, mesh, axis, radius };
    }
    const markerShape = new T.SphereGeometry(0.052, 20, 12);
    const markerGold = new T.MeshBasicMaterial({ color: 0xffebc3 });
    for (const season of seasons) {
      season.earth = world(REF, 0x9decdc);
      season.earth.group.position.copy(point(season.L * RAD));
      const lamp = season.lamp = new T.Group();
      lamp.position.copy(season.earth.group.position);
      lamp.add(new T.Mesh(markerShape, markerGold));
      season.light = EM.glow(lamp, 0xffb352, 0.59);
      parent.add(lamp);
    }
    const current = world(EARTH, 0xb2ffdf);

    // 黄道面过日心与地心，赤道面过地心且始终垂直于地轴。
    function plane(group, inner, outer, color, opacity) {
      const planeGroup = new T.Group();
      const disk = new T.Mesh(new T.RingGeometry(inner, outer, 160), new T.MeshBasicMaterial({
        color, opacity, transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending,
      }));
      disk.rotation.x = -Math.PI / 2;
      planeGroup.add(disk);
      group.add(planeGroup);
      return planeGroup;
    }
    const ecliptic = plane(parent, SUN, R, 0xffb64f, 0.065);
    const spokes = [];
    for (let k = 0; k < 4; k++) {
      const a = k * TAU / 4;
      spokes.push(point(a, 1.18), point(a, R));
    }
    lines(ecliptic, spokes, 0xffcf74, 0.12);
    const equator = plane(current.group, EARTH, 0.985, 0x39f0c8, 0.215);
    lines(equator, ring(0.985), 0x72f6d2, 0.78, T.LineLoop);
    lines(equator, ring(EARTH * 1.008), 0x8affdf, 0.96, T.LineLoop);

    // 点击小地球或日期都能定位节气。透明命中区只覆盖球体，不阻挡周围的拖动。
    function target(title, action) {
      const btn = EM.tag(box, '', '', action);
      btn.type = 'button';
      btn.title = title;
      btn.setAttribute('aria-label', title);
      Object.assign(btn.style, {
        background: 'transparent', border: 'none', borderRadius: '50%', boxShadow: 'none',
        backdropFilter: 'none', minWidth: '0', minHeight: '0', padding: '0',
        cursor: 'pointer', pointerEvents: 'auto',
      });
      return btn;
    }
    function button(cls, text, action) {
      const btn = EM.tag(box, cls, text, action);
      btn.type = 'button';
      btn.style.pointerEvents = 'auto';
      btn.style.whiteSpace = 'nowrap';
      return btn;
    }
    for (const season of seasons) {
      const go = () => chooseDay(season.day);
      season.hit = target('跳转到' + season.name, go);
      season.tag = button('', season.name, go);
      Object.assign(season.tag.style, {
        background: 'rgba(6,18,34,.45)', boxShadow: 'none', fontWeight: '500',
        transition: 'opacity .24s, border-color .24s, background-color .24s',
      });
      season.date = document.createElement('small');
      season.date.textContent = EM.date(season.day);
      season.date.style.cssText = 'font-weight:400;opacity:.73;margin-left:5px;font-size:.87em';
      season.tag.appendChild(season.date);
      season.tag.title = season.name + ' · ' + EM.date(season.day);
    }
    const currentHit = target('查看黄赤交角', () => seeTilt());
    const detail = button('mint', '黄赤交角 ›', () => seeTilt());
    const sunTag = EM.tag(box, 'gold', '太阳');
    const planeTag = EM.tag(box, 'gold', '黄道面');
    const planePoint = point(224 * RAD, 2.63);
    let w, h, compact, lastTilt;
    const tmp = new T.Vector3();
    function screen(pos, r, camera) {
      tmp.copy(pos).applyMatrix4(camera.matrixWorldInverse);
      const scale = h * camera.projectionMatrix.elements[5] / (2 * Math.max(0.1, -tmp.z));
      tmp.applyMatrix4(camera.projectionMatrix);
      return { x: (1 + tmp.x) * w / 2, y: (1 - tmp.y) * h / 2, r: r * scale };
    }
    function placeHit(btn, pos, p, camera, show) {
      if (show) {
        const size = Math.max(24, Math.round(2 * p.r));
        btn.style.width = btn.style.height = size + 'px';
      }
      EM.place(btn, pos, camera, show);
    }

    // 在投影空间避让地球、太阳和其他标签。透视缩放时标注与小球保持间距。
    const reserved = [], dimensions = new WeakMap();
    function reserve(p, radius) {
      reserved.push({ x: p.x, y: p.y, hw: radius, hh: radius });
    }
    function caption(el, pos, p, camera, show, gap, preferSide = false) {
      if (!show) { el.hidden = true; return; }
      const key = w + '|' + h + '|' + el.textContent;
      let dim = dimensions.get(el);
      if (!dim || dim.key !== key) {
        el.hidden = false;
        dim = { key, hw: el.offsetWidth / 2 + 3, hh: el.offsetHeight / 2 + 2 };
        if (dim.hw > 3) dimensions.set(el, dim);
      }
      const { hw, hh } = dim;
      const v = (gap + hh) * (p.y < h * 0.38 ? -1 : 1);
      const u = (gap + hw) * (p.x < w * 0.5 ? -1 : 1);
      const vertical = [[0, v], [0, -v]], horizontal = [[u, 0], [-u, 0]];
      const tries = preferSide ? horizontal.concat(vertical) : vertical.concat(horizontal);
      tries.push([u, v], [u, -v], [-u, v], [-u, -v]);
      for (const [dx, dy] of tries) {
        const x = EM.clamp(p.x + dx, hw + 2, w - hw - 2), y = p.y + dy;
        if (y < hh || y > h - hh || Math.abs(x - p.x - dx) > hw) continue;
        if (reserved.some((a) => Math.abs(a.x - x) < a.hw + hw && Math.abs(a.y - y) < a.hh + hh)) continue;
        reserved.push({ x, y, hw, hh });
        EM.place(el, pos, camera, true, x - p.x, dy);
        return;
      }
      el.hidden = true;
    }
    return (s, camera) => {
      const layer = s.layers, show = layer.labels, a = s.L * RAD, tilt = s.tilt * RAD;
      w = box.clientWidth; h = box.clientHeight;
      compact = w < 620 || h < 288;
      // 装饰动画只随经过的秒数变化，拖动日期不会让太阳表面和光流突然跳换。
      const t = clock.value = s.elapsed || 0;
      sun.rotation.y = 0.043 * t;
      corona.material.rotation = 0.019 * t;
      corona.material.opacity = 0.91 + 0.055 * Math.sin(0.89 * t);
      corona.scale.setScalar(6.2 * SUN * (1 + 0.011 * Math.sin(t * 0.89 - 0.6)));
      tail.rotation.y = sunlight.rotation.y = a;
      sunlight.visible = layer.rays;
      ecliptic.visible = layer.ecliptic;
      equator.visible = layer.equator;
      current.group.position.copy(point(a));
      trackerGlow.position.copy(current.group.position);
      current.axis.visible = layer.axis;
      current.axis.rotation.z = equator.rotation.z = -tilt;
      EM.orient(current.mesh, s.L, s.tilt, s.lon, s.minute);
      if (lastTilt !== s.tilt) {
        detail.textContent = '黄赤交角 ' + EM.degree(s.tilt) + ' ›';
        lastTilt = s.tilt;
      }

      const live = screen(current.group.position, EARTH, camera);
      const star = screen(sun.position, SUN, camera);
      reserved.length = 0;
      reserve(star, 1.08 * star.r);
      reserve(live, 1.19 * live.r);
      placeHit(currentHit, current.group.position, live, camera, true);
      for (const season of seasons) {
        const { group, mesh, axis } = season.earth;
        const ref = !!layer.references;
        const p = season.p = screen(group.position, ref ? REF : 0.076, camera);
        const d = Math.hypot(live.x - p.x, live.y - p.y);
        const delta = Math.abs(EM.mod(s.L - season.L + 180, 360) - 180);
        // 接近该节气时收起参考球，留出当前球及赤道面的空间。
        const scale = T.MathUtils.smoothstep(d, live.r * 1.21, live.r * 1.21 + Math.max(7, p.r * 1.65));
        const visible = scale > 0.04 && delta > 0.5;
        group.visible = ref && visible;
        group.scale.setScalar(scale);
        axis.rotation.z = -tilt; axis.visible = layer.axis;
        EM.orient(mesh, season.L, s.tilt, s.lon, s.minute);
        season.lamp.visible = !ref && visible;
        season.lamp.scale.setScalar(scale);
        season.light.material.opacity = 0.78 + 0.08 * Math.sin(1.23 * t + season.L * RAD);
        if (visible) reserve(p, p.r * scale * 1.1);
        placeHit(season.hit, group.position, p, camera, visible && scale > 0.6);
        const chosen = delta < 0.55;
        if (chosen !== season.chosen) {
          season.chosen = chosen;
          season.tag.classList.toggle('mint', chosen);
          season.tag.style.opacity = chosen ? '1' : '.86';
          season.tag.style.borderColor = chosen ? 'rgba(118,246,209,.45)' : 'rgba(145,195,228,.13)';
          season.tag.style.background = chosen ? 'rgba(14,54,53,.75)' : 'rgba(6,18,34,.45)';
          season.tag.setAttribute('aria-pressed', String(chosen));
        }
        if (season.date.hidden !== compact) season.date.hidden = compact;
        const near = 1 - T.MathUtils.smoothstep(d, live.r * 1.1, live.r * 2.9);
        season.gap = T.MathUtils.lerp(1.48 * p.r + 5, 1.65 * live.r + 5, near);
      }
      // 靠近上下边缘的节气可用空间最小，先排它们，再排两侧。
      const ordered = seasons.slice().sort((a, b) => Math.abs(b.p.y - h / 2) - Math.abs(a.p.y - h / 2));
      for (const season of ordered) {
        caption(season.tag, season.earth.group.position, season.p, camera, show, season.gap);
      }
      caption(detail, current.group.position, live, camera, show && layer.equator && layer.ecliptic, 1.55 * live.r + 6, true);
      caption(sunTag, sun.position, star, camera, show && !compact, star.r + 4);
      const marker = screen(planePoint, 0, camera);
      caption(planeTag, planePoint, marker, camera, show && !compact && layer.ecliptic, 0);
    };
  };
})();
