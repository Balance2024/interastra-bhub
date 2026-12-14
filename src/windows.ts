import * as T from 'three'
import {Vector3 as V} from 'three'
import {basis,lightSource} from './system.ts'
import {ringBands} from './planetShaders.ts'
import {belts} from './world.ts'
import {surfaceGrain} from './finish.ts'
import {Flight,center,bodies} from './flight.ts'

// Reflection rays in the pressure glazing use the same Sun, attitude, texture
// orientation and angular planet radius as the unobstructed flight view.
export function glazing(textures:T.Texture[],clouds:{value:T.Texture},night:{value:T.Texture}){
  const uniforms={
    factory:{value:true},grain:{value:surfaceGrain()},clouds,night,figure:{value:new V(1,1,1)},belts:{value:belts},solar:{value:new V()},body:{value:new V()},fraction:{value:0},sunlit:{value:1},
    toBody:{value:new T.Matrix3()},albedo:{value:textures[0]},world:{value:0}
  }
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,side:T.FrontSide,depthWrite:false,
    vertexShader:`
      varying vec3 local;
      varying vec2 pane;
      varying vec3 N;
      varying vec3 eye;
      void main(){
        pane=uv;
        local=(modelMatrix*vec4(position,1.)).xyz;
        N=(vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
        eye=cameraPosition-local;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:ringBands+`
      varying vec3 local;varying vec3 N;varying vec3 eye;varying vec2 pane;
      uniform bool factory;uniform vec3 solar;uniform vec3 body;uniform vec3 figure;uniform float fraction;uniform float sunlit;
      uniform sampler2D grain;uniform sampler2D clouds;uniform sampler2D night;uniform sampler2D albedo;uniform mat3 toBody;uniform int world;
      void main(){
        vec3 v=normalize(eye),n=normalize(N);
        // A shallow crown in the laminate breaks up long straight highlights.
        float span=clamp(abs(n.z),0.,1.);
        if(factory)n=normalize(n+vec3(span*.016*local.x,(local.y-.71)*.024,(1.-span)*.004*(local.z+10.)));
        vec2 rivet=min(pane,1.-pane);
        float vertical=abs(local.x)<.42?1.:rivet.x;
        float rim=factory?min(vertical*1.42,rivet.y):.5;
        float border=exp(-rim*24.);
        vec2 uvPane=abs(n.x)>abs(n.z)?vec2(local.z+17.,local.y):local.xy;
        vec3 abrasion=texture2D(grain,uvPane*.197).rgb-.5;
        vec2 ripple=texture2D(grain,uvPane*.0033).rg-.5;
        vec3 tangent=normalize(cross(vec3(.01,1.,.03),n));
        vec3 bitangent=cross(n,tangent);
        n=normalize(n+(tangent*ripple.x+bitangent*ripple.y)*.0036);
        // A very slight roll towards the edge gasket catches a rim of
        // sunlight when a view moves between the side and front glazing.
        float turn=sign(.5-pane.y)*exp(-rivet.y*32.);
        float widthwise=sign(local.x)*sign(.5-pane.x)*exp(-vertical*29.);
        if(factory)n=normalize(n+.057*(bitangent*turn+tangent*widthwise)*border);
        vec3 ray=reflect(-v,n);
        vec3 reflectedRay=toBody*ray,center=toBody*body;
        vec3 axis=reflectedRay/figure,focus=center/figure;
        float a=dot(axis,axis),b=dot(axis,focus);
        float d=b*b-a*(dot(focus,focus)-fraction*fraction);
        float hit=d>0.&&b>0.?(b-sqrt(d))/a:3.;
        float viewCos=clamp(abs(dot(n,v)),0.,1.);
        float fres=pow(1.-viewCos,3.);
        float glancing=pow(1.-viewCos,1.53);
        vec3 c=vec3(.0023,.0041,.0073);
        float bright=pow(max(0.,dot(solar,ray)),56.);
        float angle=clamp(dot(solar,ray),.0,1.);
        float corona=pow(angle,11.)*.084+pow(angle,248.)*2.47;
        float scuff=abs(abrasion.b)*.59+abs(abrasion.g)*.072;
        vec3 spec=vec3(1.32,.78,.39)*(bright*.73+11.4*pow(bright,18.)+corona)*sunlit*(1.+scuff);
        spec+=vec3(.052,.031,.012)*pow(max(0.,dot(n,solar)),1.31)*scuff*sunlit;
        float halfAngle=max(0.,dot(n,normalize(solar+v+vec3(.00001))));
        float facet=pow(halfAngle,280.)+.295*pow(halfAngle,32.);
        float reach=smoothstep(-.042,.107,dot(n,solar));
        float coating=pow(max(0.,dot(n,solar)),1.74);
        spec+=sunlit*reach*vec3(1.,.66,.359)*facet*(.038+.379*fres+1.53*border);
        // Long oblique paths through the laminate pick up a subtle
        // cool haze in sunlight. Fine finish variation follows the sheet.
        vec2 detail=texture2D(grain,uvPane*vec2(.073,.011)).rg-.5;
        float oil=.5+.5*sin(13.*viewCos+1.08*ripple.x+.76*ripple.y);
        vec3 film=mix(vec3(.016,.026,.05),vec3(.021,.045,.057),oil);
        c+=film*(.146+1.42*glancing+.61*border)*(.51+.47*coating*sunlit);
        c+=sunlit*coating*vec3(.008,.007,.005)*(.46+.36*detail.r+.48*detail.g);
        if(world==0&&b>0.){
          float edge=abs(length(cross(axis,focus))*inversesqrt(a)-fraction)/max(.0001,fraction);
          vec3 skim=normalize(b*ray-body);
          float air=.141+.859*smoothstep(-.48,.068,dot(skim,solar));
          c+=vec3(.126,.351,.596)*air*(exp(-edge*177.)+.41*exp(-edge*33.)+.066*exp(-edge*6.));
        }
        if(hit<2.){
          vec3 l=normalize(hit*axis-focus);
          vec3 norm=normalize((l/figure)*toBody);
          vec2 uv=vec2(.5+atan(-l.z,l.x)/6.283185,.5+asin(clamp(l.y,-1.,1.))/3.141593);
          vec3 map=texture2D(albedo,uv).rgb;
          float light=smoothstep(-.51,.46,dot(norm,solar));
          c+=map*map*.41*(.16+.84*light);
          if(world==0){
            float cloud=texture2D(clouds,uv).r;
            c+=vec3(.019,.061,.146)*(.27+.74*light+.33*pow(1.-abs(dot(norm,ray)),3.));
            c+=cloud*vec3(.303,.326,.364)*(.132+.868*light);
            c+=texture2D(night,uv).rgb*vec3(.495,.253,.102)*(1.-light);
          }
        }
        if(world==7&&abs(reflectedRay.y)>.0001){
          float t=center.y/reflectedRay.y;
          if(t>0.&&t<hit){
            vec3 p=(reflectedRay*t-center)/fraction;
            vec2 band=ringIce(length(p),abs(reflectedRay.y));
            vec3 sunlight=normalize((toBody*solar)/figure);
            p/=figure;
            float shadow=smoothstep(.98,1.02,length(p-sunlight*min(0.,dot(p,sunlight))));
            c=mix(c,vec3(.38,.337,.284)*band.y*(.19+.81*shadow),band.x);
          }
        }
        c+=vec3(.012,.016,.024)*fres;
        // Blue multilayer film at a grazing angle. At normal incidence
        // leave the actual instrument lighting legible through the canopy.
        c*=vec3(.869,.829,.72)*(.837+.507*fres);
        c+=vec3(.006,.004,.002)*sunlit*pow(max(0.,dot(n,solar)),2.);
        // Dark ceramic frit and a conductive perimeter inside the glass.
        // The forward split shares its centreline without an extra pillar.
        float width=min(.03,fwidth(rim));
        float gasket=1.-smoothstep(.009-width,.023+width,rim);
        float strip=1.-smoothstep(.002,.003+width,abs(rim-.032));
        float pigment=max(0.,.24*abrasion.g-.11*abrasion.r);
        vec3 tint=vec3(.004,.007,.012)+vec3(.027,.018,.006)*strip;
        float veil=min(.989,.68+.246*glancing+.062*border);
        if(factory){
          float heat=1.-smoothstep(.0006,.0014+width*.55,abs(rim-.042));
          c+=vec3(.027,.021,.014)*heat*(.52+.83*sunlit);
          tint+=vec3(.21,.133,.064)*strip*coating*sunlit;
        }
        c+=vec3(.0088,.0081,.007)*pigment;
        gl_FragColor=vec4(mix(c+spec,tint+spec*.18,gasket),mix(veil,1.,gasket));
      }`
  })
  return {material,update(f:Flight,attitude:T.Quaternion,shine:number,factory=true){
    uniforms.factory.value=factory
    const i=f.nearest
    const inv=attitude.clone().invert()
    const r=center(i,f.t).sub(f.position)
    // No reflective material surface at a compact object.
    uniforms.fraction.value=bodies[i].hole?0:bodies[i].radius/r.length()
    const source=lightSource(f.position,f.t)
    if(source!==undefined)uniforms.solar.value.copy(center(source,f.t)).sub(f.position).normalize().applyQuaternion(inv)
    else uniforms.solar.value.set(0,1,0)
    uniforms.body.value.copy(r).normalize().applyQuaternion(inv)
    uniforms.sunlit.value=shine
    uniforms.world.value=bodies[i].slot??-1
    uniforms.figure.value.copy(bodies[i].figure)
    uniforms.albedo.value=textures[i]
    const q=basis(i,f.t).quaternion.invert().multiply(attitude)
    uniforms.toBody.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(q))
  }}
}
