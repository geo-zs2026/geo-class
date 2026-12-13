/* 黄道面为 XZ 平面，赤道面绕公共直径 Z 倾斜。沿交线看去即为真角。 */
(() => {
  'use strict';
  const T=THREE, V=T.Vector3, {line,tag,place,rad,path,degree}=EM;
  const mint=0x4cf5da, gold=0xffc458, white=0xf2fbff, coral=0xff8e68;
  const xy=(a,r)=>new V(Math.cos(a)*r,Math.sin(a)*r,0);
  const xz=(a,r)=>new V(Math.cos(a)*r,0,Math.sin(a)*r);
  function plane(parent,r,color) {
    const g=new T.Group();parent.add(g);
    const disk=new T.Mesh(new T.CircleGeometry(r,192),new T.MeshBasicMaterial({
      color,side:T.DoubleSide,depthWrite:false,transparent:true,opacity:.135,blending:T.AdditiveBlending
    }));
    disk.rotation.x=-Math.PI/2;g.add(disk);
    for(const f of [.53,.76,1])line(g,path(u=>xz(u*Math.PI*2,r*f)),color,f===1?1:.37);
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24;
      line(g,[xz(a,i%4===0?0:r*.966),xz(a,r)],color,i%4===0?.33:.65);
    }
    line(g,[new V(-r,0,0),new V(r,0,0)],color);
    return g;
  }
  function arc(parent,r,color) {
    const lineObj=line(parent,path(()=>new V(),64),color);
    lineObj.frustumCulled=false;
    const buf=lineObj.geometry.attributes.position;
    return (from,to)=>{
      for(let i=0;i<buf.count;i++){
        const a=from+(to-from)*i/(buf.count-1);
        buf.setXYZ(i,r*Math.cos(a),r*Math.sin(a),0);
      }
      buf.needsUpdate=true;
    };
  }
  EM.makeTilt=(parent,box)=>{
    const earth=EM.makePlanet();earth.scale.setScalar(.72);parent.add(earth);
    const ecl=plane(parent,1.87,gold), eq=plane(parent,1.68,mint);
    const spine=new T.Group(),cross=new T.Group(),wedge=new T.Group(),upper=new T.Group();
    parent.add(spine,cross,wedge,upper);
    line(spine,[new V(0,-1.52,0),new V(0,1.53,0)],mint);
    const arrow=new T.Mesh(new T.ConeGeometry(.035,.105,20),new T.MeshBasicMaterial({color:mint}));
    arrow.position.y=1.54;spine.add(arrow);
    const normal=line(parent,[new V(0,-1.37,0),new V(0,1.66,0)],white,.55,.043);
    line(cross,[new V(0,0,-1.96),new V(0,0,1.96)],white,1);
    for(const i of [-1,1]){
      const dot=new T.Mesh(new T.SphereGeometry(.024,12,8),new T.MeshBasicMaterial({color:white}));
      dot.position.z=i*1.68;cross.add(dot);
    }
    const first=arc(wedge,1.04,coral),second=arc(upper,.93,mint);
    const ring=line(earth,path(u=>EM.geo(0,360*u,1.006)),mint);
    const axis=tag(box,'mint','地轴'), angle=tag(box,'measure',''), complement=tag(box,'measure mint','');
    const ec=tag(box,'gold','黄道面'),equ=tag(box,'mint','赤道面'),inter=tag(box,'','两面交线');
    return (s,camera)=>{
      const t=s.tilt*rad,l=s.layers, both=l.ecliptic&&l.equator;
      const side=Math.abs(camera.position.z)/camera.position.length();
      EM.orient(earth,s.L,s.tilt,s.lon,s.minute);
      eq.rotation.z=spine.rotation.z=-t;
      eq.visible=ring.visible=l.equator;ecl.visible=l.ecliptic;
      spine.visible=l.axis;normal.visible=l.axis&&l.ecliptic&&t>.001;
      cross.visible=both&&t>.001;
      wedge.visible=both;upper.visible=l.axis&&l.ecliptic;
      first(Math.PI-t,Math.PI);second(0,Math.PI/2-t);
      const show=l.labels,measure=side>.72;
      const sign=camera.position.z>=0?1:-1;
      const flat=Math.abs(camera.position.y)/camera.position.length()<.12;
      const overlap=both&&t<.001;
      angle.textContent=degree(s.tilt);complement.textContent=degree(90-s.tilt);
      ec.textContent=overlap?'两面重合 · 0°':'黄道面';
      place(ec,xy(0,overlap?1.41:1.58),camera,show&&l.ecliptic,0,16);
      place(equ,xy(-t,1.51),camera,show&&l.equator&&!overlap,0,t<.25?-15:15);
      place(inter,new V(0,0,sign*1.83),camera,show&&cross.visible&&!flat&&side<.988,0,16);
      place(axis,xy(Math.PI/2-t,1.57),camera,show&&l.axis,0,-14);
      place(angle,xy(Math.PI-t/2,1.31),camera,show&&both&&measure&&!overlap,0,t<.23?-12:0);
      place(complement,xy((Math.PI/2-t)/2,1.2),camera,show&&upper.visible&&measure);
    };
  };
})();