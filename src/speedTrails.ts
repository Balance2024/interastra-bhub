import * as T from 'three'
import {light,type Flight} from './flight.ts'

// A brief optical effect over the catalogue. Each filament follows a great
// circle from the velocity apex towards the opposite point. Project its two
// rays in the current camera before widening the ribbon by a few pixels.
// Only the optical thickness is camera-relative. Looking out the side shows
// a lateral sweep, while looking aft shows the trails drawing together.
export function speedTrails(scene:T.Scene){
  const count=2584
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  geometry.instanceCount=count
  const poles=new Float32Array(3*count),seeds=new Float32Array(4*count)
  let n=47429
  const random=()=>(n=n*16807%2147483647)/2147483647
  for(let j=0;j<count;j++){
    const y=2*random()-1,r=Math.sqrt(1-y*y),a=random()*2*Math.PI
    poles.set([r*Math.cos(a),y,r*Math.sin(a)],j*3)
    seeds.set([random(),random(),random(),random()],j*4)
  }
  geometry.setAttribute('pole',new T.InstancedBufferAttribute(poles,3))
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
  const uniforms={
    axis:{value:new T.Vector3()},phase:{value:0},rush:{value:0},crest:{value:0},resolution:{value:1}
  }
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      attribute vec3 pole;
      attribute vec4 seed;
      uniform vec3 axis;
      uniform float phase,rush,crest,resolution;
      varying vec3 tint;
      varying vec3 local;
      void main(){
        vec3 side=cross(axis,pole);
        float separation=length(side);
        side/=max(.00001,separation);
        // Independent angular speeds give a mix of near and far streaks.
        float rate=.168+.354*seed.y;
        float angle=3.14159265*fract(seed.x+phase*rate);
        float spread=sin(angle);
        float arc=spread*(.097+.537*seed.y+.173*crest)*rush*sqrt(rush);
        mat3 view=mat3(viewMatrix);
        vec3 tail=view*(axis*cos(angle-arc)+side*sin(angle-arc));
        vec3 head=view*(axis*cos(angle)+side*spread);
        // Clip before perspective division, including when turning past
        // a streak during a departure. Never project a ray through the eye.
        if(min(head.z,tail.z)>-.12||separation<.002){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        if(head.z>-.12)head=mix(tail,head,(-.12-tail.z)/(head.z-tail.z));
        if(tail.z>-.12)tail=mix(head,tail,(-.12-head.z)/(tail.z-head.z));
        vec2 a=tail.xy/-tail.z,b=head.xy/-head.z,along=b-a;
        float extent=length(along);
        vec2 normal=vec2(-along.y,along.x)/max(.000001,extent);
        float density=resolution*.5*projectionMatrix[1][1];
        float pixel=clamp(sqrt(resolution/1080.),.82,1.85);
        float flux=seed.z*seed.z*seed.z;
        float radius=(.67+.96*flux+.31*seed.y)*pixel*(1.+.48*crest);
        vec2 slope=mix(a,b,position.x)+normal*(position.y*radius*3.8/density);
        // Keep true depth testing behind all the worlds, in front of the sky.
        gl_Position=projectionMatrix*vec4(vec3(slope,-1.)*24000.,1.);
        local=vec3(position.x,position.y*3.8,(1.-position.x)*extent*density/radius);
        float strength=rush*smoothstep(.028,.27-.14*crest,spread)*smoothstep(.002,.094,separation);
        vec3 hue=mix(vec3(.25,.54,1.),vec3(.91,.96,1.),seed.w);
        tint=hue*strength*(.134+1.56*flux)*(.67+.52*seed.y)*(1.+1.27*crest);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying vec3 local;
      void main(){
        float u=local.x;
        float y=local.y/(.42+.58*u);
        float core=exp(-1.25*y*y);
        float haze=.149*exp(-.198*y*y);
        float flare=exp(-.19*local.z*local.z);
        float fade=smoothstep(0.,1.4,local.z)*u*(.24+.76*u);
        vec3 color=mix(tint*vec3(.39,.63,1.),tint,u);
        gl_FragColor=vec4(color*(core*(1.+.92*flare)+haze)*fade,1.);
      }`
  }))
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.renderOrder=0
  scene.add(mesh)
  const start=new T.Vector3()
  return (f:Flight,height:number,rush:number,crest=0)=>{
    const trip=f.trip
    mesh.visible=!!trip&&rush>.001&&f.velocity.lengthSq()>1
    if(!trip||!mesh.visible)return
    uniforms.axis.value.copy(f.velocity).normalize()
    // Age plus light-seconds from departure gives acceleration without
    // integrating a second clock or advancing twice in a camera dissolve.
    start.fromArray(trip.legs[0].from)
    uniforms.phase.value=.58*(f.t-trip.start)+.89*f.position.distanceTo(start)/light
    uniforms.rush.value=Math.min(1,rush)
    uniforms.crest.value=crest
    uniforms.resolution.value=height
  }
}
