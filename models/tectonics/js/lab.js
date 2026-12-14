/* 三维板块剖面。x 沿剖面，z 指向观察者，y 向上。
 * 地表与剖面共用高程网格。进度只表示地质过程，厚度、位移、震源均为教学示意。
 */
(function () {
  'use strict';
  const T = THREE;
  const X = 5.5, Z = 2.6, BASE = -3.55, CAP = 3.25, PAD = 7.1;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const { sin, cos, abs, sqrt, max, min, exp, pow, PI } = Math;
  const clamp = (n, a = 0, b = 1) => max(a, min(n, b));
  const mix = (a, b, f) => a + (b - a) * f;
  const ease = f => f * f * (3 - 2 * f);
  const step = (a, b, x) => ease(clamp((x - a) / (b - a)));
  const hill = (x, h) => exp(-x * x / (h * h));
  // 下列坐标同时供字幕和三维几何调用。每个过程使用同一条可逆时间轴。
  const trench=-1.25, cone=[1.24,-.3];
  const slabEnd=p=>-1.15+3.32*p;
  function slab(x,p) {
    const u=x-trench;
    return -.14-step(0,.52,p)*(u<0 ? .70*exp(.89*u-.19*u*u):.70+.62*u);
  }
  // 每股流体有独立的起点和出现时刻。引线和动画共用这条曲线。
  function fluidPath(j,p){
    const x=.69+.34*j,y=slab(x,p)+.045;
    const fraction=step(x+.03,x+.32,slabEnd(p));
    const point=u=>{
      const t=u*fraction;
      return [x+.15*t+.034*sin(6*t),mix(y,-1.59-.11*abs(j-1),t)];
    };
    return {fraction,point};
  }
  const grainX=p=>-2.82+3.3*p;
  const grainY=p=>slab(grainX(p),p)-.295;
  // 走滑断层闭锁时，远离断层的岩石先缓慢形变。解锁后两侧回弹，留下净错距。
  const slip=p=>1.08*step(.35,.47,p);
  const strain=p=>1.08*step(0,.47,p)-slip(p);
  const bend=(x,z,p)=>Math.sign(x)*strain(p)*(1-hill(x,1.32))*(1-step(.64,2.6,abs(z)));
  const ventDistance=(x,z)=>Math.hypot(x-cone[0],min(abs(z-cone[1]),Z-abs(z)));
  const river=x=>.29*sin(1.5*x)+.13*sin(3.6*x)-.075*x;
  const pin=p=>4.10-1.75*(.60*step(0,.55,p)+.4*p);
  const uplift=p=>.32*step(.20,.63,p)+.68*step(.54,1,p);
  const root=(x,p)=>-.58-1.35*step(.17,.95,p)*hill(x-.05,1.42+.47*p);
  function fold(x,p) {
    const k=step(.17,.82,p),f=x*(2.9+1.74*k);
    return hill(x,2.37)*k*(.34*cos(f)+.08*cos(2*f));
  }
  const marker=(x,p)=>-.10+fold(x,p)+.17*uplift(p)*hill(x,1.91);
  const band=p=>max(0,(p-.4)*3.92);
  const spread=p=>.74*step(0,.4,p)+band(p);
  const ridge=(x,p)=>-.32+.85*step(.12,.7,p)*exp(-abs(x)*.74)
     -.2*hill(x,.14)*step(.02,.30,p)+.028*cos((abs(x)-spread(p)+.74)*10)*step(0,.18,abs(x));
  const viewSettings = {
    subduction: [5.2, 7.4, 18, -.58],
    collision: [-4.8, 7.1, 18, -.42],
    rift: [5.8, 8.8, 18, -.8],
    transform: [8.5, 12.2, 17, -1.19]
  };
  function prng() {
    let s = 17463;
    return () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
  }
  function canvas(w, h) {
    const el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    return el;
  }
  function texture(source) {
    const map = new T.CanvasTexture(source);
    map.encoding = T.sRGBEncoding;
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
    return map;
  }
  // 截面和表层纹理仅使用本地绘制的矿物、层理、波纹。
  function grainMap() {
    const el = canvas(384, 384), ctx = el.getContext('2d'), rnd = prng();
    for (let i = 0; i < 5100; ++i) {
      ctx.fillStyle = i % 2 ? '#1309142e' : '#ffe2cb20';
      ctx.fillRect(rnd() * 384, rnd() * 384, 1 + 5 * rnd(), .5 + 1.4 * rnd());
    }
    return el;
  }
  // 用地表网格自身的水深控制透光与岸线泡沫，波纹随演示进度同步回放。
  function oceanSurface(){
    return new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{phase:{value:0},ridge:{value:0}},
      vertexShader:`
        attribute float depth;
        varying vec2 sea;
        varying float bottom;
        void main(){
          sea=position.xz;
          bottom=depth;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        varying float bottom;
        varying vec2 sea;
        uniform float phase, ridge;
        float hash(vec2 p){
          return fract(sin(dot(p,vec2(32.41,56.73)))*1743.831);
        }
        float noise(vec2 p){
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
            mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
        }
        void main(){
          if(bottom<=0.)discard;
          float t=phase*13.;
          vec2 q=sea*vec2(4.,13.);
          float n=noise(q+vec2(.24*t,t));
          float r=noise(q*.5-vec2(.15*t,t*.72));
          float depth=smoothstep(.01,1.24,bottom);
          vec3 col=mix(vec3(.15,.84,.83),vec3(.02,.23,.48),depth);
          float spark=smoothstep(.72,.94,.62*n+.38*r);
          float surf=(1.-smoothstep(.0,.09,bottom))*(.38+.62*r);
          float ripple=sin(43.*bottom+t*3.3+r*4.);
          float foam=surf+smoothstep(.83,.995,ripple)*(.7*n)*(1.-smoothstep(.05,.28,bottom));
          col+=vec3(.02,.10,.12)*(n+r-.82)+vec3(.67,.93,1.)*(spark*.74+foam);
          gl_FragColor=vec4(col,mix(.49+.21*depth,.26-.15*smoothstep(.54,.9,phase),ridge)+.15*spark+.15*foam);
        }
      `
    });
  }
  // 三层松冠共用一个网格，以实例方式投影。
  function pine(){
    const points=[],idx=[],rgb=[];
    for(let j=0;j<3;j++){
      const y=-.48+j*.25,r=.32-j*.055;
      for(let i=0;i<7;i++){
        const a=2*PI*i/7+j*.31,u=2*PI*(i+1)/7+j*.31;
        const start=points.length/3;
        points.push(r*cos(a),y,r*sin(a),0,y+.58,0,r*cos(u),y,r*sin(u));
        idx.push(start,start+1,start+2);
        const c=color([0x144339,0x1f6250,0x3b8361][j]);
        for(let k=0;k<3;k++)rgb.push(c.r,c.g,c.b);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setIndex(idx);g.computeVertexNormals();return g;
  }

  // 剖面地层在立体剖块的前、后与侧壁连续展开。
  function drawLayers(lab) {
    const c = lab.rockCanvas.getContext('2d');
    const p = lab.progress, mode = lab.mode;
    const sx = c.canvas.width / (PAD * 2), sy = c.canvas.height / (CAP - BASE);
    const grad = (top, end, colors) => {
      const g = c.createLinearGradient(0, top, 0, end);
      colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
      return g;
    };
    function path(points, fill, line, width = .014) {
      c.beginPath();
      points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
      if (fill) { c.closePath(); c.fillStyle = fill; c.fill(); }
      if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(); }
    }
    const curve = (f, a = -PAD, b = PAD, n = 145) => {
      const points = [];
      for (let k = 0; k <= n; k++) {
        const x = mix(a, b, k / n);
        points.push([x, f(x)]);
      }
      return points;
    };
    function fillAbove(f, color, a = -PAD, b = PAD) {
      const pts = curve(f, a, b);
      path(pts.concat([[b, CAP], [a, CAP]]), color);
      path(pts, null, '#ffe0ab67');
    }
    function stripe(f, width, color, a, b) {
      path(curve(f, a, b), null, color, width);
    }
    function chamber(x, y, w, h) {
      c.save();
      c.translate(x, y);
      c.scale(w, h);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      ['#fff7ad','#ffbe48','#ff6734','#ff472000'].forEach((v, i) => g.addColorStop(i / 3, v));
      c.fillStyle = g;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    c.setTransform(sx, 0, 0, -sy, sx * PAD, sy * CAP);
    c.lineJoin = c.lineCap = 'round';
    c.fillStyle=grad(.3,BASE,['#202437','#382039','#62263a','#92332f','#e16a37']);
    c.fillRect(-PAD,BASE,PAD*2,CAP-BASE);
    // 柔和的流线表示地幔的缓慢变形，不表示整个软流圈为熔融液体。
    for(let i=0;i<11;i++){
      const t=i/10,center=mode==='rift'?0:mode==='subduction'?1.7:-.45;
      stripe(x=>-3.83+t*2.6+.15*sin(x*2.1+t*3+p*2)
        +(.2+.6*t)*hill(x-center,.72+1.4*t)-.31*hill(abs(x-center)-3.24,.84),.012+.013*t,'#ffb17b31');
    }
    function strata(lo,hi,color,a=-PAD,b=PAD) {
      path(curve(lo,a,b).concat(curve(hi,b,a)),color);
    }
    function blob(x,y,w,h,alpha) {
      c.save();c.globalAlpha*=alpha;chamber(x,y,w,h);c.restore();
    }
    const lith=grad(-.2,-2.1,['#4c4146','#433251','#321c38']);
    const sediment=grad(1.65,-1.12,['#ffda98','#d39f67','#995a43','#73382c']);
    if(mode==='subduction'){
      const end=slabEnd(p), upper=x=>slab(x,p);
      const thickness=x=>.62*sqrt(clamp((end-x)/.22));
      const edge=d=>x=>upper(x)-d*thickness(x);
      // 深蓝为大洋岩石圈，边缘亮蓝为洋壳，浅色短线随板片运动。
      strata(edge(1),edge(0),'#16365a',-PAD,end);
      strata(edge(.83),edge(.45),'#235481',-PAD,end);
      strata(edge(.37),edge(.09),'#168aba',-PAD,end);
      strata(edge(.09),edge(0),'#83ecd9',-PAD,end);
      stripe(edge(1),.023,'#80dcff',-PAD,end);
      stripe(edge(.4),.022,'#7ac3da',-PAD,end);
      for(let x=-8+p*3.3;x<end-.18;x+=.61){
        path([[x,upper(x)],[x-.057,edge(.22)(x-.057)],[x-.14,edge(.41)(x-.14)]],null,'#022843c9',.022);
      }
      const thicken=step(.1,.94,p);
      const base=x=>max(upper(x)-1.10*step(end,end+.62,x),-.83-.41*thicken*hill(x-1.24,1.46));
      const under=x=>max(base(x),-.34-.26*thicken*hill(x-1.2,1.28));
      fillAbove(base,lith,trench);
      fillAbove(under,sediment,trench);
      for(let j=0;j<10;j++){
        const f=x=>-.34+.17*j+.047*cos(x*2+p*3+j*.37)
          +(.024+thicken*.14*hill(x-1.18,1.45))*sin(6*x+j*.22+1.92*p);
        const lo=x=>max(under(x),f(x));
        strata(lo,x=>max(lo(x),f(x)+.09),j%3?'#7b3e3466':'#ffe7a677',trench);
      }
      stripe(base,.017,'#d1b4a4a6',trench,PAD);
      stripe(upper,.026,'#afeeff',trench,min(end,.39));
      // 俯冲板片释放流体。局部熔融位于板片上方的地幔楔内。
      if(p>.61){
        // 三条上升水流在板片上方终止。与后出现的岩浆通道留出间隔。
        const u=step(.67,.78,p),rise=step(.745,.964,p);
        for(let j=0;j<3;j++){
          const {fraction,point}=fluidPath(j,p);
          if(!fraction)continue;
          const points=Array.from({length:14},(_,i)=>point(i/13));
          path(points,null,'#003052a8',.074);path(points,null,'#77eeffd9',.027);
          for(let i=0;i<2;i++){
            const t=(p*6+j*.34+.27+i*.5)%1;
            const [cx,cy]=point(t),r=.059*fraction*(.73+.27*sin(t*PI));
            c.beginPath();c.arc(cx,cy,r,0,PI*2);
            c.fillStyle='#36ccff';c.fill();c.strokeStyle='#ddffff';c.lineWidth=.018;c.stroke();
          }
        }
        blob(1.24,-1.5,.65,.32,u);
        const column=[[1.24,-1.49],[1.07,-1.12],[1.29,-.66],[1.24,-.36],
          [1.37,-.15],[1.25,.28],[1.24,.83],[1.24,2.58]];
        c.save();
        c.beginPath();c.rect(0,-1.50,2.6,rise*4.15);c.clip();
        path(column,null,'#ff611a44',.34);path(column,null,'#ec421b',.17);
        path(column,null,'#ffda57',.084);
        path(column,null,'#fffbca',.031);
        // 岩浆路径里的高光沿通道逐段上升，随时间轴回退。
        for(let j=0;j<5;j++){
          const place=((p*5.5+j/5)%1)*(column.length-1);
          const h=Math.floor(place),k=place-h;
          blob(mix(column[h][0],column[h+1][0],k),mix(column[h][1],column[h+1][1],k),.133,.24,.69);
        }
        blob(1.23,-.35,.43,.26,step(.76,.86,p));
        c.restore();
      }
    } else if(mode==='collision'){
      // 追踪同一条标志层。缩短的褶皱岩层与地壳底面同步增厚。
      const base=x=>root(x,p)-.68, low=x=>root(x,p), mid=x=>marker(x,p);
      fillAbove(base,lith);
      fillAbove(low,sediment);
      for(let j=0;j<6;j++){
        const at=f=>x=>mix(low(x),mid(x),f/6);
        strata(at(j),at(j+.47),j%3===0?'#e0a36b':'#73402d98');
      }
      for(let j=0;j<9;j++){
        const at=f=>x=>mid(x)+f*.174*(1+uplift(p)*hill(x,1.8)*.72);
        strata(at(j),at(j+.5),j%3===0?'#f3bd7b':'#6c332888');
      }
      stripe(mid,.147,'#674022');
      stripe(mid,.092,'#ffe486');
      // 保留初始地壳底面为参照，给增厚部分上色，褶皱纹理仍然可见。
      if(p>.17){
        c.save();c.globalAlpha=step(.17,.51,p);
        strata(low,x=>root(x,0),grad(-.58,-1.97,['#ffc56432','#ff8a329e']),-4.2,4.2);
        stripe(low,.046,'#ffbc73',-3.3,3.3);
        c.restore();
      }
      stripe(low,.022,'#ffe1a0');
      // 短虚线沿层靠拢，圆环是可追踪的同层位置标志。
      for(const d of [-1,1]){
        for(let x=.54;x<12;x+=.66){
          const a=d*x*pin(p)/4.1;
          path([[a,mid(a)-.041],[a,mid(a)+.041]],null,'#9b6228',.022);
        }
        const x=d*pin(p);
        c.beginPath();c.arc(x,mid(x),.092,0,PI*2);
        c.fillStyle='#fff3ad';c.fill();c.lineWidth=.035;c.strokeStyle='#653822';c.stroke();
      }
      if(p>.43){
        c.save();
        c.globalAlpha=step(.43,.7,p);
        const fault=[[-2.36,.82],[-1.57,-.12],[-.91,-.56],[.51,-1.08]];
        path(fault,null,'#502938',.065);
        path(fault,null,'#ffb67b',.023);
        c.restore();
      }
    } else if(mode==='rift'){
      // 先伸展减薄，深部热地幔上涌；岩浆在轴部冷凝，两侧留下成对色带。
      const top=x=>ridge(x,p), k=step(0,.45,p);
      const low=x=>top(x)-.31+.14*k*hill(x,.48);
      const base=x=>low(x)-.71+.66*k*hill(x,.78);
      for(let j=0;j<11;j++){
        const t=j/10;
        stripe(x=>-3.15+2.2*t+(1.22*step(.18,.53,p)+.3*t)*hill(x,1.36-.81*t),.018,'#ffc46a49');
      }
      fillAbove(base,lith);fillAbove(low,'#236788');
      const drift=spread(p);
      for(const d of [-1,1]){
        for(let i=-6;i<13;i++){
          if(i===0 && p<.4)continue;
          const x=drift-.74+i*.63;
          const a=max(.018,x-.17),b=x+.17;
          if(b<=a)continue;
          const fill=i===0?'#ffdb77':i<0?'#81dbcb':'#79adbf';
          strata(low,()=>CAP,fill,d*a,d*b);
        }
      }
      stripe(low,.019,'#b9f9ee');
      if(p>.16){
        const u=step(.16,.58,p),f=step(.32,.54,p);
        const y=-2.14+2.04*u;
        c.save();c.globalAlpha=u;
        path([[-1.22,-3.55],[-.51,-2.4],[-.18,y],[.16,y],[.53,-2.4],[1.24,-3.55]],
          grad(y,-3.55,['#ff9543','#ef6736','#e6431d00']));
        blob(0,y-.45,.44,.51,u);
        for(let i=0;i<4;i++){
          const f=(i*.25+p*3.34)%1,w=.09+.15*(1-f),h=mix(-3.41,y-.29,f);
          c.globalAlpha=u*sin(f*PI);
          path([[-w,h-.13],[0,h],[w,h-.13]],null,'#ffefac',.046);
        }
        c.globalAlpha=u;
        path([[0,-.59],[0,-.59+f*(top(0)+.72)]],null,'#ff8933',.153);
        path([[0,-.59],[0,-.59+f*(top(0)+.72)]],null,'#ffdc73',.052);
        c.restore();
      }
    } else {
      const low=x=>-.54+.072*sin(1.6*x);
      fillAbove(x=>low(x)-.78,lith);
      fillAbove(low,sediment);
      for(let i=0;i<9;i++){
        const bed=x=>low(x)+.155*i+.023*sin(4*x-.2*i);
        strata(bed,x=>bed(x)+.074,i%3?'#7f4938aa':'#ffd089a9');
      }
      const stress=strain(p);
      path([[0,.72],[0,-1.33]],null,'#ff923d',.052+.07*stress);
      path([[0,.72],[0,-1.33]],null,'#ffe4a2',.024);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = lab.grain;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    lab.layers.needsUpdate = true;
  }

  // 网格地表。构造运动改变山体高度、河床位置与边缘高程。
  const rockSignal=(x,z)=>.50*cos(.84*x+3.3*z)+.40*cos(4.3*x-5.6*z)
    +.26*sin(9*x+13*z)+.18*cos(19*x+7*z)*sin(17*z-2*x);
  function terrain(x,z,mode,p) {
    if(mode==='subduction'){
      if(x<trench)return slab(x,p)+.024*rockSignal(x-2.4*p,z);
      const k=step(.12,.96,p),l=step(.65,.99,p);
      const a=rockSignal(x+.85*p,z);
      const coast=step(trench,.24-.58*k,x);
      const r=ventDistance(x,z);
      const peak=l*(1.28*max(0,1-r/1.02)-.32*hill(r,.115));
      return mix(slab(trench,p),.61+.065*a,coast)+k*hill(x-1.25-.20*sin(2.5*z),1.31)
        *(.66+.52*a*step(.15,.9,r))+peak;
    }
    if(mode==='collision'){
      const u=uplift(p), a=rockSignal(x*(1+.34*p),z);
      const plateau=step(-.45,1.5,x)*(.78+.16*a);
      return .39+.07*a+fold(x,p)*.57 + u*(plateau
        + hill(x+.21+.17*sin(z*2),1.48)*(1.17+.50*a+.29*abs(sin(z*6+x*4))));
    }
    if(mode==='rift')return ridge(x,p)+.055*rockSignal(abs(x)-spread(p),z);
    const bank=step(.09,.32,abs(z-river(x)));
    return mix(.193,.456+.092*rockSignal(x,z)+hill(abs(z)-1.88,.59)*(.39+.22*rockSignal(x,z))
      -.081*hill(x,.16),bank);
  }
  const top=(mode,x,z,p)=>{
    if(mode!=='transform')return terrain(x,z,mode,p);
    const local=z-Math.sign(x)*slip(p);
    let u=local;
    for(let i=0;i<6;i++)u=local-bend(x,u,p);
    return terrain(x,u,mode,p);
  };
  window.LAB_SHAPE=Object.freeze({top,slab,slabEnd,fluidPath,trench,cone,grainX,grainY,root,marker,pin,band,ridge,slip,river,strain,bend});

  const color=hex=>new T.Color(hex).convertSRGBToLinear();
  const colors={
    sand:color(0xe8ba79),valley:color(0x64a561),hills:color(0x226347),
    rock:color(0x927864),alpine:color(0x879cb1),snow:color(0xd7e8f9),
    bed:color(0x17476d),hot:color(0xff802f),coral:color(0x5da4ab),
    young:color(0xffca59),marble:color(0x89e1cc),
    basalt:color(0x564344),shore:color(0xe7c285)
  };
  function tint(out,x,z,y,mode,p){
    if(mode==='rift'){
      const t=abs(x),f=t-spread(p)+.74;
      out.copy(colors.bed).lerp(colors.coral,.26+.13*cos(10*f));
      if(p>.4 && t<band(p)+.18){
        const offset=abs(t-band(p));
        out.lerp(colors.marble,.52+.15*cos(10*f))
          .lerp(colors.young,1-step(.08,.22,offset));
      }
      return out.lerp(colors.hot,step(.33,.51,p)*hill(x,.13));
    }
    if(mode==='transform'){
      const r=abs(z-river(x));
      return out.copy(colors.sand).lerp(colors.valley,step(.19,.4,y))
        .lerp(colors.hills,step(.46,.68,y)).lerp(colors.rock,step(.71,.96,y))
        .lerp(colors.shore,1-step(.24,.31,r));
    }
    if(mode==='subduction'&&y<.56){
      return out.copy(colors.bed).lerp(colors.coral,step(-.62,.16,y)).lerp(colors.sand,step(.34,.52,y));
    }
    out.copy(mode==='subduction'?colors.sand:colors.valley)
      .lerp(colors.valley,step(.54,.61,y)).lerp(colors.hills,step(.71,.96,y))
      .lerp(colors.rock,step(.95,1.33,y)).lerp(colors.alpine,step(1.34,1.54,y))
      .lerp(colors.snow,step(1.55,1.75,y));
    if(mode==='subduction'){
      const r=ventDistance(x,z),l=step(.67,.96,p);
      const ribs=.08*sin(15*Math.atan2(z-cone[1],x-cone[0]));
      out.lerp(colors.basalt,(1-step(.38,.98,r+ribs))*l)
        .lerp(colors.hot,(1-step(.085,.147,r))*step(.89,.966,p));
    }
    return out;
  }
  function geometry(count, idx, isMap) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3),3));
    if (isMap) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(count * 2),2));
    else g.setAttribute('color', new T.BufferAttribute(new Float32Array(count * 3),3));
    g.setIndex(idx);
    return g;
  }
  function mesh(parent, g, material) {
    const m = new T.Mesh(g,material);
    m.frustumCulled = false;
    parent.add(m);
    return m;
  }
  // 河面独立于河床。每一列的水面和两岸共用断层位移及弹性形变。
  function makeRiver(root,side){
    const rows=144,across=[-.235,-.163,-.116,-.072,-.034,.01,.047,.083,.127,.169,.235],cols=across.length;
    const faces=[];
    for(let i=0;i<rows;i++)for(let j=0;j<cols-1;j++){
      const a=i*cols+j;
      faces.push(a,a+1,a+cols,a+1,a+cols+1,a+cols);
    }
    const g=geometry((rows+1)*cols,faces,false);
    const water=mesh(root,g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
    const {position:pos,color:rgb}=g.attributes;
    const edge=color(0x76f6ee),deep=color(0x0575bd),glint=color(0xddfeff),c=new T.Color();
    return (active,p)=>{
      water.visible=active;
      if(!active)return;
      for(let i=0;i<=rows;i++){
        const x=(side<0?-X:0)+X*i/rows;
        for(let j=0;j<cols;j++){
          const k=i*cols+j,z=river(x)+across[j];
          const sparkle=.7*pow(max(0,sin(x*9+across[j]*68-p*20)*cos(x*7-z*14+p*29)),4);
          pos.setXYZ(k,x,.33+.004*sin(x*18+z*5-p*32),z+bend(x,z,p));
          c.copy(deep).lerp(edge,pow(abs(across[j])/.235,1.76)).lerp(glint,.72*sparkle);
          rgb.setXYZ(k,c.r,c.g,c.b);
        }
      }
      pos.needsUpdate=rgb.needsUpdate=true;
    };
  }

  // 烟羽从火山口小范围逸出。按进度求位置，反向拖回时同步消散。
  function makePlume(root){
    const shape=new T.IcosahedronGeometry(1,1);
    const puffs=Array.from({length:10},()=>mesh(root,shape,new T.MeshLambertMaterial({
      color:0xc1b7b4,transparent:true,depthWrite:false,opacity:0
    })));
    return (active,p,y)=>{
      const growth=step(.927,.997,p);
      for(let i=0;i<puffs.length;i++){
        const puff=puffs[i];
        puff.visible=active&&growth>0;
        if(!puff.visible)continue;
        const t=growth*((i*.37+5*p+.08)%1),s=(.062+.124*t)*growth;
        puff.position.set(cone[0]+.38*t*t+.11*sin(i*2),y+.09+.73*t,cone[1]+.093*cos(i*3));
        puff.scale.set(s*1.38,s*1.13,s);
        puff.material.opacity=(1-t*t)*.39*growth;
      }
    };
  }
  // 两个切块共用中心边，平移型沿 z 轴错动，其余模式保持接合。
  function makeHalf(lab, side) {
    const root = new T.Group();
    lab.scene.add(root);
    const nx = 76, nz = 60, cols = nx + 1, n = cols * (nz + 1);
    const offset = side < 0 ? -X : 0;
    const idx = [], points = [], rnd = prng();
    const ring = [];
    for (let i = 0; i <= nx; ++i) ring.push(i);
    for (let j = 1; j <= nz; ++j) ring.push(j * cols + nx);
    for (let i = nx - 1; i >= 0; --i) ring.push(cols * nz + i);
    for (let j = nz - 1; j >= 0; --j) ring.push(j * cols);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const id = j * cols + i;
      if (i < nx && j < nz) idx.push(id, id+cols, id+1, id+1, id+cols, id+cols+1);
      const x = offset + X * i / nx, z = Z * (2*j/nz - 1);
      points.push({x,z,tone:.94+.12*rnd()});
    }
    const surface = geometry(n,idx,false);
    const ground=mesh(root,surface,lab.land);
    ground.receiveShadow=ground.castShadow=true;
    const oceanGeo=new T.BufferGeometry();
    oceanGeo.setIndex(surface.index);
    const sheet=new T.BufferAttribute(new Float32Array(n*3),3);
    const depth=new T.BufferAttribute(new Float32Array(n),1);
    oceanGeo.setAttribute('position',sheet);oceanGeo.setAttribute('depth',depth);
    const ocean=mesh(root,oceanGeo,lab.water);ocean.renderOrder=2;
    const seam = [], outerSides = [], shadeSides = [];
    for (let i = 0; i < ring.length; i++) {
      const k=i*2, j=(k+2)%(ring.length*2);
      const ax=points[ring[i]].x,bx=points[ring[j/2]].x;
      if(ax===0&&bx===0)seam.push(k,k+1,j,k+1,j+1,j);
      else{
        outerSides.push(k,k+1,j,k+1,j+1,j);
        if(ax===bx)shadeSides.push(k,k+1,j,k+1,j+1,j);
      }
    }
    const walls = geometry(ring.length*2,outerSides.concat(seam),true);
    const section = mesh(root,walls,lab.wallMat);
    // 同一高程的侧壁压暗，与迎光的剖面区分。
    const shadow=new T.BufferGeometry();
    shadow.setAttribute('position',walls.attributes.position);
    shadow.setIndex(shadeSides.concat(seam));
    mesh(root,shadow,new T.MeshBasicMaterial({color:0x1c1927,transparent:true,opacity:.25,
      side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
    const seaEdge = geometry(ring.length*2,outerSides,true);
    const water = mesh(root,seaEdge,lab.edgeMat);
    const bottom = mesh(root,new T.PlaneGeometry(X,Z*2),lab.baseMat);
    bottom.rotation.x=PI/2;
    bottom.position.set(X*side/2, BASE, 0);
    const col = new T.Color();
    // 地表树群共用一份网格，不产生逐株绘制。
    const trees = new T.InstancedMesh(lab.tree,lab.forest,170);
    trees.frustumCulled=false;trees.castShadow=true;
    root.add(trees);
    const obj = new T.Object3D();
    const stream=makeRiver(root,side),plume=side>0?makePlume(root):null;
    const vent=side>0?mesh(root,new T.CylinderGeometry(.123,.132,.028,18),
      new T.MeshBasicMaterial({color:new T.Color(0xffbb49).convertSRGBToLinear()})):null;
    const selections = Array.from({length:170},()=>[1+Math.floor((nx-1)*rnd()),1+Math.floor((nz-1)*rnd()),.07+.16*rnd()]);

    return {
      root,section,water,
      update(p) {
        const mode = lab.mode, isSplit = mode === 'transform';
        root.position.z = isSplit ? side*slip(p) : 0;
        stream(isSplit,p);
        if(vent){
          vent.visible=mode==='subduction' && p>.89;
          if(vent.visible){
            vent.position.set(cone[0],terrain(cone[0],cone[1],mode,p)+.056,cone[1]);
            vent.scale.setScalar(step(.89,.965,p));
          }
          plume(vent.visible,p,vent.position.y);
        }
        const pos=surface.attributes.position, rgb=surface.attributes.color;
        ocean.visible=water.visible=mode==='rift'||mode==='subduction';
        // 非走滑情形不绘制中间的接缝。切换案例只改绘制范围，复用索引缓冲区。
        walls.setDrawRange(0,outerSides.length+(isSplit?seam.length:0));
        shadow.setDrawRange(0,shadeSides.length+(isSplit?seam.length:0));
        for(let i=0;i<n;i++){
          const {x:x0,z,tone}=points[i];
          // 以地块为参照，树群、山麓与标志点随岩层一起向中间迁移。
          let x=x0;
          if(mode==='collision'){
            const a=abs(x0), d=pin(p);
            x=side*(a<4.10?a*d/4.10:mix(d,X,(a-4.10)/(X-4.10)));
          }
          const y=terrain(x,z,mode,p);
          pos.setXYZ(i,x,y,isSplit?z+bend(x,z,p):z);
          tint(col,x,z,y,mode,p).multiplyScalar(tone);
          if(ocean.visible){
            sheet.setXYZ(i,x,lab.seaHeight,z);depth.setX(i,lab.seaHeight-y);
          }
          rgb.setXYZ(i,col.r,col.g,col.b);
        }
        pos.needsUpdate=rgb.needsUpdate=true;
        // 通过片元法线绘制棱面，避免在每一帧重算顶点法线。
        const wp=walls.attributes.position, uv=walls.attributes.uv;
        const ep=seaEdge.attributes.position, euv=seaEdge.attributes.uv;
        if(ocean.visible)sheet.needsUpdate=depth.needsUpdate=true;
        ring.forEach((id,i)=>{
          const x=pos.getX(id),z=points[id].z,y=pos.getY(id);
          const tx = (PAD+x+side*(Z-abs(z))*.53*(abs(x)>.01?1:isSplit ? .35 : 0))/(PAD*2);
          const k=2*i;
          wp.setXYZ(k,x,BASE,z);wp.setXYZ(k+1,x,y,z);
          uv.setXY(k,tx,0);uv.setXY(k+1,tx,(y-BASE)/(CAP-BASE));
          const h=max(0,lab.seaHeight-y);
          ep.setXYZ(k,x,y,z);ep.setXYZ(k+1,x,y+h,z);
          euv.setXY(k,tx,1-clamp(h/1.6));euv.setXY(k+1,tx,1);
        });
        wp.needsUpdate=uv.needsUpdate=ep.needsUpdate=euv.needsUpdate=true;
        trees.count=0;
        if(mode!=='rift') for(const [i,j,size] of selections){
          const id=j*cols+i, x=pos.getX(id),z=points[id].z,y=pos.getY(id);
          const floor=mode==='subduction'?.59:.29;
          const height=size*step(floor,floor+.085,y)*(1-step(.86,1.09,y));
          if(height<.006 || (isSplit && (abs(z-river(x))<.32 || abs(x)<.17))) continue;
          const k=trees.count++;
          obj.position.set(x,y+height*.4,pos.getZ(id));
          obj.scale.setScalar(height);
          obj.updateMatrix();
          trees.setMatrixAt(k,obj.matrix);
        }
        trees.instanceMatrix.needsUpdate=true;
      }
    };
  }

  function makeOcean(lab) {
    const face=canvas(32,192), c=face.getContext('2d');
    const g=c.createLinearGradient(0,0,0,192);
    g.addColorStop(0,'#d1ffff');g.addColorStop(.024,'#43d8ff');
    g.addColorStop(.22,'#1c92cc');g.addColorStop(1,'#12346c');
    c.fillStyle=g;c.fillRect(0,0,32,192);
    lab.edgeMat=new T.MeshBasicMaterial({map:texture(face),transparent:true,opacity:.49,side:T.FrontSide,depthWrite:false});
    return oceanSurface();
  }

  class PlateLab {
    constructor(host) {
      this.host=host;
      this.scene=new T.Scene();
      this.camera=new T.OrthographicCamera(-8,8,6,-6,.1,140);
      this.renderer=new T.WebGLRenderer({alpha:true,antialias:true});
      this.renderer.outputEncoding=T.sRGBEncoding;
      this.renderer.setClearColor(0,0);
      const gl=this.renderer.domElement, hud=this.overlay=canvas(2,2);
      for(const el of [gl,hud]) {
        el.style.cssText='position:absolute;inset:0;display:block;width:100%;height:100%;';
        host.appendChild(el);
      }
      gl.style.cursor='grab';
      gl.setAttribute('aria-label','三维板块剖面，拖动旋转，滚轮或双指缩放');
      hud.style.pointerEvents='none';
      hud.setAttribute('aria-hidden','true');
      const orbit=this.controls=new T.OrbitControls(this.camera,gl);
      orbit.enableDamping=true;orbit.dampingFactor=.12;
      orbit.minZoom=.65;orbit.maxZoom=2.35;orbit.enablePan=false;
      orbit.minPolarAngle=.14;orbit.maxPolarAngle=PI*.495;
      orbit.addEventListener('start',()=>{gl.style.cursor='grabbing';});
      orbit.addEventListener('end',()=>{gl.style.cursor='grab';});
      this.scene.add(new T.HemisphereLight(0xd7ecff,0xe19b7a,.56));
      const key=new T.DirectionalLight(0xffedcc,1.16);
      key.position.set(-6,8,3);
      // 地形斜照与树影为地表提供比例参照，静止或单纯转动视角不重绘阴影。
      this.renderer.shadowMap.enabled=true;
      this.renderer.shadowMap.type=T.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate=false;
      key.castShadow=true;
      key.shadow.mapSize.set(1024,1024);
      Object.assign(key.shadow.camera,{left:-6.8,right:6.8,top:7,bottom:-7,near:.1,far:22});
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.normalBias=.019;key.shadow.bias=-.00042;
      this.scene.add(key);
      const rim=new T.DirectionalLight(0xa6dfff,.28);
      rim.position.set(5,3,-6);this.scene.add(rim);
      this.rockCanvas=canvas(1568,752);
      this.grain=this.rockCanvas.getContext('2d').createPattern(grainMap(),'repeat');
      this.layers=texture(this.rockCanvas);
      this.wallMat=new T.MeshBasicMaterial({map:this.layers,side:T.DoubleSide});
      this.baseMat=new T.MeshBasicMaterial({color:0x782f2a,side:T.DoubleSide});
      this.land=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,shininess:5,specular:0x080808});
      this.tree=pine();
      this.forest=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
      this.water=makeOcean(this);
      this.blocks=[makeHalf(this,-1),makeHalf(this,1)];
      this.labels=true;
      this.progress=0;
      this.setMode('subduction');
      this.resize();
    }
    setMode(key) {
      if(!Object.prototype.hasOwnProperty.call(viewSettings,key))return;
      this.mode=key;
      this.seaHeight=key==='rift'?1.11:.49;
      this.water.uniforms.ridge.value=key==='rift'?1:0;
      this.dirty=true;
      this.resetView();
    }
    setLabels(visible) {this.labels=!!visible;}
    zoomBy(factor) {
      const cam=this.camera, ctr=this.controls;
      if(!Number.isFinite(factor)||factor<=0)return;
      cam.zoom=clamp(cam.zoom*factor,ctr.minZoom,ctr.maxZoom);
      cam.updateProjectionMatrix();
    }
    resetView() {
      const [x,y,z,focus]=viewSettings[this.mode];
      this.controls.enableDamping=false;
      this.controls.reset();
      this.controls.enableDamping=true;
      this.controls.target.set(0,focus,0);
      this.camera.position.set(x,y+focus,z);
      this.camera.zoom=1;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.controls.saveState();
      this.resize();
    }
    resize() {
      const w=this.host.clientWidth,h=this.host.clientHeight;
      if(!w||!h)return;
      if(this.W!==w||this.H!==h){
        this.W=w;this.H=h;
        this.dpr=min(2,window.devicePixelRatio||1);
        this.renderer.setPixelRatio(this.dpr);
        this.renderer.setSize(w,h,false);
        this.overlay.width=Math.round(w*this.dpr);this.overlay.height=Math.round(h*this.dpr);
      }
      this.scale=0;
      this.lastFrame=null;
    }
    update(progress,dt) {
      if(!this.W||!this.H)this.resize();
      if(!this.W||!this.H)return;
      const next=clamp(Number.isFinite(progress)?progress:this.progress);
      const changed=this.dirty||abs(next-this.progress)>1e-5;
      if(changed) {
        this.progress=next;
        for(const b of this.blocks)b.update(next);
        drawLayers(this);
        this.water.uniforms.phase.value=next;
        this.renderer.shadowMap.needsUpdate=true;
        this.dirty=false;
      }
      this.controls.update();
      // 定格、暂停或对照中的静止画面无需重复上传纹理和重绘。
      const {position,zoom}=this.camera, {track,shocks,twin,initial}=this.options;
      const key=[position.x,position.y,position.z,this.controls.target.y,zoom,
        this.labels,track,shocks,twin,initial,this.options.measure,this.options.dragging,this.options.detail].join('/');
      if(!changed&&this.lastFrame===key)return;
      this.lastFrame=key;
      window.fitSection(this);
      this.renderer.render(this.scene,this.camera);
      this.drawOverlay();
    }
    project(x,y,z) {
      const v=V(x,y,z).project(this.camera);
      return {x:(1+v.x)*this.W*.5,y:(1-v.y)*this.H*.5};
    }
    drawOverlay() { window.drawSection(this); }
    dispose() {
      this.controls.dispose();
      const cache=new Set();
      this.scene.traverse(o=>{
        if(o.isInstancedMesh)o.dispose();
        for(const item of [o.geometry,o.material?.map,o.material]){
          if(item&&!cache.has(item)){cache.add(item);item.dispose();}
        }
      });
      this.renderer.dispose();
      this.overlay.remove();this.renderer.domElement.remove();
    }
  }
  window.PlateLab=PlateLab;
})();
