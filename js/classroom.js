/* 课堂共用工具。模型的运动、相机和教学数据仍由各自的 app.js 与 data.js 管理。 */
(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const app = window.__app, stage = $('#stage'), ocean = !!window.EN;
  if (!app) {
    const id = ocean ? 'elnino' : 'sanquan';
    // 仅使用仓库自带的视频，教室电脑无法启动三维场景时仍能上课。
    document.body.innerHTML = `<main class="fallback"><h1>三维场景未能启动</h1>
      <p>请检查浏览器的 WebGL 支持和本地文件是否完整，也可以先看演示视频。</p>
      <video controls playsinline poster="../../media/${id}-cover.jpg" src="../../media/${id}.mp4"></video>
      <a href="../../topic/${id}.html">返回专题讲解与分章视频</a></main>`;
    return;
  }
  const { S, renderer } = app;
  const tools = $('#tools'), more = $('#btnMore'), pause = $('#btnPause'), teach = $('#btnTeach');
  const compact = matchMedia('(max-width: 1000px), (max-height: 500px)');
  const drawer = matchMedia('(max-width: 1100px)');
  const isDrawer = () => drawer.matches || document.body.classList.contains('teaching');
  const toast = document.createElement('div');
  toast.id = 'toast'; toast.hidden = true; toast.setAttribute('role', 'status');
  document.body.append(toast);
  let dismiss;
  function message(text) {
    clearTimeout(dismiss); toast.textContent = text; toast.hidden = false;
    dismiss = setTimeout(() => { toast.hidden = true; }, 2400);
  }

  // 工具栏与抽屉共用一套操作，改变布局不重复绑定事件。
  function menu(visible) {
    tools.hidden = !visible;
    more.setAttribute('aria-expanded', visible);
  }
  const panels = [[$('#btnLeft'), $('#leftPanel')], [$('#btnRight'), $('#infoPanel')]];
  function updateDrawers() {
    panels.forEach(([button, panel]) => {
      button.setAttribute('aria-expanded', panel.classList.contains('open'));
    });
  }
  function closePanels() {
    panels.forEach(([, panel]) => panel.classList.remove('open'));
    updateDrawers();
  }
  // 改变屏幕方向或面板宽度后，将移出舞台的讲解框拉回窗口。
  const guide = $('#stepper');
  const fitGuide = new ResizeObserver(() => {
    if (!guide.offsetHeight || guide.style.transform !== 'none' || guide.offsetLeft < 0) return;
    const maxX = stage.clientWidth - guide.offsetWidth - 4;
    const maxY = stage.clientHeight - guide.offsetHeight - 4;
    if (guide.offsetLeft > maxX) guide.style.left = Math.max(4, maxX) + 'px';
    if (guide.offsetTop > maxY) guide.style.top = Math.max(4, maxY) + 'px';
  });
  fitGuide.observe(guide); fitGuide.observe(stage);
  function organize() {
    menu(false); closePanels();
    const shortcuts = [$('#btnQuiz'), teach, $('#btnReset')];
    if (compact.matches) tools.prepend(...shortcuts);
    else more.before(...shortcuts);
    const tiny = innerWidth <= 420;
    $('#btnSteps').textContent = tiny ? '步骤' : '形成过程';
    if (ocean) {
      $('#btnCompare').textContent = tiny ? '对比' : '三态对比';
      $('#segView [data-v=block]').textContent = tiny ? '剖面' : '太平洋剖面';
      $('#segView [data-v=globe]').textContent = tiny ? '全球' : '全球影响';
    }
  }
  organize();
  compact.addEventListener('change', organize);
  drawer.addEventListener('change', organize);
  matchMedia('(max-width:420px)').addEventListener('change', organize);
  more.onclick = () => { closePanels(); menu(tools.hidden); };
  panels.forEach(([button]) => button.addEventListener('click', updateDrawers));
  tools.addEventListener('click', e => { if (e.target.closest('button,a')) menu(false); });
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#tools,#btnMore')) menu(false);
  });
  document.addEventListener('click', e => {
    if (!isDrawer()) return;
    if (e.target.closest('#btnLeft,#btnRight,#btnClimate')) return;
    if (e.target.closest('.btns button,#btnClearFocus,#segSst button') || !e.target.closest('.panel')) closePanels();
  });
  teach.onclick = () => {
    const on = document.body.classList.toggle('teaching');
    teach.setAttribute('aria-pressed', on);
    teach.textContent = on ? '退出投屏' : '投屏';
    closePanels();
    if (on && !drawer.matches) message('投屏布局 · 按 T 恢复，按 P 暂停动画');
  };
  function setPaused(value) {
    S.paused = value;
    pause.setAttribute('aria-pressed', value);
    pause.textContent = value ? '▶ 继续' : 'Ⅱ 暂停';
  }
  pause.onclick = () => {
    if (S.speed === 0) { $('#speed').value = '1'; $('#speed').dispatchEvent(new Event('input')); setPaused(false); }
    else setPaused(!S.paused);
  };
  $('#speed').addEventListener('input', () => setPaused(S.speed === 0));
  const play = $(ocean ? '#cyclePlay' : '#seasonPlay');
  play.addEventListener('click', () => { if (S.paused && (S.cycle || S.seasonPlaying)) pause.click(); });
  const quality = $('#quality');
  function changeQuality() {
    const ratio = { low: 0.78, mid: Math.min(devicePixelRatio || 1, 1.5), high: 2 }[quality.value];
    renderer.setPixelRatio(ratio);
  }
  quality.onchange = changeQuality;
  changeQuality();
  $('#btnFull').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { message('此浏览器未开启全屏功能，可使用投屏布局'); }
  };
  document.addEventListener('fullscreenchange', () => {
    $('#btnFull').textContent = document.fullscreenElement ? '退出全屏' : '全屏';
  });

  // 小测每次打开都创建新的一轮。错题入口对应当前题库中的单独演示。
  const quiz = $('#quiz'), question = $('#quizQ'), options = $('#quizOpts'), next = $('#quizNext');
  const questions = (ocean ? window.EN : window.GEO).QUIZ;
  const reviews = ocean
    ? ['warm', 'upwell', 'thermo', 'walker', 'walker', 'upwell', 'cold', 'so']
    : ['eq', 'trade', 'west', 'mid', 'summer', 'athens'];
  const review = document.createElement('div');
  review.id = 'quizReview'; $('#quizExp').after(review);
  let index, missed, answered, score, beforeQuiz;
  function displayQuestion() {
    const item = questions[index];
    answered = false;
    review.replaceChildren(); options.replaceChildren();
    $('#quizProg').textContent = `第 ${index + 1} / ${questions.length} 题`;
    question.textContent = item.q;
    $('#quizExp').textContent = '';
    $('#quizScore').textContent = '得分：' + score;
    next.disabled = true;
    next.textContent = index === questions.length - 1 ? '查看结果' : '下一题 ›';
    item.opts.forEach((option, i) => {
      const b = document.createElement('button');
      b.textContent = 'ABCD'[i] + '. ' + option;
      b.onclick = () => {
        if (answered) return;
        answered = true;
        if (i === item.a) score++;
        else { missed.push(index); b.classList.add('wrong'); }
        options.children[item.a].classList.add('right');
        for (const btn of options.children) btn.disabled = true;
        $('#quizExp').textContent = (i === item.a ? '回答正确。' : '正确答案为 ' + 'ABCD'[item.a] + '。') + item.exp;
        $('#quizScore').textContent = '得分：' + score;
        next.disabled = false;
        next.focus({ preventScroll: true });
        $('#quizExp').scrollIntoView({ block: 'nearest' });
      };
      options.append(b);
    });
    options.firstChild.focus({ preventScroll: true });
    quiz.querySelector('.card').scrollTop = 0;
  }
  function restart() { index = 0; score = 0; missed = []; displayQuestion(); }
  function closeQuiz() {
    quiz.classList.add('hidden');
    S.paused = beforeQuiz;
    (compact.matches ? more : $('#btnQuiz')).focus({ preventScroll: true });
  }
  $('#btnQuiz').onclick = () => {
    closePanels(); menu(false); beforeQuiz = S.paused; S.paused = true;
    quiz.classList.remove('hidden'); restart();
  };
  $('#quizClose').onclick = closeQuiz;
  next.onclick = () => {
    if (index === questions.length) { restart(); return; }
    if (!answered) return;
    if (++index < questions.length) { displayQuestion(); return; }
    options.replaceChildren();
    $('#quizProg').textContent = '本轮完成';
    question.textContent = `本轮答对 ${score} / ${questions.length} 题`;
    $('#quizExp').textContent = missed.length ? '选择错题，回到对应的模型演示。' : '全部正确！试着用模型向同学讲一遍成因。';
    next.textContent = '再测一次';
    missed.forEach(i => {
      const id = reviews[i];
      const target = $('.btns [data-id="' + id + '"]');
      const label = { cold: '拉尼娜', summer: '季节移动', athens: '雅典的夏季' }[id] || target?.title || target?.textContent || '复习';
      const b = document.createElement('button');
      b.textContent = '第 ' + (i + 1) + ' 题 · ' + label;
      b.onclick = () => {
        closeQuiz(); $('#btnReset').click();
        if (id === 'cold') { $('#segState [data-s="-1"]').click(); $('#segView [data-v=globe]').click(); }
        else if (id === 'athens' || id === 'summer') {
          $('#btnClimate').click(); app.setSeasonMonth(7);
          if (id === 'athens') $('#climate [data-city=athens]')?.click();
        } else {
          if (!ocean && (id === 'trade' || id === 'west')) $('#segHemi [data-h="' + (id === 'west' ? 'S' : 'N') + '"]').click();
          target?.click();
        }
      };
      review.append(b);
    });
    quiz.querySelector('.card').scrollTop = 0;
    (review.firstChild || next).focus({ preventScroll: true });
  };

  // 拦截模态窗口和输入控件的按键，避免同时触发场景快捷键。
  window.addEventListener('keydown', e => {
    if ($('dialog[open]')) { e.stopImmediatePropagation(); return; }
    if (!quiz.classList.contains('hidden')) {
      e.stopImmediatePropagation();
      if (e.key === 'Escape') closeQuiz();
      if (e.key === 'Tab') {
        const buttons = [...quiz.querySelectorAll('button:not(:disabled)')];
        const i = buttons.indexOf(document.activeElement);
        e.preventDefault();
        buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (!tools.hidden) { menu(false); more.focus(); }
      else if (!$('#penbar').hidden) finishInk();
      else if ($('.panel.open')) closePanels();
      else if (strokes.length) eraseInk();
      else return;
      e.stopImmediatePropagation(); return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea,a,[contenteditable]') ||
        (e.code === 'Space' && e.target.closest('button'))) { e.stopImmediatePropagation(); return; }
    if (e.repeat) return;
    if (e.code === 'KeyP') pause.click();
    if (e.code === 'KeyT') teach.click();
    if (isDrawer() && (e.key === '[' || e.key === ']')) {
      e.stopImmediatePropagation();
      $(e.key === '[' ? '#btnLeft' : '#btnRight').click();
    }
  }, true);

  // 画笔使用舞台坐标。切换视角时保留屏幕批注，重置或按 Esc 可清除。
  const ink = $('#ink'), penbar = $('#penbar'), strokes = [];
  let pen = '#ffcd48', writing = null, wasPaused, restoreText;
  function paint() {
    const ctx = ink.getContext('2d');
    ctx.clearRect(0, 0, ink.width, ink.height);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.lineWidth = 3.3 * ink.width / Math.max(1, stage.clientWidth);
    for (const {color, points} of strokes) {
      ctx.strokeStyle = color; ctx.beginPath();
      ctx.moveTo(points[0][0] * ink.width, points[0][1] * ink.height);
      for (const [x, y] of points) ctx.lineTo(x * ink.width, y * ink.height);
      ctx.stroke();
    }
    ink.hidden = !strokes.length && penbar.hidden;
  }
  function eraseInk() { strokes.length = 0; paint(); }
  function finishInk() {
    if (penbar.hidden) return;
    penbar.hidden = true; ink.classList.remove('active');
    writing = null; setPaused(wasPaused);
    if (restoreText && guide.classList.contains('folded')) $('#stepFold').click();
    paint();
  }
  $('#btnDraw').onclick = () => {
    if (!penbar.hidden) return;
    wasPaused = S.paused; setPaused(true);
    penbar.hidden = ink.hidden = false; ink.classList.add('active');
    restoreText = S.step >= 0 && !guide.classList.contains('folded');
    if (restoreText) $('#stepFold').click();
  };
  $('#btnPenDone').onclick = finishInk;
  $('#btnUndo').onclick = () => { strokes.pop(); paint(); };
  $('#btnErase').onclick = eraseInk;
  $('#btnReset').addEventListener('click', () => {
    finishInk(); eraseInk(); setPaused(false); closePanels();
  });
  for (const b of penbar.querySelectorAll('[data-pen]')) {
    b.style.setProperty('--pen', b.dataset.pen);
    b.onclick = () => {
      pen = b.dataset.pen;
      penbar.querySelectorAll('[data-pen]').forEach(el => el.setAttribute('aria-pressed', el === b));
    };
  }
  function addPoint(e) {
    if (writing !== e.pointerId) return;
    const r = ink.getBoundingClientRect();
    strokes[strokes.length - 1].points.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
    paint();
  }
  ink.onpointerdown = e => {
    if (writing !== null || e.button !== 0) return;
    writing = e.pointerId; ink.setPointerCapture(e.pointerId);
    strokes.push({color: pen, points: []}); addPoint(e);
  };
  ink.onpointermove = addPoint;
  ink.onlostpointercapture = e => { if (writing === e.pointerId) writing = null; };
  new ResizeObserver(() => {
    ink.width = stage.clientWidth * 2; ink.height = stage.clientHeight * 2; paint();
  }).observe(stage);

  // 重新渲染一次再导出，保持 WebGL 默认的非持久绘图缓冲，避免长期增加显存负担。
  $('#btnShot').onclick = () => {
    const output = document.createElement('canvas'), w = stage.clientWidth, h = stage.clientHeight;
    const scale = Math.min(2, 3200 / w);
    output.width = w * scale; output.height = (h + 38) * scale;
    const ctx = output.getContext('2d');
    ctx.scale(scale, scale); ctx.fillStyle = '#0c1931'; ctx.fillRect(0, 0, w, h + 38);
    renderer.render(app.scene, app.camera);
    ctx.drawImage(renderer.domElement, 0, 0, w, h);
    const box = stage.getBoundingClientRect();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const label of stage.querySelectorAll('.lb:not(.hide)')) {
      const r = label.getBoundingClientRect(), css = getComputedStyle(label);
      if (!r.width || +css.opacity < 0.45 || css.visibility === 'hidden') continue;
      const x = r.x - box.x, y = r.y - box.y;
      const lines = label.innerText.split('\n');
      ctx.font = '600 ' + css.fontSize + ' ' + css.fontFamily;
      ctx.fillStyle = 'rgba(7,16,33,0.84)'; ctx.fillRect(x - 2, y, r.width + 4, r.height);
      ctx.fillStyle = '#ecf6ff';
      lines.forEach((line, i) => ctx.fillText(line, x + r.width / 2, y + r.height * (i + 0.5) / lines.length, r.width));
    }
    if (!ink.hidden) ctx.drawImage(ink, 0, 0, w, h);
    const title = $('.brand h1').textContent;
    ctx.fillStyle = '#c7e2ff'; ctx.font = '14px "Microsoft YaHei", sans-serif';
    const sub = ocean ? $('#stateReadout .idx').innerText : $('#seasonReadout').textContent;
    ctx.fillText(title + ' · 示意图  |  ' + sub, w / 2, h + 17, w - 20);
    output.toBlob(blob => {
      if (!blob) return message('当前浏览器无法导出画面');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = title + '-课堂示意图.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    });
  };
})();
