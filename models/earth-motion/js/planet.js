/* 所有场景共享同一组纹理与姿态变换，昼夜边界由表面法向和光照方向确定。 */
(() => {
  'use strict';
  const T=THREE, {rad}=EM, V=T.Vector3;
  const loader=new T.TextureLoader();
  const pictures=['day','night'].map(k=>loader.load(EARTH_TEXTURES[k]));
  const unit=new T.SphereGeometry(1,128,88);
  const pole=new V(0,1,0), up=new V(0,0,1), q=new T.Quaternion();
  function geo(lat,lon,r=1){
    const a=lat*rad,b=lon*rad;
    return new V(Math.sin(b)*Math.cos(a),Math.sin(a),Math.cos(b)*Math.cos(a)).multiplyScalar(r);
  }
  function orient(mesh,L,tilt,lon,minute) {
    const l=L*rad, t=tilt*rad;
    const noon=Math.atan2(Math.sin(l)*Math.cos(t),Math.cos(l));
    mesh.quaternion.setFromAxisAngle(up,-t).multiply(q.setFromAxisAngle(pole,noon+(minute/4-180-lon)*rad));
    mesh.userData.sun.set(Math.sin(l),0,Math.cos(l));
  }
  const vert=`varying vec3 vN; varying vec3 vD; varying vec3 localN;
    void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      vN=normalize(mat3(modelMatrix)*normal); vD=cameraPosition-w.xyz;localN=normal;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`;
  function makePlanet(){
    const sun=new V(1,0,0);
    const mat=new T.ShaderMaterial({
      uniforms:{dayMap:{value:pictures[0]},nightMap:{value:pictures[1]},sun:{value:sun}},
      vertexShader:vert,fragmentShader:`
      uniform sampler2D dayMap,nightMap;uniform vec3 sun;
      varying vec3 vN;varying vec3 localN;varying vec3 vD;
      void main(){
        vec3 n=normalize(vN),f=normalize(localN),v=normalize(vD);
        vec2 uv=vec2(atan(f.x,f.z)*0.159154943+0.5,asin(clamp(f.y,-1.,1.))*0.318309886+0.5);
        vec3 a=texture2D(dayMap,uv).rgb,b=texture2D(nightMap,uv).rgb;
        float s=dot(n,sun),rim=1.-max(0.,dot(n,v));
        float ocean=smoothstep(.015,.105,a.b-a.r);
        vec3 water=vec3(.018,.22,.39)+a*vec3(.49,.87,.75);
        vec3 day=mix(pow(a,vec3(.83))*vec3(1.04,1.15,1.08),water,ocean);
        float spec=pow(max(dot(reflect(-sun,n),v),0.),36.);
        day=day*(.65+.48*sqrt(max(s,0.)))+vec3(.57,.73,.74)*spec*ocean*.52;
        vec3 night=b*vec3(.65,.68,.81)+vec3(.007,.029,.071)+max(vec3(0.),b-.18)*vec3(1.28,.9,.34);
        night+=a*vec3(.052,.083,.14);
        vec3 col=mix(night,day,smoothstep(-.12,.12,s));
        col+=vec3(1.,.39,.08)*exp(-abs(s)*21.)*.26;
        col+=vec3(.16,.62,1.)*pow(rim,3.)*(.40+.55*smoothstep(-.25,.3,s));
        col+=vec3(.3,.6,1.)*pow(rim,10.)*.64;
        gl_FragColor=vec4(col,1.);
      }`});
    const mesh=new T.Mesh(unit,mat); mesh.userData.sun=sun;
    const atm=new T.Mesh(unit,new T.ShaderMaterial({vertexShader:vert,side:T.BackSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{sun:{value:sun}},fragmentShader:`
        varying vec3 vN; varying vec3 vD; uniform vec3 sun;
        void main(){vec3 n=normalize(vN);float d=abs(dot(n,normalize(vD)));
          float a=pow(smoothstep(.0,.36,d),3.)*(.26+.74*smoothstep(-.6,.45,dot(n,sun)));
          gl_FragColor=vec4(.12,.59,1.,.66*a);}
      `}));
    atm.scale.setScalar(1.065);mesh.add(atm);
    return mesh;
  }
  function line(parent,points,color,opacity=1,dash=0){
    const mat=dash?new T.LineDashedMaterial({color,dashSize:dash,gapSize:dash*.66}):new T.LineBasicMaterial({color});
    mat.transparent=true;mat.opacity=opacity;mat.depthWrite=false;
    const m=new T.Line(new T.BufferGeometry().setFromPoints(points),mat);
    if(dash)m.computeLineDistances();parent.add(m);return m;
  }
  function path(fn,n=160){return Array.from({length:n+1},(_,i)=>fn(i/n))}
  function glow(parent,color,size){
    const c=document.createElement('canvas'); c.width=c.height=128;
    const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
    for(const [p,a] of [[0,1],[.08,.92],[.2,.42],[.48,.095],[1,0]])g.addColorStop(p,'rgba(255,255,255,'+a+')');
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
    const sp=new T.Sprite(new T.SpriteMaterial({color,map:new T.CanvasTexture(c),blending:T.AdditiveBlending,depthWrite:false,transparent:true}));
    sp.scale.set(size,size,1);parent.add(sp);return sp;
  }
  function tag(box,cls,txt,click){
    const e=document.createElement(click?'button':'span');
    e.className='pin '+cls;e.textContent=txt;box.appendChild(e);if(click)e.onclick=click;
    return e;
  }
  function place(el,pos,camera,show=true,dx=0,dy=0){
    if(!show){el.hidden=true;return}
    const p=pos.clone().project(camera);
    el.hidden=Math.abs(p.z)>1||Math.abs(p.x)>1.02||Math.abs(p.y)>1.02;
    if(el.hidden)return;
    el.style.left=(50+p.x*50)+'%';el.style.top=(50-p.y*50)+'%';
    el.style.transform='translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px))';
  }
  Object.assign(EM,{geo,orient,makePlanet,line,path,glow,tag,place});
})();