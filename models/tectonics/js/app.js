(() => {
  'use strict';
  const $=q=>document.querySelector(q), all=q=>Array.from(document.querySelectorAll(q));
  const D=TECTONICS,nav=$('nav'),stage=$('#stage'),M=$('main'),narrow=matchMedia('(max-width:1100px)');
  const control=$('#controls'),info=$('#info'),legend=$('#legend'),player=$('#player'),walk=$('#walk'),test=$('#test');
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const icons={
    back:'M15 5l-7 7 7 7',layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
    pulse:'M1 12h5l3-9 5 18 3-12 2 3h4',cube:'M12 2L3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M8 5l9 5',
    guide:'M3 4h18v16H3zM10 9l5 3-5 3z',quiz:'M14 5H4v15h15V10M9 12l10-10 3 3-10 10-4 1z',
    expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',map:'M2 5l7-2 6 3 7-2v15l-7 2-6-3-7 2zM9 3v15M15 6v15',
    globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
    options:'M3 6h5m4 0h9M3 12h12m4 0h2M3 18h3m4 0h11M8 4v4M17 10v4M8 16v4',
    reset:'M3 4v6h6M3 10a9 9 0 1 1 2 8',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    play:'M7 4l12 8-12 8z',pause:'M8 5v14M16 5v14'
  };
  const svg=name=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
  all('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',svg(b.dataset.icon)));
  const common={labels:true,grid:false,color:true,edges:true,micro:false,motion:true,traces:true,dots:false};
  const s={...common,cnPins:true,cnDots:false,region:"all",example:-1,view:'plates',proj:'globe',plate:-1,belt:'all',mode:'subduction',mag:5,year:0,playing:true,progress:.64};
  let lab,acc=0,focus='',step=0,initial=true;
  const atlas=new PlateAtlas(s,{select});
  const china=new ChinaMap($("#china"),atlas.picture,s,select),chinaMode=()=>s.view==="china";
  const labMode=()=>s.view==='lab',seismic=()=>s.view==='belts';
  const swatch=c=>'<i class="swatch" style="--c:'+c+'"></i>';
  const pick=(key,name,color,on,desc='')=>`<button class="pick ${on?'on':''}" style="--c:${color}" data-go="${key}" aria-pressed="${on}">${swatch(color)}<span>${name}${desc?'<small>'+desc+'</small>':''}</span></button>`;
  const opt=(key,name)=>`<button data-toggle="${key}" class="switch ${s[key]?'on':''}" aria-pressed="${s[key]}">${name}<i></i></button>`;
  const sec=(title,html,note='')=>`<section><h2>${title}<small>${note}</small></h2>${html}</section>`;
  const jump=(text,loc)=>`<button class="jump" data-go="${loc}">${text} →</button>`;
  const hint=t=>'<span class="hint">'+t+'</span>';
  const note=(title,t)=>'<div class="tip"><b>'+title+'</b>'+t+'</div>';
  const findType=k=>D.types.find(t=>t[0]===D.modes[k][2])[1];
  function sketch(mode){
    const land='#88d4b1',warm='#ffd184',sea='#76d4ff',r='#ff926b';
    let landform,arrows;
    if(mode==='subduction'){
      landform=`<path fill="#299ccd" d="M0 29H57L36 55H0Z"/><path d="M0 44H23Q39 44 54 60L72 80" fill="none" stroke="${sea}" stroke-width="10"/><path d="M43 42L53 28L58 30L69 10L82 27L89 25L100 28V54H59Z" fill="#976649"/><path d="M43 42L53 28L58 30L69 10L82 27L89 25L100 28" fill="none" stroke="${land}" stroke-width="3"/><path d="M65 18l4-8 6 8-6-2" fill="white"/>`;
      arrows='M7 18h28l-6-5m6 5-6 5M96 12H81l5-5m-5 5 5 5';
    }else if(mode==='collision'){
      landform=`<path fill="#a7744c" d="M0 32H24L38 21L42 27L52 7L60 19L65 14L78 30H100V55H70Q50 76 32 55H0Z"/><path d="M0 32H24L38 21L42 27L52 7L60 19L65 14L78 30H100" fill="none" stroke="${land}" stroke-width="4"/><path d="M0 44H22Q37 46 45 35T65 37T100 44" fill="none" stroke="#ffcd85" stroke-width="3"/><path d="M46 19L52 7L59 18L52 14" fill="white"/>`;
      arrows='M6 16h22l-6-5m6 5-6 5M94 16H72l6-5m-6 5 6 5';
    }else if(mode==='rift'){
      landform=`<path fill="#2180b2" d="M0 14H100V47H0z"/><path d="M0 49L27 44L46 29L50 34L54 29L73 44L100 49" fill="none" stroke="${sea}" stroke-width="9"/><path d="M50 68V36" stroke="${r}" stroke-width="7"/><path d="M50 62V32l-5 7m5-7 5 7" stroke="${warm}" fill="none" stroke-width="2"/>`;
      arrows='M37 26H8l6-5m-6 5 6 5M63 26h29l-6-5m6 5-6 5';
    }else{
      landform='<path fill="#437866" d="M4 9H48V67H4z"/><path fill="#418f76" d="M52 0H96V59H52z"/><path d="M4 47H48M52 21H96" stroke="#7fdaff" stroke-width="6"/><path stroke="#ffc384" stroke-width="2" d="M50 0V68"/>';
      arrows='M29 56V18l-5 6m5-6 5 6M72 11v39l5-6m-5 6-5-6';
    }
    return `<svg viewBox="0 0 100 68" aria-hidden="true"><path d="M0 40H100V68H0Z" fill="#9f4c37"/><path d="M0 59Q25 50 50 59T100 58V68H0" fill="#de7847"/>${landform}<path d="${arrows}" stroke="#fff2ac" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
  }
  const evidenceLink=(id='subduction')=>'<button class="realLink" data-evidence="'+id+'">'+svg('pulse')+'<span>真实震源剖面</span><small>USGS ↗</small></button>';
  const modeList=()=>'<div class="stack">'+Object.entries(D.modes).map(([k,d])=>`<button class="pick case ${labMode()&&s.mode===k?'on':''}" data-go="lab:${k}" style="--c:${findType(k)}">${sketch(k)}<span><strong>${d[0]}</strong><small>${d[1]}</small></span></button>`).join('')+'</div>';
  function left(){
    if(chinaMode()){
      const regs=Object.entries(D.china).map(([k,a])=>pick('china:'+k,a[0],a[1],k===s.region)).join('');
      control.innerHTML=sec('五个地区与跨区地震带','<div class="grid2 localized">'+regs+'</div><button class="all '+(s.region==='all'?'on':'')+'" data-go="china:all">查看中国全图</button>'+hint('南北地震带跨越西北和西南。点区域可放大，点图上的圆形标记查看案例。'))+
        sec('中国地震实例','<div class="grid2">'+D.examples.map(([n,x,y,date],i)=>'<button data-go="case:'+i+'" class="example '+(i===s.example?'on':'')+'"><b>'+n+'</b><small>'+date.slice(0,4)+' 年</small></button>').join('')+'</div>')+
        sec('区域图层',opt('traces','地震带与断裂示意')+opt('cnPins','案例震中')+opt('cnDots','周边历史震中 · M ≥ 5')+opt('labels','地理标注')+opt('grid','经纬网'));
    }else if(labMode()){
      control.innerHTML=sec('运动实例',modeList(),'4 个剖面')+
        sec('观察工具',opt('labels','地形与地层名称')+opt('track','<span><em class="grainKey"></em>岩石标记与方向</span>')+opt('shocks','<span><em class="shockKey"></em>示意震源</span>')+
        '<div class="toolTip"><b>观察提示</b><span id="labClue"></span><p class="gripNote">拖金色箭头推板块，拖空白处转动视角。</p></div>');
    }else if(seismic()){
      control.innerHTML=sec('主要地震带','<div class="stack">'+Object.entries(D.belts).map(([k,d])=>pick('belt:'+k,d[0],d[1],k===s.belt,['太平洋边缘','又称欧亚地震带','又称大洋中脊地震带'][Object.keys(D.belts).indexOf(k)])).join('')+'</div><button class="all '+(s.belt==='all'?'on':'')+'" data-go="belt:all">显示全球分布</button>','点选聚焦')+
        sec('筛选震级','<div class="seg magnitude">'+[5,6,7].map(n=>`<button data-mag="${n}" class="${n===s.mag?'on':''}">≥ ${n}.0</button>`).join('')+'</div>'+hint('USGS 综合地震目录 · 2020—2024 年。震级采用各次事件的目录首选值。'),'M')+
        sec('叠加图层',opt('traces','地震带示意线')+opt('dots','历史震中')+opt('edges','板块边界')+opt('labels','地理标注')+opt('grid','经纬网'));
    }else{
      control.innerHTML=sec('六大板块','<div class="grid2">'+D.plates.map(([n,c],i)=>pick('plate:'+i,n,c,s.plate===i)).join('')+'</div><button data-go="plate:-1" class="all '+(s.plate===-1?'on':'')+'">显示全部板块</button>','点选定位')+
        sec('地图图层',opt('color','板块分色')+opt('edges','边界类型')+opt('motion','相对运动箭头')+opt('micro','细分板块边界')+opt('dots','历史震中')+opt('labels','地理标注')+opt('grid','经纬网'))+
        sec('地震在哪里？','<p>把震中叠到板块图上，看看密集的地震沿哪些边界分布。</p>'+jump('观察全球地震带','belt:all'));
    }
  }
  function right(){
    if(chinaMode()){
      const d=D.china[s.region],q=D.examples[s.example];
      const line=d?D.routes.filter(([k])=>k===s.region).map(t=>t[1]).join('、'):'';
      const group=d?'<h3>'+d[2]+'</h3><p>'+d[3]+'</p>'+note('怎样影响地表？',d[4]):'<h3 class="cardTitle">中国主要地震带</h3><p>我国地处环太平洋地震带与欧亚地震带之间。东部沿海受西太平洋边缘板块运动影响，西部和西南部则受到印度与欧亚板块会聚的强烈影响。</p>'+note('读图线索','沿青藏高原边缘找弧形带，再从宁夏向南追到云南。看一看，哪些地震发生在板块内部？');
      const sample=q?'<h3 class="cardTitle">'+q[0]+'地震</h3><div class="big">'+q[4]+' 级 <small>'+q[3]+'</small></div><p>'+q[6]+'</p>'+hint('北京时间 · 震中约 '+q[2]+'°N，'+q[1]+'°E。震级据国内资料。'):'';
      info.innerHTML=(q?sec('震例回看',sample):'')+sec(d?d[0]:'中国及周边',group+(d?hint('重点辨认 · '+line):''));
      if(d){
        const m=q?q[7]:d[5];
        info.innerHTML+=sec('运动与影响','<p>比较这一地区的地壳变形与'+D.modes[m][1]+'附近的运动。不同地区的地质条件并不完全相同。</p>'+jump('对照'+D.modes[m][0]+'剖面','lab:'+m));
      }else info.innerHTML+=sec('地震如何发生？','<p>板块不断运动，断层两侧的岩石可能被摩擦暂时锁住。应力积累到一定程度，岩石突然破裂、滑动，以地震波的形式释放能量。</p>'+jump('观察断层错动','lab:transform'));
    }else if(labMode()){
      const d=D.modes[s.mode];
      info.innerHTML=lab.renderRight()+'<div class="labLinks">'+evidenceLink(s.mode)+jump('在地球上定位','locate:'+s.mode)+
        jump('查看对应地震带','belt:'+d[10])+(['collision','transform'].includes(s.mode)?jump('对照中国西南地区','china:southwest'):'')+'</div>';
    }else if(seismic()){
      const d=D.belts[s.belt],n=atlas.filtered.length,years=atlas.years,peak=Math.max(...years,1);
      const plot=years.map((v,i)=>`<button data-year="${2020+i}" class="${s.year===2020+i?'activeYear':''}" style="--h:${Math.max(1,v/peak*45)}px" title="查看 ${2020+i} 年"><b>${v}</b><i></i>${2020+i}</button>`).join('');
      info.innerHTML='<section><div class="key">'+swatch(d?d[1]:'#caf3ff')+'震中分布 · '+(s.year||'2020—2024')+'</div><h3 class="cardTitle">'+(d?d[0]:'全球地震带')+'</h3><p>'+(d?d[4]:'环太平洋和地中海—喜马拉雅一带地震密集。再看看大洋中央，许多震中沿海岭排成长带。')+'</p>'+note(d?'构造线索':'读图提示',d?d[5]:'彩带概括主要地震带，白点表示地震目录中的震中。点选白点可以查看记录，板块内部也可能发生地震。')+(d?jump('进入'+D.modes[d[6]][1]+'剖面','lab:'+d[6]):'')+'</section>'+
        '<div class="labLinks">'+evidenceLink(d?.[6])+'</div>'+sec(d?'示意线附近记录':'全球目录记录','<div class="big">'+n.toLocaleString('en-US')+' <small>次 · '+(s.year||'五年合计')+'</small></div><div class="bars">'+plot+'</div>'+hint((d?'按距所绘示意线约 600 千米以内筛选，范围可重叠，不能用于地震区划。':'含所选时段的全球记录，包括三条示意带以外的震中。')+'点柱状图查看单年。'),'M ≥ '+s.mag+'.0');
    }else{
      const d=D.plates[s.plate],loc=D.modes[focus];
      const desc=loc?loc[7]:d?d[5]:'板块是岩石圈的组成单元。看一看澳大利亚大陆与附近的海底，它们可以在同一板块上。';
      const keys=['subduction','collision','rift','transform'];
      const outcomes=['海沟、火山弧与强震','山脉隆起与地壳增厚','海岭与新洋壳形成','河道错移与浅源地震'];
      const titles=['汇聚 · 俯冲','汇聚 · 碰撞','张裂 · 分离','走滑 · 错动'];
      const mini='<div class="impactGrid">'+keys.map((k,i)=>`<button data-go="lab:${k}" title="打开${D.modes[k][1]}剖面">${sketch(k)}<span><b>${titles[i]}</b><small>${outcomes[i]}</small></span></button>`).join('')+'</div>';
      info.innerHTML='<section><div class="key">'+swatch(d?.[1]||'#6ef1d6')+(loc?'实例定位':d?'板块档案':'岩石圈 · 全球视角')+'</div><h3 class="cardTitle">'+(loc?loc[1]:d?d[0]:'板块怎样运动？')+'</h3><p>'+desc+'</p>'+mini+'<p>汇聚、张裂和走滑是三类基本的相对运动。点选上图观察地形和影响。</p>'+jump(loc?'返回对应剖面':d?'看'+D.modes[d[6]][1]+'剖面':'播放运动过程','lab:'+(focus||d?.[6]||'subduction'))+'</section>'+
        sec('课堂观察','<p>'+(s.micro?'美洲板块可细分为北美板块和南美板块。印度洋板块也可细分为印度板块、澳大利亚板块等。':'地图按教材归为六大板块，另保留纳斯卡等小板块。板块边界和海岸线重合吗？')+'</p>'+note('动手试一试',s.dots?'点击震中查看震级与深度。切到全球地震带，可按年份和震级筛选。':'点选黄色箭头附近，读取该处的相对速率。再打开历史震中，比较边界内外。'));
    }
  }
  function updatePlay(){
    const b=$('#play');if(!b)return;
    const title=s.playing?'暂停':labMode()?'播放地质过程':seismic()?'逐年播放':'播放箭头';
    b.innerHTML=svg(s.playing?'pause':'play');b.title=title;b.setAttribute('aria-label',title);
  }
  function seismicLegend(){
      const dots=s.dots?'<span>'+swatch('#fffde9')+'震中 · 点越大震级越高</span>':'';
      legend.innerHTML=(s.traces?Object.entries(D.belts).map(([k,d])=>'<button data-go="belt:'+k+'" style="--c:'+d[1]+'">'+d[0].replace('地震带','')+'</button>').join(''):'')+dots+(s.edges?'<span>灰线 · 板块边界</span>':'');
  }
  function labHints(){
    const t=D.lesson[s.mode];
    $('#source').textContent=['剖面比例与时长为示意',s.track?'青环跟随岩石':'',s.shocks?'橙点表示不同震源':''].filter(Boolean).join(' · ');
    $('#labClue').textContent=s.track?t.clue:'点“前后对照”，比较两幅图中地表和地下发生了哪些变化。';
    lab.stageNumber=-1;
  }
  function bottom(){
    let html='<button class="play primary" id="play"></button>';
    if(chinaMode()){
      $('#source').textContent='中国主要地震带 · 走向与震中位置为教学示意 · 案例采用北京时间';
      legend.innerHTML=(s.traces?'<span>彩线 · 地震带示意</span>':'')+(s.traces&&['spine','southwest'].includes(s.region)?'<span>虚线 · 活动断裂</span>':'')+(s.cnPins?'<span style="color:#ffcf8e">◉ 案例震中</span>':'')+(s.cnDots?'<span>白点 · 2020—2024 年全球目录</span>':'');
      const q=D.examples[s.example];
      player.innerHTML='<button class="action" data-go="case:'+((s.example<0?0:s.example)-1+D.examples.length)%D.examples.length+'">‹ 上一例</button><div class="wide caseTitle"><b>'+(q?q[0]+' · '+q[4]+' 级':'中国典型地震')+'</b><small>'+(q?q[3]+' · 北京时间':'点选震中或切换六个案例')+'</small></div><button class="action" data-go="case:'+((s.example+1)%D.examples.length)+'">下一例 ›</button>';return;
    }
    if(labMode()){
      labHints();lab.bottom();return;
    }else if(seismic()){
      seismicLegend();
      html+='<div class="progress wide"><input id="year" type="range" min="2020" max="2024" value="'+(s.year||2024)+'" aria-label="地震记录年份"><div class="tick"><span>2020</span><span>2021</span><span>2022</span><span>2023</span><span>2024</span></div></div><output>'+(s.year?s.year+' 年':'五年叠加')+'</output><button data-year="0" class="action '+(s.year?'':'on')+'">全部年份</button>';
    }else{
      legend.innerHTML=(s.edges?D.types.map(([n,c])=>'<span><i class="line" style="--c:'+c+'"></i>'+n+'边界</span>').join(''):'')+(s.motion?'<span style="color:#ffedb8">→ ← 相对运动</span>':'')+(s.dots?'<span>'+swatch('#fff')+'震中 · M ≥ 5.0</span>':'');
      html+='<div class="wide"><b>'+(s.motion?'板块相对运动':'运动箭头已关闭')+'</b><br><small>方向取自边界模型，箭头长度不代表速率</small></div><button data-toggle="dots" class="action '+(s.dots?'on':'')+'">'+(s.dots?'隐藏震中':'叠加震中')+'</button><button class="action optional" data-go="lab:subduction">看剖面 →</button>';
    }
    player.innerHTML=html;updatePlay();
    $('#source').textContent=seismic()?'USGS 地震目录 · 2020—2024 年 · 彩带为示意':'PB2002 板块边界 · 六大板块为教学归组 · 运动为示意';
  }
  function layout(){
    all('[data-view]').forEach(b=>b.classList.toggle('on',b.dataset.view===s.view));
    all('[data-proj]').forEach(b=>{b.classList.toggle('on',b.dataset.proj===s.proj);b.disabled=!atlas.renderer&&b.dataset.proj==='globe'});
    M.classList.toggle('isLab',labMode());
    $('#labTools').hidden=!labMode();
    $('#labName').hidden=!chinaMode();$('#projections').hidden=labMode()||chinaMode();
    $('#china').hidden=!chinaMode();
    $('#lab').hidden=!labMode();$('#atlas').hidden=labMode()||chinaMode();
    $('#labName').textContent=chinaMode()?(D.china[s.region]?.[0]||'中国及周边')+' · 地震带示意':D.modes[s.mode][1]+' · '+D.modes[s.mode][2];
    $('#tooltip').hidden=true;
    left();right();bottom();atlas.resize();lab?.resize();
  }
  function select(action,fromGuide=false){
    lab?.hands.stop();
    if(!fromGuide){walk.hidden=true;closeDrawers()}
    const [type,key]=action.split(':'),old=s.view;
    focus='';acc=0;
    if(type==='china'||type==='case'){
      if(old!=='china')Object.assign(s,{grid:false,cnDots:false,cnPins:true});
      Object.assign(s,{view:'china',region:type==='case'?D.examples[+key][5]:key,example:type==='case'?+key:-1,playing:false,labels:true,traces:true,cnPins:true});
    }else if(type==='lab'){
      if(!atlas.renderer){
        select('locate:'+key,fromGuide);
        $('#status').hidden=false;
        $('#status').textContent='此设备无法启用 WebGL，改用平面图定位。三维剖面需要支持 WebGL 的浏览器。';
        setTimeout(()=>$('#status').hidden=true,4500);return;
      }
      if(old!=='lab'){s.labels=true;s.track=true;s.shocks=true}
      s.view='lab';s.mode=key;
      $('#lab').hidden=false;lab??=new SectionShow($('#lab'),s,updatePlay);lab.setMode(key);
      lab.track=s.track;lab.shocks=s.shocks;lab.setLabels(s.labels);
    }else if(type==='belt'){
      if(old!=='belts'){Object.assign(s,common,{proj:'map',year:0,mag:5,edges:true})}
      Object.assign(s,{view:'belts',plate:-1,belt:key,playing:false,traces:true,dots:true,labels:true});
    }else{
      if(old!=='plates')Object.assign(s,common,{playing:true,proj:atlas.renderer?'globe':'map'});
      Object.assign(s,{view:'plates',plate:type==='locate'?-1:+key,belt:'all'});
      if(type==='locate')focus=key;
    }
    $('#status').hidden=true;atlas.filter();layout();
    if(chinaMode()){china.focus(s.region)}
    else if(!labMode()){
      atlas.rebuild();
      if(focus){const d=D.modes[focus];atlas.aim(d[3],d[4],1.65,old==='lab')}
      else if(s.proj==='map'&&s.plate>=0){const p=D.plates[s.plate];atlas.aim(p[2],p[3],1.56)}
      else if(s.proj==='map'&&seismic()&&s.belt!=='all'){
        const d=D.belts[s.belt];atlas.aim(d[2],0,1,old!==s.view);
      }else atlas.home(initial||old!==s.view);
    }
    initial=false;info.scrollTop=0;
    if(narrow.matches&&type==='case'&&!fromGuide)panel('right');
    if(old!==s.view||labMode()){if(old!==s.view)control.scrollTop=0;stage.animate([{opacity:.2,transform:'scale(.982)'},{opacity:1,transform:'scale(1)'}],{duration:360,easing:'ease-out'})}
  }
  function setYear(y,auto=false){
    const restore=!s.dots;s.year=y;s.playing=auto;s.dots=true;atlas.filter();right();if(restore)seismicLegend();
    $('#year').value=s.year||2024;player.querySelector('output').textContent=s.year?s.year+' 年':'五年叠加';
    player.querySelector('[data-year]').classList.toggle('on',!s.year);
    updatePlay();syncToggles();
  }
  function syncToggles(){
    all('[data-toggle]').forEach(b=>{const on=s[b.dataset.toggle];b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  }
  function play(){
    acc=0;s.playing=!s.playing;
    if(s.playing){
      if(seismic())setYear(s.year&&s.year!==2024?s.year:2020,true);
      else if(labMode()){lab.resume(s.progress>=1)}
      else if(!s.motion){s.motion=true;bottom();syncToggles()}
    }
    updatePlay();
  }
  nav.onclick=e=>{
    const t=e.target.closest('button')?.dataset.view;
    if(t)select(({plates:'plate:-1',belts:'belt:all',china:'china:all',lab:'lab:'+s.mode})[t]);
  };
  M.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    const {go,toggle,year,proj,mag,side,camera,frame}=b.dataset;
    if(b.hasAttribute('data-evidence')){
      closeDrawers();paused=true;
      window.openEvidence(labMode()?s.mode:b.dataset.evidence);
      return;
    }
    if(labMode()){
      if(b.id==='handsOn'){
        walk.hidden=true;closeDrawers();
        if(lab.hands.active)lab.hands.stop();
        else{
          if(lab.compare)lab.toggleCompare();
          lab.hands.start();
        }
        return;
      }
      if(camera){lab.hands.stop();lab.angle(camera);return}
      if(b.id==='compareRock'){lab.hands.stop();lab.toggleCompare();return}
      if(frame!=null){lab.go(+frame);closeDrawers();return}
      if(b.id==='again'){lab.resume(true);s.playing=true;updatePlay();return}
    }
    if(go){select(go);return}
    if(side){panel(side);return}
    if(toggle){
      if(labMode()&&toggle==='track'&&lab.hands.active)lab.hands.stop();
      s[toggle]=!s[toggle];if(toggle==='motion')s.playing=s.motion;
      if(toggle==='dots'&&!s.dots&&seismic())s.playing=false;
      if(labMode()){lab.setLabels(s.labels);lab.track=s.track;lab.shocks=s.shocks;if(!lab.hands.active)labHints();syncToggles();return}
      if(chinaMode())china.draw();else{atlas.filter();if(!['dots','labels','motion'].includes(toggle))atlas.rebuild()}
      syncToggles();right();bottom();return;
    }
    if(proj&&s.proj!==proj){
      s.proj=proj;
      if(focus){const d=D.modes[focus];atlas.aim(d[3],d[4],1.65,true)}else atlas.home(true);
      layout();stage.animate([{opacity:.28},{opacity:1}],{duration:300});return;
    }
    if(mag){s.mag=+mag;s.dots=true;atlas.filter();left();right();bottom();return}
    if(year){setYear(+year);return}
    if(b.id==='play')play();
    if(b.id==='reset'&&labMode()&&lab.hands.active){lab.hands.reset();return}
    if(b.id==='reset'){if(chinaMode())china.focus(s.region);else if(labMode())lab.resetView();else if(focus){const d=D.modes[focus];atlas.aim(d[3],d[4],1.65)}else atlas.home()}
    if(['plus','minus'].includes(b.id)){
      const by=b.id==='plus'?1.24:1/1.24;
      if(chinaMode())china.zoomBy(by);else if(labMode())lab.zoomBy(by);else atlas.scale(by);
    }
  });
  player.oninput=e=>{
    if(e.target.id==='year')setYear(+e.target.value);
    if(e.target.id==='progress')lab.seek(e.target.value/1000)
  };
  // 可收起和拉宽的两侧面板；窄屏时改用抽屉。
  const closed=k=>M.classList.contains('no-'+k);
  function drawers(){
    $('#shade').hidden=!narrow.matches||closed('left')&&closed('right');
    for(const k of ['left','right']){
      const h=$('.handle[data-side='+k+']'),text=(closed(k)?'展开':'收起')+(k==='left'?'演示选项':'讲解面板');
      h.textContent=(k==='left')===closed(k)?'›':'‹';h.title=text;h.setAttribute('aria-label',text);
    }
    $('#project').classList.toggle('on',closed('left')&&closed('right'));
  }
  function closeDrawers(){if(narrow.matches)M.classList.add('no-left','no-right');drawers()}
  function panel(k){
    if(narrow.matches)M.classList.add(k==='left'?'no-right':'no-left');
    M.classList.toggle('no-'+k);drawers();
  }
  const breakpoint=()=>{for(const side of ['left','right'])M.classList.toggle('no-'+side,narrow.matches);drawers()};
  breakpoint();narrow.onchange=breakpoint;$('#shade').onclick=closeDrawers;
  $('#project').onclick=()=>{const hide=!(closed('left')&&closed('right'));for(const k of ['left','right'])M.classList.toggle('no-'+k,hide);drawers()};
  for(const side of ['left','right']){
    const grip=$('#'+side+' .grip'),key='tectonics-'+side;
    function adjust(w){M.style.setProperty('--'+side,clamp(w,218,Math.min(innerWidth*.285,430))+'px')}
    try{const w=+localStorage.getItem(key);if(w)adjust(w)}catch{}
    grip.onpointerdown=e=>{
      const w=grip.parentNode.offsetWidth;grip.setPointerCapture(e.pointerId);
      grip.onpointermove=m=>adjust(w+(m.clientX-e.clientX)*(side==='left'?1:-1));
      grip.onlostpointercapture=()=>{grip.onpointermove=null;try{localStorage.setItem(key,grip.parentNode.offsetWidth)}catch{}};
    };
    grip.ondblclick=()=>{M.style.removeProperty('--'+side);try{localStorage.removeItem(key)}catch{}};
  }
  function lesson(i){
    if(i>=D.steps.length){walk.hidden=true;return}
    if(i<0)return;step=i;closeDrawers();
    const [title,text,go]=D.steps[step];select(go,true);
    walk.hidden=false;$('#count').textContent='分步讲解 · '+(step+1)+' / '+D.steps.length;
    $('#stepName').textContent=title;$('#stepBody').textContent=text;
    $('#prev').disabled=!step;$('#next').textContent=step===D.steps.length-1?'完成':'下一步 →';
    keep();
  }
  function keep(){
    if(walk.hidden)return;
    if(!walk.style.left){
      // 初始位置避开进度条，拖动后的讲解框由使用者决定位置。
      const top=(labMode()?legend:player).getBoundingClientRect().top;
      walk.style.bottom=Math.max(4,innerHeight-top+7)+'px';
      walk.style.maxHeight=Math.max(118,top-stage.getBoundingClientRect().top-6)+'px';
      return;
    }
    walk.style.maxHeight='';
    const r=walk.getBoundingClientRect();
    walk.style.left=clamp(r.x,0,innerWidth-r.width)+'px';walk.style.top=clamp(r.y,0,innerHeight-r.height)+'px';
  }
  // 手机讲解框默认停靠在画布外，手动拖动后恢复为悬浮窗口。
  new ResizeObserver(()=>{
    M.style.setProperty('--walkHeight',walk.offsetHeight+12+'px');
    M.style.setProperty('--walkWidth',walk.offsetWidth+22+'px');
  }).observe(walk);
  $('.grab').onpointerdown=e=>{
    if(e.target.closest('button'))return;
    const r=walk.getBoundingClientRect(),b=e.currentTarget;b.setPointerCapture(e.pointerId);
    b.onpointermove=m=>{walk.classList.add('floating');walk.style.bottom='auto';walk.style.left=r.x+m.clientX-e.clientX+'px';walk.style.top=r.y+m.clientY-e.clientY+'px';keep()};
    b.onlostpointercapture=()=>b.onpointermove=null;
  };
  $('#guide').onclick=()=>walk.hidden?lesson(0):walk.hidden=true;
  $('#end').onclick=()=>walk.hidden=true;$('#prev').onclick=()=>lesson(step-1);$('#next').onclick=()=>lesson(step+1);
  let qi=0,points=0,paused=false;
  $('#evidence').addEventListener('close',()=>{paused=$('#evidence').open});
  const quiz=PLATE_QUIZ;
  function question(){
    const q=quiz[qi];$('#score').textContent=q?'第 '+(qi+1)+' / '+quiz.length+' 题':'已完成';
    $('#question').textContent=q?q.q:'共答对 '+points+' / '+quiz.length+' 题';
    $('#options').innerHTML=q?q.options.map((x,i)=>'<button>'+String.fromCharCode(65+i)+'　'+x+'</button>').join(''):'';
    $('#feedback').textContent='';$('#forward').disabled=!!q;
    $('#forward').textContent=!q?'重新挑战':qi===quiz.length-1?'查看成绩':'下一题 →';
    const buttons=all('#options button');
    buttons.forEach((b,i)=>b.onclick=()=>{
      const ok=i===q.answer;if(ok)points++;else b.classList.add('wrong');
      buttons[q.answer].classList.add('on');buttons.forEach(o=>o.disabled=true);
      $('#feedback').textContent=(ok?'答对了！':'再想想。')+q.why;$('#forward').disabled=false;
      $('#points').textContent='已答对 '+points+' 题';
    });$('#points').textContent='已答对 '+points+' 题';
  }
  $('#forward').onclick=()=>{if(++qi>quiz.length)qi=points=0;question()};
  $('#quiz').onclick=()=>{paused=true;closeDrawers();walk.hidden=true;qi=points=0;question();test.showModal()};
  $('#quit').onclick=()=>test.close();test.onclose=()=>paused=false;
  addEventListener('keydown',e=>{
    if(test.open||$('#evidence').open||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Escape'){walk.hidden=true;closeDrawers();if(labMode()&&lab.compare)lab.toggleCompare();else if(labMode()&&lab.detailOn)lab.setDetail(false);else if(labMode())lab.hands.stop()}
    if(labMode()&&walk.hidden&&!e.target.matches('input,select,button,summary')){
      if(e.code==='Space'){e.preventDefault();play()}
      if(['1','2','3'].includes(e.key))lab.go(+e.key-1);
    }
    if(e.key==='['||e.key===']')panel(e.key==='['?'left':'right');
    if(e.code==='KeyT'&&!narrow.matches)$('#project').click();
    if(!walk.hidden&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.matches('input')){
      e.preventDefault();lesson(step+(e.key==='ArrowLeft'?-1:1));
    }
  });
  new ResizeObserver(()=>{atlas.resize();if(labMode())lab?.resize();if(chinaMode())china.draw();keep()}).observe(stage);
  const hash=()=>{
    const key=location.hash.slice(1);
    if($('#evidence').open)$('#evidence').close();
    if(key==='experiment'){
      select('lab:collision');
      if(labMode())lab.hands.start();
      return;
    }
    if(key==='evidence'){select('belt:all');paused=true;window.openEvidence('subduction');return}
    select(key==='china'?'china:all':Object.hasOwn(D.china,key)?'china:'+key:Object.hasOwn(D.modes,key)?'lab:'+key:Object.hasOwn(D.belts,key)?'belt:'+key:key==='belts'?'belt:all':'plate:-1')};
  hash();addEventListener('hashchange',hash);
  let last=0;
  function frame(t){
    const dt=Math.min(.08,(t-last)/1000);last=t;
    if(!paused&&!chinaMode()){
      if(labMode()){
        lab.update(dt);
      }else{
        if(seismic()&&s.playing&&(acc+=dt)>2){acc=0;setYear(s.year>=2024?2020:s.year+1,true)}
        atlas.update(dt);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();