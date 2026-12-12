/* 三态对比：用主模型的海温场和剖面坐标绘图，同一经度联动取样。 */
(() => {
  'use strict';
  const open = document.getElementById('btnCompare');
  if (!open) return;
  const app = window.__app;
  if (!app) { open.disabled = true; return; }

  const states = [
    { s: -1, name: '拉尼娜', hue: '#78c5ff' },
    { s: 0, name: '正常年份', hue: '#66dfc1' },
    { s: 1, name: '厄尔尼诺', hue: '#ffab77' },
  ].map(item => ({ ...item, p: app.params(item.s) }));
  const topics = [
    ['all', '全部', '先看东部。哪种状态下，温跃层最靠近海面？',
      '东部偏冷，西部多雨', '西暖东冷，西部多雨', '中东部偏暖，雨区东移'],
    ['wind', '信风', '比较黄色箭头的长度。信风越强，表层暖水越容易向西堆积。',
      '信风增强，暖水更集中在西部', '信风把暖水向西吹送', '信风减弱，西部出现西风异常'],
    ['thermo', '温跃层', '沿白色虚线从西向东看。虚线离海面越远，表层暖水越厚。',
      '西部更深，东部更浅', '西深东浅，向东倾斜上升', '东部加深，整体趋于平缓'],
    ['rise', '上升流', '看东部的青色箭头。冷水上涌能把深层的营养盐带到表层。',
      '上升流增强，东部海温偏低', '冷水上涌，补充表层营养盐', '上升流减弱，营养盐补给减少'],
    ['rain', '降水', '把云雨区与暖水的位置对照起来。暖水上空的湿空气更容易上升。',
      '西部降水增多，东部更干', '西部多雨，东部少雨', '雨区东移，西部降水减少'],
  ];

  const dialog = document.createElement('dialog');
  dialog.id = 'compareDialog';
  dialog.lang = 'zh-CN';
  dialog.setAttribute('aria-labelledby', 'compareTitle');
  const find = selector => dialog.querySelector(selector);
  const list = selector => dialog.querySelectorAll(selector);
  const number = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '℃';

  // 各图使用同样的比例。横跨 120°E～80°W，纵向放大，冻结海浪以便比较海面高度。
  const width = 420, height = 232, edge = 16, span = width - 2 * edge;
  const mapX = u => edge + span * u;
  const seaLevel = (u, p) => app.seaBase(10 * u - 5, p);
  const mapY = (u, depth, p) => 100 - 60 * app.sectionY(seaLevel(u, p), depth);
  const temp = (u, p) => app.sstNormal(u, 0) + app.anomAt(u, 0, p);

  // 温度场只绘制一次。深度换算与主剖面 sectionY 相逆，虚线始终落在温度过渡带。
  function paint(canvas, p) {
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(width, height), rgb = [0, 0, 0];
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, Math.min(1, (x - edge) / span));
      const top = mapY(u, 0, p);
      for (let y = Math.ceil(top); y < height; y++) {
        const f = (y - top) / (height - top);
        app.sample(app.ABS, app.tProfile(u, 2.2 * f, p), rgb);
        const i = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) pixels.data[i + c] = rgb[c] * 255 * (1 - 0.24 * f);
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }
  function thermalPath(p) {
    return Array.from({ length: 81 }, (_, i) => {
      const u = i / 80;
      return (i ? 'L' : 'M') + mapX(u).toFixed(1) + ' ' + mapY(u, app.thermoD(u, p), p).toFixed(1);
    }).join('');
  }

  // 静止时箭头形状仍能传达方向及相对强度，动效只强化方向。
  function wind(p) {
    return Array.from({ length: 5 }, (_, i) => {
      const u = (i + 0.5) / 5, vx = app.windAt(u * 10 - 5, 0, p)[0];
      const length = 15 + 32 * Math.abs(vx), size = 0.8 + Math.abs(vx) * 0.3;
      return `<g transform="translate(${mapX(u)} 75) scale(${Math.sign(vx)} ${size})" fill="${vx > 0 ? '#ff8c60' : '#ffda57'}">
        <g class="ec-blow" style="animation-duration:${1.9 / (0.65 + Math.abs(vx))}s">
          <path transform="translate(${-length / 2} 0)" d="M0 -2 H${length - 11} v-4.5 l12 6.5 -12 6.5 V2 H0Z"/>
        </g></g>`;
    }).join('');
  }
  function upwelling(p) {
    const n = p.up > 1 ? 3 : p.up > 0.5 ? 2 : 1;
    return Array.from({ length: n }, (_, i) => {
      const x = 359 + 18 * (i - (n - 1) / 2), y = Math.round(195 - 46 * p.up);
      const d = `M${x - 13} 213 Q${x} 200 ${x} ${y + 5}`;
      return `<path d="${d}" stroke="#083358" stroke-width="6"/>
        <path d="${d}" stroke="#42daf6" stroke-width="4"/>
        <path d="${d}" stroke="#dcffff" stroke-width="3" stroke-dasharray="6 16" class="ec-flow" style="animation-duration:${1 / (p.up + 0.4)}s"/>
        <path d="M${x} ${y - 4} l-6 13 h12Z" stroke="#083358" fill="#74f5ff"/>`;
    }).join('');
  }
  function cloud(cx, scale, id, count) {
    const drops = Array.from({ length: count }, (_, i) =>
      `<path d="M${(i - (count - 1) / 2) * 6} 12 l-4 19" style="animation-delay:-${(0.17 * i).toFixed(2)}s"/>`).join('');
    return `<g transform="translate(${cx} 40) scale(${scale})">
      <g class="ec-rain" fill="none" stroke="#9bd9ff" stroke-width="2.5">${drops}</g>
      <path d="M-29 11a10 10 0 0 1 1 -20a15 15 0 0 1 26 -4a18 18 0 0 1 31 7a9 9 0 0 1 0 18Z" fill="url(#${id}-cloud)"/>
    </g>`;
  }
  function weather(p, id) {
    const x = Math.max(54, mapX((p.xr + 5) / 10));
    return `<g class="ec-layer" data-part="rain">
      <g transform="translate(${p.sp ? 73 : 344} 40)">
        <circle r="28" fill="url(#${id}-sun)"/><circle r="10" fill="#ffda82"/>
        <circle r="16" fill="none" stroke="#ffe8ac" stroke-width="4" stroke-dasharray="2 8.05"/>
      </g>
      ${cloud(x, 1 + 0.22 * p.sn, id, 8 + 3 * p.sn)}${p.sp ? cloud(368, 0.86, id, 7) : ''}
    </g>`;
  }
  function section({ p, name }, i) {
    const id = 'ec' + i, west = mapY(0, 0, p), east = mapY(1, 0, p);
    const line = thermalPath(p);
    return `<div class="ec-plot" role="img" aria-label="${name}赤道太平洋剖面，西在左，东在右。点按可同步取样。">
      <canvas width="${width}" height="${height}" aria-hidden="true"></canvas>
      <svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
        <defs>
          <linearGradient id="${id}-cloud" x2="0" y2="1">
            <stop stop-color="#fff"/><stop offset="1" stop-color="#9bbde2"/>
          </linearGradient>
          <radialGradient id="${id}-sun">
            <stop stop-color="#ffd977" stop-opacity=".5"/><stop offset="1" stop-color="#ffb343" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <path d="M0 ${west} H16 L404 ${east} H420" fill="none" stroke="#eeffff" stroke-width="2"/>
        <path d="M0 ${west - 20} l6 3 4 9 6 8 6 52 9 44 4 54 H0Z" fill="#394552"/>
        <path d="M0 ${west - 20} l6 3 4 9 6 8 H0Z" fill="#8bc88b"/>
        <path d="M420 ${east - 29} l-7 10 -4 13 -5 6 -5 29 -5 61 -12 61 H420Z" fill="#484652"/>
        <path d="M420 ${east - 29} l-7 10 -4 13 -5 6 H420Z" fill="#deaa77"/>
        ${weather(p, id)}
        <g class="ec-layer" data-part="wind">${wind(p)}</g>
        <g class="ec-layer" data-part="thermo" fill="none" stroke-dasharray="9 5">
          <path d="${line}" stroke="#092345" stroke-width="5" opacity=".68"/>
          <path d="${line}" stroke="#fff" stroke-width="2.8"/>
        </g>
        <g class="ec-layer" data-part="rise" fill="none">${upwelling(p)}</g>
        <g class="ec-sensor">
          <path d="M0 -11 V145" stroke="#051936" stroke-width="3" opacity=".52"/>
          <path d="M0 -11 V145" stroke="#e3f9ff" stroke-width="1.3"/>
          <circle r="5" fill="#0e223f" stroke="white" stroke-width="2.5"/>
        </g>
      </svg>
    </div>`;
  }

  function card(st, i) {
    return `<article style="--tone:${st.hue}">
      <div class="ec-state"><h3>${st.name}</h3><span>Niño3.4 距平 <b>${number(app.nino34(st.p))}</b></span></div>
      ${section(st, i)}
      <div class="ec-detail"><p></p>
        <div class="ec-stat"><span><span class="ec-longitude"></span> 海温 <b></b></span>
          <button data-model="${st.s}" aria-label="进入${st.name}三维剖面">看三维 →</button></div>
      </div>
    </article>`;
  }
  function build() {
    dialog.innerHTML = `<header class="ec-head">
      <h2 id="compareTitle"><span>赤道太平洋 · </span>三态对比</h2>
      <button id="comparePause"></button><button id="compareBack" autofocus>返回模型 ✕</button>
    </header>
    <div class="ec-body">
      <div class="ec-tools" role="group" aria-label="选择观察重点">
        ${topics.map(([key, label]) => `<button data-topic="${key}">${label}</button>`).join('')}
      </div>
      <p class="ec-cue" aria-live="polite"></p>
      <div class="ec-cards">${states.map(card).join('')}</div>
      <div class="ec-sample">
        <label for="compareLongitude">同步取样 <b class="ec-longitude"></b></label>
        <div class="ec-scale"><span>西 · 120°E</span><input type="range" id="compareLongitude" min="120" max="280" value="250"><span>80°W · 东</span></div>
        <div class="ec-presets">${[[150, '西部'], [200, '中部'], [250, '东部']].map(([v, l]) => `<button data-lon="${v}">${l}</button>`).join('')}</div>
      </div>
      <div class="ec-key">
        <span><i>←</i>信风</span><span><i>→</i>西风异常</span><span><i>┄</i>温跃层</span><span><i>↑</i>上升流</span>
        <span>冷<span class="ec-ramp"></span>暖</span>
        <small>海温及环流强度为示意，纵向比例放大。</small>
      </div>
    </div>`;
    const ramp = app.ABS.map(([t, rgb]) =>
      `rgb(${rgb.map(v => Math.round(v * 255)).join(',')}) ${100 * (t - 2) / 29}%`);
    find('.ec-ramp').style.background = `linear-gradient(to right, ${ramp.join(',')})`;
    const slider = find('#compareLongitude');
    slider.oninput = () => sample(+slider.value);
    list('.ec-plot').forEach((plot, i) => {
      paint(plot.querySelector('canvas'), states[i].p);
      function pick(e) {
        const rect = plot.getBoundingClientRect();
        const x = width * (e.clientX - rect.left) / rect.width;
        sample(Math.max(120, Math.min(280, Math.round(120 + 160 * (x - edge) / span))));
      }
      plot.onpointerdown = e => {
        if (e.button !== 0 || !e.isPrimary) return;
        plot.setPointerCapture(e.pointerId);
        pick(e);
      };
      plot.onpointermove = e => { if (plot.hasPointerCapture(e.pointerId)) pick(e); };
    });
    list('[data-lon]').forEach(b => b.onclick = () => sample(+b.dataset.lon));
    list('[data-topic]').forEach(b => b.onclick = () => focusTopic(b.dataset.topic));
    list('[data-model]').forEach(b => b.onclick = () => {
      dialog.close();
      restore();
      document.querySelector('#btnReset').click();
      document.querySelector(`#segState [data-s="${b.dataset.model}"]`).click();
    });
    find('#comparePause').onclick = () => setPaused(!dialog.classList.contains('ec-frozen'));
    find('#compareBack').onclick = () => dialog.close();
    dialog.addEventListener('close', restore);
    dialog.addEventListener('click', e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    });
    focusTopic('all');
    sample(+slider.value);
  }
  function sample(lon) {
    const u = (lon - 120) / 160;
    const label = lon === 180 ? '180°' : lon < 180 ? lon + '°E' : (360 - lon) + '°W';
    const slider = find('#compareLongitude');
    slider.value = lon;
    slider.setAttribute('aria-valuetext', label);
    list('.ec-longitude').forEach(node => node.textContent = label);
    list('[data-lon]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.lon === lon));
    list('article').forEach((card, i) => {
      const p = states[i].p;
      card.querySelector('.ec-stat b').textContent = temp(u, p).toFixed(1) + '℃';
      card.querySelector('.ec-sensor').setAttribute('transform', `translate(${mapX(u)} ${mapY(u, 0, p)})`);
    });
  }
  function focusTopic(key) {
    const topic = topics.find(row => row[0] === key);
    find('.ec-cue').textContent = topic[2];
    list('[data-topic]').forEach(b => b.setAttribute('aria-pressed', b.dataset.topic === key));
    list('.ec-layer').forEach(g => g.classList.toggle('ec-dim', key !== 'all' && g.dataset.part !== key));
    list('.ec-detail p').forEach((p, i) => p.textContent = topic[i + 3]);
  }
  function setPaused(paused) {
    dialog.classList.toggle('ec-frozen', paused);
    find('#comparePause').textContent = paused ? '▶ 播放' : 'Ⅱ 暂停';
  }
  let previous = null;
  function restore() {
    if (dialog.open || previous === null) return;
    app.S.paused = previous;
    previous = null;
  }
  open.addEventListener('click', () => {
    if (dialog.open) return;
    if (!dialog.isConnected) {
      build();
      document.body.appendChild(dialog);
    }
    previous = Boolean(app.S.paused);
    setPaused(previous || matchMedia('(prefers-reduced-motion: reduce)').matches);
    dialog.showModal();
    app.S.paused = true;
  });
})();
