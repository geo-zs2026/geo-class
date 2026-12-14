/* 球面和展开图共享经纬度、边界及震中定位。几何数据均可离线读取。 */
(() => {
  'use strict';
  const D=TECTONICS,G=PLATE_GEOMETRY,T=THREE,PI=Math.PI,R=PI/180;
  const {sin,cos,sqrt,asin,atan2,abs,min,max,hypot}=Math;
  const wrap=x=>((x+180)%360+360)%360-180, limit=(x,a,b)=>max(a,min(x,b));
  const group=code=>D.plates.findIndex(p=>p[4].split(' ').includes(code));
  const family=Object.fromEntries(G.regions.map(([code])=>[code,group(code)]));
  const unit=(x,y)=>[sin(x*R)*cos(y*R),sin(y*R),cos(x*R)*cos(y*R)];
  const locations=QUAKES.events.map(q=>unit(...q));
  const bands={};
  // 对示意线逐段插值，再以球面弦长判断是否位于约 600 千米的观察范围。
  function nearBelt(key){
    if(bands[key])return bands[key];
    const points=[];
    for(const path of D.paths[key]){
      for(let j=2;j<path.length;j+=2){
        const x=path[j-2],y=path[j-1],dx=wrap(path[j]-x),dy=path[j+1]-y;
        const n=Math.ceil(hypot(dx,dy)*2);
        for(let i=0;i<=n;i++)points.push(unit(x+dx*i/n,y+dy*i/n));
      }
    }
    const cutoff=cos(600/6371);
    return bands[key]=locations.map(([x,y,z])=>{
      for(let j=0;j<points.length;j++){
        const a=points[j];if(a[0]*x+a[1]*y+a[2]*z>=cutoff)return true;
      }
      return false;
    });
  }
  const canvas=()=>document.createElement('canvas');
  const W=4096,H=W/2;
  function flatPath(p,close=false){
    const path=new Path2D();
    for(let j=0;j<p.length;j+=2){
      const x=(p[j]+180)*W/360,y=(90-p[j+1])*H/180;
      if(!j)path.moveTo(x,y);
      else if(abs(p[j]-p[j-2])>180&&!close){
        const dir=p[j]>0?-W:W;
        path.lineTo(x+dir,y);path.moveTo((p[j-2]+180)*W/360-dir,(90-p[j-1])*H/180);path.lineTo(x,y);
      }else path.lineTo(x,y);
    }
    if(close)path.closePath();return path;
  }
  const patches=G.regions.map(([code,rings])=>{
    const path=new Path2D();for(const ring of rings)path.addPath(flatPath(ring,true));
    return {code,k:family[code],path};
  });
  const edges=G.edges.map(([type,a,b,p])=>({type,f:family[a],t:family[b],path:flatPath(p)}));
  const paths=Object.fromEntries(Object.entries(D.paths).map(([k,lines])=>{
    const path=new Path2D();for(const p of lines)path.addPath(flatPath(p));return [k,path];
  }));
  const vertexShader='void main(){gl_Position=vec4(position.xy,0.,1.);}';
  const fragmentShader=`
    uniform sampler2D tex; uniform vec2 size, center; uniform float radius;
    uniform float lon,lat; uniform bool planar;
    void main(){
      vec2 xy=(gl_FragCoord.xy/size-vec2(center.x,1.-center.y))*size/radius;
      if(planar){
        if(abs(xy.y)>0.5||abs(xy.x)>1.)discard;
        gl_FragColor=vec4(texture2D(tex,vec2(.5+lon/6.2831853+xy.x*.5,.5+xy.y)).rgb,1.);
        return;
      }
      float r=length(xy);
      if(r>1.){
        float a=.57*exp(-65.*(r-1.))+.11*exp(-13.*(r-1.));
        gl_FragColor=vec4(.23,.67,1.,a);return;
      }
      float z=sqrt(max(0.,1.-r*r));
      float y=xy.y*cos(lat)+z*sin(lat),v=z*cos(lat)-xy.y*sin(lat);
      vec2 uv=vec2(.5+(atan(xy.x,v)+lon)/6.2831853,.5+asin(clamp(y,-1.,1.))/3.14159265);
      vec3 base=texture2D(tex,uv).rgb;
      float light=dot(vec3(xy,z),normalize(vec3(-.48,.6,1.)));
      base*=.70+.39*max(0.,light);
      base+=vec3(.04,.34,.60)*pow(1.-z,3.)+vec3(.31,.69,.93)*pow(1.-z,14.);
      gl_FragColor=vec4(base,1.);
    }`;
  class Atlas{
    constructor(s,handlers){
      this.s=s;this.handlers=handlers;this.lon=145;this.lat=14;this.zoom=1;this.offset=0;
      this.host=document.querySelector('#stage');this.top=document.querySelector('#overlay');
      this.ctx=this.top.getContext('2d');this.tip=document.querySelector('#tooltip');
      this.base=canvas();this.base.width=W;this.base.height=H;
      this.b=this.base.getContext('2d',{alpha:false});
      this.picture=new Image();this.picture.onload=()=>this.rebuild();this.picture.src=EARTH_TEXTURES.day;
      this.dirty=true;this.filtered=[];this.pins=[];this.labels=[];this.pick=null;
      this.pressed=new Map();this.time=0;
      this.dpr=min(2,devicePixelRatio||1);
      const surface=document.querySelector('#surface');
      if(surface.getContext('webgl2')||surface.getContext('webgl')){
        const context=surface.getContext('webgl2')||surface.getContext('webgl');
        this.renderer=new T.WebGLRenderer({canvas:surface,context,alpha:true});
        this.renderer.setPixelRatio(this.dpr);
        const texture=new T.CanvasTexture(this.base);texture.wrapS=T.RepeatWrapping;
        texture.anisotropy=min(4,this.renderer.capabilities.getMaxAnisotropy());
        this.scene=new T.Scene();this.camera=new T.Camera();
        this.u={tex:{value:texture},size:{value:new T.Vector2()},radius:{value:0},lon:{value:0},lat:{value:0},center:{value:new T.Vector2()},planar:{value:false}};
        const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:this.u,transparent:true,depthTest:false,depthWrite:false});
        const mesh=new T.Mesh(new T.PlaneGeometry(2,2),mat);mesh.frustumCulled=false;this.scene.add(mesh);
      }else s.proj='map';
      this.input();this.resize();
    }
    resize(){
      const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;
      this.w=w;this.h=h;this.top.width=w*this.dpr;this.top.height=h*this.dpr;
      this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);this.renderer?.setSize(w,h,false);
      this.dirty=true;this.tip.hidden=true;
    }
    filter(){
      const s=this.s,near=s.view==='belts'&&s.belt!=='all'?nearBelt(s.belt):null;
      this.filtered=[];this.years=[0,0,0,0,0];this.pick=null;this.tip.hidden=true;
      QUAKES.events.forEach((q,i)=>{
        if(q[3]<(s.view==='belts'?s.mag:5)||near&&!near[i])return;
        const year=Math.floor(q[4]/10000);this.years[year-2020]++;
        if(s.view==='belts'&&s.year&&s.year!==year)return;
        this.filtered.push(i);
      });
      this.filtered.sort((a,b)=>QUAKES.events[a][3]-QUAKES.events[b][3]);this.dirty=true;
    }
    rebuild(){
      const s=this.s,quakes=s.view==='belts',b=this.b;
      this.dirty=true;b.save();b.fillStyle='#0f3154';b.fillRect(0,0,W,H);
      if(this.picture.naturalWidth)b.drawImage(this.picture,0,0,W,H);
      b.fillStyle=quakes?'rgba(4,18,38,.61)':'rgba(3,22,42,.34)';b.fillRect(0,0,W,H);
      if(s.color&&!quakes)for(const {k,path} of patches){
        b.fillStyle=D.plates[k]?.[1]||'#889ab4';b.globalAlpha=s.plate===-1?.31:s.plate===k?.55:.12;b.fill(path,'evenodd');
      }
      b.globalAlpha=1;
      if(!quakes&&s.plate>=0)for(const {k,path} of patches)if(k!==s.plate){
        b.fillStyle='rgba(0,10,25,.28)';b.fill(path,'evenodd');
      }
      if(s.grid){
        b.beginPath();for(let i=0;i<=24;i++){
          b.moveTo(i*W/24,0);b.lineTo(i*W/24,H);
          if(i<=12){b.moveTo(0,i*H/12);b.lineTo(W,i*H/12)}
        }
        b.lineWidth=1.5;b.strokeStyle='#d1f6ff41';b.stroke();
      }
      b.lineJoin='round';b.lineCap='round';
      if(s.edges){
        const lines=Array.from({length:6},()=>new Path2D());
        for(const {f,t,path,type} of edges){
          if(f===t&&f>=0&&!s.micro&&!quakes)continue;
          const muted=s.plate>=0&&s.plate!==f&&s.plate!==t&&!quakes;
          lines[type+(muted?3:0)].addPath(path);
        }
        for(const [i,line] of lines.entries()){
          b.strokeStyle='#00142f';b.lineWidth=quakes?4:9.6;b.globalAlpha=i>=3?.3:.76;b.stroke(line);
          b.strokeStyle=quakes?'#9bb0ce':D.types[i%3][1];b.lineWidth=quakes?2.8:6.4;b.globalAlpha=quakes?.7:i>=3?.42:1;b.stroke(line);
        }
      }
      if(quakes&&s.traces)for(const [k,line] of Object.entries(paths)){
        if(s.belt!=='all'&&k!==s.belt)continue;
        b.strokeStyle=D.belts[k][1];
        for(const [w,a] of [[60,.10],[33,.17],[15,.30],[6,.97]]){
          b.lineWidth=w;b.globalAlpha=a;b.stroke(line);
        }
      }
      b.restore();if(this.u)this.u.tex.value.needsUpdate=true;
    }
    aim(x,y,z=1,instant=false){
      const map=this.s.proj==='map';
      this.fly={x:this.lon,y:this.lat,z:this.zoom,v:this.offset,dx:wrap(x-this.lon),dy:y-this.lat,dz:z-this.zoom,offset:map?y:0,t:0};
      this.pick=null;this.tip.hidden=true;
      if(instant){this.lon=x;this.lat=y;this.zoom=z;this.offset=map?y:0;this.fly=null}
      this.dirty=true;
    }
    home(instant=false){
      const s=this.s,map=s.proj==='map',belt=D.belts[s.belt],plate=D.plates[s.plate];
      if(map)return this.aim(171,0,1,instant);
      if(s.view==='belts')return this.aim(belt?.[2]??-174,belt?.[3]??6,1,instant);
      if(plate)return this.aim(plate[2],plate[3],1,instant);
      this.aim(145,14,1,instant);
    }
    scale(f){
      this.fly=null;this.zoom=limit(this.zoom*f,this.s.proj==='map'?1:.74,4.5);
      this.tip.hidden=true;this.pick=null;this.dirty=true;
    }
    frame(){
      this.flat=this.s.proj==='map';
      this.cx=this.w*.5;this.cy=this.h*.5;
      this.r=(this.flat?min(this.w*.49,this.h*.96):min(this.w*.46,this.h*.471))*this.zoom;
      if(this.flat){
        const lim=max(0,90-this.h*.5/this.r*180);
        this.offset=limit(this.offset,-lim,lim);this.cy+=this.offset*this.r/180;
      }
      this.sl=sin(this.lat*R);this.cl=cos(this.lat*R);this.sx=sin(this.lon*R);this.cxlon=cos(this.lon*R);
    }
    point(x,y,u){
      if(this.flat)return [this.cx+this.r*wrap(x-this.lon)/180,this.cy-this.r*y/180,1];
      const [a,b,c]=u||unit(x,y),dx=a*this.cxlon-c*this.sx,face=c*this.cxlon+a*this.sx;
      return [this.cx+dx*this.r,this.cy-this.r*(b*this.cl-face*this.sl),b*this.sl+face*this.cl];
    }
    inverse(px,py){
      const x=(px-this.cx)/this.r,y=(this.cy-py)/this.r;
      if(this.flat)return abs(x)>1||abs(y)>.5?null:[wrap(this.lon+x*180),y*180];
      if(x*x+y*y>1)return null;
      const z=sqrt(1-x*x-y*y);
      return [wrap(this.lon+atan2(x,z*this.cl-y*this.sl)/R),asin(limit(y*this.cl+z*this.sl,-1,1))/R];
    }
    drawBase(){
      if(!this.renderer){
        const x=this.cx-this.r-this.r*this.lon/180,y=this.cy-this.r/2;
        const b=this.ctx;b.save();b.beginPath();b.rect(this.cx-this.r,y,2*this.r,this.r);b.clip();
        for(let i=-1;i<=1;i++)b.drawImage(this.base,x+2*i*this.r,y,2*this.r,this.r);
        b.restore();return;
      }
      const u=this.u;
      u.lon.value=this.lon*R;u.lat.value=this.lat*R;u.planar.value=this.flat;
      u.size.value.set(this.top.width,this.top.height);u.radius.value=this.r*this.dpr;
      u.center.value.set(this.cx/this.w,this.cy/this.h);
      this.renderer.render(this.scene,this.camera);
    }
    drawQuakes(){
      if(!this.s.dots)return;
      const b=this.ctx,mult=limit(this.r/365,.8,1.85);this.pins=[];
      for(const i of this.filtered){
        const [lon,lat,,m]=QUAKES.events[i],[x,y,z]=this.point(lon,lat,locations[i]);
        if(z<=.025||x<0||x>this.w||y<0||y>this.h)continue;
        const r=mult*(m<6?.73:m<7?1.24:2.2);
        this.pins.push([x,y,i]);b.beginPath();b.arc(x,y,r,0,2*PI);
        b.fillStyle=m>=7?'#fff8b7':m>=6?'#fffcdbdc':'#fcfdff92';b.fill();
        if(m>=7){b.strokeStyle='#fff2a5';b.lineWidth=1;b.beginPath();b.arc(x,y,r+1.55,0,2*PI);b.stroke()}
      }
      if(this.pick!=null){
        const [x,y,z]=this.point(...QUAKES.events[this.pick].slice(0,2));
        if(z>0){b.strokeStyle='#fff19c';b.lineWidth=2;b.beginPath();b.arc(x,y,9,0,2*PI);b.stroke()}
      }
    }
    // 以边界中点和方位角求局部投影基向量，画速度相反的两侧箭头。
    arrows(){
      if(!this.s.motion||this.s.view!=='plates')return;
      const b=this.ctx,list=[],sel=this.s.plate,d=this.time%1;
      for(const [lon,lat,type,az,dir,a,c,rate] of G.arrows){
        if(sel>=0&&family[a]!==sel&&family[c]!==sel)continue;
        if(!this.s.micro&&family[a]===family[c]&&family[a]!==-1)continue;
        const [x,y,z]=this.point(lon,lat);if(this.flat&&Math.abs(x-this.cx)>this.r-20)continue;if(z<.30||x<19||y<19||x>this.w-19||y>this.h-19)continue;
        const k=limit(this.r/335,.75,1.22);
        if(list.some(([i,j])=>hypot(x-i,y-j)<54*k))continue;
        const angle=deg=>{
          const [dx,dy]=this.point(lon+sin(deg*R)*.1/cos(lat*R),lat+cos(deg*R)*.1);
          return atan2(dy-y,dx-x);
        };
        const nr=angle(az-90),motion=angle(dir);
        list.push([x,y]);this.vectors.push([x,y,rate,type]);
        for(const side of [-1,1]){
          b.save();b.translate(x+cos(nr)*side*15*k,y+sin(nr)*side*15*k);b.rotate(motion+(side===1?0:PI));
          b.scale(k,k);b.translate(-2.6*cos(2*PI*d),0);
          b.beginPath();b.moveTo(-9,0);b.lineTo(8,0);b.lineTo(2,-4);b.moveTo(8,0);b.lineTo(2,4);
          b.lineCap='round';b.lineJoin='round';b.lineWidth=4.6;b.strokeStyle='#021324d9';b.stroke();
          b.lineWidth=2.3;b.strokeStyle='#fff6ca';b.globalAlpha=.8+.2*sin(2*PI*d);b.stroke();b.restore();
        }
      }
    }
    label(text,lon,lat,color,action,large=false,dy=0){
      const [x,y,z]=this.point(lon,lat);
      if(z<.13||x<0||y<0||x>this.w||y>this.h)return;
      const b=this.ctx,fs=(this.w<540?11:this.w<840?12:13)+(large?1:0);
      b.font=(large?'650 ':'500 ')+fs+'px "Microsoft YaHei",sans-serif';b.textBaseline='middle';b.textAlign='center';
      const w=b.measureText(text).width+16,h=fs+12;
      const tries=[[0,dy],[0,dy-30],[0,dy+30],[-w*.6,0],[w*.6,0],[0,dy-55],[0,dy+55]];
      if(this.flat&&large)tries.push([0,this.r*.5+22+y*-1+this.cy],[0,this.cy-this.r*.5-22-y]);
      for(const [dx,off] of tries){
        const l=limit(x-w/2+dx,3,this.w-w-3),t=y+off-h/2;
        if(t<2||t+h>this.h-2||this.labels.some(p=>l<p.l+p.w+4&&l+w+4>p.l&&t<p.t+p.h+4&&t+h+4>p.t))continue;
        if(!large&&this.vectors.some(([i,j])=>i>l-10&&i<l+w+10&&j>t-6&&j<t+h+6))continue;
        const lead=hypot(x-l-w/2,y-t-h/2)>h*.65;
        if(lead){
          b.beginPath();b.moveTo(x,y);b.lineTo(l+w/2,t+h/2);b.strokeStyle=color;b.lineWidth=1.1;b.stroke();
          b.beginPath();b.arc(x,y,3,0,2*PI);b.fillStyle=color;b.fill();
        }
        b.beginPath();b.roundRect(l,t,w,h,6);b.fillStyle=large?'#051327ed':'#041225c7';b.fill();
        b.strokeStyle=color+(large?'aa':'42');b.lineWidth=1;b.stroke();b.fillStyle=color;
        b.fillText(text,l+w/2,t+h/2+.5);
        this.labels.push({l,t,w,h,action,text});return;
      }
    }
    names(){
      if(!this.s.labels)return;
      const s=this.s;
      if(s.view==='plates'){
        const order=[0,1,2,3,4,5].sort((a,b)=>(s.plate===b)-(s.plate===a));
        for(const i of order){
          let [name,col,x,y]=D.plates[i];
          if(s.micro&&(i===2||i===4))continue;
          if(i===2){x=125;y=-23}
          if(i===4&&this.lat<0)y=-12,x=-54;
          this.label(name,x,y,s.plate===i?col:'#f5ffff','plate:'+i,true);
        }
        if(!s.micro&&this.flat)this.label('美洲板块',-51,-17,'#f5ffff','plate:4',true);
        if(s.micro)for(const [n,x,y] of D.labels)this.label(n,x,y,'#e3f4ff','minor');
        else if(this.flat||this.lon<0)this.label('纳斯卡板块',-94,-14,'#dce6fc','minor');
        if(this.r>200&&this.s.plate<0){
          for(const [k,d] of Object.entries(D.modes))this.label(d[1],d[3],d[4],'#ffdf96','lab:'+k,false,-33);
        }
      }else{
        const all=s.belt==='all',rows=[
          ['pacific',-163,53],['alpine',63,30],['ridge',-28,4]
        ];
        if(!this.flat)rows.push(['pacific',144,30],['pacific',-78,-12],['ridge',70,-29],['ridge',-112,-19],['alpine',93,27],['ridge',-2,78]);
        const done=new Set();
        for(const [key,x,y] of rows){
          if(!s.traces||!all&&s.belt!==key||done.has(key))continue;
          const n=this.labels.length;
          this.label(D.belts[key][0],x,y,D.belts[key][1],'belt:'+key,true,this.flat&&this.w<570?(key==='ridge'?this.r*.5+23:-this.r*.5-23+y*this.r/180-(key==='alpine'?35:0)):key==='pacific'?57:-31);
          if(this.labels.length>n)done.add(key);
        }
        if(this.w<570&&all)return;
        const places={
          pacific:[['日本列岛',141,38],['安第斯山脉',-72,-23],['阿留申群岛',-171,52],['新西兰',173,-42],['菲律宾群岛',122,14],['加利福尼亚',-121,36]],
          alpine:[['喜马拉雅山脉',85,28],['地中海',18,36],['苏门答腊岛',101,-1],['土耳其',34,39],['伊朗',53,32]],
          ridge:[['大西洋中脊',-31,42],['印度洋中脊',70,-26],['东太平洋海隆',-113,-20],['北冰洋海岭',54,85]]
        };
        for(const [k,items] of Object.entries(places)){
          if(!all&&k!==s.belt)continue;
          for(const [n,x,y] of items.slice(0,all?2:items.length))this.label(n,x,y,'#dbeefa','belt:'+k,false,23);
        }
      }
    }
    hit(x,y){
      return this.labels.find(p=>x>=p.l&&y>=p.t&&x<=p.l+p.w&&y<=p.t+p.h);
    }
    closest(x,y,items,r){
      let item;for(const a of items){const d=hypot(x-a[0],y-a[1]);if(d<r){r=d;item=a}}return item;
    }
    bubble(x,y,html){
      this.tip.innerHTML=html;this.tip.hidden=false;
      this.tip.style.left=limit(x-this.tip.offsetWidth/2,2,this.w-this.tip.offsetWidth-2)+'px';
      this.tip.style.top=(y<this.tip.offsetHeight+28?y+17:y-this.tip.offsetHeight-16)+'px';
    }
    tap(x,y){
      const geo=this.inverse(x,y),label=this.hit(x,y);
      this.tip.hidden=true;this.pick=null;this.dirty=true;
      if(label&&label.action!=='minor'){this.handlers.select(label.action);return}
      if(this.s.dots){
        const pin=this.closest(x,y,this.pins,13);
        if(pin){
          this.pick=pin[2];const [lon,lat,h,m,date]=QUAKES.events[pin[2]],d=String(date);
          const coord=(v,a,b)=>abs(v).toFixed(2)+'°'+(v>=0?a:b);
          this.bubble(pin[0],pin[1],'<b>M '+m.toFixed(1)+'　深度 '+h+' km</b><br>'+d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+' · UTC<br>'+coord(lat,'N','S')+'　'+coord(lon,'E','W'));return;
        }
      }
      if(!geo)return;
      if(this.s.view==='plates'){
        const vec=this.closest(x,y,this.vectors,14);
        if(vec){this.bubble(x,y,'<b>'+D.types[vec[3]][0]+'边界附近</b><br>相对速率约 '+vec[2]+' 毫米/年<br>PB2002 模型估计');return}
        const [lon,lat]=geo;
        const p=patches.find(({path})=>this.b.isPointInPath(path,(lon+180)*W/360,(90-lat)*H/180,'evenodd'));
        if(p?.k>=0&&!label)this.handlers.select('plate:'+p.k);
        else if(p||label)this.bubble(x,y,'<b>'+(label?.text||D.small[p.code]||p.code)+'</b><br>PB2002 细分板块');
      }
    }
    input(){
      const el=this.top,pt=e=>{const r=el.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
      const span=()=>{const [a,b]=this.pressed.values();return hypot(a[0]-b[0],a[1]-b[1])};
      el.onpointerdown=e=>{
        el.setPointerCapture(e.pointerId);this.pressed.set(e.pointerId,pt(e));this.fly=null;
        this.moved=this.pressed.size>1;this.start=pt(e);this.tip.hidden=true;this.pick=null;this.dirty=true;
      };
      el.onpointermove=e=>{
        const old=this.pressed.get(e.pointerId),[x,y]=pt(e);
        if(!old){el.style.cursor=this.hit(x,y)||this.s.dots&&this.closest(x,y,this.pins,8)?'pointer':'grab';return}
        const gap=this.pressed.size===2?span():0;this.pressed.set(e.pointerId,[x,y]);
        if(gap>0){this.scale(span()/gap);return}
        if(hypot(x-this.start[0],y-this.start[1])>4)this.moved=true;
        if(!this.moved)return;
        el.style.cursor='grabbing';const ratio=(this.flat?180:65)/this.r;
        this.lon=wrap(this.lon-(x-old[0])*ratio);
        if(this.flat)this.offset+=(y-old[1])*ratio;
        else this.lat=limit(this.lat+(y-old[1])*ratio,-89,89);
        this.dirty=true;
      };
      el.onpointerup=e=>{this.pressed.delete(e.pointerId);if(!this.moved)this.tap(...pt(e));el.style.cursor='grab'};
      el.onpointercancel=el.onlostpointercapture=e=>this.pressed.delete(e.pointerId);
      el.addEventListener('wheel',e=>{e.preventDefault();this.scale(Math.exp(-limit(e.deltaY,-150,150)*.0014))},{passive:false});
      el.onkeydown=e=>{
        if(!e.key.startsWith('Arrow'))return;
        e.preventDefault();this.fly=null;
        this.lon=wrap(this.lon+(e.key==='ArrowRight'?12:e.key==='ArrowLeft'?-12:0));
        this.lat=limit(this.lat+(e.key==='ArrowUp'?10:e.key==='ArrowDown'?-10:0),-89,89);this.dirty=true;
      };
    }
    update(dt){
      if(this.s.view==='lab'||!this.w)return;
      if(this.fly){
        const f=this.fly;f.t=min(1,f.t+dt/1.03);
        const a=f.t*f.t*(3-2*f.t);
        this.lon=wrap(f.x+f.dx*a);this.lat=f.y+f.dy*a;this.zoom=f.z+f.dz*a;
        this.offset=f.v+(f.offset-f.v)*a;this.dirty=true;if(f.t===1)this.fly=null;
      }
      if(this.s.playing&&this.s.view==='plates'&&this.s.motion){
        this.time+=dt*.74;
        if(!this.dirty&&this.time-(this.painted||0)<.023)return;
        this.painted=this.time;
      }
      else if(!this.dirty)return;
      this.frame();this.ctx.clearRect(0,0,this.w,this.h);
      if(this.dirty||!this.renderer)this.drawBase();
      this.labels=[];this.vectors=[];
      if(this.s.view==='plates'&&this.s.dots){
        // 只在底图移动或筛选变化时重画上千个震中，箭头可以独立播放。
        if(this.dirty||!this.dotCanvas){
          const ctx=this.ctx;this.dotCanvas??=canvas();
          this.dotCanvas.width=this.top.width;this.dotCanvas.height=this.top.height;
          this.ctx=this.dotCanvas.getContext('2d');this.ctx.scale(this.dpr,this.dpr);
          this.drawQuakes();this.ctx=ctx;
        }
        this.ctx.drawImage(this.dotCanvas,0,0,this.w,this.h);
      }else this.drawQuakes();
      this.arrows();this.names();this.dirty=false;
    }
  }
  window.PlateAtlas=Atlas;
})();