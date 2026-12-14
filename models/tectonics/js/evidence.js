/* 用同一组事件绘制震中图和震源剖面。只投影矩形内的原始目录记录，不拟合板片或断层。 */
(() => {
  'use strict';
  const sets=TECTONICS.transects;
  const dialog=document.createElement('dialog');
  dialog.id='evidence';
  dialog.setAttribute('aria-labelledby','evTitle');
  dialog.innerHTML=`
    <div class="evHead">
      <div><h2 id="evTitle">真实震源剖面</h2><small>USGS · 2020–2024 · M ≥ 5.0</small></div>
      <div class="evTabs" role="group" aria-label="选择地区">
        <button data-transect="subduction">俯冲</button><button data-transect="collision">碰撞</button>
        <button data-transect="rift">扩张</button><button data-transect="transform">走滑</button>
      </div>
      <button id="evClose" aria-label="关闭真实震源剖面" title="关闭（Esc）">×</button>
    </div>
    <div id="evSummary"><strong id="evName"></strong><span id="evCount"></span><span id="evMedian"></span><button id="evDeepest" title="定位最深的一次地震"></button></div>
    <div class="evPair">
      <div class="evPanel">
        <div class="evBar"><b>地表 · 震中</b><small><i class="evEdge"></i>板块边界　<i class="evBox"></i>取样范围</small></div>
        <canvas tabindex="0" id="evMap" aria-label="震中地图，点击圆点或按左右键选择地震"></canvas>
      </div>
      <div class="evPanel">
        <div class="evBar"><b>地下 · 震源</b><button id="evScale" aria-pressed="false" title="用相同的深度刻度比较不同地区">统一深度刻度</button></div>
        <canvas tabindex="0" id="evProfile" aria-label="沿 A 到 B 的震源深度图，点击圆点或按左右键选择地震"></canvas>
      </div>
    </div>
    <div class="evPick">
      <div class="evStepper"><button id="evPrev" aria-label="上一个震源">‹</button><span id="evIndex"></span><button id="evNext" aria-label="下一个震源">›</button></div>
      <div id="evDetails" role="status"></div>
    </div>
    <p id="evNote"></p>
    <p class="evHint">点选两图中的圆点可联动查看，重复点击可切换重叠记录。选区内的震源沿 A—B 投影，横轴为经度或纬度，纵轴为深度。仅反映该时段的目录样本。</p>`;
  document.body.append(dialog);
  const $=id=>dialog.querySelector('#'+id);
  const map=$('evMap'),profile=$('evProfile'),photo=new Image();
  const mint='#6ff6df',pale='#bdd5eb';
  const hits=new Map();
  const coord=(n,lat=false)=>Math.abs(+n.toFixed(3))+'°'+(lat?n<0?'S':'N':n<0?'W':'E');
  const depth=n=>Number(n.toFixed(1))+' km';
  let region,events,index,deepest,uniform=false,clickGroup=null;

  function load(mode){
    region=sets[mode]||sets.subduction;
    const [w,e,s,n]=region.box,axis=region.north?1:0;
    events=QUAKES.events.filter(([x,y])=>w<=x&&x<=e&&s<=y&&y<=n)
      .sort((a,b)=>a[axis]-b[axis]||a[2]-b[2]||a[4]-b[4]);
    for(const b of dialog.querySelectorAll('[data-transect]')){
      b.setAttribute('aria-pressed',sets[b.dataset.transect]===region);
      b.title=sets[b.dataset.transect].name;
    }
    const sorted=events.map(q=>q[2]).sort((a,b)=>a-b);
    const m=sorted.length>>1,median=(sorted[m]+sorted[(sorted.length-1)>>1])/2;
    deepest=events.findIndex(q=>q[2]===sorted[sorted.length-1]);
    $('evName').textContent=region.name;
    $('evCount').textContent=events.length+' 次地震';
    $('evMedian').textContent='中位深度 '+depth(median);
    $('evDeepest').textContent='最深 '+depth(events[deepest][2])+' ⌖';
    $('evNote').textContent=region.note;
    pick(deepest);
  }

  function pick(i,group=null){
    clickGroup=group;
    index=(i+events.length)%events.length;
    const [x,y,z,m,date]=events[index],d=String(date);
    $('evIndex').textContent=(index+1)+' / '+events.length;
    $('evDetails').innerHTML='<b>M '+m+'</b><b>深度 '+depth(z)+'</b><span>'+d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+' UTC</span><span>'+coord(x)+'　'+coord(y,true)+'</span>';
    draw();
  }

  function view(el){
    const width=el.clientWidth,height=el.clientHeight,c=el.getContext('2d');
    const ratio=Math.min(2,window.devicePixelRatio||1);
    el.width=Math.round(width*ratio);el.height=Math.round(height*ratio);
    c.setTransform(ratio,0,0,ratio,0,0);
    c.lineJoin='round';c.lineCap='round';
    const size=width<360||height<210?11:12;
    function text(t,x,y,color=pale,align='center',bold=false){
      c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';
      c.font=(bold?'bold ':'')+size+'px "Microsoft YaHei",sans-serif';
      c.fillText(t,x,y);
    }
    function line(a,b,color,weight=1,dash=[]){
      c.beginPath();c.moveTo(...a);c.lineTo(...b);
      c.setLineDash(dash);c.lineWidth=weight;c.strokeStyle=color;c.stroke();c.setLineDash([]);
    }
    function dot(x,y,r,fill,stroke,weight=1){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);
      if(fill){c.fillStyle=fill;c.fill()}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=weight;c.stroke()}
    }
    function points(positions){
      hits.set(el,positions);
      positions.forEach(([x,y],i)=>{
        const r=(size===11?2.8:3.8)+(events[i][3]-5)*1.18;
        dot(x,y,r,'#ffb058ef','#301e1a',1.1);
      });
      const [x,y]=positions[index];
      dot(x,y,12,'#44ffee29');
      dot(x,y,8,'#0a3443',mint,2);
      dot(x,y,3.8,'#e8ffff');
    }
    return {width,height,c,line,text,points,dot};
  }

  function drawMap(){
    const {width:W,height:H,c,line,text,points,dot}=view(map);
    const {box:[w,e,s,n],north}=region;
    const mx=(w+e)/2,my=(s+n)/2;
    // 等距圆柱投影，以样区中心纬度为标准纬线。
    const factor=Math.cos(my*Math.PI/180);
    const unit=Math.min((W-96)/((e-w)*factor),(H-66)/(n-s));
    const dx=unit*factor,X=x=>W/2+(x-mx)*dx,Y=y=>H/2+(my-y)*unit;
    const left=X(w),right=X(e),top=Y(n),bottom=Y(s);
    if(photo.naturalWidth){
      c.drawImage(photo,X(-180),Y(90),360*dx,180*unit);
    }
    c.fillStyle='#00152870';c.fillRect(0,0,W,H);
    c.beginPath();c.rect(0,0,W,H);c.rect(left,top,right-left,bottom-top);
    c.fillStyle='#020f20a8';c.fill('evenodd');
    c.beginPath();
    for(const [,,,path] of PLATE_GEOMETRY.edges){
      for(let i=2;i<path.length;i+=2){
        const a=path[i-2],b=path[i-1],x=path[i],y=path[i+1];
        if(Math.abs(x-a)>180||Math.min(a,x)>mx+W/(2*dx)||Math.max(a,x)<mx-W/(2*dx)||
          Math.min(b,y)>my+H/(2*unit)||Math.max(b,y)<my-H/(2*unit))continue;
        c.moveTo(X(a),Y(b));c.lineTo(X(x),Y(y));
      }
    }
    c.strokeStyle='#071324c4';c.lineWidth=3.5;c.stroke();
    c.strokeStyle='#e0e8f5c7';c.lineWidth=1.5;c.stroke();
    c.strokeStyle='#72efdbbb';c.lineWidth=1.2;c.strokeRect(left,top,right-left,bottom-top);
    const A=north?[W/2,bottom+13]:[left-13,H/2];
    const B=north?[W/2,top-13]:[right+13,H/2];
    line(A,B,'#062634',3);line(A,B,mint,1.6);
    const coords=events.map(([x,y])=>[X(x),Y(y)]);
    const [x,y]=coords[index],projection=north?[W/2,y]:[x,H/2];
    line([x,y],projection,mint,1.8,[3,3]);dot(...projection,3,mint);
    points(coords);
    for(const [pt,name] of [[A,'A'],[B,'B']]){
      dot(...pt,10,mint,'#061b29');text(name,...pt,'#082d33','center',true);
    }
    for(const x of [w,e])text(coord(x),X(x),bottom+16,'#f3faff');
    for(const y of [s,n])text(coord(y,true),left-7,Y(y),'#f3faff','right');
  }

  function drawProfile(){
    const {width:W,height:H,c,line,text,points}=view(profile);
    const {box:[w,e,s,n],north}=region;
    const [a,b]=north?[s,n]:[w,e];
    const zmax=events[deepest][2];
    const end=uniform||zmax>60?300:zmax>20?40:20;
    const L=40,R=W-29,T=37,B=H-30;
    const X=x=>L+(x-a)/(b-a)*(R-L),Y=z=>T+z/end*(B-T);
    const sky=c.createLinearGradient(0,T,0,B);
    sky.addColorStop(0,'#1c4760');sky.addColorStop(.44,'#122e49');sky.addColorStop(1,'#111a34');
    c.fillStyle=sky;c.fillRect(L,T,R-L,B-T);
    const count=end===300?H<255?3:6:4;
    for(let j=0;j<=count;j++){
      const z=end*j/count,y=Y(z);
      line([L,y],[R,y],j?'#84aac944':mint,j?1:1.4,j?[3,4]:[]);
      text(String(z),L-9,y,pale,'right');
    }
    const steps=W>400?4:2;
    for(let j=0;j<=steps;j++){
      const x=a+j/steps*(b-a);
      line([X(x),T],[X(x),B],'#94bfde2d');
      text(coord(x,north),X(x),B+16);
    }
    text(north?'A 南':'A 西',L,16,mint,'center',true);
    text('震源深度（km）↓',(L+R)/2,16);
    text(north?'B 北':'B 东',R,16,mint,'center',true);
    const coords=events.map(q=>[X(q[north?1:0]),Y(q[2])]);
    const [x,y]=coords[index];
    line([x,T],[x,B],'#80fff7b0',1.2,[4,3]);
    line([L,y],[x,y],'#80fff7b0',1.2,[4,3]);
    points(coords);
  }

  function draw(){
    if(!dialog.open||!events||!map.clientWidth||!profile.clientWidth)return;
    drawMap();drawProfile();
  }
  // 同一位置连续点击时，在命中半径内按距离循环选择。亦可沿 A—B 逐条浏览。
  function hit(el,x,y){
    const last=clickGroup;
    if(last&&last.el===el&&Math.hypot(last.x-x,last.y-y)<4){
      last.pos=(last.pos+1)%last.ids.length;pick(last.ids[last.pos],last);return;
    }
    const ids=hits.get(el).map(([a,b],i)=>[i,Math.hypot(x-a,y-b)])
      .filter(q=>q[1]<=13).sort((a,b)=>a[1]-b[1]).map(q=>q[0]);
    if(ids.length)pick(ids[0],{el,x,y,ids,pos:0});
  }
  for(const el of [map,profile])el.addEventListener('click',e=>hit(el,e.offsetX,e.offsetY));
  for(const b of dialog.querySelectorAll('[data-transect]'))b.onclick=()=>load(b.dataset.transect);
  $('evClose').onclick=()=>dialog.close();
  $('evPrev').onclick=()=>pick(index-1);
  $('evNext').onclick=()=>pick(index+1);
  $('evDeepest').onclick=()=>pick(deepest);
  $('evScale').onclick=()=>{
    uniform=!uniform;clickGroup=null;
    $('evScale').setAttribute('aria-pressed',uniform);
    drawProfile();
  };
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();pick(index+(e.key==='ArrowLeft'?-1:1));
    }
  });
  const observer=new ResizeObserver(()=>{clickGroup=null;draw()});
  observer.observe(map);observer.observe(profile);
  photo.onload=draw;
  window.openEvidence=mode=>{
    if(!photo.src)photo.src=EARTH_TEXTURES.day;
    if(!dialog.open)dialog.showModal();
    load(mode);
    dialog.scrollTop=0;
  };
})();
