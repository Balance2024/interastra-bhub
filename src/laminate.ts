import * as T from 'three'
import {surfaceGrain} from './finish.ts'

// The pilot sees the inboard face of the very same curved glass sheets.
// Keep the optical centre clear. Trace a few soft reflections of the
// actual pressure-cell lights only where the ray can meet them.
export function innerGlass(hull:T.Group,outer:T.ShaderMaterial){
  const glazing=hull.children.find((m):m is T.Mesh=>m instanceof T.Mesh&&m.material===outer)
  if(!glazing)throw Error('Missing canopy')
  const lamps={value:1}
  const coating=new T.ShaderMaterial({
    uniforms:{grain:{value:surfaceGrain()},solar:outer.uniforms.solar,sunlit:outer.uniforms.sunlit,lamps},
    transparent:true,depthWrite:false,side:T.BackSide,toneMapped:false,
    vertexShader:`
      varying vec3 point,axis;
      varying vec2 sheet;
      void main(){
        point=position;
        axis=normal;
        sheet=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 point,axis;
      varying vec2 sheet;
      uniform vec3 solar;
      uniform float sunlit,lamps;
      uniform sampler2D grain;

      float strip(vec2 offset,vec2 halfSpan,float spread){
        vec2 d=max(abs(offset)-halfSpan,0.);
        float distance=dot(d,d);
        return .67*exp(-distance/(spread*spread))+.33*exp(-distance/(spread*spread*13.));
      }
      void main(){
        vec3 ray=normalize(point-cameraPosition);
        vec3 n=normalize(axis);
        float edge=pow(1.-abs(clamp(dot(ray,n),-1.,1.)),3.);
        float sunFacing=clamp(dot(ray,solar),0.,1.);
        float facing=max(0.,dot(n,solar))*sunlit;
        vec2 inset=min(sheet,1.-sheet);
        // Two halves of the front pane meet on the centreline without
        // an additional joint or a strip down the pilot's forward axis.
        float seam=abs(point.x)<.42?1.:inset.x;
        float rim=min(1.43*seam,inset.y);
        float soft=min(.0045,.67*fwidth(rim));
        float border=1.-smoothstep(.008-soft,.013+soft,rim);
        float wire=1.-smoothstep(.0007,.0015+soft,abs(rim-.0225));
        float fringe=exp(-rim*21.);
        float scattering=pow(sunFacing,28.)*facing;
        vec3 mirror=reflect(ray,n);
        // The small tubes in the rear pressure panel, in metres.
        vec3 back=point+mirror*((-9.593-point.z)/max(.025,mirror.z));
        float lamp=strip(vec2(abs(back.x)-.92,back.y-.534),vec2(.236,.015),.088);
        lamp*=step(point.z,-9.593)*step(.02,mirror.z);
        // The two thin strips tucked into the header immediately over the glass.
        vec3 rail=point+mirror*((-15.177-point.z)/max(.025,mirror.z));
        float glow=strip(vec2(abs(rail.x)-1.317,rail.y-1.417),vec2(.062,.006),.036);
        glow*=step(point.z,-15.177)*step(.02,mirror.z);
        vec3 sill=point+mirror*((-.198-point.y)/min(-.025,mirror.y));
        float lampLine=strip(vec2(abs(sill.x)-2.545,mod(sill.z+12.826+.64,1.28)-.64),vec2(.013,.25),.057);
        lampLine*=step(-13.22,sill.z)*step(sill.z,-6.18)*step(mirror.y,-.025);
        float amber=lamps*(lamp*.038+glow*.087+lampLine*.032);
        float glint=.043*fringe+.028*edge;
        if(amber+glint+scattering*.028+border+wire<.0014)discard;
        vec2 st=vec2(point.x+.524*point.z,point.y);
        vec4 scuffs=texture2D(grain,st*.155);
        float dust=clamp(.35+.56*scuffs.r+.37*scuffs.g-.46*scuffs.b,0.,1.);
        float scatter=scattering*(.005+.018*dust*dust+.044*(1.-scuffs.a));
        vec3 light=vec3(.066,.156,.211)*glint*(.49+facing)*(.61+.57*dust);
        light+=vec3(.916,.52,.246)*scatter+vec3(1.,.435,.132)*amber;
        float seal=border*.926+wire*.326;
        light+=vec3(.007,.011,.016)*border+vec3(.16,.102,.053)*wire*(.051+.19*facing);
        float alpha=min(.988,seal+glint+scatter+amber);
        gl_FragColor=vec4(light/max(.0001,alpha),alpha);
      }`
  })
  const pane=new T.Mesh(glazing.geometry,coating)
  pane.name='Canopy · inner coating'
  hull.add(pane)
  return Object.assign((inside:boolean,lights:number)=>{
    pane.visible=inside
    lamps.value=lights
    glazing.visible=!inside
  },{pane})
}
