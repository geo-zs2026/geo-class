/* 下降镜头。两台相机各自实时渲染，同一时刻的地球与地面在北京的投影位置衔接。 */
(() => {
  'use strict';
  const T=THREE, V=T.Vector3;
  const phase=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
  EM.makeDescent=(renderer,scene,views)=>{
    const globe=views.globe,ground=views.ground;
    const outside=new T.PerspectiveCamera(),inside=new T.PerspectiveCamera();
    const size=new T.Vector2(),screen=new T.Scene(),lens=new T.OrthographicCamera(-1,1,1,-1,0,2);
    const take=()=>new T.WebGLRenderTarget(1,1,{depthBuffer:true,stencilBuffer:false});
    const sky=take(),land=take();
    const material=new T.ShaderMaterial({
      uniforms:{space:{value:sky.texture},surface:{value:land.texture},progress:{value:0},aspect:{value:1}},
      depthTest:false,depthWrite:false,
      vertexShader:`varying vec2 coord;
        void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`varying vec2 coord;
        uniform sampler2D space,surface;
        uniform float progress,aspect;
        void main(){
          vec2 p=(coord-.5)*vec2(aspect,1.);
          float r=length(p);
          // 地面由中心缓慢显露，过渡中段保留少量暖色大气散射。
          float delay=.26*smoothstep(.04,.69,r);
          float k=smoothstep(delay,.74+delay,progress);
          vec4 a=texture2D(space,coord),b=texture2D(surface,coord);
          vec4 c=mix(a,b,k);
          float veil=sin(progress*3.14159);
          vec3 haze=mix(vec3(.19,.42,.61),vec3(1.,.69,.38),smoothstep(.25,.9,coord.y));
          float density=.32*veil*veil*exp(-2.2*r*r);
          gl_FragColor=vec4(mix(c.rgb,haze,density),mix(c.a,1.,density));
        }`
    });
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
    quad.frustumCulled=false;screen.add(quad);
    // 预先编译地面材质，避免进入叠化段时才创建模型。
    const warm=()=>{
      const active=globe.group.visible;
      globe.group.visible=false;ground.group.visible=true;
      renderer.compile(scene,inside);
      ground.group.visible=false;globe.group.visible=active;
      renderer.compile(screen,lens);
    };
    function render(s,camera,t,reduced){
      const p=phase(t,5.1,9.5);
      const ratio=Math.min(1,camera.aspect),d1=globe.dist/ratio,d2=ground.dist/ratio*(camera.aspect<1.1?1.11:1);
      outside.copy(camera);inside.copy(camera);
      const align=reduced?0:phase(t,.65,6.1);
      const zoom=reduced?0:phase(t,1.45,9);
      const target=globe.render.pos(s);
      // 先对准观测点，再沿当地的天顶方向接近，避免观测点从画面侧边滑走。
      outside.position.copy(EM.geo(12,158)).lerp(target,align).normalize()
        .multiplyScalar(1+(d1-1)*Math.pow(.165,zoom));
      const tilt=reduced?1:phase(t,5.1,14.5);
      const settle=reduced?1:phase(t,5.1,12);
      const turn=reduced?1:phase(t,5.1,17);
      inside.position.set(7-3.4*turn,15.3-10.3*tilt,8.2+2*turn).normalize()
        .multiplyScalar(d2*(1.45-.45*settle));
      for(const cam of [outside,inside]){cam.lookAt(0,0,0);cam.updateMatrixWorld()}
      camera.copy(s.view==='globe'?outside:inside);
      // 先淡出太空标注，再在相机落稳时逐项看清日影。
      globe.box.style.opacity=1-phase(t,2.6,5.45);
      ground.box.style.opacity=phase(t,8.35,10.55);
      if(p<=0||p>=1){
        const active=p<=0?globe:ground;
        active.render(s,camera);renderer.render(scene,camera);
        return;
      }
      renderer.getDrawingBufferSize(size);
      sky.setSize(size.x,size.y);land.setSize(size.x,size.y);
      function shot(view,cam,buffer){
        globe.group.visible=view===globe;ground.group.visible=view===ground;
        renderer.setRenderTarget(buffer);view.render(s,cam);renderer.render(scene,cam);
      }
      shot(globe,outside,sky);shot(ground,inside,land);
      globe.group.visible=s.view==='globe';ground.group.visible=!globe.group.visible;
      renderer.setRenderTarget(null);
      material.uniforms.progress.value=p;material.uniforms.aspect.value=camera.aspect;
      renderer.render(screen,lens);
    }
    return {render,warm,release(){
      sky.dispose();land.dispose();quad.geometry.dispose();material.dispose();
      globe.box.style.opacity=ground.box.style.opacity='';
    }};
  };
})();