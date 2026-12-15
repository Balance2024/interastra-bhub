import * as T from 'three'
import {Workshop,alloy,amber,charcoal,copper,dark,orange,pearl,steel} from './fabrication.ts'

// A pair of removable thrust pods, attached to the rear deck. Both plumes
// are real volumes in the vehicle frame and remain visible in the side shot.
export function jets(rover:T.Group,stripe=orange[0]){
  const mounts=new Workshop()
  const plasma=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,side:T.DoubleSide,
    uniforms:{now:{value:0},power:{value:0}},
    vertexShader:`
      uniform float now,power;
      varying vec2 v;
      varying vec3 normalV,ray;
      void main(){
        v=uv;
        float q=v.y;
        float pulse=sin(now*54.+q*21.)*.041+sin(now*77.-q*56.)*.034;
        float r=(1.+.48*sin(q*3.14)+pulse*q)*(1.-.98*q*q);
        vec3 p=vec3(position.x*r,(q*5.13)*(.09+power*.91),position.z*r);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        normalV=normalMatrix*normal;ray=-mv.xyz;
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader:`
      varying vec2 v;
      varying vec3 normalV,ray;
      uniform float now,power;
      void main(){
        float fade=pow(1.-v.y,1.17);
        float facing=abs(dot(normalize(normalV),normalize(ray)));
        float bands=.8+.19*sin(pow(v.y+.035,.71)*45.-now*2.1);
        float noise=.84+.16*sin(6.283*v.x*13.+36.*v.y-now*29.);
        vec3 tint=mix(vec3(.016,.22,1.),vec3(.22,.71,1.),bands*fade);
        tint+=vec3(1.,.93,.72)*exp(-v.y*8.)*2.7;
        gl_FragColor=vec4(tint,(.79+.25*facing)*fade*noise*power);
      }
    `
  })
  const plume=new T.CylinderGeometry(.25,.25,1,40,42,true)
  const core=new T.MeshBasicMaterial({color:0x8be9ff,toneMapped:false,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
  const throats=new T.Group()
  const halo=document.createElement('canvas')
  halo.width=halo.height=96
  const paint=halo.getContext('2d')!,bloom=paint.createRadialGradient(48,48,0,48,48,48)
  bloom.addColorStop(0,'#ffffff')
  bloom.addColorStop(.21,'#ffffff8a')
  bloom.addColorStop(.5,'#ffffff2f')
  bloom.addColorStop(1,'#ffffff00')
  paint.fillStyle=bloom;paint.fillRect(0,0,96,96)
  const glow=new T.SpriteMaterial({map:new T.CanvasTexture(halo),color:0x38b5ff,
    blending:T.AdditiveBlending,toneMapped:false,depthWrite:false,transparent:true})
  for(const side of [-1,1]){
    const x=side*.735,y=.865
    mounts.box(steel,x,.673,1.64,.62,.48,1.14,.094)
    mounts.box(dark,x,y,1.52,.81,.62,1.24,.17)
    mounts.cyl(pearl,x,y,1.75,.409,.98,'z',24)
    mounts.cyl([stripe,.24,.35,0],x,y,1.78,.423,.28,'z',24)
    mounts.cyl(charcoal,x,y,2.26,.386,.33,'z',24,.282)
    mounts.cyl(steel,x,y,2.54,.227,.39,'z',24,.351)
    mounts.cyl(dark,x,y,2.742,.322,.018,'z',32)
    mounts.hoop(alloy,x,y,2.748,.343,.028,'z',32)
    mounts.hoop(copper,x,y,2.397,.286,.055,'z',24)
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      const point=(r:number,z:number)=>new T.Vector3(x+r*Math.sin(a),y+r*Math.cos(a),z)
      mounts.rod(i%2?charcoal:alloy,point(.228,2.4),point(.351,2.73),.02,6)
      mounts.rod(i%3?steel:amber,point(.424,1.98),point(.424,2.19),.026,6)
    }
    mounts.hoop(amber,x,y,2.754,.247,.014,'z',32)
    const throat=new T.Mesh(new T.CircleGeometry(.272,32),core)
    throat.position.set(x,y,2.76)
    const jet=new T.Mesh(plume,plasma)
    jet.rotation.x=Math.PI*.5;jet.position.copy(throat.position)
    jet.frustumCulled=false
    const flare=new T.Sprite(glow)
    flare.position.copy(throat.position);flare.position.z+=.17
    flare.scale.set(1.74,1.8,1)
    throats.add(throat,jet,flare)
  }
  rover.add(mounts.mesh(),throats)
  return (time:number,power:number)=>{
    throats.visible=power>.012
    plasma.uniforms.now.value=time
    plasma.uniforms.power.value=power
    core.opacity=power*2.7
    glow.opacity=power*(1.1+Math.sin(time*46)*.065)
  }
}
