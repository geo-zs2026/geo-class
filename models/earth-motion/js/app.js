/* 地球时间实验室。四个场景共享一组日期、地方太阳时、经纬度和黄赤交角。 */
(() => {
  'use strict';
  const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)];
  const {rad,mod,normal,clamp,terms,derive,clock,date,latitude,degree,solar,geo}=EM;
  const T=THREE, V=T.Vector3, yearAxis=new V(0,1,0);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow=matchMedia('(max-width:1100px)');
  const cover=new URLSearchParams(location.search).has('cover');
  const canvas=$('#sky'),stage=$('#stage'),main=$('main');
  const defaults=()=>({lat:39.9,lon:116.4,minute:1060,tilt:normal,day:172,
    layers:{grid:false,axis:true,rays:true,labels:true,terminator:true,spin:true,ecliptic:true,equator:true,references:false}});
  const s={...defaults(),view:'globe',mode:'day',speed:1,playing:false,elapsed:0};
  const sites=[['北京',39.9,116.4],['北纬 45°',45,120],['北纬 70°',70,20],['赤道',0,120],
    ['广州',23.1,113.3],['上海',31.2,121.5],['伦敦',51.5,0],['悉尼',-33.9,151.2],['南纬 70°',-70,20]];
  const layerNames={grid:'经纬网',axis:'地轴',rays:'太阳光',labels:'标注',terminator:'晨昏线',spin:'自转方向',ecliptic:'黄道面',equator:'赤道面',references:'参考球'};
  const views={
    globe:{make:EM.makeGlobe,dist:4.57,keys:['axis','grid','rays','terminator','spin','labels'],focus:'追踪观测点',hint:'点地球选址 · 拖动环看 · 滚轮缩放'},
    orbit:{make:EM.makeOrbit,dist:16.6,keys:['ecliptic','equator','axis','rays','references','labels'],focus:'俯看轨道',hint:'点节气沿轨道前往 · 点地球量角'},
    tilt:{make:EM.makeTilt,dist:5.97,keys:['ecliptic','equator','axis','labels'],focus:'正视量角',hint:'白线为两面交线 · 拖动环看'},
    ground:{make:EM.makeGround,dist:17.3,keys:['rays','labels'],focus:'看正午',hint:'拖动环看 · 以 1 米竖杆测日影'}
  };
  let renderer;
  try{renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})}
  catch(err){$('#fallback').hidden=false;return}
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.015,180);
  const controls=new T.OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.12;
  controls.rotateSpeed=.68;controls.zoomSpeed=.8;
  let distance=0,dirty=true,frameView=null,aim=null,travel=null,chosen=null;
  let tracking=false,frontal=false,fromAbove=false,prevL=null;
  if(cover)document.body.classList.add('cover');
  const field=$('#field');
  const sunPath=EM.makeSunPath($('#migration'),d=>{pause();s.day=d},chooseDay);
  $('#fold').onclick=()=>{
    const folded=field.classList.toggle('folded');
    write('#fold',folded?'展开':'收起');
    $('#fold').setAttribute('aria-expanded',String(!folded));
    $('#fold').setAttribute('aria-label',(folded?'展开':'收起')+'直射点移动图');
    resize();resetCamera();
  };
  function solarSection(){
    const angle=s.tilt||normal;
    const y=48*Math.sin(angle*rad),x=-48*Math.cos(angle*rad);
    write('#northLabel',s.tilt?'北回归线':'原北回归线');
    write('#southLabel',s.tilt?'南回归线':'原南回归线');
    $('#cancer').setAttribute('d','M'+x+' '+(-y)+'H62');
    $('#capricorn').setAttribute('d','M'+x+' '+y+'H62');
    $('#northLabel').setAttribute('y',4-y);$('#southLabel').setAttribute('y',4+y);
    $('#beam').setAttribute('transform','rotate('+s.decl+')');
  }
  function stars(){
    const c=$('#stars'),ctx=c.getContext('2d'),w=c.width=innerWidth,h=c.height=innerHeight;
    let seed=807;const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<w*h/720;i++){
      const x=rnd()*w,y=rnd()*h,r=.27+rnd()**5*1.1;
      ctx.globalAlpha=.12+.64*rnd();
      ctx.fillStyle=i%9===0?'#ffe3b9':i%3?'#a7c8f7':'#e4ffff';
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
      if(r>1.2){ctx.globalAlpha*=.48;ctx.fillRect(x-3,y-.25,6,.5);ctx.fillRect(x-.25,y-3,.5,6)}
    }
  }
  function resize(){
    const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight),v=views[s.view];
    main.classList.toggle('tight',w<615);
    const aspect=w/h,ratio=distance?camera.position.length()/distance:1;
    distance=v.dist/Math.min(1,aspect/(s.view==='tilt'?1.16:1));
    if(s.view==='orbit')distance/=clamp(aspect/1.07,1,field.classList.contains('folded')?1.1:1.22);
    if(s.view==='ground'&&aspect<1.1)distance*=1.11;
    if(cover)distance*=.86;
    camera.aspect=aspect;camera.far=Math.max(180,distance*5);camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.setSize(w,h,false);
    controls.minDistance=Math.max(v.dist*.42,distance*.24);controls.maxDistance=distance*2;
    controls.maxPolarAngle=s.view==='ground'?80*rad:Math.PI;
    camera.position.setLength(distance*ratio);dirty=true;
  }
  const easing=u=>u*u*(3-2*u);
  function pointAt(dir,instant=false){
    const dest=dir.clone().normalize().multiplyScalar(distance);
    if(instant||reduced){camera.position.copy(dest);aim=null}
    else aim={start:performance.now(),from:camera.position.clone(),dest};
    dirty=true;
  }
  function manual(){
    aim=null;tracking=frontal=fromAbove=false;dirty=true;
  }
  controls.addEventListener('start',manual);
  controls.addEventListener('change',()=>dirty=true);
  function resetCamera(instant=false){
    manual();
    let dir;
    if(s.view==='globe')dir=s.lat===70?new V(.32,1,.29):geo(12,s.L+75);
    if(s.view==='orbit')dir=new V(0,field.classList.contains('folded')?.91:(camera.aspect>1.4?.57:.89),1);
    if(s.view==='tilt')dir=new V(.27,.33,1);
    if(s.view==='ground')dir=new V(6,7,9);
    pointAt(dir,instant);
  }
  function focus(){
    if(s.view==='globe'){
      tracking=!tracking;
      if(tracking)pointAt(views.globe.render.pos(s));else resetCamera();
    }else if(s.view==='orbit'){
      if(fromAbove)resetCamera();else{fromAbove=true;pointAt(new V(0,1,.001));if(aim)aim.dest.setLength(Math.max(distance,16.9));else camera.position.setLength(Math.max(distance,16.9))}
    }else if(s.view==='tilt'){
      if(frontal)resetCamera();else{frontal=true;pointAt(new V(0,0,1))}
    }else{pause();s.minute=720;dirty=true}
  }
  function prepare(v){
    if(!v.group){
      v.group=new T.Group();scene.add(v.group);
      v.box=document.createElement('div');v.box.className='pins';$('#labels').append(v.box);
      v.render=v.make(v.group,v.box,chooseDay,()=>openView('tilt'));
    }
  }
  function openView(name,force=false,descending=false){
    stopFlight();
    if(!Object.hasOwn(views,name))name='globe';
    if(!force&&s.view===name&&frameView){closeDrawers();return}
    pause();closeDrawers();
    s.view=name;s.mode=name==='orbit'||name==='tilt'?'year':'day';
    const v=views[name];
    $('#migration').hidden=name!=='orbit';field.classList.toggle('inOrbit',name==='orbit');
    $('#solarSection').toggleAttribute('hidden',name!=='orbit');$('#chart').toggleAttribute('hidden',name==='orbit');
    prepare(v);
    for(const a of Object.values(views))if(a.group){
      a.group.visible=a===v;a.box.hidden=a!==v;
    }
    all('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===name));
    $('#hint').textContent=v.hint;$('#planeKey').hidden=name==='ground'||name==='globe';
    $('#layers').innerHTML=v.keys.map(k=>'<label><input type="checkbox" data-layer="'+k+'" '+(s.layers[k]?'checked':'')+'>'+layerNames[k]+'</label>').join('');
    derive(s);prevL=s.L;resize();resetCamera(true);
    if(!descending&&!reduced&&frameView&&frameView!==v){
      const dest=camera.position.clone();
      camera.position.multiplyScalar(1.3).applyAxisAngle(yearAxis,-.18);
      pointAt(dest);stage.animate([{opacity:.1},{opacity:1}],{duration:430,easing:'ease-out'});
    }
    frameView=v;
  }
  function pause(){stopFlight();s.playing=false;travel=null;dirty=true}
  function play(){if(flight){stopFlight();return}s.playing=!s.playing;travel=null;dirty=true}
  function chooseDay(day){
    pause();
    const diff=mod(day-s.day,365);
    if(reduced||diff<.1||diff>364.9){s.day=day;return}
    // 沿真实公转方向走到下一个目标节气，不在轨道两侧跳转。
    travel={start:performance.now(),duration:650+diff*3.5,day:s.day,diff,target:day};
  }
  function setSite(lat,lon){
    pause();
    s.minute=mod(s.minute+4*(lon-s.lon),1440);
    s.lat=lat;s.lon=lon;dirty=true;
  }
  let pointer=null;
  canvas.addEventListener('pointerdown',e=>pointer=e.isPrimary?[e.clientX,e.clientY]:null);
  canvas.addEventListener('pointerup',e=>{
    if(!pointer||s.view!=='globe'||Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])>4)return;
    const b=canvas.getBoundingClientRect(),pt=views.globe.render.pick((e.clientX-b.x)/b.width*2-1,1-(e.clientY-b.y)/b.height*2,camera);
    if(pt)setSite(...pt);pointer=null;
  });
  function longMode(on){
    $('#longControl').hidden=!on;$('#longToggle').setAttribute('aria-expanded',String(on));
    $('#longToggle span').textContent=on?'−':'＋';
  }
  let savedTilt=normal;
  function hypothesis(on){
    pause();
    if(s.tilt)savedTilt=s.tilt;
    s.tilt=on?0:savedTilt;
    longMode(false);
    if(!reduced)stage.animate([{opacity:.58},{opacity:1}],{duration:380,easing:'ease-out'});
    if(narrow.matches)closeDrawers();
  }
  function polarLab(){
    endStep();pause();Object.assign(s,{lat:70,lon:20,day:172,minute:0});
    s.layers.terminator=s.layers.labels=true;
    openView('globe',true);
  }
  $('#zero').onclick=()=>hypothesis(!!s.tilt);
  $('#zeroRow').onclick=()=>hypothesis(true);
  $('#actualRow').onclick=()=>{savedTilt=normal;setAngle(1406);longMode(false);closeDrawers()};
  $('#polarLab').onclick=polarLab;
  function setAngle(min){
    pause();s.tilt=savedTilt=clamp(Math.round(min),1326,1470)/60;
  }
  $('#longToggle').onclick=()=>{if(!s.tilt)setAngle(savedTilt*60);longMode($('#longControl').hidden)};
  $('#tilt').oninput=e=>setAngle(+e.target.value);
  all('[data-angle]').forEach(b=>b.onclick=()=>setAngle(+b.dataset.angle));
  $('#day').oninput=e=>{pause();s.day=+e.target.value};
  $('#minute').oninput=e=>{pause();s.minute=+e.target.value};
  $('#lat').oninput=e=>{pause();s.lat=+e.target.value};
  $('#location').innerHTML=sites.map(([n,lat,lon],i)=>'<option value="'+i+'">'+n+' · '+(lon?lon+'°E':'0°')+'</option>').join('')+'<option disabled value="-1"></option>';
  $('#location').onchange=e=>{const [,lat,lon]=sites[e.target.value];setSite(lat,lon)};
  $('#layers').onchange=e=>{s.layers[e.target.dataset.layer]=e.target.checked;dirty=true};
  $('#restore').onclick=()=>{
    Object.assign(s,defaults(),{speed:1});longMode(false);$('#stepper').hidden=true;openView(s.view,true);
  };
  $('#locate').onclick=()=>{openView('globe');closeDrawers();tracking=false;derive(s);views.globe.render(s,camera);focus()};
  $('#reset').onclick=()=>resetCamera();$('#focus').onclick=focus;
  $('#play').onclick=play;
  $('#speed').onclick=()=>{s.speed=({1:2,2:4,4:.5,.5:1})[s.speed];dirty=true};
  all('nav button').forEach(b=>b.onclick=()=>{endStep();openView(b.dataset.view)});
  all('[data-day]').forEach(b=>b.onclick=()=>chooseDay(+b.dataset.day));
  all('[data-mode]').forEach(b=>b.onclick=()=>{s.mode=b.dataset.mode;travel=null;dirty=true});
  $('#full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{main.classList.add('no-left','no-right')}};
  if(!document.fullscreenEnabled)$('#full').hidden=true;
  for(const k of ['left','right']){
    const close=document.createElement('button');close.className='closeSide';close.textContent='×';
    close.setAttribute('aria-label','收起面板');close.onclick=closeDrawers;
    $('#'+k).append(close);
  }
  const write=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
  function range(id,value,txt){
    const el=$(id);el.value=value;
    el.style.setProperty('--pos',((+el.value-el.min)/(el.max-el.min)*100)+'%');el.setAttribute('aria-valuetext',txt);
  }
  function refresh(){
    chosen=sites.findIndex(a=>a[1]===s.lat&&a[2]===s.lon);
    s.name=chosen<0?'观测点':sites[chosen][0];
    if(chosen<0)write('#location option:last-child','自选 · '+Math.abs(s.lon)+'°'+(s.lon<0?'W':'E'));
    $('#location').value=chosen;
    const season=terms.find(t=>t[0]===Math.floor(s.day)),when=season?season[1]:date(s.day);
    write('#latValue',latitude(s.lat));write('#tiltValue',degree(s.tilt));
    $('#zero').setAttribute('aria-pressed',!s.tilt);
    write('#zero span',s.tilt?'假设黄赤交角为 0°':'假设 0° · 恢复 '+degree(savedTilt));
    write('#migration .row span',s.tilt?'拖动曲线改变日期':'虚线表示原回归线');
    write('#dateValue',date(s.day));write('#timeValue',clock(s.minute));
    range('#lat',s.lat,latitude(s.lat));range('#tilt',Math.round((s.tilt||savedTilt)*60),degree(s.tilt||savedTilt));
    range('#day',Math.floor(s.day),date(s.day));range('#minute',Math.min(1439,Math.round(s.minute)),clock(s.minute));
    all('[data-day]').forEach(b=>b.classList.toggle('active',+b.dataset.day===Math.floor(s.day)));
    all('[data-angle]').forEach(b=>b.classList.toggle('active',+b.dataset.angle===Math.round(s.tilt*60)));
    all('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===s.mode));
    const active=s.playing||!!travel||!!flight;
    $('#play path').setAttribute('d',active?'M6 5h4v14H6zM14 5h4v14h-4z':'M7 4l13 8-13 8z');
    $('#play').setAttribute('aria-label',active?'暂停':'播放');
    write('#speed',s.speed+'×');
    write('#hint',s.view==='tilt'&&!s.tilt?'两面重合 · 可拖动观察地轴':s.playing?(s.mode==='year'?'一年 · 每天在同一地方太阳时采样':'一天 · 固定日期，观察自转'):
        frontal?'沿两面的交线观察，夹角为真角':frameView.hint);
    write('#focus',tracking?'取消追踪':frontal||fromAbove?'立体观察':frameView.focus);
    const {alt,length}=s.solar,kind=length===24?'极昼':length===0?'极夜':alt>0?'白昼':'夜晚';
    write('#summary',s.view==='tilt'?'黄赤交角 '+degree(s.tilt)+' · 地轴与黄道面 '+degree(90-s.tilt):
      s.view==='orbit'?when+' · 太阳直射 '+latitude(s.decl):s.name+' · '+when+' · '+clock(s.minute)+' · '+kind);
    if(!s.tilt)write('#summary','假设 0° · '+(s.view==='tilt'?'两面重合 · 地轴垂直于黄道面':s.view==='orbit'?when+' · 直射赤道':s.name+' · '+when+' · 昼夜各 12 时'));
    updateReadings(kind);
  }
  // 以真实太阳高度或直射纬度绘制曲线。横虚线表示地平线或赤道。
  let graphKey='';
  function chart(annual){
    const key=annual?'y'+s.tilt:'d'+s.lat+','+s.decl.toFixed(2);
    const x=t=>5+t*214,y=a=>35-a*(annual?1.13:.34);
    if(key!==graphKey){
      graphKey=key;
      const pts=Array.from({length:97},(_,i)=>{
        const t=i/96;
        const a=annual?Math.asin(Math.sin(s.tilt*rad)*Math.sin(EM.longitude(365*t+1)*rad))/rad:solar(s.lat,s.decl,t*1440).alt;
        return x(t).toFixed(2)+' '+y(a).toFixed(2);
      });
      const trace='M'+pts.join('L');
      $('#curve').setAttribute('d',trace);$('#area').setAttribute('d',trace+'L219 35H5Z');
      $('#ticks').innerHTML=(annual?['1月','4月','7月','10月','12月']:['0时','6时','12时','18时','24时'])
        .map((v,i)=>'<text x="'+(i*50+12)+'" y="81" text-anchor="middle">'+v+'</text>').join('');
      $('#chart').setAttribute('aria-label',annual?'全年太阳直射纬度，虚线为赤道':'一天的太阳高度，虚线为地平线');
    }
    const cx=x(annual?(s.day-1)/365:s.minute/1440);
    $('#dot').setAttribute('cx',cx);$('#dot').setAttribute('cy',y(annual?s.decl:s.solar.alt));
    $('#cursor').setAttribute('d','M'+cx+' 3V67');
  }
  const angleText=a=>Number(a.toFixed(1))+'°';
  const duration=h=>Math.floor(Math.round(h*60)/60)+' 时 '+String(Math.round(h*60)%60).padStart(2,'0')+' 分';
  const rows=Array.from({length:4},()=>{
    const row=document.createElement('div');row.className='row';
    row.innerHTML='<span></span><b></b>';$('#measurements').append(row);return row;
  });
  function updateReadings(kind){
    const {alt,rise,set,noon,length}=s.solar;
    const annual=s.view==='orbit'||s.view==='tilt',tilt=s.view==='tilt',ground=s.view==='ground';
    const short=1/Math.tan(alt*rad),shadow=alt<1e-6?'无日影':short>999?'超过 999 米':short.toFixed(2)+' 米';
    const mode=annual?(tilt?'平面与地轴':'太阳直射纬度'):(ground?'太阳高度':'白昼时长');
    write('#reading',mode);write('#dayKind',!s.tilt?'0° 假设':annual?(s.tilt===normal?'教材值':'万年尺度'):kind);
    const daylight=Math.round(length*60)===1440?'24:00':clock(length*60);
    write('#big',annual?tilt?degree(s.tilt):latitude(s.decl):ground?angleText(alt):daylight);
    write('#unit',annual?tilt?'黄赤交角':!s.tilt?'全年不变':(s.L<90||s.L>=270?'向北移':'向南移'):ground?'当前':'小时 / 分钟');
    if(s.view==='orbit'){sunPath(s);solarSection()}else chart(annual);
    const items=annual?
      (tilt?[['地轴与黄道面',degree(90-s.tilt)],['回归线纬度',s.tilt?degree(s.tilt):'重合于赤道'],['极圈纬度',s.tilt?degree(90-s.tilt):'退至两极点'],['今日直射',latitude(s.decl)]]:
      [['黄赤交角',degree(s.tilt)],['观测纬度',latitude(s.lat)],['白昼时长',duration(length)],['正午太阳高度',angleText(noon)]]):
      [['日出 / 日落',rise==null?kind:clock(rise)+' / '+clock(set)],['正午太阳高度',angleText(noon)],ground?['一米杆影长',shadow]:['当前太阳高度',angleText(alt)],['太阳直射',latitude(s.decl)]];
    items.forEach(([k,value],i)=>{const row=rows[i];if(row.firstChild.textContent!==k)row.firstChild.textContent=k;if(row.lastChild.textContent!==value)row.lastChild.textContent=value});
    const copy={
      globe:['哪里正在日落？','地球自西向东转。沿自转方向，从亮面进入暗面经过昏线，反过来经过晨线。点选地球，看看当地几点了。','去地面看日影 →'],
      tilt:['两个角为什么互余？','黄道面是地球公转的轨道面。赤道面垂直于地轴。顺着两个面的交线看，黄赤交角与地轴和黄道面的夹角相加正好是 90°。','回轨道看两个面 →'],
      orbit:['为什么会有四季？','地球绕太阳公转，地轴指向基本不变。拖动下方曲线，亮点在南北回归线之间往返。二分日直射赤道，二至日到达回归线后折返。','放大黄赤交角 →'],
      ground:['影子为什么变长？','太阳越低，阳光越斜，竖杆的影子越长。点「看正午」，再切换夏至和冬至，比较同一根杆的影长。','去北纬 70° 看午夜太阳 →']
    }[s.view];
    if(tilt&&s.tilt!==normal)copy[1]='这是万年尺度的对比，年内角度近似不变。黄赤交角越大，太阳直射点南北移动的范围越广，极圈越靠近赤道。';
    if(!annual&&(length===24||length===0)){
      copy[0]=length?'为什么午夜也有太阳？':'为什么正午也没有太阳？';
      copy[1]=length?'所选纬线全天处在昼半球。把时刻拖到午夜，看看太阳离地平线还有多高。':'所选纬线全天处在夜半球。切换到半年后的节气，观察太阳能否升起来。';
    }
    const compare=s.lat===70;
    $('#compare').hidden=!compare;
    $('#actualRow').setAttribute('aria-pressed',s.tilt===normal);
    $('#zeroRow').setAttribute('aria-pressed',s.tilt===0);
    if(!s.tilt){
      copy[0]='为什么极昼极夜消失了？';
      copy[1]='两面重合，太阳全年直射赤道。晨昏圈经过两极，平分各条纬线。除两极点外，各地昼夜各 12 小时。';
      copy[2]=compare?'恢复 '+degree(savedTilt)+' 对比 →':'到北纬 70° 对比 →';
    }
    if(compare){
      copy[0]='北纬 70° · 两种倾角';
      copy[1]=!s.tilt?'晨昏圈平分北纬 70° 纬线。夏至和冬至都没有极昼、极夜。':
        '夏至时整条纬线都在昼半球，冬至时整条都在夜半球。点表格切换倾角。';
      if(s.view==='globe')copy[1]+=' 金色为昼弧，蓝色为夜弧。';
      if(s.tilt)copy[2]=s.view==='ground'?'回地球看昼弧 →':'从地面观察 →';
    }
    write('#why',copy[0]);write('#explain',copy[1]);write('#explore',copy[2]);
  }
  $('#explore').onclick=()=>{
    if(!s.tilt){if(s.lat===70)hypothesis(false);else polarLab();return}
    if(s.lat===70){openView(s.view==='ground'?'globe':'ground');return}
    if(s.view==='ground'){
      pause();Object.assign(s,{day:172,minute:0,lat:70,lon:20});closeDrawers();resetCamera();
    }else openView({globe:'ground',orbit:'tilt',tilt:'orbit'}[s.view]);
  };
  // 桌面面板独立调宽，窄屏按抽屉展开。
  function panels(){
    const left=main.classList.contains('no-left'),right=main.classList.contains('no-right');
    write('#openLeft',narrow.matches?'实验设置':left?'›':'‹');
    write('#openRight',narrow.matches?'观测数据':right?'‹':'›');
    $('#openLeft').setAttribute('aria-expanded',!left);$('#openRight').setAttribute('aria-expanded',!right);
    $('#shade').hidden=!narrow.matches||(left&&right);
  }
  function closeDrawers(){
    if(narrow.matches)main.classList.add('no-left','no-right');panels();
  }
  function layout(){
    for(const k of ['left','right'])main.classList.toggle('no-'+k,narrow.matches);
    panels();
  }
  function toggle(k){
    if(narrow.matches)main.classList.add(k==='left'?'no-right':'no-left');
    main.classList.toggle('no-'+k);panels();
  }
  $('#openLeft').onclick=()=>toggle('left');$('#openRight').onclick=()=>toggle('right');
  $('#shade').onclick=closeDrawers;narrow.addEventListener('change',layout);
  for(const k of ['left','right']){
    const g=$('#'+k+' .grip'),key='earth-panel-'+k;
    const adjust=v=>document.documentElement.style.setProperty('--'+k,clamp(v,225,Math.min(382,innerWidth*.286))+'px');
    try{const saved=+localStorage.getItem(key);if(saved)adjust(saved)}catch{}
    g.onpointerdown=e=>{
      const x=e.clientX,w=$('#'+k).offsetWidth;
      g.setPointerCapture(e.pointerId);
      g.onpointermove=m=>adjust(w+(m.clientX-x)*(k==='left'?1:-1));
      g.onlostpointercapture=()=>{g.onpointermove=null;try{localStorage.setItem(key,$('#'+k).offsetWidth)}catch{}};
    };
  }
  // 分步演示与小测可以往返，保留答题进度。
  const steps=EARTH_LESSON.steps,quiz=EARTH_LESSON.quiz,stepper=$('#stepper'),test=$('#test');
  let page=0,qi=0,answers=[],reviewing=false;
  function endStep(){stepper.hidden=true;reviewing=false;write('#guide span','分步')}
  function lesson(i){
    if(i<0)return;
    if(i>=steps.length){endStep();return}
    page=i;const a=steps[i];
    Object.assign(s,defaults(),{lat:a.lat,lon:a.lon,minute:a.minute,tilt:a.tilt,day:a.day});
    savedTilt=normal;openView(a.view,true);longMode(a.tilt!==normal&&a.tilt!==0);
    if(a.view==='globe') {
      views.globe.render(s,camera);
      const loc=views.globe.render.pos(s);
      pointAt(loc.clone().addScaledVector(geo(0,s.L),.46),true);
    }
    stepper.hidden=false;
    write('#count','分步讲解 · '+(i+1)+' / '+steps.length);
    write('#stepTitle',a.title);$('#stepText').innerHTML=a.text;
    $('#prev').disabled=!i;write('#next',reviewing?'返回小测':i===steps.length-1?'完成':'下一步 →');
    keepInBounds();
  }
  function keepInBounds(){
    if(stepper.hidden||!stepper.style.left)return;
    const rect=stepper.getBoundingClientRect();
    stepper.style.left=clamp(rect.x,0,innerWidth-rect.width)+'px';
    stepper.style.top=clamp(rect.y,0,innerHeight-rect.height)+'px';
  }
  $('#drag').onpointerdown=e=>{
    if(e.target.closest('button'))return;
    const {x,y}=stepper.getBoundingClientRect(),el=e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.onpointermove=m=>{
      stepper.style.bottom='auto';stepper.style.left=x+m.clientX-e.clientX+'px';
      stepper.style.top=y+m.clientY-e.clientY+'px';keepInBounds();
    };
    el.onlostpointercapture=()=>el.onpointermove=null;
  };
  $('#guide').onclick=()=>stepper.hidden?lesson(0):endStep();$('#endGuide').onclick=endStep;
  $('#prev').onclick=()=>lesson(page-1);
  $('#next').onclick=()=>{if(reviewing){endStep();test.showModal()}else lesson(page+1)};
  function question(){
    const q=quiz[qi],score=answers.filter((a,i)=>quiz[i].a===a).length;
    $('#options').replaceChildren();write('#feedback','');
    write('#score','第 '+Math.min(qi+1,quiz.length)+' / '+quiz.length+' 题');
    $('#review').hidden=$('#forward').hidden=!!q;
    if(!q){
      write('#question','答对 '+score+' / '+quiz.length+' 题');
      write('#feedback',score===quiz.length?'全部答对！去试试不同纬度的昼长和日影吧。':'再试一次，看看黄赤交角如何影响太阳直射点。');
      $('#review').hidden=true;write('#forward','再来一次');return;
    }
    write('#question',q.q);write('#forward',qi===quiz.length-1?'查看成绩':'下一题 →');
    q.opts.forEach((v,i)=>{
      const b=document.createElement('button');b.textContent='ABCD'[i]+'　'+v;
      b.onclick=()=>{
        answers[qi]=i;
        [...$('#options').children].forEach((other,j)=>{
          other.disabled=true;if(j===q.a)other.className='right';else if(j===i)other.className='wrong';
        });
        write('#feedback',(q.a===i?'答对了！':'正确答案是 '+ 'ABCD'[q.a]+'。')+q.exp);
        $('#review').hidden=$('#forward').hidden=false;
      };$('#options').append(b);
    });
  }
  $('#review').onclick=()=>{test.close();reviewing=true;lesson(quiz[qi].step)};
  $('#forward').onclick=()=>{if(++qi>quiz.length){qi=0;answers=[]}question()};
  $('#quit').onclick=()=>test.close();
  $('#quiz').onclick=()=>{pause();closeDrawers();endStep();qi=0;answers=[];question();test.showModal()};
  addEventListener('keydown',e=>{
    if(test.open||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='Escape'){endStep();closeDrawers()}
    if(e.key==='['||e.key===']')toggle(e.key==='['?'left':'right');
    if(e.target.matches('input,select'))return;
    if(!stepper.hidden&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();$(e.key==='ArrowLeft'?'#prev':'#next').click();
    }
    if(e.code==='Space'&&!e.target.closest('button,a')){e.preventDefault();play()}
  });
  // 从卫星视角追到北京地面。以当天的几何日落为时间锚点，地点与太阳高度保持连续。
  let flight=null;
  function stopFlight(){
    if(!flight)return;
    flight.descent.release();field.classList.remove('descending');
    flight=null;$('#story').hidden=true;$('#sunset').hidden=false;
    dirty=true;
  }
  function startFlight(){
    endStep();stopFlight();pause();
    Object.assign(s,{lat:39.9,lon:116.4,day:172,tilt:s.tilt||normal});
    s.layers.terminator=s.layers.rays=s.layers.labels=true;
    openView('globe',true);
    prepare(views.ground);
    views.ground.group.visible=false;views.ground.box.hidden=true;
    flight={t:0,set:s.solar.set,descent:EM.makeDescent(renderer,scene,views)};
    aim=null;flight.descent.warm();
    $('#story').hidden=false;$('#sunset').hidden=true;
  }
  function fly(dt){
    const f=flight,t=f.t+=dt;
    s.minute=f.set-210+Math.min(t,17.5)*14;
    if(t>=7.3&&s.view!=='ground'){
      // 切换教学面板，三维画面继续由两台相机共同渲染。
      flight=null;openView('ground',true,true);flight=f;
    }
    field.classList.toggle('descending',t>1.3&&t<11&&!reduced);
    write('#storyText',t<3?'夏至 · 北京正在接近昏线':t<6?'靠近北京，沿光线向下看':t<9.4?'从北京上空来到观测台':t<15?'太阳西沉，杆影越来越长':'太阳落下了，夜幕降临');
    if(t>18.5)stopFlight();dirty=true;
  }
  $('#sunset').onclick=startFlight;
  $('#endStory').onclick=stopFlight;
  controls.addEventListener('start',stopFlight);
  document.addEventListener('pointerdown',e=>{
    if(flight&&!e.target.closest('#story,#sunset'))stopFlight();
  },true);
  let last=0,lastRender=0;
  function tick(now){
    requestAnimationFrame(tick);
    const dt=clamp((now-last)/1000,0,.12);last=now;
    if(!reduced)s.elapsed+=dt;
    if(flight)fly(dt);
    if(travel){
      const f=clamp((now-travel.start)/travel.duration,0,1);
      s.day=mod(travel.day-1+easing(f)*travel.diff,365)+1;
      if(f===1){s.day=travel.target;travel=null}dirty=true;
    }
    if(s.playing){
      if(s.mode==='day')s.minute=mod(s.minute+dt*60*s.speed,1440);
      else s.day=mod(s.day-1+dt*12*s.speed,365)+1;
      dirty=true;
    }
    derive(s);
    if(s.view==='globe'&&s.lat!==70&&s.L!==prevL&&!tracking&&!aim)camera.position.applyAxisAngle(yearAxis,(s.L-prevL)*rad);
    prevL=s.L;
    if(aim){
      const u=clamp((now-aim.start)/730,0,1),q=new T.Quaternion().setFromUnitVectors(aim.from.clone().normalize(),aim.dest.clone().normalize());
      const k=easing(u);
      camera.position.copy(aim.from).applyQuaternion(new T.Quaternion().slerp(q,k)).setLength(aim.from.length()*(1-k)+aim.dest.length()*k);
      if(u===1)aim=null;
      dirty=true;
    }
    controls.update();
    const ambient=!reduced&&(s.view==='orbit'||s.view==='globe')&&now-lastRender>46;
    if(!dirty&&!ambient)return;
    if(dirty)refresh();
    if(tracking&&!aim){
      camera.position.copy(views.globe.render.pos(s)).multiplyScalar(distance);
      controls.update();
    }
    camera.updateMatrixWorld();
    if(flight)flight.descent.render(s,camera,flight.t,reduced);
    else{
      frameView.render(s,camera);
      renderer.render(scene,camera);
    }
    dirty=false;lastRender=now;
  }
  layout();stars();
  let start=location.hash.slice(1);
  if(start==='ground')Object.assign(s,{lat:45,lon:120,minute:720});
  if(start==='tilt'||cover)Object.assign(s,{day:132,minute:870});
  if(start==='polar')polarLab();else openView(start||'globe',true);
  if(cover){s.layers.axis=true;s.layers.grid=false}
  new ResizeObserver(resize).observe(stage);
  new ResizeObserver(()=>dirty=true).observe($('#yearPlot'));
  addEventListener('load',()=>dirty=true);
  addEventListener('resize',()=>{stars();keepInBounds()});
  addEventListener('hashchange',()=>location.hash==='#polar'?polarLab():openView(location.hash.slice(1)));
  requestAnimationFrame(tick);
})();