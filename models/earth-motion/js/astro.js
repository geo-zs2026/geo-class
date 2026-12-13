/* 地理量统一用度。日期为平年日序，时刻为所选经度的地方太阳时（分钟）。 */
window.EM = (() => {
  'use strict';
  const rad = Math.PI / 180, normal = 23 + 26/60;
  const mod = (x,p) => (x%p+p)%p, clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const terms = [[80,'春分'],[172,'夏至'],[266,'秋分'],[356,'冬至']];
  // 采用分段匀角速近似，保证二分二至严格落在教学用的典型日期。
  function longitude(day) {
    const d = mod(day-80,365)+80, marks = [80,172,266,356,445];
    let i=0; while (d>=marks[i+1]) i++;
    return (i+(d-marks[i])/(marks[i+1]-marks[i]))*90;
  }
  function solar(lat,decl,minute) {
    const p=lat*rad, d=decl*rad, h=(minute/4-180)*rad;
    const a=Math.sin(p)*Math.sin(d), b=Math.cos(p)*Math.cos(d);
    const alt=Math.asin(clamp(a+b*Math.cos(h),-1,1))/rad;
    const east=-Math.cos(d)*Math.sin(h), north=Math.sin(d)*Math.cos(p)-Math.cos(d)*Math.cos(h)*Math.sin(p);
    const az=mod(Math.atan2(east,north)/rad,360);
    const omega=Math.acos(clamp(-a/b,-1,1))/rad;
    const length=omega*2/15, polar=length===24 || length===0;
    return {alt,az,length,noon:90-Math.abs(lat-decl),rise:polar?null:720-omega*4,set:polar?null:720+omega*4};
  }
  function date(d) {
    const m=new Date(Date.UTC(2025,0,Math.floor(d)));
    return (m.getUTCMonth()+1)+'月'+m.getUTCDate()+'日';
  }
  const pad=n=>('0'+n).slice(-2);
  function clock(t) { const v=mod(Math.round(t),1440);return pad(Math.floor(v/60))+':'+pad(v%60); }
  function degree(t) {const min=Math.round(Math.abs(t)*60);return Math.floor(min/60)+'°'+(min%60?pad(min%60)+'′':'')}
  function latitude(t){return Math.abs(t)<1/120?'赤道':degree(t)+(t>0?'N':'S')}
  function derive(s) {
    // 过去约百万年的近似范围。年内保持不变，按角分对比不同地质时期。
    // 零度仅用于独立的假设实验，不属于万年尺度的自然变幅。
    if(s.tilt!==0)s.tilt=clamp(Math.round(s.tilt*60),1326,1470)/60;
    s.L=longitude(s.day);
    s.decl=Math.asin(Math.sin(s.tilt*rad)*Math.sin(s.L*rad))/rad;
    s.solar=solar(s.lat,s.decl,s.minute);
    s.subLon=mod(s.lon+180-s.minute/4+180,360)-180;
  }
  return {rad,normal,mod,clamp,terms,longitude,solar,date,clock,degree,latitude,derive};
})();