/* 地球经纬网随球体自转。晨昏圈始终垂直于太阳光，观测点跟随地表。 */
(() => {
  'use strict';
  const T=THREE,V=T.Vector3,{line,path,geo,tag,place,rad}=EM, gold=0xffc25a, mint=0x62f6df;
  EM.makeGlobe=(parent,box)=>{
    const earth=EM.makePlanet(),grid=new T.Group(),axis=new T.Group(),light=new T.Group();
    parent.add(earth,light);earth.add(axis,grid);
    for(let i=0;i<12;i++)line(grid,path(u=>geo(u*180-90,i*30,1.003),96),0xaedafa,.28);
    for(const lat of [-60,-30,30,60])line(grid,path(u=>geo(lat,u*360,1.003)),0xaedafa,.3);
    line(grid,path(u=>geo(0,u*360,1.006)),mint,.84);
    const circles=[1,-1,1,-1].map((sign,i)=>{
      const circle=line(grid,path(u=>geo(0,u*360,1.005)),i<2?gold:0xaabbff,.82,.034);
      return (t)=>{
        const lat=(i<2?t:90-t)*sign*rad;
        circle.scale.setScalar(Math.cos(lat));circle.position.y=1.005*Math.sin(lat);
        circle.visible=t>.01;
      };
    });
    line(axis,[new V(0,-1.22,0),new V(0,1.25,0)],mint,1);
    const head=new T.Mesh(new T.ConeGeometry(.022,.064,18),new T.MeshBasicMaterial({color:mint}));
    head.position.y=1.23;axis.add(head);
    // 从北极上方看，地球自西向东逆时针旋转。
    const arrows=new T.Group();parent.add(arrows);
    for(let i=0;i<3;i++){
      const a=120*i, v=geo(0,a,1.108);
      line(arrows,path(u=>geo(0,a-82+82*u,1.108),48),mint,.82);
      const cone=new T.Mesh(new T.ConeGeometry(.021,.067,12),new T.MeshBasicMaterial({color:mint}));
      cone.position.copy(v);cone.quaternion.setFromUnitVectors(new V(0,1,0),geo(0,a+90));arrows.add(cone);
    }
    const term=line(light,path(u=>new V(Math.cos(2*Math.PI*u),Math.sin(2*Math.PI*u),0).multiplyScalar(1.005),240),0xffdf8d,.93);
    const rays=new T.Group(),sparks=[];light.add(rays);
    for(let i=-2;i<=2;i++){
      const y=i*.32,z=Math.sqrt(1-y*y);
      line(rays,[new V(0,y,z),new V(0,y,3.3)],gold,.44);
      const cone=new T.Mesh(new T.ConeGeometry(.014,.062,10),new T.MeshBasicMaterial({color:gold}));
      const spark=EM.glow(rays,gold,.105);
      spark.position.y=y;sparks.push({spark,z,i});
      cone.rotation.x=-Math.PI/2;cone.position.set(0,y,z+.19);rays.add(cone);
    }
    // 用昼弧和夜弧的长度解释极昼、极夜，在地球上标出北纬 70° 整条纬线。
    const loop=path(u=>geo(70,u*360,1.007),240);
    const hue=new T.BufferAttribute(new Float32Array(loop.length*3),3);
    const polar=line(earth,loop,0xffffff);
    polar.geometry.setAttribute('color',hue);polar.material.vertexColors=true;
    const dayColor=new T.Color(0xffcf5e),nightColor=new T.Color(0x6bcaff),localSun=new V();
    const marker=tag(box,'marker',''),sub=tag(box,'sub','');
    const subTxt=tag(box,'gold','太阳直射点'),point=tag(box,'mint','');
    const north=tag(box,'mint pole','北极'),south=tag(box,'pole','南极'),edge=tag(box,'gold','晨昏线');
    const check=(p,c)=>p.dot(c.position)>1.001;
    const cast=new T.Raycaster();
    function pick(x,y,camera){
      cast.setFromCamera({x,y},camera);
      const [hit]=cast.intersectObject(earth,false);if(!hit)return null;
      const v=earth.worldToLocal(hit.point).normalize();
      return [EM.clamp(Math.round(Math.asin(v.y)/rad*10)/10,-89,89),Math.round(Math.atan2(v.x,v.z)/rad*10)/10];
    }
    const pos=(s)=>geo(s.lat,s.lon).applyQuaternion(earth.quaternion);
    function render(s,camera){
      EM.orient(earth,s.L,s.tilt,s.lon,s.minute);
      const l=s.layers,sun=earth.userData.sun,mark=pos(s);
      polar.visible=s.lat===70;
      if(polar.visible){
        localSun.copy(sun).applyQuaternion(earth.quaternion.clone().invert());
        loop.forEach((v,i)=>{
          const c=v.dot(localSun)>=0?dayColor:nightColor;
          hue.setXYZ(i,c.r,c.g,c.b);
        });
        hue.needsUpdate=true;
      }
      light.rotation.y=s.L*rad;rays.visible=l.rays;term.visible=l.terminator;
      axis.visible=l.axis;grid.visible=l.grid;arrows.visible=l.spin;
      arrows.rotation.set(0,(s.L+20+(s.elapsed||0)*7)*rad,-s.tilt*rad,'ZXY');
      circles.forEach(f=>f(s.tilt));
      const n=geo(90,0,1.275).applyQuaternion(earth.quaternion);
      const v=camera.position.clone().normalize(), projected=sun.clone().cross(v).cross(sun).normalize();
      // 切向光点和方向标记独立于日期，时间暂停时只保留光流。
      for(const {spark,z,i} of sparks){
        const u=EM.mod((s.elapsed||0)*.44+i*.32,1);
        spark.position.z=z+(1-u)*1.77;spark.material.opacity=Math.sin(u*Math.PI)*.82;
      }
      // 取朝向相机的一段晨昏线，给南北极标记留出位置。
      const foot=projected.clone().applyAxisAngle(sun,.57);
      if(foot.y>projected.y)foot.copy(projected).applyAxisAngle(sun,-.57);
      if(point.textContent!==s.name)point.textContent=s.name;
      place(north,n,camera,axis.visible&&l.labels&&s.lat!==70&&n.dot(v)>-.57,0,-8);
      place(south,n.clone().negate(),camera,axis.visible&&l.labels&&n.dot(v)<.57,0,8);
      place(edge,foot,camera,l.labels&&l.terminator&&check(foot,camera)&&foot.distanceTo(mark)>.3,0,12);
      place(sub,sun,camera,check(sun,camera)&&sun.distanceTo(mark)>.05);
      place(subTxt,sun,camera,l.labels&&check(sun,camera)&&sun.distanceTo(mark)>.4,0,22);
      place(marker,mark,camera,check(mark,camera));
      place(point,mark,camera,l.labels&&check(mark,camera),0,-24);
    }
    const locate=s=>{
      EM.orient(earth,s.L,s.tilt,s.lon,s.minute);
      return pos(s);
    };
    return Object.assign(render,{pick,pos:locate});
  };
})();