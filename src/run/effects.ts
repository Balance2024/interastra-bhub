import * as T from 'three'
import {random,type Pose,type Ice,clamp} from './course.ts'
import type {Trace} from './recorder.ts'

// A translucent recording of the same vessel. Keep it out of the way when
// the two paths converge, and never use it for collisions.
export function ghostHull(geometry:T.BufferGeometry){
  const ghost=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{strength:{value:0}},depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec3 n,view;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        n=normalMatrix*normal;
        view=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float strength;
      varying vec3 n,view;
      void main(){
        float edge=pow(1.-abs(dot(normalize(n),normalize(view))),2.);
        float scan=.46+.54*smoothstep(-.5,.5,sin(gl_FragCoord.y*1.57));
        gl_FragColor=vec4(vec3(.192,.84,1.),(.056+.55*edge)*scan*strength);
      }`
  }))
  ghost.renderOrder=5
  const a=new T.Vector3(),b=new T.Vector3()
  function update(p:Pose,eye:T.Camera,other?:Trace){
    ghost.visible=false
    if(!other||other.s<p.s-24||other.s>p.s+490)return
    ghost.position.set(other.x-p.x,other.y-p.y,p.s-other.s)
    a.copy(ghost.position).project(eye)
    b.set(0,0,0).project(eye)
    const distance=Math.hypot((a.x-b.x)*innerWidth,(a.y-b.y)*innerHeight)/innerHeight
    const fade=T.MathUtils.smoothstep(distance,.14,.51)*T.MathUtils.smoothstep(other.s-p.s,-24,0)
    if(fade<.035)return
    ghost.material.uniforms.strength.value=fade*.86
    ghost.visible=true
  }
  return {ghost,update}
}

// The simulator cuts thrust and flings broken ice away from the contact
// point. Shapes are ballistic 3D shards rather than a screen flash.
export function fragments(compact:boolean){
  const count=compact?210:390
  const rng=random(375)
  const shape=new T.OctahedronGeometry(1)
  const mesh=new T.InstancedMesh(shape,new T.ShaderMaterial({
    vertexShader:`
      varying vec3 n;
      void main(){
        n=normalize(mat3(instanceMatrix)*normal);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 n;
      void main(){
        float sun=dot(n,normalize(vec3(-.84,.5,-.27)));
        vec3 col=vec3(.33,.62,.83)*(.65+.59*n.y)+vec3(1.,.78,.56)*max(0.,sun);
        gl_FragColor=vec4(col,1.);
      }`
  }),count)
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const matrix=new T.Matrix4(),rotation=new T.Euler(),size=new T.Vector3()
  const shards=Array.from({length:count},()=>{
    const a=rng()*Math.PI*2
    const speed=8+rng()**.76*121
    return {dx:Math.cos(a)*speed,dy:Math.sin(a)*speed,dz:(rng()-.19)*128,
      radius:.09+rng()**4*1.21,rate:rng()*19-9.5}
  })
  const flare=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthWrite:false,transparent:true,depthTest:false,blending:T.AdditiveBlending,
    uniforms:{level:{value:0}},
    vertexShader:`varying vec2 coord;
      void main(){
        coord=position.xy;
        vec4 centre=modelViewMatrix*vec4(0.,0.,0.,1.);
        centre.xy+=coord*79.;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform float level;
      void main(){
        float d=length(coord);
        float lit=exp(-d*6.)+exp(-d*14.)+.34*exp(-abs(coord.y)*92.)*exp(-d*3.);
        gl_FragColor=vec4(vec3(.61,.855,1.),lit*level);
      }`
  }))
  flare.frustumCulled=false;flare.renderOrder=11
  function draw(p:Pose,time:number,ice?:Ice,calm=false){
    mesh.visible=flare.visible=false
    if(!ice||time>2.35||calm)return
    mesh.visible=true
    const x=clamp(ice.x-p.x,-6,6)
    const y=clamp(ice.y-p.y,-2,2)
    const z=clamp(p.s-ice.s,-14,13)
    const t=time*.28+.37*(1-Math.exp(-time*1.6))
    const k=1-T.MathUtils.smoothstep(time,1.41,2.35)
    for(let i=0;i<count;i++){
      const r=shards[i],w=r.rate*t+i
      const s=r.radius*k
      rotation.set(w,w*1.4,.41*w)
      matrix.makeRotationFromEuler(rotation).scale(size.set(s,s*.44,s*(.93+Math.abs(r.rate)*.26)))
      matrix.setPosition(x+t*r.dx,y+t*r.dy,z+t*r.dz)
      mesh.setMatrixAt(i,matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
    flare.visible=time<.65
    flare.position.set(x,y,z)
    flare.material.uniforms.level.value=Math.exp(-time*8.)*1.2
  }
  return {mesh,flare,draw}
}
