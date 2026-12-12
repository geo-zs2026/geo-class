/* 城市气候图。气候统计独立于示意气压带，柱高不会随动画人为改变。
 * 来源：美国国家航空航天局地球科学部资助的兰利研究中心 POWER 项目。
 * POWER Climatology API v2.10.2，MERRA-2，1991—2020 年，访问于 2026-12-12。
 * T2M 为 2 米气温（℃），PRECTOTCORR 为各月平均日降水量（毫米/日）。
 */
(() => {
  'use strict';
  const app = window.__app;
  if (!app) return;
  const { S } = app;
  const data = {
    athens: {
      temp: [9.05,9.44,11.34,14.57,19.75,24.79,27.23,27.06,23.54,19.03,14.61,10.71],
      rain: [1.98,1.89,1.78,1.02,.67,.51,.35,.27,.76,1.42,2.44,2.60],
      note: '7 月副热带高压带北移，盛行下沉气流，炎热少雨。1 月西风带南移，海洋水汽带来降水。'
    },
    abuja: {
      temp: [24.35,26.51,28.08,27.6,26.33,25.14,24.18,23.8,24.31,24.83,24.68,23.75],
      rain: [.05,.19,.68,3.24,5.09,6.15,7.57,8.56,7.59,4.29,.31,.02],
      note: '7 月赤道低压带北移，暖湿气流辐合上升，进入湿季。1 月受干燥的东北信风影响，进入干季。'
    }
  };
  const days = [31,28 + 8/30,31,30,31,30,31,31,30,31,30,31];
  const $ = selector => document.querySelector(selector);
  const pane = $('#infoPanel'), card = document.createElement('section');
  card.id = 'climate';
  card.innerHTML = `<h2>气温与降水 <small>1991—2020 年</small></h2>
    <div class="seg small"><button data-city="athens">雅典</button><button data-city="abuja">阿布贾</button></div>
    <p id="climateName"></p><div id="chart"></div>
    <div id="climateNow"></div><p id="climateNote"></p>
    <details><summary>数据来源与读图说明</summary>
      <p>气温为月均 2 米气温。月降水量由该月平均日降水量乘以月平均天数估算。格点多年平均值可以展示季节差异，实际气候还受地形、季风等因素影响。图中控制气压带、风带为简化示意。</p>
      <p>美国国家航空航天局地球科学部资助的兰利研究中心 <a href="https://power.larc.nasa.gov/docs/referencing/" target="_blank" rel="noopener">NASA POWER 项目</a> · MERRA-2 · 气候态接口 v2.10.2 · 2026 年 12 月 12 日获取 · <a id="climateSource" target="_blank" rel="noopener">查看原始数据 ↗</a></p>
    </details>`;
  let current, last;
  function choose(id) {
    current = window.GEO.SITES.find(s => s.id === id);
    const {temp,rain,note} = data[id];
    const totals = rain.map((r,i) => r * days[i]);
    const x = i => 32 + i * 19, y = t => 136 - t * 3;
    const grid = [0,10,20,30,40].map(t => `
      <path d="M22 ${y(t)}H251" stroke="#324360" stroke-dasharray="3 3"/>
      <text x="16" text-anchor="end" y="${y(t)+3}" fill="#f9ad8b">${t}</text>
      <text x="257" y="${y(t)+3}" fill="#76c7ff">${t*7.5}</text>`).join('');
    const columns = totals.map((r,i) => `<rect x="${x(i)-6}" y="${136-r*.4}" width="12" height="${r*.4}" rx="2" fill="#499fdd"/>
      <text x="${x(i)}" text-anchor="middle" y="153" fill="#cbdbf6">${i+1}</text>`).join('');
    const dots = temp.map((t,i) => `<circle cx="${x(i)}" cy="${y(t)}" r="2.6" fill="#ffa472"/>`).join('');
    $('#chart').innerHTML = `<div class="cl-key"><span>━ 气温（℃）</span><span>▮ 降水量（毫米）</span></div>
      <svg viewBox="0 0 280 160" role="img" aria-label="${current.name}逐月气温和降水量">
        ${grid}<rect id="monthHighlight" y="9" width="18" height="149" rx="4" fill="#9ad8ff" opacity=".18"/>
        ${columns}<polyline points="${temp.map((t,i) => x(i)+','+y(t)).join(' ')}" fill="none" stroke="#ffa472" stroke-width="2.3"/>${dots}
      </svg><div class="cl-pick">${temp.map((t,i) => `<button data-month="${i+1}" aria-label="${i+1}月，${t.toFixed(1)}℃，约${totals[i].toFixed(1)}毫米" title="切换到${i+1}月"></button>`).join('')}</div>`;
    $('#climateName').textContent = current.name + ' · ' + current.climate;
    $('#climateNote').textContent = note;
    $('#climateSource').href = `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M,PRECTOTCORR&community=AG&longitude=${current.lon}&latitude=${current.lat}&start=1991&end=2020&format=JSON`;
    card.querySelectorAll('[data-city]').forEach(b => {
      b.classList.toggle('on', b.dataset.city === id);
      b.setAttribute('aria-pressed', b.dataset.city === id);
    });
    last = ''; update();
  }
  function update() {
    const active = S.seasonOn && !S.focus;
    if (!active) {
      card.remove();
    } else if (!card.isConnected) {
      pane.prepend(card);
      if (!current) { choose('athens'); return; }
    }
    const m = Math.floor(S.month);
    document.querySelectorAll('.months-pick button').forEach(b => {
      b.classList.toggle('on', S.seasonOn && +b.dataset.month === m);
    });
    if (!active) return;
    const belt = app.controllingBelt(current.lat);
    const name = !belt ? '过渡地带' : belt.kind === 'pressure' ? belt.o.name : belt.o.names[belt.H].split('（')[0];
    const key = m + name;
    if (key === last) return;
    last = key;
    const i = m-1, {temp, rain} = data[current.id];
    $('#monthHighlight').setAttribute('x', 23 + i*19);
    $('#climateNow').innerHTML = `<strong>${m}月</strong> · ${name}（示意）<br><span>气温 ${temp[i].toFixed(1)}℃</span>　<span>降水约 ${(rain[i]*days[i]).toFixed(1)} 毫米</span>`;
  }
  $('#btnClimate').onclick = () => {
    if (S.step >= 0 && S.step !== 5) $('#stepClose').click();
    if (S.focus) $('#btnClearFocus').click();
    if (!S.seasonOn) app.setSeasonMonth(7);
    if (S.seasonPlaying) app.toggleSeasonPlay();
    update();
    if (getComputedStyle($('#btnRight')).display !== 'none') {
      if (!pane.classList.contains('open')) $('#btnRight').click();
    } else if ($('.layout.rc')) $('.gutter.r .knob').click();
    pane.scrollTop = 0;
  };
  // 点击地图的城市名，与面板中的城市选择联动。
  document.querySelectorAll('.lb.site').forEach(label => {
    label.title = '查看该地气温与降水';
    label.addEventListener('click', e => {
      e.stopPropagation();
      $('#btnClimate').click();
      choose(label.dataset.city);
    });
  });
  function monthClick(e) {
    const b = e.target.closest('[data-month]');
    if (!b) return;
    if (S.step >= 0 && S.step !== 5) $('#stepClose').click();
    app.setSeasonMonth(+b.dataset.month); update();
  }
  $('.months-pick').addEventListener('click', monthClick);
  card.addEventListener('click', e => {
    const city = e.target.closest('[data-city]');
    if (city) choose(city.dataset.city);
    else monthClick(e);
  });
  const observer = new MutationObserver(update);
  observer.observe($('#seasonReadout'), { childList:true });
  observer.observe(pane, { childList:true });
  update();
})();
