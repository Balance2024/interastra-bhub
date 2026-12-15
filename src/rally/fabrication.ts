import * as T from 'three'
import {Vector3 as V} from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {surfaceGrain} from '../finish.ts'

type Finish=[number,number,number,number]
const surface=(hex:number,metal=.28,rough=.46,glow=0):Finish=>[hex,metal,rough,glow]
export const pearl=surface(0xeee7d8),stone=surface(0xb5afa5),ash=surface(0x5d6060,.46),
  alloy=surface(0xbeb8ad,.77,.29), steel=surface(0x757477,.82,.32),
  rubber=surface(0x27272a,.07,.81),tread=surface(0x3e3e3f,.23,.69),dark=surface(0x191c21,.29,.42),
  charcoal=surface(0x383c40,.41,.4),voidMat=surface(0x080b0f,.14,.58),
  orange=surface(0xf3601b,.24,.35),copper=surface(0xbd7131,.72,.31),
  glass=surface(0x172536,.61,.105),seal=surface(0x16171a,.21,.67),
  brake=surface(0xff1703,.1,.26,1.9),amber=surface(0xff6917,.08,.26,3.6),white=surface(0xfff2cc,.1,.18,5.2)
let shared:T.MeshStandardMaterial
// One batch per rigid part. The finish is stored per vertex so a wheel can
// carry unlit rims, satin paint and polished hubs without material splits.
export function coating(paint?:number,brakeGain?:{value:number},marks?:T.Vector4[]){
  if(!brakeGain&&shared)return shared
  const material=new T.MeshStandardMaterial({vertexColors:true})
  if(!brakeGain)shared=material
  const base=new T.Color(paint??pearl[0])
  const trim=new T.Color(paint?pearl[0]:orange[0])
  material.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:surfaceGrain()}
    shader.uniforms.brakeGain=brakeGain??{value:1}
    shader.uniforms.scars={value:marks??Array.from({length:3},()=>new T.Vector4(0,0,0,0))}
    shader.uniforms.basePaint={value:base}
    shader.uniforms.trimPaint={value:trim}
    shader.vertexShader='attribute vec4 finish; uniform vec3 basePaint, trimPaint; uniform vec4 scars[3]; varying float scuff; varying vec3 stock,coord,axis;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      if(finish.w>.5)vColor.rgb=finish.w>1.5?trimPaint:basePaint;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      stock=finish.xyz;coord=position;axis=normal;
      scuff=0.;
      if(scars[0].w>0.){
        vec3 surface=(modelMatrix*vec4(position,1.)).xyz;
        for(int i=0;i<3;i++){
          if(scars[i].w<=0.)break;
          float r=length(surface-scars[i].xyz)/scars[i].w;
          scuff=max(scuff,1.-smoothstep(.26,1.,r));
        }
      }
    `)
    shader.fragmentShader='uniform sampler2D grain; uniform float brakeGain; varying float scuff; varying vec3 stock,coord,axis;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 f=abs(normalize(axis));
      vec2 metre=f.y>max(f.x,f.z)?coord.xz:(f.z>f.x?coord.xy:coord.zy);
      vec4 dent=texture2D(grain,metre*.85);
      vec3 sand=texture2D(grain,metre*2.43).xyz-.5;
      float patina=texture2D(grain,metre*.08).y-.5;
      float wear=smoothstep(.15,.41,stock.y);
      float edge=1.-smoothstep(.75,.99,max(max(f.x,f.y),f.z));
      float scratch=(1.-smoothstep(.2,.7,dent.a))*.73+.4*(dent.z-.5);
      diffuseColor.rgb*=1.+wear*(.135*patina+.15*(dent.x-.5)+.28*sand.x+scratch);
      if(scuff>.01){
        vec3 abrasion=texture2D(grain,metre*vec2(.7,7.8)).rgb;
        float grit=smoothstep(.32,.76,scuff+.54*sand.r+.28*(dent.b-.5));
        vec3 bare=mix(vec3(.055,.051,.048),vec3(.57,.54,.49),smoothstep(.43,.81,abrasion.b));
        diffuseColor.rgb=mix(diffuseColor.rgb,bare,grit*.87);
      }
    `).replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=clamp(stock.y+.35*scuff+wear*(.14*patina+.087*sand.y-.14*edge),.056,1.);
    `).replace('#include <metalnessmap_fragment>','float metalnessFactor=stock.x;')
      .replace('#include <normal_fragment_maps>',`
        normal=normalize(normal+wear*.045*sand);
        if(stock.y<.14){
          vec3 r=reflect(-normalize(vViewPosition),normal);
          float h=smoothstep(.72,1.32,coord.y);
          float band=abs(r.y-.46+.16*r.x+.14*(h-.5)+.08*coord.x);
          float rim=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),2.);
          float led=smoothstep(.61,.93,abs(coord.x))*smoothstep(.7,.78,coord.y)*(1.-smoothstep(.78,.86,coord.y));
          float rimLight=exp(-abs(coord.y-.795)*28.);
          vec3 shine=vec3(.036,.081,.159)*(.29+.55*rim+.17*max(0.,1.-band))*(1.28-h);
          shine+=vec3(.66,.46,.31)*exp(-band*56.)*.18;
          totalEmissiveRadiance+=shine+vec3(.045,.02,.005)*led+vec3(.023,.034,.045)*rimLight;
        }
        diffuseColor.rgb+=edge*wear*vec3(.025,.022,.018);
        float power=brakeGain<0.?.033:(stock.z>1.8&&stock.z<2.?brakeGain:1.);
        totalEmissiveRadiance+=diffuseColor.rgb*stock.z*power;
      `)
  }
  return material
}

const fromY=new V(0,1,0)
const color=new T.Color()
export class Workshop {
  private positions:number[]=[]
  private normals:number[]=[]
  private colors:number[]=[]
  private finishes:number[]=[]
  private indices:number[]=[]
  private point(mat:Finish,v:V,n:V){
    this.positions.push(v.x,v.y,v.z)
    this.normals.push(n.x,n.y,n.z)
    this.colors.push(color.r,color.g,color.b)
    this.finishes.push(mat[1],mat[2],mat[3],mat===pearl?1:mat===orange?2:0)
  }
  add(mat:Finish,geo:T.BufferGeometry,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    if(rz)geo.rotateZ(rz)
    if(ry)geo.rotateY(ry)
    if(rx)geo.rotateX(rx)
    const pos=geo.getAttribute('position'),nor=geo.getAttribute('normal')
    const a=new V(),b=new V(),start=this.positions.length/3
    color.setHex(mat[0])
    for(let i=0;i<pos.count;i++){
      a.set(pos.getX(i)+x,pos.getY(i)+y,pos.getZ(i)+z)
      b.set(nor.getX(i),nor.getY(i),nor.getZ(i))
      this.point(mat,a,b)
    }
    if(geo.index){
      for(let i=0;i<geo.index.count;i++)this.indices.push(start+geo.index.getX(i))
    }else for(let i=0;i<pos.count;i++)this.indices.push(start+i)
  }
  box(mat:Finish,x:number,y:number,z:number,w:number,h:number,d:number,r=0,rx=0,ry=0,rz=0){
    this.add(mat,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z,rx,ry,rz)
  }
  cyl(mat:Finish,x:number,y:number,z:number,r:number,h:number,along:'x'|'y'|'z'='z',segments=16,rt=r){
    this.add(mat,new T.CylinderGeometry(rt,r,h,segments),x,y,z,along==='z'?Math.PI/2:0,0,along==='x'?-Math.PI/2:0)
  }
  hoop(mat:Finish,x:number,y:number,z:number,r:number,thick:number,along:'x'|'y'|'z',segs=48){
    this.add(mat,new T.TorusGeometry(r,thick,6,segs),x,y,z,along==='y'?Math.PI/2:0,along==='x'?Math.PI/2:0)
  }
  rod(mat:Finish,a:V,b:V,r:number,segments=10){
    const v=b.clone().sub(a),m=b.clone().lerp(a,.5)
    const g=new T.CylinderGeometry(r,r,v.length(),segments)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(fromY,v.normalize()))
    this.add(mat,g,m.x,m.y,m.z)
  }
  panel(mat:Finish,a:V,b:V,c:V,d:V){
    const start=this.positions.length/3
    const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    color.setHex(mat[0])
    for(const v of [a,b,c,d])this.point(mat,v,n)
    this.indices.push(start,start+1,start+2,start,start+2,start+3)
  }
  // Lengthwise stations with a chamfer at each of the four edges.
  // [z, floor, ceiling, lower half width, upper half width, bevel]
  shell(mat:Finish,...sections:number[][]){
    const rings=sections.map(([z,lo,hi,a,b,c])=>[
      [a-c,lo],[a,lo+c],[b,hi-c],[b-c,hi],[-b+c,hi],[-b,hi-c],[-a,lo+c],[-a+c,lo]
    ].map(([x,y])=>new V(x,y,z)))
    for(let i=1;i<rings.length;i++){
      const a=rings[i-1],b=rings[i]
      for(let j=0;j<8;j++){
        const k=(j+1)%8
        this.panel(mat,a[j],a[k],b[k],b[j])
      }
    }
    for(const [i,sign] of [[0,-1],[rings.length-1,1]]){
      const e=sign===1?rings[i]:rings[i].slice().reverse()
      for(let j=1;j<=3;j++)this.panel(mat,e[0],e[j*2-1],e[j*2],e[j*2+1])
    }
  }
  mesh(){
    const g=new T.BufferGeometry()
    for(const [name,data] of Object.entries({position:this.positions,normal:this.normals,color:this.colors,finish:this.finishes})){
      g.setAttribute(name,new T.Float32BufferAttribute(data,name==='finish'?4:3))
    }
    g.setIndex(this.indices)
    const out=new T.Mesh(g,coating())
    out.castShadow=out.receiveShadow=true
    return out
  }
}

export function nameplate(text:string,w:number,h:number,fill:string,weight=780){
  const c=document.createElement('canvas')
  c.width=512;c.height=Math.max(64,Math.round(512*h/w))
  const ctx=c.getContext('2d')!
  ctx.fillStyle=fill
  ctx.font='italic '+weight+' '+c.height+'px Arial, sans-serif'
  ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.fillText(text,c.width*.49,c.height*.55,c.width*.92)
  const map=new T.CanvasTexture(c)
  map.anisotropy=8;map.colorSpace=T.SRGBColorSpace
  const label=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.57,polygonOffset:true,polygonOffsetFactor:-1}))
  label.receiveShadow=true
  return label
}
