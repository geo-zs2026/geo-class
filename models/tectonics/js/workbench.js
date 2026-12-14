/* 用剖面的世界坐标测量。交互只改同一条可逆时间轴，读数不依赖窗口的像素尺寸。 */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),A=LAB_SHAPE;
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(v,a));
  const measure=(m,p)=>{
    switch(m){
      case 'subduction':return A.grainY(0)-A.grainY(p);
      case 'collision':return A.pin(p)*2;
      case 'rift':return A.band(p)>.055?A.band(p)*2:null;
      case 'transform':return A.slip(p)*2;
    }
  };
  class MotionBench {
    constructor(show){
      this.show=show;this.live=show.live;
      this.pointer=null;this.active=false;
      this.bind(this.live.host);
    }
    get task(){return TECTONICS.experiments[this.show.state.mode]}
    bind(host){
      const hit=e=>{
        const box=host.getBoundingClientRect();
        let best=Infinity,match;
        for(const h of this.live.grips||[]){
          const x=e.clientX-box.left-h.a.x,y=e.clientY-box.top-h.a.y;
          const d=clamp(x*h.x+y*h.y,0,h.len);
          const gap=Math.hypot(x-d*h.x,y-d*h.y);
          if(gap<best){best=gap;match=h}
        }
        return this.active||best<(e.pointerType==='mouse'?18:25)?match:null;
      };
      const gl=this.live.renderer.domElement;
      host.addEventListener('pointerdown',e=>{
        if(this.pointer!==null||e.button!==0||!e.isPrimary)return;
        const grip=hit(e);if(!grip)return;
        e.stopPropagation();e.preventDefault();
        const show=this.show,m=show.state.mode;
        this.pointer=e.pointerId;
        this.startPoint={x:e.clientX,y:e.clientY,p:show.state.progress,grip,
          distance:Math.max(58,this.live.scale*this.live.camera.zoom*
            (this.active?({collision:1.7,subduction:1.34,rift:2.5,transform:2.65})[m]:2.65))};
        this.wasFollowing=!this.active&&show.view==='follow';
        if(this.wasFollowing){show.view='manual';show.travelling=null}
        show.seek(this.startPoint.p);
        host.setPointerCapture(e.pointerId);
        gl.style.cursor='grabbing';
      },true);
      host.addEventListener('pointermove',e=>{
        if(this.pointer===null){
          if(!e.buttons&&e.pointerType==='mouse')gl.style.cursor=hit(e)?'pointer':'grab';
          return;
        }
        if(e.pointerId!==this.pointer)return;
        e.stopPropagation();e.preventDefault();
        const {x,y,p,distance,grip}=this.startPoint;
        const travel=(e.clientX-x)*grip.x+(e.clientY-y)*grip.y;
        this.show.state.progress=clamp(p+travel/distance);
      },true);
      const release=e=>{
        if(e.pointerId!==this.pointer)return;
        e.stopPropagation();this.pointer=null;gl.style.cursor='grab';
        if(host.hasPointerCapture(e.pointerId))host.releasePointerCapture(e.pointerId);
        if(this.wasFollowing)this.show.angle('follow');
        this.wasFollowing=false;
      };
      for(const name of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(name,release,true);
    }
    start(){
      const s=this.show,w=this.live;
      this.previous={view:s.view,zoom:w.camera.zoom,position:w.camera.position.clone(),
        target:w.controls.target.clone(),p:s.state.progress,playing:s.state.playing};
      this.active=true;
      $('info').classList.add('recording');
      $('info').insertAdjacentHTML('afterbegin',
        '<section id="labRecord"><div class="key">动手实验 · '+this.task.title+'</div>'+
        '<h3 class="cardTitle">'+this.task.question+'</h3><p>'+this.task.think+'</p>'+
        '<div class="chartTitle"><b>'+this.task.metric+'（格）</b><span>演示进度</span></div>'+
        '<svg id="trace" viewBox="0 0 268 145" aria-label="实验进度与格数的变化图" role="img"></svg>'+
        '<div class="logPair"><div>记下的值<b id="savedMark">—</b></div><div>当前值<b id="liveMark">—</b></div></div>'+
        '<div id="difference"></div><div class="logActions"><button id="mark">记下读数</button>'+
        '<button id="recall">回到记录点</button></div>'+
        '<p class="units">标尺长刻度间隔为 1 格。格数只表示模型内的相对距离，不能换算为真实千米数。</p></section>');
      $('info').scrollTop=0;
      $('mark').onclick=()=>{
        this.reference=s.state.progress;this.sync(this.reference);
      };
      $('recall').onclick=()=>{
        if(this.reference!==null)s.seek(this.reference);
      };
      this.note=$('labClue').textContent;
      this.source=$('source').textContent;
      $('source').textContent='格数为模型示意 · 箭头控制进度 · 读数不代表真实距离';
      $('labClue').textContent=this.task.hint;
      $('handsOn').setAttribute('aria-pressed','true');$('handsOn').textContent='退出实验';
      $('lab').classList.add('measuring');$('cue').hidden=true;
      $('legend').insertAdjacentHTML('beforeend',
        '<div id="workPanel"><div class="measureBox"><span>'+this.task.metric+
        '</span><output id="reading"></output><small>模型格数</small></div>'+
        '<div id="challenge"></div><button id="retryLab" title="回到实验起点">重试</button></div>');
      $('retryLab').onclick=()=>this.reset();
      $('challenge').onclick=e=>{
        const answer=e.target.closest('[data-guess]');
        if(answer){
          this.guess=Number(answer.dataset.guess);
          this.refresh();
        }
        if(e.target.closest('#tryAuto')){
          s.resume(s.state.progress>=1);
          s.state.playing=true;s.onPlay();
        }
      };
      w.controls.enabled=false;
      this.reset();
    }
    reset(){
      const s=this.show,m=s.state.mode;
      this.guess=null;this.observed=false;this.reference=null;this.farthest=0;
      this.initPlot(m);
      s.seek(0);
      this.live.camera.zoom=1;
      this.live.camera.updateProjectionMatrix();
      s.angle(m==='transform'?'top':m==='rift'?'ocean':'front');
      this.refresh();this.sync(0);
    }
    stop(){
      if(!this.active)return;
      this.active=false;
      $('labRecord')?.remove();$('info').classList.remove('recording');
      $('labClue').textContent=this.note;
      $('source').textContent=this.source;
      $('workPanel')?.remove();$('cue').hidden=false;
      $('lab').classList.remove('measuring');
      $('handsOn').setAttribute('aria-pressed','false');$('handsOn').textContent='动手实验';
      const s=this.show,w=this.live,back=this.previous;
      w.controls.enabled=true;w.camera.zoom=back.zoom;w.camera.updateProjectionMatrix();
      s.seek(back.p);s.state.playing=back.playing;s.onPlay();s.angle(back.view);
      if(back.view==='manual'){
        s.travelling=null;
        w.controls.target.copy(back.target);w.camera.position.copy(back.position);w.controls.update();
      }
      this.previous=null;
    }
    refresh(){
      const t=this.task,a=this.guess,el=$('challenge');
      if(this.observed){
        const response=a===null?'观察结果':a===t.correct?'预测正确':'实际结果';
        el.innerHTML='<strong>'+response+'</strong> '+t.result+
          '<button class="openField" data-evidence="'+this.show.state.mode+'">对照真实震源 ↗</button>';
      }else if(a===null){
        el.innerHTML='<div><strong>先猜一猜</strong> '+t.question+'</div><div class="choices">'+
          t.options.map((opt,i)=>'<button data-guess="'+i+'">'+opt+'</button>').join('')+'</div>';
      }else{
        el.innerHTML='<div><strong>你的预测 · '+t.options[a]+'</strong> '+t.hint+'</div>'+
          '<button id="tryAuto">播放验证</button>';
      }
    }
    sync(p){
      const m=this.show.state.mode,value=measure(m,p);
      const txt=value===null?'待形成':value.toFixed(2)+' 格';
      if($('reading').textContent!==txt)$('reading').textContent=txt;
      this.record(p,value,txt);
      if(!this.observed&&p>=this.task.end){
        this.observed=true;this.refresh();
      }
    }

    initPlot(m){
      const max=this.task.max;
      this.coord=(p,v)=>[28+221*p,116-101*v/max];
      let grid='',path='';
      for(let i=0;i<=4;i++){
        const y=116-i*25.25;
        grid+='<path d="M28 '+y+'H249" stroke="#3a566b" stroke-dasharray="2 3"/>';
        if(i%2===0)grid+='<text x="23" y="'+(y+4)+'" text-anchor="end">'+i*max/4+'</text>';
      }
      for(const x of [0,.5,1]){
        grid+='<text x="'+(28+221*x)+'" y="136" text-anchor="middle">'+(100*x)+'%</text>';
      }
      for(let i=0;i<=250;i++){
        const value=measure(m,i/250);
        if(value===null)continue;
        const [x,y]=this.coord(i/250,value);
        path+=(path?' L':'M')+x.toFixed(2)+' '+y.toFixed(2);
      }
      $('trace').innerHTML='<defs><clipPath id="recordRange"><rect id="seen" x="25" width="3" height="125"/></clipPath></defs>'+
        '<g fill="#aac5da" font-size="12">'+grid+'</g>'+
        '<path d="'+path+'" stroke="#66f4cf" fill="none" stroke-width="2.6" clip-path="url(#recordRange)"/>'+
        '<path id="cursorLine" stroke="#b0e6ff80" stroke-dasharray="3 3"/>'+
        '<circle id="cursorDot" r="4.3" fill="#6affde" stroke="#fff" stroke-width="1.5"/>'+
        '<circle id="fixedDot" fill="#102a3d" stroke="#ffd379" stroke-width="2.6" r="6"/>';
      this.lastRecord='';
    }
    record(p,value,txt){
      const key=p+'/'+this.reference;
      if(this.lastRecord===key)return;
      this.lastRecord=key;this.farthest=Math.max(p,this.farthest);
      const m=this.show.state.mode,b=this.reference,orig=b===null?null:measure(m,b);
      $('seen').setAttribute('width',3+this.farthest*221);
      const locate=(el,progress,n)=>{
        const [x,y]=this.coord(progress,n);
        el.style.display=n===null?'none':'';
        el.setAttribute('cx',x);el.setAttribute('cy',y);
        return x;
      };
      const x=locate($('cursorDot'),p,value);
      locate($('fixedDot'),b,orig);
      $('cursorLine').setAttribute('d','M'+x+' 9 V116');
      $('liveMark').textContent=txt;
      $('savedMark').textContent=orig===null?'—':orig.toFixed(2)+' 格';
      $('recall').disabled=b===null;$('mark').disabled=value===null;
      // 差值按屏幕上展示的两位小数计算，便于课堂复核。
      const diff=orig===null||value===null?0:Number(value.toFixed(2))-Number(orig.toFixed(2));
      $('difference').textContent=value===null?'黄带形成后开始测量':orig===null?'记下一次读数，再移动板块':Math.abs(diff)<.005?
        '与记录点相同':'比记录点'+(diff>0?'增加 ':'减少 ')+Math.abs(diff).toFixed(2)+' 格';
    }
    // 方格尺端点取地质模型坐标，投影后只做辅助线延长。
    static drawRuler(l,c,at,pins,scale){
      const m=l.mode,p=l.progress;
      const value=measure(m,p);
      let a,b,guides=[],vertical=false;
      if(m==='collision'){
        const x=A.pin(p);
        a=at(-x,-2.95);b=at(x,-2.95);
        if(pins.length===2)guides=[[pins[0],a],[pins[1],b]];
      }else if(m==='rift'){
        if(value===null)return;
        const x=A.band(p);
        a=at(-x,-1.56,2.6);b=at(x,-1.56,2.6);
        if(pins.length===2)guides=[[pins[0],a],[pins[1],b]];
      }else if(m==='transform'){
        const z=A.slip(p);
        a=at(-1.06,.24,-z);b=at(-1.06,.24,z);vertical=true;
        guides=[[at(0,.24,-z),a],[at(0,.24,z),b]];
      }else{
        a=at(-3.68,A.grainY(0));b=at(-3.68,A.grainY(p));vertical=true;
        guides=[[at(A.grainX(0),A.grainY(0)),a],[at(A.grainX(p),A.grainY(p)),b]];
      }
      const ratio=clamp(scale/62,.7,1.3),ink='#bbfff1',edge='#062333';
      const line=(a,b,color,width)=>{
        c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.strokeStyle=color;c.lineWidth=width;c.stroke();
      };
      c.save();
      c.setLineDash([4,4]);for(const [f,t] of guides){
        line(f,t,'#041121bb',2.8);line(f,t,'#b9fff1',1.2);
      }
      c.setLineDash([]);line(a,b,edge,4*ratio);line(a,b,ink,2*ratio);
      const tick=(t,r)=>{
        const x=a.x+t*(b.x-a.x),y=a.y+t*(b.y-a.y);
        const dx=vertical?r*ratio:0,dy=vertical?0:r*ratio;
        line({x:x-dx,y:y-dy},{x:x+dx,y:y+dy},edge,3.7*ratio);
        line({x:x-dx,y:y-dy},{x:x+dx,y:y+dy},ink,1.9*ratio);
      };
      for(let i=.25;i<value-.04;i+=.25)tick(i/value,i%1===0?6:2.5);
      tick(0,8);tick(1,8);
      // 小屏有常驻读数，避免第二个数值框遮住断层或推柄。
      if(scale<51&&vertical){c.restore();return}
      const fs=clamp(Math.round(scale*.25),11,16);
      const label=value.toFixed(2)+' 格';
      c.font='bold '+fs+'px "Microsoft YaHei",sans-serif';c.textBaseline='middle';c.textAlign='center';
      const w=c.measureText(label).width+16,h=fs+10;
      const x=clamp((a.x+b.x)*.5-(vertical?w/2+12:0),w/2+4,l.W-w/2-4);
      const y=clamp((a.y+b.y)*.5+(vertical?0:h/2+11),h/2+4,l.H-h/2-4);
      c.beginPath();
      if(c.roundRect)c.roundRect(x-w/2,y-h/2,w,h,6);else c.rect(x-w/2,y-h/2,w,h);
      c.fillStyle='#062432f7';c.strokeStyle='#71ffdfbb';c.lineWidth=1;c.fill();c.stroke();
      c.fillStyle=ink;c.fillText(label,x,y+.5);c.restore();
    }
  }
  window.MotionBench=MotionBench;
})();
