/* 标注与剖面共用世界坐标。镜头转到另一面时，标记切换到可见的切面。 */
(() => {
  'use strict';
  const A=window.LAB_SHAPE;
  const {min,max,abs,sin,cos,PI}=Math;
  const clamp=(n,a,b)=>max(a,min(b,n));
  const ease=x=>{const v=clamp(x,0,1);return v*v*(3-2*v)};
  const mixPoint=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const mint='#62ffe2',sun='#ffdc85',ice='#a5e2ff',hot='#ffac79',paper='#e9f5ff';
  const sides=[-1,1];
  const vertical={subduction:6.24,collision:6.62,rift:5.46,transform:4.94};
  const direction=l=>l.camera.position.clone().sub(l.controls.target).normalize();

  // 以剖块在屏幕上的投影尺寸取景。对照时两幅图同一比例，不随地表升降缩放。
  window.fitSection=function(l){
    const v=direction(l),z=Math.hypot(v.x,v.z)||1;
    const w=l.W,h=l.H,cam=l.camera,c=abs(v.z)/z,s=abs(v.x)/z;
    const span=l.mode==='transform'?7.36:5.2;
    const dx=11*c+span*s,dy=(11*s+span*c)*v.y+vertical[l.mode]*z;
    const reserved=l.labels?min(h*.28,l.options.twin?98:90):18;
    const scale=max(1,min((w-min(.09*w,46))/dx,(h-reserved)/(dy+.05)));
    l.screenHeight=dy;
    // 局部特写共用原相机的投影矩阵，标注、推柄与地形始终相对静止。
    const t=l.options.detail||0,p=l.progress,m=l.mode;
    let magnification=1,dxFocus=0,dyFocus=0;
    if(t){
      const sweep=ease((p-.33)/.44);
      let x=0,y=0,depth=2.6,width=6.3,height=5.4;
      if(m==='subduction'){
        x=-1.36+2.38*sweep;
        y=-.73+.61*ease((p-.69)/.26);
        width=5.75;height=4.15+.92*ease((p-.67)/.25);
      }else if(m==='collision'){
        width=2*A.pin(p)+1.64;height=4.15+1.04*sweep;
        y=.15;
      }else if(m==='rift'){
        y=-.89+.98*sweep;width=4.68+1.62*ease((p-.76)/.24);
        depth=2.6-2.6*ease((p-.62)/.22);height=4.26+2*sweep;
      }else{
        depth=0;width=5.65;height=4.92;y=.33;
      }
      if(m!=='transform'){
        const above=ease((v.y-.33)/.47);
        depth*=1-above;
        y+=(.35-y)*above;
      }
      const inverse=cam.quaternion.clone().invert(),face=v.z<0?-2.6:2.6;
      const local=(x,y,z)=>new THREE.Vector3(x,y,z).sub(l.controls.target).applyQuaternion(inverse);
      const center=local(x,y,v.z<0?-depth:depth);
      // 随地形生长为火山口、山顶和山根同时留出空间，避免投屏时截掉山尖。
      if(m==='collision'||m==='subduction'){
        const sub=m==='subduction',a=sub?1.24:-.21;
        const crown=sub?2.58:2.85;
        const high=max(local(a,crown,-2.15).y,local(a,crown,.9).y);
        const low=sub?local(A.grainX(p),A.grainY(p)-.24,face).y:local(.1,A.root(.1,p)-.18,face).y;
        const weight=ease((p-(sub?.60:.4))/(sub?.35:.55))*(1-ease((v.y-.38)/.4));
        center.y+=((high+low)*.5-center.y)*weight;
        height+=max(0,high-low+.29-height)*weight;
      }
      const maxZoom=min(w*.91/(scale*width),(h-reserved*.85)/(scale*height));
      magnification=1+t*(clamp(maxZoom,1.08,2.35)/cam.zoom-1);
      dxFocus=center.x*t;dyFocus=center.y*t;
    }
    l.scale=scale*magnification;
    const halfX=w/(2*l.scale),halfY=h/(2*l.scale);
    cam.right=dxFocus+halfX;cam.left=dxFocus-halfX;
    cam.top=dyFocus+halfY;cam.bottom=dyFocus-halfY;
    cam.updateProjectionMatrix();
  };

  function paintLabels(ctx,list,l){
    const w=l.W,h=l.H,twin=l.options.twin;
    const fs=clamp(Math.round(min(w/53,h/25)),w<340||h<240?11:12,18);
    const bh=fs+(h<260?8:12),pad=fs*.74,gap=6;
    ctx.font='600 '+fs+'px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    const edge=twin&&h>=195?min(35,h*.12):5;
    const half=min(h*.5-6,l.scale*l.camera.zoom*l.screenHeight*.5+bh+12);
    for(const top of [true,false]){
      const row=top?max(edge,h/2-half):min(h-bh-6,h/2+half-bh);
      const items=list.filter(i=>i.top===top).sort((a,b)=>b.rank-a.rank);
      const inset=twin&&h<195&&top?62:6;
      let space=w-inset-6;
      const visible=[];
      for(const o of items){
        o.width=Math.ceil(ctx.measureText(o.name).width)+2*pad;
        if(o.width>space)continue;
        visible.push(o);space-=o.width+gap;
      }
      visible.sort((a,b)=>a.at.x-b.at.x);
      let start=inset,end=w-6;
      for(const i of visible){
        i.x=max(start,i.at.x+(i.shift||0)-i.width*.5);
        start=i.x+i.width+gap;
      }
      for(let k=visible.length-1;k>=0;k--){
        const i=visible[k];i.x=min(i.x,end-i.width);end=i.x-gap;
      }
      for(const i of visible){
        if(i.plate)continue;
        const {at,color,x,width}=i;
        const y=top?row+bh:row,cx=x+width/2;
        if(top?at.y<y:at.y>y)continue;
        ctx.beginPath();ctx.moveTo(cx,y);const tail=clamp(abs(y-at.y)*.35,5,24);
        ctx.lineTo(cx,y+(top?tail:-tail));
        ctx.lineTo(at.x,at.y);
        ctx.strokeStyle='#041123ab';ctx.lineWidth=2.8;ctx.stroke();
        ctx.strokeStyle=color;ctx.globalAlpha=.86;ctx.lineWidth=1.16;ctx.stroke();
        ctx.globalAlpha=1;
        if(!i.pin){
          ctx.beginPath();ctx.arc(at.x,at.y,2.7,0,PI*2);
          ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#081927';ctx.stroke();
        }
      }
      for(const i of visible){
        ctx.beginPath();
        if(ctx.roundRect)ctx.roundRect(i.x,row,i.width,bh,7);
        else ctx.rect(i.x,row,i.width,bh);
        ctx.fillStyle=i.plate?'#0c2336ce':'#07182bf5';ctx.fill();
        ctx.strokeStyle=i.color+(i.plate?'32':'8c');ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle=i.color;ctx.fillText(i.name,i.x+i.width/2,row+bh/2+.8);
      }
    }
  }
  window.drawSection=function(l){
    const {W:w,H:h,mode,progress:p,options:o}=l;
    l.grips=[];
    const ctx=l.overlay.getContext('2d');
    ctx.setTransform(l.dpr,0,0,l.dpr,0,0);ctx.clearRect(0,0,w,h);
    ctx.lineCap=ctx.lineJoin='round';
    const v=direction(l),face=v.z>=0?2.6:-2.6;
    const cut=abs(v.z)>.34&&v.y<.80,split=mode==='transform';
    const unit=l.scale*l.camera.zoom,k=clamp(unit/57,.67,1.38);
    const data=TECTONICS.modes[mode],tags=[],pins=[];
    const at=(x,y,z=face)=>l.project(x,y,z);
    const surface=(x,z=0,off=0)=>at(x,A.top(mode,x,z,p)+off,z);
    function tag(name,above,pt,color=paper,rank=2,pin=false,shift=0,plate=false){
      if(!above&&o.measure)return;
      if(!l.labels||pt.x<0||pt.x>w||pt.y<0||pt.y>h)return;
      tags.push({name,top:above,at:pt,color,rank,pin,shift:shift*k,plate});
    }
    function line(points,c,size,dash=[]){
      ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
      for(const pt of points.slice(1))ctx.lineTo(pt.x,pt.y);
      ctx.strokeStyle=c;ctx.setLineDash(dash);ctx.lineWidth=size;ctx.stroke();ctx.setLineDash([]);
    }
    function dot(pt,r,fill,stroke,size=1){
      ctx.beginPath();ctx.arc(pt.x,pt.y,r,0,PI*2);
      if(fill){ctx.fillStyle=fill;ctx.fill()}
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=size;ctx.stroke()}
    }
    function pin(pt){
      if(!o.track)return;
      pins.push(pt);
    }
    function quake(pt){
      if(!o.shocks)return;
      dot(pt,5.7*k,'#ff803a50');
      dot(pt,3.2*k,'#ff7b39','#fff1bf',1.25*k);
    }
    // 两端短线垂直于测量方向，旋转相机时保持可读。
    function bracket(a,b,color){
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d<8*k)return;
      const nx=dy/d*6*k,ny=-dx/d*6*k;
      for(const [ink,size] of [['#251b2abe',4],[color,1.95]]){
        line([a,b],ink,size*k);
        for(const pt of [a,b]){
          line([{x:pt.x-nx,y:pt.y-ny},{x:pt.x+nx,y:pt.y+ny}],ink,size*k);
        }
      }
    }
    // 每个推柄保留屏幕投影和方向。即使把镜头转到背面，拖动逻辑也与箭头一致。
    function grip(a,b){
      if(!o.track||o.initial)return;
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
      if(len<k*12)return;
      const opacity=1-ease((o.detail||0)*2);
      if(opacity<=0)return;
      l.grips.push({a,b,len,x:dx/len,y:dy/len});
      ctx.save();ctx.globalAlpha=opacity;ctx.translate(a.x,a.y);ctx.rotate(Math.atan2(dy,dx));
      const r=min(k*(o.measure?8:6),len*.15),head=min(len*.38,2.55*r);
      const c=ctx.createLinearGradient(0,0,len,0);
      c.addColorStop(0,o.dragging?'#73ffe0':'#f5aa42');c.addColorStop(.74,'#ffde85');c.addColorStop(1,'#fff7c2');
      ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(len-head,-r);
      ctx.lineTo(len-head,-r*1.97);ctx.lineTo(len,0);ctx.lineTo(len-head,r*1.97);
      ctx.lineTo(len-head,r);ctx.lineTo(0,r);ctx.quadraticCurveTo(-r*1.55,0,0,-r);ctx.closePath();
      ctx.shadowColor='#02122199';ctx.shadowBlur=k*6;ctx.shadowOffsetY=k*2;
      ctx.strokeStyle='#102035';ctx.lineWidth=max(2,3.8*k);ctx.stroke();ctx.shadowColor='transparent';
      ctx.fillStyle=c;ctx.fill();ctx.strokeStyle='#ffefb2';ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle='#4a341a';
      for(const ix of [0,.52])for(const iy of [-.44,0,.44]){
        ctx.beginPath();ctx.arc(r*(ix+.35),r*iy,r*.115,0,PI*2);ctx.fill();
      }
      ctx.restore();
    }
    // 两条板块箭头在世界坐标内绘制，旋转相机时依然显示相对运动方向。
    for(const d of sides){
      const x=d*(split?3.72:4.05),z=split?d*(A.slip(p)-1.52):.42;
      const anchor=surface(x,z);
      if(!(o.detail>.52))tag(data[d<0?5:6],true,anchor,d<0?ice:'#b3f5ce',2,false,0,true);
      if(split){
        const a=d*(o.measure?-1.15+p*2.65:A.slip(p)+A.strain(p)*.46);
        grip(at(d*2.65,1.02,a-d*.89),at(d*2.65,1.02,a+d*.89));
      }else{
        const y=mode==='rift'?1.22:mode==='collision'?1.1+(d>0?.82*p:0):d>0?1.2:.84;
        const center=o.measure?(mode==='rift'?1.32+2.5*p:3.81-(mode==='collision'?1.7:1.34)*p):3.45;
        const out=at(d*(center+.86),y,.54),inside=at(d*(center-.86),y,.54);
        if(mode==='rift')grip(inside,out);else grip(out,inside);
      }
    }
    if(mode==='subduction'){
      const x=A.grainX(p);
      if(p>.15)tag('海沟',true,surface(A.trench,cut?face:0),sun,4);
      if(p>.78)tag('火山弧',true,surface(A.cone[0],cut?face:A.cone[1]),hot,3,false,85);
      if(cut){
        const grain=at(x,A.grainY(p));
        if(o.track&&p>.035){
          const trail=Array.from({length:32},(_,i)=>{
            const time=p*i/31;return at(A.grainX(time),A.grainY(time));
          });
          line(trail,'#84fff9',1.9*k,[4*k,4*k]);
        }
        pin(grain);
        if(p<.68)tag(p>.42?'俯冲板片':'大洋岩石圈',false,grain,mint,5,o.track,-45);
        if(p>.15){
          // 每个震源对应一个独立地点，橙点的深度沿斜面总体增大。
          ctx.globalAlpha=1-.64*ease((p-.61)/.11);
          for(let u=-1.16;u<A.slabEnd(p)-.12;u+=.315){
            quake(at(u,A.slab(u,p)-.024+.057*sin(13*u)));
          }
          ctx.globalAlpha=1;
        }
        if(p>=.68){
          // 第二股水流出现后，将标记平缓地移到释水区中间。
          const mid=A.fluidPath(1,p),first=A.fluidPath(0,p);
          const water=mixPoint(at(...first.point(.54)),at(...mid.point(.54)),mid.fraction);
          tag('板片释水',false,water,ice,5,true,-18);
          if(p>.71)tag('地幔部分熔融',false,at(1.39,-1.49),hot,4,false,117);
        }else if(p>.34&&o.shocks){
          const u=-1.16+.315*Math.floor((A.slabEnd(p)+1.04)/.315);
          tag('震源逐渐变深',false,at(u,A.slab(u,p)),hot,3,true,58);
        }
      }else if(x<A.trench)pin(surface(x));
    }else if(mode==='collision'){
      const dist=A.pin(p);
      if(p>.38)tag('喜马拉雅山脉',true,surface(-.21,-.5),sun,4);
      for(const d of sides){
        const x=d*dist,pt=cut?at(x,A.marker(x,p)):surface(x);
        if(o.track&&p>.1){
          const orig=cut?at(d*4.1,A.marker(d*4.1,p)):surface(4.1*d);
          line([orig,pt],'#7afff1',2*k,[4*k,4*k]);dot(orig,3.4*k,'#162a35',mint,1.4*k);
        }
        pin(pt);
      }
      if(cut){
        tag(p>.33?'褶皱岩层':'同一岩层',false,at(-1.36,A.marker(-1.36,p)),sun,3);
        if(p>.32){
          const x=.43,low=at(x,A.root(x,p));
          if(o.track){
            const ends=[at(-2.42,A.root(-2.42,0)),at(2.42,A.root(2.42,0))];
            line(ends,'#3f2227dd',3.6*k,[6*k,4*k]);
            line(ends,'#fff6d8',1.65*k,[6*k,4*k]);
            bracket(at(x,A.root(x,0)),low,'#ffefd0');
          }
          tag('山根',false,low,hot,4,o.track,56);
        }
        if(p>.42)for(let i=0;i<5;i++){
          quake(at(-1.81+.41*i,.16-.27*i+.048*sin(5*i)));
        }
      }
    }else if(mode==='rift'){
      const x=A.band(p);
      tag(p>.3?'大西洋中脊':'扩张轴',true,surface(0,-1.32),sun,3);
      if(cut&&p>.13){
        const y=-2.13+1.9*clamp((p-.16)/.42,0,1);
        if(p<.71)tag(p>.38?'岩浆上升':'地幔物质上涌',false,at(0,y),hot,3,false,-76);
        if(p>.29)for(const u of [-.63,-.25,.38,.77])quake(at(u,A.ridge(u,p)-.44));
      }
      if(x>.055){
        for(const d of sides){
          const u=d*x;
          const bandPoint=t=>mixPoint(at(t,A.ridge(t,p)-.15),surface(t,.78),
            cut?ease((v.y-.34)/.45):1);
          const pt=bandPoint(u);
          pin(pt);
          if(o.track&&!o.measure&&x>.35){
            const start=bandPoint(d*.12);
            line([start,pt],mint,1.8*k,[4,4]);
          }
          if(d===1)tag(p>.66?'同龄洋壳':'新生洋壳',false,pt,mint,4,o.track,38);
        }
      }
    }else{
      const delta=A.slip(p),far=2.6-delta;
      if(v.y>.1){
        // 断层两侧河道的交点在同一断层面上，滑动量只沿断层量取。
        const a=at(0,.33,-delta),b=at(0,.33,delta);
        if(o.track&&p>.04){
          // 虚线始终对应运动前的河道。
          const old=Array.from({length:53},(_,i)=>{
            const x=-3.8+7.6*i/52;
            return at(x,.33,A.river(x));
          });
          ctx.globalAlpha=ease((p-.04)/.15)*(.95-.28*ease((p-.38)/.11));
          line(old,'#1d354ebe',3.6*k,[5*k,4*k]);
          line(old,'#f8ffff',1.8*k,[5*k,4*k]);ctx.globalAlpha=1;
        }
        const fault=Array.from({length:45},(_,i)=>{
          const z=-far+2*far*i/44;
          return at(0,max(.33,A.top(mode,-.002,z,p),A.top(mode,.002,z,p)),z);
        });
        line(fault,'#261d2da8',4*k);line(fault,'#ffd092',2.4*k,[6*k,4*k]);
        tag('圣安德烈斯断层',true,fault[v.z>=0?0:fault.length-1],sun,4);
        if(o.track&&!o.measure&&delta>.05){
          const left=at(-.98,.33,-delta),right=at(-.98,.33,delta);
          for(const ends of [[a,left],[b,right]]){
            line(ends,'#082332ad',3.3*k,[3*k,3*k]);
            line(ends,'#e5fff9',1.55*k,[3*k,3*k]);
          }
          bracket(left,right,mint);
        }
        pin(a);if(delta>.03)pin(b);
        tag(p>.40?'河道错开':p>.13?'河道弯曲':'河道相连',false,b,mint,4,o.track,54);
        if(p>.365&&o.shocks){
          const center=at(0,.36,-.52);
          quake(center);
          for(let i=0;i<3;i++){
            const t=(p-.365)*4.5-i*.26;
            if(t<=0||t>=1)continue;
            // 波前在水平面上展开，倾斜观察时圆环随地表投影为椭圆。
            const wave=Array.from({length:65},(_,n)=>{
              const a=2*PI*n/64,r=2.38*t;
              return at(r*cos(a),.36,-.52+r*sin(a));
            });
            ctx.globalAlpha=1-t;
            line(wave,'#ffdc95',3.3*k);
            ctx.globalAlpha=1;
          }
        }
      }else{
        tag('断层面',false,at(0,-.65,face+Math.sign(face)*delta),sun);
        if(p>.365)quake(at(0,-.47,face+Math.sign(face)*delta));
      }
    }
    if(o.measure)MotionBench.drawRuler(l,ctx,at,pins,unit);
    if(l.labels)paintLabels(ctx,tags,l);
    for(const pt of pins){
      dot(pt,k*11,'#39ffe839');
      dot(pt,k*7,'#083441','#061f33',k*3);
      dot(pt,k*6,null,mint,k*2.4);dot(pt,k*2.45,'#efffff');
    }
  };
})();