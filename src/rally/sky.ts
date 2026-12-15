import * as T from 'three'
import {noise} from './terrain.ts'
export const sun=new T.Vector3(-1,.356,.567).normalize()

export function reflection(renderer:T.WebGLRenderer){
  // Satin panels reflect a broad, pitted ground plane beneath a black sky.
  const w=512,h=256,data=new Uint16Array(w*h*4)
  for(let i=0;i<w;i++)for(let j=0;j<h;j++){
    const u=i/w,v=j/h
    const ridge=.519+.022*noise(u*28,55)+.01*noise(u*67,18)+.005*noise(u*155,4)
    const d=1+Math.cos(2*Math.PI*(u-.32))*.52
    const soil=.1+.055*noise(u*87,v*65)+.075*noise(34*u,v*21)
    let reflectance=v<ridge?soil*d:.008
    reflectance+=.118*Math.exp(-Math.abs(v-ridge)*94)*d
    for(let k=0;k<4;k++)data[(j*w+i)*4+k]=T.DataUtils.toHalfFloat(k===3?1:reflectance*(v<ridge?[1,.954,.916][k]:[.55,.85,1.4][k]))
  }
  const tex=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
  tex.mapping=T.EquirectangularReflectionMapping;tex.needsUpdate=true
  const pm=new T.PMREMGenerator(renderer),result=pm.fromEquirectangular(tex)
  tex.dispose();pm.dispose()
  return result.texture
}

export async function sky(moonshot=false){
  const loader=new T.TextureLoader()
  const [land,weather,cities]=await Promise.all(['blue/overview.jpg','clouds.jpg','2k_earth_nightmap.jpg'].map(f=>loader.loadAsync('/maps/'+f)))
  for(const map of [land,weather,cities])map.wrapS=T.RepeatWrapping
  const uniforms={
    projection:{value:new T.Matrix4()},rotation:{value:new T.Matrix3()},lightDir:{value:sun},
    land:{value:land},weather:{value:weather},cities:{value:cities}
  }
  // Like Saturn Run, a fixed training sky uses an illustrated angular size,
  // with the day/night terminator facing the same sun as the rover.
  const dome=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:false,uniforms,
    vertexShader:`
      uniform mat4 projection;
      uniform mat3 rotation;
      varying vec3 ray;
      void main(){
        ray=rotation*(projection*vec4(position.xy,0.,1.)).xyz;
        gl_Position=vec4(position.xy,.99999,1.);
      }
    `,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 lightDir;
      uniform sampler2D land,weather,cities;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1511,.1553,.1326));
        q+=dot(q,q.yzx+31.32);
        return fract((q.x+q.y)*q.z);
      }
      float star(vec2 p,float size){
        vec2 i=floor(p);
        vec2 d=fract(p)-.19-.62*vec2(hash(i+2.),hash(i-55.3));
        return exp(-dot(d,d)*size)*smoothstep(.977,1.,hash(i-4.1));
      }
      vec3 planet(vec3 ray,vec3 earth,float radius,float ratio){
        float z=sqrt(max(0.,1.-ratio*ratio));
        vec3 normal=normalize((ray-earth*dot(ray,earth))/radius-z*earth);
        float lit=dot(normal,lightDir);
        float day=smoothstep(-.12,.28,lit);
        vec3 q=normal;
        q.xy=mat2(.934,-.357,.357,.934)*q.xy;
        q.yz=mat2(.985,.175,-.175,.985)*q.yz;
        vec2 uv=vec2(.503+atan(q.x,q.z)*.15915494,.5+asin(clamp(q.y,-1.,1.))*.31831);
        vec3 albedo=texture2D(land,uv).rgb;
        float cover=texture2D(weather,uv).r;
        float lights=texture2D(cities,uv).r;
        float cloud=smoothstep(.03,.8,cover);
        float sea=1.-smoothstep(.08,.32,albedo.r);
        vec3 ground=mix(albedo*vec3(1.22,1.27,1.32),vec3(.026,.203,.431),sea*.91);
        float gleam=pow(max(0.,dot(reflect(lightDir,normal),ray)),42.);
        ground+=vec3(.72,.64,.46)*gleam*sea;
        vec3 surface=mix(ground,vec3(1.,1.,1.),cloud*.98);
        vec3 sky=vec3(.19,.53,1.)*pow(1.-z,2.1);
        vec3 night=vec3(.008,.016,.034)+vec3(1.,.585,.234)*pow(lights,1.3)*.7*(1.-cloud);
        vec3 c=mix(night,surface*(.46+.73*sqrt(max(0.,lit))),day);
        c+=sky*(.16+1.05*day);
        c+=vec3(.79,.52,.31)*exp(-abs(lit)*18.)*day*.55;
        return c;
      }
      void main(){
        vec3 d=normalize(ray);
        vec2 p=vec2(atan(d.x,-d.z),asin(d.y));
        float pin=.61*star(p*82.,107.)+.34*star(p*151.,59.);
        vec3 c=vec3(.006,.012,.025)+vec3(.70,.80,1.)*pin;
        vec3 earth=normalize(vec3(${moonshot?'.166,.214':'.241,.206'},-1.));
        float radius=${moonshot?'.133':'.058'};
        float r=length(cross(earth,d))/radius;
        float aa=max(.001,fwidth(r)*.52);
        if(dot(d,earth)>0.){
          if(r<1.+aa)c=mix(c,planet(d,earth,radius,r),1.-smoothstep(1.-aa,1.+aa,r));
          float side=smoothstep(-.055,.057,dot(d-earth,lightDir));
          c+=(.04+side)*vec3(.22,.58,1.)*(.55*exp(-abs(1.-r)*55.)+.11*exp(-abs(1.-r)*8.));
        }
        gl_FragColor=vec4(c,1.);
      }
    `
  }))
  dome.frustumCulled=false;dome.renderOrder=-100
  return {dome,update(eye:T.PerspectiveCamera){
    uniforms.projection.value.copy(eye.projectionMatrixInverse)
    uniforms.rotation.value.setFromMatrix4(eye.matrixWorld)
  }}
}
