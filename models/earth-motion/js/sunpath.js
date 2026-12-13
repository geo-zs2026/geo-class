/* 春分至次年春分。横轴按平年日数展开，纵轴是太阳直射纬度，完全复用公转的日期模型。 */
(() => {
  'use strict';
  const {mod,rad,degree,latitude,terms,clamp,longitude}=EM;
  EM.makeSunPath=(wrap,move,choose)=>{
    const svg=wrap.querySelector('#yearPlot'),readout=wrap.querySelector('output');
    const dates=terms.concat([[445,'次年春分']]);
    let first=0,span=0,mid=0,amp=0,cache='',press=null;
    const project=day=>first+span*(day-80)/365;
    const latAt=(day,t)=>Math.asin(Math.sin(t*rad)*Math.sin(longitude(day)*rad))/rad;
    const height=(day,t)=>t?mid-amp*latAt(day,t)/t:mid;
    function plot(w,h,t,print=false){
      const small=w<515,compact=w<380;
      first=compact?65:small?73:print?122:106;
      span=w-first-(small?28:44);
      mid=(h-(small?21:print?27:23))/2;amp=mid-10;
      const x1=first+span;
      let out='<defs><linearGradient id="latHue" x1="0" x2="0" y1="0" y2="1">'+
        '<stop stop-color="#ffbc60"/><stop offset=".5" stop-color="#fff0b9"/><stop offset="1" stop-color="#69d9ff"/></linearGradient></defs>';
      const stroke=(d,color,other='')=>'<path d="'+d+'" fill="none" stroke="'+color+'" '+other+'/>';
      const label=(x,y,txt,color,align='middle',size=12)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" font-size="'+size+'" fill="'+color+'">'+txt+'</text>';
      // 保持南北方向的颜色，直射点向北升、向南降。
      [[-1,'北回归线','#ffcb83','N'],[0,'赤道','#c5d8ed',''],[1,'南回归线','#83d9ff','S']].forEach(([k,name,color,dir])=>{
        const y=mid+k*amp;
        if(!t&&k)name='原'+name;
        out+=stroke('M'+first+' '+y+'H'+x1,color,k?'opacity=".48" stroke-dasharray="4 4"':'opacity=".43"');
        if(small){
          out+=label(first/2-4,y+(k?-1:4),name+(k?'':' 0°'),color,'middle',11);
          if(k)out+=label(first/2-4,y+10,degree(t||EM.normal)+dir,color,'middle',10);
        }else out+=label(first-11,y+4,name+' '+(k?degree(t||EM.normal)+dir:'0°'),color,'end',11.4);
      });
      for(const [day] of dates){
        const x=project(day);
        out+=stroke('M'+x+' '+(mid-amp)+'V'+(mid+amp+6),'#90b4db','opacity=".27" stroke-dasharray="2 3"');
      }
      const curve=Array.from({length:366},(_,i)=>project(i+80).toFixed(2)+' '+height(i+80,t).toFixed(2)).join('L');
      out+='<path d="M'+curve+'Z" fill="url(#latHue)" opacity=".1" fill-rule="evenodd"/>';
      out+=stroke('M'+curve,t?'url(#latHue)':'#77efd5','stroke-width="2.5" stroke-linecap="round"');
      for(const day of [120,218,307,405]){
        const x=project(day),y=height(day,t),a=Math.atan2(height(day+1,t)-height(day-1,t),span*2/365)/rad;
        out+='<path d="M-5 -4L5 0L-5 4Z" fill="'+(!t?'#77efd5':day<266?'#ffce83':'#89e2ff')+'" transform="translate('+x+' '+y+') rotate('+a+')"/>';
      }
      dates.forEach(([day,name])=>{
        const x=project(day),y=height(day,t);
        out+='<circle cx="'+x+'" cy="'+y+'" r="3.7" fill="#0c1d30" stroke="#f0f6ff" stroke-width="1.7"/>';
        out+='<g class="seasonTick" data-t="'+day+'">'+label(x,h-(small?4:6),name,'#daebff','middle',small?11:12)+
          '<rect x="'+(x-23)+'" y="'+(h-23)+'" width="46" height="23" fill="transparent"/></g>';
      });
      if(print){
        for(const [day] of dates)out+=label(project(day),h+13,EM.date(day===445?80:day),'#93b0cc','middle',11);
        return out;
      }
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      svg.innerHTML=out+'<path id="dayLine" stroke="#fff" stroke-dasharray="2 3" opacity=".65"/>'+
        '<g id="directPoint"><circle r="10" fill="#ffb74a" opacity=".28"/><circle r="5.3" stroke="#fff9df" stroke-width="2" fill="#ffae36"/></g>';
    }
    // 导出独立的矢量图。保存时沿用当前倾角，恢复屏幕坐标后仍能继续拖动。
    let angle=EM.normal;
    wrap.querySelector('#savePlot').onclick=()=>{
      const dims=[first,span,mid,amp];
      const figure=plot(760,242,angle,true);
      [first,span,mid,amp]=dims;
      const header=!angle?'教学假设':angle===EM.normal?'教材值':'万年尺度对比';
      const doc=`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 800 450" font-family="Microsoft YaHei, PingFang SC, sans-serif">
        <title>太阳直射点的回归运动</title>
        <rect width="800" height="450" fill="#09182b"/>
        <path d="M38 30V56" stroke="#65e6cc" stroke-width="4" stroke-linecap="round"/>
        <text x="54" y="51" font-size="24" font-weight="bold" fill="#eef6ff">太阳直射点的回归运动</text>
        <text x="759" y="48" font-size="13" fill="#ffda96" text-anchor="end">${header} · 黄赤交角 ${degree(angle)}</text>
        <rect x="22" y="82" width="756" height="294" fill="#0f233b" stroke="#25425e" rx="15"/>
        <g transform="translate(24 96)">${figure}</g>
        <text x="40" y="406" font-size="14" fill="#f0f8ff">${angle?'二分日直射赤道，夏至直射北回归线，冬至直射南回归线。箭头表示直射点的移动方向。':'假设黄赤交角为 0°，太阳全年直射赤道。在北纬 70°，夏至和冬至都是昼夜各 12 小时。'}</text>
        <text x="40" y="430" font-size="11" fill="#97b4ce">地理可视化课堂 · 湘教版选择性必修 1 · 第一章　｜　日期与曲线为平年教学示意</text>
      </svg>`;
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([doc],{type:'image/svg+xml;charset=utf-8'}));
      a.download='太阳直射点的回归运动.svg';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    };
    function at(e){
      const x=e.clientX-svg.getBoundingClientRect().left;
      return clamp(Math.round((x-first)/span*365),0,365)+80;
    }
    svg.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||!span)return;
      const tick=e.target.closest('[data-t]');
      press={id:e.pointerId,x:e.clientX,tick:tick?Number(tick.dataset.t):null,moved:false};
      svg.setPointerCapture(e.pointerId);
    });
    svg.onpointermove=e=>{
      if(!press||e.pointerId!==press.id)return;
      if(Math.abs(e.clientX-press.x)>3)press.moved=true;
      if(press.moved)move(mod(at(e)-1,365)+1);
    };
    svg.onpointerup=e=>{
      if(!press||e.pointerId!==press.id)return;
      const day=at(e),near=dates.find(([d])=>Math.abs(day-d)<Math.min(13,3400/span));
      const term=press.tick??(near&&near[0]);
      if(!press.moved&&term)choose(term===445?80:term);
      else move(mod(day-1,365)+1);
      press=null;
    };
    svg.onpointercancel=()=>press=null;
    return s=>{
      angle=s.tilt;
      const w=svg.clientWidth,h=svg.clientHeight;
      const north=s.L<90||s.L>=270;
      const info=!s.tilt?'全年直射赤道':latitude(s.decl)+(north?' ↑ 向北':' ↓ 向南');
      if(readout.textContent!==info)readout.textContent=info;
      if(!w||!h)return;
      const key=[w,h,s.tilt].join('/');
      if(cache!==key){plot(w,h,s.tilt);cache=key}
      const d=s.day<80?s.day+365:s.day,x=project(d),y=s.tilt?mid-amp*s.decl/s.tilt:mid;
      svg.querySelector('#dayLine').setAttribute('d','M'+x+' '+(mid-amp-4)+'V'+(mid+amp+6));
      svg.querySelector('#directPoint').setAttribute('transform','translate('+x+' '+y+')');
      for(const el of svg.querySelectorAll('.seasonTick'))el.classList.toggle('today',Math.floor(d)===Number(el.dataset.t));
    };
  };
})();