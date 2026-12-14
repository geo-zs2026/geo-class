/* 同一进度驱动镜头、剖面几何、观察提示和步骤按钮。对比图与主图共用视角。 */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), D=TECTONICS;
  const clamp=(n,l=0,h=1)=>Math.min(h,Math.max(l,n));
  const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
  const mix=(a,b,t)=>a+(b-a)*t;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const phase=p=>Math.min(2,Math.floor(p*3));
  const poses={
    subduction:[14,19,-.59],collision:[-13,18,-.41],
    rift:[14,23,-.85],transform:[19,35,-1.18]
  };
  const settings={front:[0,.1],top:[0,89.9],ocean:[0,54]};
  const rad=Math.PI/180;
  function pose(mode,name,p){
    const [yaw,up,height]=poses[mode];
    let a=yaw,e=up,y=height;
    if(name==='follow'){
      // 海沟、山根从正面最容易辨认。河道的错位要从上方看。
      const front=ease((p-.19)/.19)*(1-.55*ease((p-.77)/.2));
      a*=1-.94*front;e=mix(up,2.8,front);
      if(mode==='transform'){
        const top=ease((p-.06)/.26);
        a=yaw*(1-top);e=mix(up,84,top)-15*ease((p-.71)/.26);
      }
      if(mode==='rift'&&p>.61){
        const top=ease((p-.61)/.28);a=mix(a,0,top);e=mix(e,53,top);
      }
    }else if(settings[name]) [a,e]=settings[name];
    const v=new THREE.Vector3(Math.sin(a*rad)*Math.cos(e*rad),Math.sin(e*rad),Math.cos(a*rad)*Math.cos(e*rad));
    if(mode==='transform')y=-1.15;
    return {v,y};
  }

  class SectionShow{
    constructor(host,s,onPlay){
      this.state=s;this.host=host;this.onPlay=onPlay;
      host.innerHTML='<div id="baseRock" class="rockView" hidden></div><div id="mainRock" class="rockView"></div>';
      this.live=new PlateLab($('mainRock'));
      this.hands=new MotionBench(this);
      const live=this.live;
      live.controls.minPolarAngle=.0001;live.controls.maxPolarAngle=Math.PI/2;
      live.controls.addEventListener('start',()=>{
        this.travelling=null;this.view='manual';this.setDetail(false);this.buttons();
      });
      this.track=true;this.shocks=true;this.speed=1;this.compare=false;
      this.wait=0;this.stageNumber=-1;
      this.ro=new ResizeObserver(()=>this.resize());this.ro.observe(host);
    }
    get lesson(){return D.lesson[this.state.mode]}
    setMode(key){
      this.compare=false;this.host.classList.remove('twin');$('baseRock').hidden=true;
      this.detailOn=false;this.detail=0;
      this.live.setMode(key);
      this.view='follow';this.travelling=null;this.stageNumber=-1;
      this.wait=.65;this.target=null;this.saved=null;
      this.state.progress=0;this.state.playing=!reduced.matches;
      this.orient(0,0);this.resize();
    }
    resize(){
      if(this.host.hidden)return;
      this.live.resize();if(this.compare)this.before.resize();
    }
    setLabels(show){this.live.setLabels(show);this.before?.setLabels(show)}
    resetView(){this.live.camera.zoom=1;this.live.camera.updateProjectionMatrix();this.angle('follow')}
    zoomBy(factor){this.setDetail(false);this.live.zoomBy(factor)}
    setDetail(active){
      this.detailOn=active&&!this.compare&&!this.hands.active;
      const btn=$('detail');
      if(!btn)return;
      btn.hidden=this.compare;
      const note=document.querySelector('.gripNote');
      if(note){
        note.dataset.normal??=note.textContent;
        note.textContent=this.detailOn?'拖动进度条慢看，点“看全景”返回。':note.dataset.normal;
      }
      btn.setAttribute('aria-pressed',this.detailOn);
      btn.lastChild.textContent=this.detailOn?'看全景':'看特写';
    }
    buttons(){
      document.querySelectorAll('[data-camera]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.camera===this.view));
      const btn=$('compareRock');
      btn.setAttribute('aria-pressed',this.compare);btn.textContent=this.compare?'退出对照':'前后对照';
    }
    angle(name){
      this.setDetail(false);
      this.view=name;
      const cam=this.live.camera,ctrl=this.live.controls;
      ctrl.enableDamping=false;ctrl.update();ctrl.enableDamping=true;
      this.travelling=reduced.matches?null:{v:cam.position.clone().sub(ctrl.target).normalize(),y:ctrl.target.y,t:0};
      this.buttons();
    }
    orient(p,dt){
      if(this.view==='manual')return;
      const {camera:cam,controls:ctrl}=this.live;
      let {v,y}=pose(this.state.mode,this.view,p);
      const f=this.travelling;
      if(f){
        f.t+=dt/.61;
        const t=ease(f.t);
        const turn=new THREE.Quaternion().setFromUnitVectors(f.v,v);
        v=f.v.clone().applyQuaternion(new THREE.Quaternion().slerp(turn,t));
        y=mix(f.y,y,t);
        if(f.t>=1)this.travelling=null;
      }
      ctrl.target.set(0,y,0);
      cam.position.copy(v).multiplyScalar(20).add(ctrl.target);cam.lookAt(ctrl.target);
    }
    toggleCompare(){
      const s=this.state;
      this.target=null;this.wait=0;
      this.compare=!this.compare;
      this.detail=0;this.setDetail(false);
      $('baseRock').hidden=!this.compare;this.host.classList.toggle('twin',this.compare);
      if(this.compare){
        this.saved={p:s.progress,run:s.playing,view:this.view,zoom:this.live.camera.zoom,
          pos:this.live.camera.position.clone(),center:this.live.controls.target.clone()};
        this.before??=new PlateLab($('baseRock'));
        this.before.controls.enabled=false;
        this.before.controls.minPolarAngle=.0001;this.before.controls.maxPolarAngle=Math.PI/2;
        this.before.setMode(s.mode);
        s.playing=false;s.progress=1;
        this.live.camera.zoom=1;this.live.camera.updateProjectionMatrix();
        if(this.view==='follow')this.angle(s.mode==='transform'?'top':'front');
      }else if(this.saved){
        const save=this.saved;this.saved=null;
        s.playing=save.run;s.progress=save.p;this.angle(save.view);
        const {camera,controls}=this.live;
        camera.zoom=save.zoom;camera.updateProjectionMatrix();
        if(save.view==='manual'){
          this.travelling=null;
          controls.target.copy(save.center);camera.position.copy(save.pos);
          controls.update();
        }
      }
      this.stageNumber=-1;this.buttons();this.resize();this.onPlay();
      if(!reduced.matches)this.host.animate([{opacity:.35},{opacity:1}],{duration:260});
    }
    go(index){
      const s=this.state;
      this.wait=0;this.saved=null;s.playing=false;this.onPlay();
      const finish=this.lesson.phases[index][2];
      if(reduced.matches){s.progress=finish;this.target=null}
      else this.target={p:s.progress,finish,t:0,duration:.36+Math.abs(s.progress-finish)*.55};
    }
    seek(p){
      this.saved=null;this.target=null;this.wait=0;
      this.state.progress=p;this.state.playing=false;this.onPlay();
    }
    resume(restart){
      this.target=null;this.saved=null;
      if(restart){this.wait=.55;this.state.progress=0}
    }
    renderRight(){
      const s=this.state,d=D.modes[s.mode],t=this.lesson;
      const steps=t.phases.map(([name],i)=>'<button type="button" data-frame="'+i+'" title="定格观察'+name+'"><i>'+(i+1)+'</i><span>'+name+'</span><em>'+t.observe[i]+'</em></button>').join('');
      return '<section class="coach"><div class="key">'+d[1]+' · '+d[2]+'边界</div>'+
        '<h3 class="cardTitle">'+t.question+'</h3><div class="steps">'+steps+'</div>'+
        '<details class="why"><summary>'+t.check[0]+'</summary><p>'+t.check[1]+'</p></details></section>'+
        '<section class="outcome"><h2>地表变化与影响</h2><p>'+t.result+'</p></section>';
    }
    bottom(){
      const s=this.state;
      $('legend').innerHTML='<div id="cue"><span class="stageKey"><span id="cueStep"></span><span id="keyMarks"></span></span>'+
        '<span id="cueText" aria-live="polite"></span>'+
        '<button type="button" id="detail" title="放大本步重点，保留当前进度和观察角度">'+
        '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="m13 13 5 5M5.5 8h5"/><path class="plus" d="M8 5.5v5"/></svg><span>看特写</span></button></div>';
      $('detail').onclick=()=>this.setDetail(!this.detailOn);
      this.setDetail(this.detailOn);
      $('player').innerHTML='<button class="play primary" id="play"></button><div class="sectionRange wide">'+
        '<div id="tracks">'+this.lesson.phases.map(([name],i)=>'<button data-frame="'+i+'" title="定格观察'+name+'">'+name+'</button>').join('')+'</div>'+
        '<input type="range" id="progress" min="0" max="1000" value="'+Math.round(s.progress*1000)+'" aria-label="地质演示进度"></div>'+
        '<output id="percent"></output><select id="rate" aria-label="播放速度" title="播放速度"><option value="0.5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>'+
        '<button class="action" id="again">重播</button>';
      $('rate').value=String(this.speed);
      $('rate').onchange=e=>{this.speed=Number(e.target.value)};
      this.buttons();this.stageNumber=-1;this.shown=-1;this.explain();this.onPlay();
    }
    explain(){
      const s=this.state,i=phase(s.progress);
      if(this.stageNumber!==i){
        const [name,body]=this.lesson.phases[i];
        $('keyMarks').innerHTML=(this.track?'<span><em class="grainKey"></em>跟踪点</span>':'')+(this.shocks?'<span><em class="shockKey"></em>震源</span>':'');
        $('cueStep').textContent=(i+1)+' / 3　'+name;
        $('cueText').textContent=!this.track&&this.lesson.plain?.[i]||body;
        document.querySelectorAll('[data-frame]').forEach(b=>{
          const id=Number(b.dataset.frame);
          b.classList.toggle('current',id===i);b.classList.toggle('done',id<i);
          b.setAttribute('aria-current',id===i?'step':'false');
        });
        this.stageNumber=i;
      }
      const n=Math.round(s.progress*1000);
      if(+$('progress').value!==n)$('progress').value=n;
      const percent=Math.round(s.progress*100)+'%';
      if($('percent').textContent!==percent)$('percent').textContent=percent;
      if(this.shown!==n){$('progress').style.setProperty('--played',n/10+'%');this.shown=n}
      if(this.compare){
        const label=(el,short,desc)=>{
          const name=el.clientWidth>=308&&el.clientHeight>230&&desc?short+' · '+desc:short;
          if(el.dataset.heading!==name)el.dataset.heading=name;
        };
        label($('baseRock'),'运动前',this.lesson.compare[0]);
        label($('mainRock'),s.progress>=.999?'运动后':'当前进度',s.progress>=.999?this.lesson.compare[1]:'');
      }
    }
    update(dt){
      const s=this.state;
      if(this.target){
        const f=this.target;
        f.t+=dt/f.duration;s.progress=mix(f.p,f.finish,ease(f.t));
        if(f.t>=1)this.target=null;
      }else if(s.playing){
        if(this.wait>0)this.wait-=dt;
        else s.progress=Math.min(1,s.progress+dt*this.speed/(this.hands.active?7:19.5));
        if(s.progress>=1){s.playing=false;this.onPlay()}
      }
      const direction=this.detailOn?1:-1;
      this.detail=reduced.matches?Number(this.detailOn):clamp(this.detail+dt/.58*direction);
      this.orient(s.progress,dt);this.explain();
      const l=this.live;
      l.options={track:this.track||this.hands.active,shocks:this.shocks,twin:this.compare,initial:false,
        measure:this.hands.active,dragging:this.hands.pointer!==null,detail:ease(this.detail)};
      if(this.hands.active)this.hands.sync(s.progress);
      l.update(s.progress,dt);
      if(this.compare){
        const b=this.before;
        b.options={...l.options,initial:true};b.setLabels(l.labels);
        b.camera.position.copy(l.camera.position);b.controls.target.copy(l.controls.target);
        b.camera.zoom=l.camera.zoom;b.camera.updateProjectionMatrix();b.update(0,dt);
      }
    }
  }
  window.SectionShow=SectionShow;
})();