(function () {
  const base = document.body.dataset.base || '';
  const S = window.SITE || {};
  const T = window.TOPICS || [];
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ready = T.filter((t) => t.status === 'ready');
  const withVideo = ready.filter((t) => t.video);

  // ---------- 首屏统计 & 最新模型 ----------
  const stats = $('#stats');
  if (stats) {
    const vols = new Set(T.map((t) => t.volume).filter(Boolean));
    stats.innerHTML = [
      [ready.length, '个交互模型已上线'],
      [T.length - ready.length, '个正在制作'],
      [withVideo.length, '个演示视频'],
      [vols.size, '册教材覆盖'],
    ].map(([n, l]) => `<li><b>${n}</b><span>${l}</span></li>`).join('');
  }
  const latest = $('#heroLatest');
  if (latest && ready.length) {
    const t = ready[ready.length - 1];
    latest.href = base + t.model;
    latest.textContent = '▶ 最新：' + t.title;
  }

  // ---------- 模型卡片 + 册次筛选 + 搜索 ----------
  const grid = $('#topicGrid');
  let vol = '全部', q = '';
  function card(t, featured) {
    const ok = t.status === 'ready';
    const cover = ok
      ? `<a class="cover" href="${base + t.model}" style="background-image:url('${base + t.cover}')" aria-label="打开${esc(t.title)}"><span class="badge ok">已上线</span>${t.video ? '<span class="badge vid">▶ 有视频</span>' : ''}</a>`
      : `<div class="cover soon"><span class="emoji">${t.icon || '🧭'}</span><span class="badge">计划中</span></div>`;
    const tags = (t.tags || []).map((x) => `<span>${esc(x)}</span>`).join('');
    const acts = ok
      ? `<div class="acts"><a class="btn sm primary" href="${base + t.model}">打开模型</a>${t.page ? `<a class="btn sm ghost" href="${base + t.page}">${t.video ? '讲解与视频' : '专题讲解'}</a>` : ''}</div>`
      : `<div class="acts"><span class="soon-note">敬请期待</span></div>`;
    return `<article class="topic ${featured ? 'featured' : ''} ${ok ? '' : 'is-soon'}">${cover}<div class="body"><small>${esc(t.book)}</small><h3>${esc(t.title)}</h3><p>${esc(t.desc)}</p>${tags ? `<div class="tags">${tags}</div>` : ''}${acts}</div></article>`;
  }
  function renderGrid() {
    const list = T.filter((t) => (vol === '全部' || t.volume === vol) &&
      (!q || (t.title + t.desc + t.book + (t.tags || []).join('')).toLowerCase().includes(q)));
    // 已上线在前；只有一个已上线时用大卡片突出显示
    list.sort((a, b) => (a.status === 'ready' ? 0 : 1) - (b.status === 'ready' ? 0 : 1));
    const nReady = list.filter((t) => t.status === 'ready').length;
    grid.innerHTML = list.map((t, i) => card(t, i === 0 && nReady === 1 && t.status === 'ready')).join('');
    $('#topicEmpty').classList.toggle('hidden', list.length > 0);
  }
  if (grid) {
    const chips = $('#volChips');
    const vols = ['全部', ...new Set(T.map((t) => t.volume).filter(Boolean))];
    chips.innerHTML = vols.map((v) => `<button class="chip ${v === vol ? 'on' : ''}" data-v="${esc(v)}">${esc(v)}<i>${v === '全部' ? T.length : T.filter((t) => t.volume === v).length}</i></button>`).join('');
    chips.addEventListener('click', (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      vol = b.dataset.v; chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b)); renderGrid();
    });
    $('#topicSearch').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); renderGrid(); });
    renderGrid();
  }

  // ---------- 视频区（首页：多个视频可切换） ----------
  const mv = $('#mainVideo');
  const fmt = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const chaptersHTML = (ch) => (ch || []).map(([t, l]) => `<li data-t="${t}"><b>${fmt(t)}</b>${esc(l)}</li>`).join('');
  function loadVideo(t, autoplay) {
    const v = t.video;
    mv.poster = base + (v.poster || t.cover); mv.src = base + v.src;
    $('#videoTitle').textContent = t.title;
    $('#videoSub').textContent = `${v.length ? '约 ' + v.length + ' · ' : ''}点章节可跳转`;
    $('#videoModel').href = base + t.model;
    $('#videoChapters').innerHTML = chaptersHTML(v.chapters);
    document.querySelectorAll('.vitem').forEach((el) => el.classList.toggle('on', el.dataset.id === t.id));
    if (autoplay) mv.play().catch(() => {});
  }
  if (mv && $('#videoList')) {
    if (!withVideo.length) { $('#video').style.display = 'none'; }
    else {
      $('#videoList').innerHTML = withVideo.length > 1 ? withVideo.map((t) =>
        `<button class="vitem" data-id="${t.id}"><span class="th" style="background-image:url('${base + (t.video.poster || t.cover)}')"></span><span><b>${esc(t.title)}</b><small>${t.video.length || ''}</small></span></button>`).join('') : '';
      $('#videoList').addEventListener('click', (e) => {
        const b = e.target.closest('.vitem'); if (!b) return;
        loadVideo(withVideo.find((t) => t.id === b.dataset.id), true);
        mv.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      loadVideo(withVideo[withVideo.length - 1], false);
    }
  }
  // 章节跳转（首页动态章节 + 讲解页静态章节都适用）
  document.addEventListener('click', (e) => {
    const li = e.target.closest('.chapters li[data-t]'); if (!li) return;
    const video = document.querySelector('.player video'); if (!video) return;
    video.currentTime = +li.dataset.t; video.play().catch(() => {});
    video.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // ---------- 作者 / 页脚 ----------
  const who = S.author ? `制作：${S.author}${S.douyin ? ' · 抖音 ' + S.douyin : ''}` : '';
  const al = $('#authorLine'); if (al) al.textContent = who;
  const fl = $('#footLine'); if (fl) fl.textContent = `© ${S.year || new Date().getFullYear()} ${S.name || ''}${who ? ' · ' + who : ''} · 内容依据湘教版高中地理教材`;

  // ---------- 导航栏滚动阴影 ----------
  const nav = $('#nav');
  const onScroll = () => nav && nav.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ---------- 进入视口淡入 ----------
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  document.querySelectorAll('.section .head, .feat, .player, .about-card, .k-card, .tbl-wrap, .mnemo, .howto li').forEach((el) => { el.classList.add('reveal'); io.observe(el); });
})();
