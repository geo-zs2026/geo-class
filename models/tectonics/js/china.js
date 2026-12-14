/* 以北纬 34° 为标准纬线的等距圆柱投影。区域地形底图与全球视图共用。 */
class ChinaMap{
  constructor(canvas,picture,state,select){
    this.el=canvas;this.b=canvas.getContext('2d');this.image=picture;this.s=state;this.select=select;
    this.contacts=new Map();this.boxes=[];this.home();this.bind();picture.addEventListener('load',()=>this.draw());
  }
  point(x,y){return [this.w/2+(x-this.x)*this.k*.829,this.h/2-(y-this.y)*this.k]}
  home(){
    this.x=105;this.y=33.6;this.z=1;this.draw();
  }
  zoomBy(by){cancelAnimationFrame(this.motion);this.z=Math.max(1,Math.min(4,this.z*by));this.draw()}
  focus(key){
    cancelAnimationFrame(this.motion);
    const locations={northwest:[91,41,1.65],southwest:[91,31,1.75],north:[116,37.5,2.25],spine:[103,31.5,1.67],shore:[116,24,2.4],taiwan:[121,23.6,2.6]};
    const [x,y,z]=locations[key]||[105,33.6,1], p=[this.x,this.y,this.z],start=performance.now();
    const move=now=>{
      const t=Math.min(1,Math.max(0,(now-start)/560)),v=t*t*(3-2*t);
      this.x=p[0]+(x-p[0])*v;this.y=p[1]+(y-p[1])*v;this.z=p[2]+(z-p[2])*v;
      this.draw();if(t<1&&!this.el.hidden)this.motion=requestAnimationFrame(move);
    };
    move(matchMedia('(prefers-reduced-motion: reduce)').matches?start+560:start);
  }
  draw(){
    const c=this.el,w=c.clientWidth,h=c.clientHeight;if(c.hidden||!w||!h)return;
    this.w=w;this.h=h;
    const s=this.s,k=this.k=Math.min(w/(.829*72),h/46)*this.z,ratio=Math.min(2,devicePixelRatio||1);
    if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio)}
    this.x=Math.min(139-34/this.z,Math.max(71+34/this.z,this.x));
    this.y=Math.min(55-21/this.z,Math.max(12.2+21/this.z,this.y));
    const b=this.b,D=TECTONICS;this.boxes=[];
    b.setTransform(ratio,0,0,ratio,0,0);b.clearRect(0,0,w,h);b.save();
    const width=Math.min(w,k*.829*73),height=Math.min(h,k*50),left=(w-width)*.5,top=(h-height)*.5;
    b.beginPath();b.roundRect(left,top,width,height,12);b.clip();
    const [x0,y0]=this.point(-180,90);
    if(this.image.naturalWidth)b.drawImage(this.image,x0,y0,k*.829*360,k*180);
    b.fillStyle='rgba(1,16,36,.43)';b.fillRect(0,0,w,h);
    const grad=b.createLinearGradient(0,top,0,top+height);
    grad.addColorStop(0,'#061426be');grad.addColorStop(.25,'#0d29410c');grad.addColorStop(.72,'#0d294100');grad.addColorStop(1,'#051329b3');
    b.fillStyle=grad;b.fillRect(0,0,w,h);
    if(s.grid){
      b.strokeStyle='#e6f4ff36';b.lineWidth=.7;b.beginPath();
      for(let i=50;i<160;i+=5){const [x]=this.point(i,0);b.moveTo(x,0);b.lineTo(x,h)}
      for(let i=0;i<70;i+=5){const [,y]=this.point(0,i);b.moveTo(0,y);b.lineTo(w,y)}
      b.stroke();
    }
    if(s.cnDots){
      b.fillStyle='#fcfcfca8';
      for(const [x,y,,m] of QUAKES.events){
        if(x<65||x>146||y<3||y>62)continue;
        const [u,v]=this.point(x,y);b.beginPath();b.arc(u,v,m>=7?3:m>=6?2:1,0,Math.PI*2);b.fill();
      }
    }
    const region=s.region,all=region==='all',isSW=region==='southwest',spine=region==='spine';
    const active=key=>all||region===key||isSW&&key==='spine';
    const routes=D.routes.filter(t=>active(t[0]));
    function line(seq,color,fault=false){
      b.beginPath();for(let i=0;i<seq.length;i+=2){const xy=this.point(seq[i],seq[i+1]);if(i===0)b.moveTo(...xy);else b.lineTo(...xy)}
      b.lineCap='round';b.lineJoin='round';b.strokeStyle=color;
      if(!fault)for(const [size,a] of [[19,.12],[10,.26],[3.6,1]]){b.lineWidth=size*(w<580?.67:1);b.globalAlpha=a;b.stroke()}
      else {b.setLineDash([6,4]);b.lineWidth=2;b.stroke();b.setLineDash([])}
    }
    if(s.traces){
      for(const [key,,,,,,path] of routes)line.call(this,path,D.china[key][1]);
      if(spine||isSW)for(const [,,,,,path] of D.faults)line.call(this,path,'#fff9d9',true);
    }
    b.restore();
    const pins=[];
    if(s.cnPins)D.examples.forEach(([name,x,y,,,group],i)=>{
      if(!active(group))return;
      const [u,v]=this.point(x,y);if(u<0||v<0||u>w||v>h)return;
      const chosen=s.example===i;
      b.beginPath();b.arc(u,v,chosen?10:6.5,0,Math.PI*2);b.fillStyle=chosen?'#ff8649':'#511b19';b.fill();
      b.strokeStyle='#ffdd94';b.lineWidth=2;b.stroke();
      b.beginPath();b.arc(u,v,2.5,0,Math.PI*2);b.fillStyle='white';b.fill();
      this.boxes.push([u-8,v-8,16,16,'case:'+i]);pins.push([name,x,y,'case:'+i,chosen]);
    });
    if(!s.labels)return;
    const small=w<570;
    const label=(name,x,y,lx,ly,color,key,priority=false)=>{
      const [u,v]=this.point(x,y);
      if(u<0||u>w||v<0||v>h)return;
      let [tx,ty]=this.point(lx,ly);
      if(!all){const a=Math.atan2(ty-v,tx-u);tx=u+Math.cos(a)*95;ty=v+Math.sin(a)*52}
      if(small&&all){tx=u<w*.52?55:w-55;ty=h*.5+(ty-h*.5)*1.7}
      const size=small?11:priority?14:13;b.font='600 '+size+'px "Microsoft YaHei",sans-serif';
      const tw=b.measureText(name).width+13,th=size+11;
      const l=Math.max(2,Math.min(w-tw-2,tx-tw/2));
      for(const j of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
        const t=Math.max(3,Math.min(h-th-3,ty-th/2+j*(th+3)));
        if(this.boxes.some(([a,d,c,e])=>a<l+tw+2&&a+c+2>l&&d<t+th+2&&d+e+2>t))continue;
        const dx=Math.min(l+tw-5,Math.max(l+5,u)),dy=Math.min(t+th-2,Math.max(t+2,v));
        b.lineWidth=1;b.strokeStyle=color+'ce';b.beginPath();b.moveTo(u,v);b.lineTo(dx,dy);b.stroke();
        b.fillStyle=color;b.beginPath();b.arc(u,v,2.4,0,Math.PI*2);b.fill();
        b.beginPath();b.roundRect(l,t,tw,th,6);b.fillStyle='#041224e8';b.fill();b.strokeStyle=color+'aa';b.stroke();
        b.fillStyle=color;b.textAlign='center';b.textBaseline='middle';b.fillText(name,l+tw/2,t+th/2);
        this.boxes.push([l,t,tw,th,key]);break;
      }
    };
    if(s.traces){
      for(const [group,name,x,y,lx,ly] of routes)label(name,x,y,lx,ly,D.china[group][1],'china:'+group,true);
      if(isSW||spine)for(const [name,x,y,lx,ly] of D.faults)label(name,x,y,lx,ly,'#fff2b5','china:spine');
    }
    for(const [n,x,y,key,chosen] of pins)if(chosen||!all||!s.traces)label(n+'地震',x,y,x-2,y+3,'#fff2df',key,chosen);
  }
  bind(){
    const c=this.el,pt=e=>{const r=c.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
    const hit=([x,y])=>this.boxes.find(([a,d,w,h])=>x>=a&&x<=a+w&&y>=d&&y<=d+h);
    const sep=()=>{const [a,b]=this.contacts.values();return Math.hypot(a[0]-b[0],a[1]-b[1])};
    c.onpointerdown=e=>{cancelAnimationFrame(this.motion);this.contacts.set(e.pointerId,pt(e));this.drag=this.contacts.size>1;this.start=pt(e);c.setPointerCapture(e.pointerId)};
    c.onpointermove=e=>{
      const p=pt(e),q=this.contacts.get(e.pointerId);
      if(!q){c.style.cursor=hit(p)?'pointer':'grab';return}
      const gap=this.contacts.size===2?sep():0;this.contacts.set(e.pointerId,p);
      if(gap){this.zoomBy(sep()/gap);return}
      if(Math.hypot(p[0]-this.start[0],p[1]-this.start[1])>4)this.drag=true;
      if(!this.drag)return;
      this.x-=(p[0]-q[0])/(this.k*.829);this.y+=(p[1]-q[1])/this.k;this.draw();
    };
    c.onpointerup=e=>{this.contacts.delete(e.pointerId);const a=hit(pt(e));if(a&&!this.drag)this.select(a[4])};
    c.onlostpointercapture=c.onpointercancel=e=>this.contacts.delete(e.pointerId);
    c.addEventListener('wheel',e=>{e.preventDefault();this.zoomBy(Math.exp(-e.deltaY*.0012))},{passive:false});
  }
}
window.ChinaMap=ChinaMap;