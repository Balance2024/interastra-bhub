import {Vector2,Vector3,Vector4,type Quaternion} from 'three'

// Conservative CPU broad phase. Each light owns one reusable list. Keep
// the largest apparent disks if a synthetic system lines up many bodies.
export const maxCasters=4
export class ShadowCone{
  distance=1
  source=1
  extent=1
  count=0
  casters=Array.from({length:maxCasters},()=>({offset:new Vector3(),z:0,radius:0,priority:0}))
  perpendicular=new Vector3()

  begin(distance:number,sourceRadius:number,extent:number){
    this.distance=distance
    this.source=sourceRadius
    this.extent=extent
    this.count=0
  }

  // All arguments in km relative to the receiver centre except the unit
  // ray to the star. At fraction f along any segment joining the receiver
  // to the source, its deviation from the axis is at most (1-f)R + fS.
  consider(ray:Vector3,delta:Vector3,radius:number){
    const z=delta.dot(ray),s=this.source,d=this.distance,r=this.extent
    if(z+radius< -r||z-radius>d+s)return
    const f=s>=r?Math.min(1,(z+radius+r)/(d-s+r)):Math.max(0,(z-radius-r)/(d+s-r))
    const limit=radius+r+f*(s-r)
    const offset=this.perpendicular.copy(delta).addScaledVector(ray,-z)
    if(offset.lengthSq()>limit*limit)return
    const priority=radius/Math.max(radius,delta.length())
    let slot=this.count
    while(slot>0&&this.casters[slot-1].priority<priority)slot--
    if(slot>=maxCasters)return
    const k=Math.min(this.count,maxCasters-1),entry=this.casters[k]
    for(let i=k;i>slot;i--)this.casters[i]=this.casters[i-1]
    this.casters[slot]=entry
    entry.offset.copy(offset)
    entry.z=z;entry.radius=radius;entry.priority=priority
    this.count=Math.min(maxCasters,this.count+1)
  }
}

// Project out the long baseline on the CPU, in doubles. An offset of a
// few kilometres stays visible even when the source lies trillions away.
// The shader operates in receiver radii in the spinning local frame.
export function shadowUniforms(){
  return {
    lightScale:{value:[new Vector2(),new Vector2()]},
    casterCount:{value:new Int32Array(2)},
    shadowAxis:{value:Array.from({length:2*maxCasters},()=>new Vector4())},
    casterSize:{value:new Float32Array(2*maxCasters)}
  }
}
const tmp=new Vector3()
export function stageShadows(u:ReturnType<typeof shadowUniforms>,light:number,cone:ShadowCone|undefined,radius:number,inv:Quaternion){
  u.casterCount.value[light]=cone?.count??0
  const ratio=u.lightScale.value[light]
  if(!cone){ratio.set(0,0);return}
  ratio.set(radius/cone.distance,cone.source/cone.distance)
  for(let k=0;k<cone.count;k++){
    const i=light*maxCasters+k,c=cone.casters[k]
    tmp.copy(c.offset).divideScalar(radius).applyQuaternion(inv)
    u.shadowAxis.value[i].set(tmp.x,tmp.y,tmp.z,c.z/radius)
    u.casterSize.value[i]=c.radius/radius
  }
}


// Uniform-brightness angular disks on a tangent plane. Express the
// overlap as two circular segments. A series avoids subtracting almost
// equal terms when a nearby limb covers only part of a tiny star.
export const incidentLight=`
uniform vec3 sourceDirection[2];
uniform vec3 sourceColor[2];
uniform int suns;
uniform vec2 lightScale[2];
uniform int casterCount[2];
uniform vec4 shadowAxis[${2*maxCasters}];
uniform float casterSize[${2*maxCasters}];
vec3 sunDirection[2];
vec3 sunColor[2];
float discTransmission(float separation,float star,float blocker){
  if(separation>=star+blocker)return 1.;
  float r=blocker/star;
  if(separation<=abs(blocker-star))return max(0.,1.-r*r);
  float d=separation/star;
  float a=clamp((1.+((separation-blocker)/star)*(d+r))/(2.*d),-1.,1.);
  float h=sqrt(max(0.,1.-a*a));
  float chord=d-a;
  float segment;
  if(r>3.){
    float u=h*h/(r*r);
    segment=h*h*h/r*(.66666667+u*(.2+u*(.10714286+.06944444*u)));
  }else{
    float angle=atan(h,chord);
    segment=r*r*angle-chord*h;
  }
  return clamp(1.-.318309886*(acos(a)-a*h+segment),0.,1.);
}
void placeLights(vec3 site){
  for(int j=0;j<2;j++){
    if(j>=suns)break;
    vec2 scale=lightScale[j];
    vec3 toStar=sourceDirection[j]-site*scale.x;
    float range=length(toStar);
    vec3 ray=toStar/range;
    sunDirection[j]=ray;
    sunColor[j]=sourceColor[j]/range;
    if(casterCount[j]==0)continue;
    float star=asin(clamp(scale.y/range,1.e-15,1.));
    // The angular size of a pixel softens unresolved penumbras.
    float pixel=.36*length(fwidth(site));
    for(int k=0;k<${maxCasters};k++){
      if(k>=casterCount[j])break;
      int index=${maxCasters}*j+k;
      vec4 axis=shadowAxis[index];
      float parallax=1.-axis.w*scale.x;
      vec3 v=axis.xyz-site*parallax;
      float proj=dot(v,ray);
      float along=range*axis.w+proj;
      if(along<=0.||along*scale.x>=range)continue;
      float lateral=length(v-ray*proj);
      float dist=length(vec2(along,lateral));
      float separation=atan(lateral,along);
      float blocker=asin(min(1.,casterSize[index]/dist));
      float width=length(vec2(star,pixel*parallax/dist));
      sunColor[j]*=discTransmission(separation,width,blocker);
    }
  }
}
`
