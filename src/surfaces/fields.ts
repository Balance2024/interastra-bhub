import {clamp,random,ramp,type Parameters} from './parameters.ts'

import {magneticRegions} from './magnetism.ts'

// Gradient field on a skewed tetrahedral lattice. Evaluate in Cartesian
// directions on the sphere, including at the two poles. No UV-space fbm.
export function noise3(seed:number){
  const rng=random(seed),hash=new Uint16Array(1024),gx=new Float32Array(1024),gy=gx.slice(),gz=gx.slice()
  for(let i=0;i<hash.length;i++){
    const angle=rng()*2*Math.PI,z=2*rng()-1,r=Math.sqrt(1-z*z)
    gx[i]=Math.cos(angle)*r;gy[i]=Math.sin(angle)*r;gz[i]=z
    hash[i]=Math.floor(rng()*1024)
  }
  const corner=(i:number,j:number,k:number,x:number,y:number,z:number)=>{
    let f=.6-x*x-y*y-z*z
    // The opposite tetrahedral vertex leaves the stencil on a face
    // whose minimum squared distance is 0.5. Taper the last bit of
    // influence before that boundary to keep the field continuous.
    if(f<=.1)return 0
    const edge=f<.128?ramp(.1,.128,f):1
    const h=(i^hash[(j^hash[k&1023])&1023])&1023
    f*=f
    return f*f*edge*(gx[h]*x+gy[h]*y+gz[h]*z)
  }
  return (a:number,b:number,c:number)=>{
    const k=(a+b+c)/3
    const i=Math.floor(a+k),j=Math.floor(b+k),l=Math.floor(c+k)
    const back=(i+j+l)/6
    const x=a-i+back,y=b-j+back,z=c-l+back
    const firstX=Number(x>=y&&x>=z),firstY=Number(y>x&&y>=z),firstZ=1-firstX-firstY
    const secondX=Number(x>=y||x>=z),secondY=Number(y>x||y>=z),secondZ=2-secondX-secondY
    return 42*(corner(i,j,l,x,y,z)
      +corner(i+firstX,j+firstY,l+firstZ,x-firstX+1/6,y-firstY+1/6,z-firstZ+1/6)
      +corner(i+secondX,j+secondY,l+secondZ,x-secondX+1/3,y-secondY+1/3,z-secondZ+1/3)
      +corner(i+1,j+1,l+1,x-.5,y-.5,z-.5))
  }
}

// A small, periodic angular profile for each of the freshest excavations.
// Unequal fans throw a few narrow rays beyond a fainter main blanket. The
// separate PRNG leaves the actual relief unchanged, even when switched off.
function fans(seed:number){
  const rng=random(seed)
  const spokes=new Float32Array(512)
  const groups=5+Math.floor(13*rng())
  for(let i=0;i<groups;i++){
    const a=512*rng(),s=.4+.6*rng()
    for(let j=0;j<9;j++){
      const w=j===0?6+12*rng():.84+4.2*rng()
      const t=j===0?a:a+19*(rng()-rng())
      const grit=(j===0 ? .26:.95*rng())*s
      for(let x=Math.ceil(t-w);x<t+w;x++)spokes[x&511]+=grit*(1-ramp(0,w,Math.abs(t-x)))
    }
  }
  return spokes
}

// Index circular impacts by conservative 3D bounds. Sampling chord distance
// makes basins round on a sphere, even where the equirectangular grid pinches.
function impacts(p:Parameters) {
  type Basin={x:number,y:number,z:number,inv:number,depth:number,age:number,extent:number,rays?:Float32Array}
  const cells=new Map<number,Basin[]>(),rng=random(p.seed^0x32eb91d)
  const slot=(x:number)=>Math.floor(x*14)
  const address=(i:number,j:number,k:number)=>i+64*(j+64*k)
  if(!p.craters)return ()=>0
  const count=Math.round(8500*p.craters)
  for(let n=0;n<count;n++){
    const y=2*rng()-1,r=Math.sqrt(1-y*y),phi=2*Math.PI*rng()
    const x=r*Math.cos(phi),z=r*Math.sin(phi)
    const radius=.245/Math.sqrt(1+n*1.14)*(1.1-.42*rng())/Math.sqrt(p.scale)
    const age=.55+.45*rng()
    // A low scale value puts more basins in this radius interval. Limit
    // the share that can still have prominent bright rays.
    const young=(radius>.011 ? .093:.016)*Math.min(1,p.scale)
    const fresh=p.ejecta>0&&radius>.007&&radius<.078&&age>1-young
    const extent=fresh?Math.min(.32/radius,8+(age-.907)*132):1.66
    const span=extent*radius
    const basin:Basin={x,y,z,inv:1/radius,age,extent,depth:Math.min(.36,.042+radius*2.9)*Math.min(1,p.craters*7)}
    if(fresh)basin.rays=fans(p.seed^(n*37103))
    for(let i=slot(x-span);i<=slot(x+span);i++)
      for(let j=slot(y-span);j<=slot(y+span);j++)
        for(let k=slot(z-span);k<=slot(z+span);k++){
          const key=address(i,j,k)
          let bin=cells.get(key)
          if(!bin)cells.set(key,bin=[])
          bin.push(basin)
        }
  }
  return (x:number,y:number,z:number,rough:number,patch:Deposit)=>{
    const bin=cells.get(address(slot(x),slot(y),slot(z)))
    patch.deposit=0
    if(!bin)return 0
    let h=0,deposit=0
    for(const c of bin){
      const a=x-c.x,b=y-c.y,d=z-c.z
      const rr=(a*a+b*b+d*d)*c.inv*c.inv
      if(rr>c.extent*c.extent)continue
      const radius=Math.sqrt(rr),r=radius*(1+.037*rough)
      if(c.rays&&radius>.79){
        // Bearing in the impact's local tangent plane. Both axes share
        // the same length. Longitude wrap and geographic poles are inert.
        const phi=Math.atan2(y-c.y*(x*c.x+y*c.y+z*c.z),x*c.z-z*c.x)
        const u=phi*(512/(2*Math.PI))+.44*rough
        const k=Math.floor(u),a=c.rays[k&511],b=c.rays[(k+1)&511]
        const streak=a+(b-a)*(u-k)
        const wear=ramp(.79,1.12,radius)*(1-ramp(1.1,c.extent,radius))
        const dust=clamp(.76+.55*rough)*wear
        deposit+=dust*(Math.min(1,streak)*1.47/(1+.19*radius)+.17/rr)
      }
      if(rr>2.7556)continue
      const floor=-1+ramp(.52,1,r)
      const rim=ramp(.8,.982,r)*(1-ramp(.982,1.6,r))
      const peak=(1-ramp(.016,.298,r))*Math.max(0,1-c.inv*.014)
      const uplift=.35*peak+.47*rim*rim
      if(p.ejecta){
        // Older floors retain their own weathering. Use narrow, broken
        // shoulders instead of surrounding every basin with a white halo.
        const fresh=ramp(.71,.98,c.age)
        const width=ramp(.0015,.016,1/c.inv)
        const wall=ramp(.68,.92,r)*(1-ramp(.92,1.16,r))
        const blanket=(.12+.71*fresh)*wall*clamp(.58+1.14*rough)
        const melt=(.008-.14*fresh)*floor
        deposit+=(blanket+melt+.206*peak)*(.54+.46*width)*(1-ramp(1.42,1.66,radius))
      }
      const slump=Math.max(-.24*c.depth,Math.min(.24*c.depth,h))
      h+=c.age*(c.depth*(floor+uplift)-slump*(1-ramp(.54,.97,r)))
    }
    patch.deposit=deposit
    return h
  }
}

const sq=(x:number)=>x*x
export type Deposit={elevation:number,roughness:number,pigment:number,weather:number,veil:number,deposit?:number,drift?:number,rise?:number,arc?:number}

export function geology(p:Parameters){
  const field=noise3(p.seed),collision=impacts(p)
  const scale=p.scale*(p.debris ? .81:p.moon?1.35:1.48)
  const warp=p.moon||p.cold||p.debris ? .51:1
  const smooth=p.moon||p.cold ? .118:.205
  const contrast=p.debris ? .21:smooth
  return (nx:number,ny:number,nz:number,d:Deposit)=>{
    // Large drainage provinces. Carry three independent displacements into
    // every octave so that islands, shelf breaks and the ridges line up.
    const a=nx*scale,b=ny*scale,c=nz*scale
    const bend=field(a*1.46,b*1.46,c*1.46)
    const wear=field(b*3.22,c*3.22,a*3.22)
    const tilt=field(c+8.17,a,b)
    const x=a+warp*(.236*bend+.089*wear),y=b+warp*(.244*tilt+.067*bend),z=c+warp*(.115*wear+.212*field(a,b,c+2.9))
    const basin=field(x,y,z),terrane=field(2.15*x+8,2.15*y,2.15*z)
    const edge=field(4.59*x,4.59*y,4.59*z)
    const grit=field(x*9.51,y*9.51,z*9.51)
    const chips=field(y*20.87,z*20.87,x*20.87)
    const coarse=basin+.55*terrane+.286*edge+.143*grit+.079*chips
    const rough=field(41.8*x,41.8*y,41.8*z)+.46*field(93.72*c,93.72*a,93.72*b)
    const ground=coarse+.043*rough+.053*field(27.84*a,27.84*b,27.84*c)
    // A narrow, bent boundary and a ridged spectrum form a mountain belt.
    // Elevation feedback suppresses fine wrinkles on the low valley floors.
    const boundary=field(x*1.25+19,y*1.25,z*1.25)+.228*edge+.079*grit
    const belt=sq(1-ramp(.04,.58,Math.abs(boundary)))
    const fold=sq(1-Math.abs(grit))*(.39+.61*sq(1-Math.abs(chips)))+.18*rough
    const fault=belt*(.42+.58*ramp(-.5,.6,wear))
    const craters=collision(nx,ny,nz,rough,d)
    const uplift=.336*p.mountains*(.069+fault)*fold
    d.elevation=clamp(.5+ground*contrast+uplift+craters)
    const tint=clamp(.46+.348*tilt+.249*wear+.235*ground+.129*rough+.08*edge+.084*chips+.68*craters)
    // Roll off coincident deposits without clipping the colour field.
    // This modifies only the existing material channel of the atlas.
    d.pigment=tint
    if(p.ejecta){
      const reflectance=.356+.21*tint+(d.deposit??0)
      const dust=reflectance<.692?Math.max(0,reflectance):1-.308/(1+(reflectance-.692)/.308)
      d.pigment+=p.ejecta*(dust-tint)
    }
    d.roughness=clamp(.176+.755*fault+.25*fold+Math.abs(craters)*4+.053*rough)
  }
}

type Vortex={
  x:number,y:number,z:number,e:number,t:number,
  radius:number,ratio:number,strength:number,
  twist:number,lean:number,colour:number,curtain:number
}
function vortices(p:Parameters,gas:boolean){
  const rng=random(p.seed^(gas?0xc3e4147:0xb1d6082)),centers:Vortex[]=[]
  const count=Math.round((gas?20:9)*p.storms)
  for(let i=0;i<count;i++){
    const a=rng()*Math.PI*2,y=Math.sign(rng()-.5)*(.11+rng()*.6)
    const r=Math.sqrt(1-y*y),e=Math.cos(a),t=Math.sin(a)
    if(gas){
      // A dominant anticyclone, pale companions, a few dark cyclones and
      // uncoloured eddies. Each deflects the resolved currents differently.
      const radius=i===0 ? .164+.071*rng():(.038+.132*rng())/Math.sqrt(1+.55*i)
      const ratio=i===0 ? .446+.19*rng():.32+.58*rng()
      const colour=i===0?1:i%5===1?-.84:i%4===0 ? .28:0
      const sign=colour<0?-1:1
      centers.push({x:r*e,y,z:r*t,e,t,radius,ratio,colour,
        twist:sign*(2.44+2.71*rng()),lean:.31*(rng()-.5),
        curtain:i===0 ? .33:rng()**2,strength:p.storms*(.69+.43*rng())})
    }else{
      const radius=.109*(.83+rng()*.38)/Math.sqrt(1+1.22*i)
      centers.push({x:r*e,y,z:r*t,e,t,radius,ratio:.95,strength:p.storms*(.66+rng()*.43),
        twist:4.12,lean:0,colour:1,curtain:.69})
    }
  }
  return centers
}

// A separate stream keeps the locations of the long-lived belt storms
// fixed. At either end of the rotation axis the velocity vanishes, and
// the polar gyre winds the surrounding eddies into the cap.
function polarStorms(p:Parameters,sign:number){
  const rng=random(p.seed^(sign>0?0x70113:0x8ade45)),centers:Vortex[]=[]
  if(!p.gas||!p.storms)return centers
  const count=Math.round((4+rng()*5)*p.storms),phase=rng()*Math.PI*2
  for(let i=0;i<=count;i++){
    const a=phase+(i?(i+.83*rng())*Math.PI*2/count:0),e=Math.cos(a),t=Math.sin(a)
    const r=i ? .213+.236*rng():0,y=sign*Math.sqrt(1-r*r)
    const radius=i?Math.min(.39*r,.026+.088*rng()):.106+.083*rng()
    centers.push({x:r*e,y,z:r*t,e,t,radius,ratio:.78+.22*rng(),
      twist:(i&&rng()<.62?-1:1)*((i?1.5:4.1)+3.2*rng()),lean:.22*(rng()-.5),
      colour:i ? .67*(rng()-.74):-.71,curtain:.33+.31*rng(),
      strength:p.storms*(i ? .38+.37*rng():.84)})
  }
  return centers
}

export function circulation(p:Parameters){
  const field=noise3(p.seed^0xa34f72),gas=p.gas,storms=vortices(p,gas)
  const arctic=storms.concat(polarStorms(p,1)),antarctic=storms.concat(polarStorms(p,-1))
  const frequency=(gas?1.68:3.22)*p.scale
  const polarScale=7.87*Math.sqrt(p.scale),spin=gas?ramp(0,.53,p.storms):1
  const jets=(gas?(p.icy?15:23):8.21)*Math.sqrt(p.scale)
  const phase=random(p.seed^0x3ae074)()*Math.PI*2
  return (x:number,y:number,z:number,d:Deposit)=>{
    let sx=x,sy=y,sz=z,eye=0,ring=0,plume=0,colour=0
    // Rotate tangent-plane coordinates about each vortex, continuously
    // returning to the prevailing flow at the edge of its influence.
    const active=y>.69?arctic:y<-.69?antarctic:storms
    for(const v of active){
      const dx=x-v.x,dy=y-v.y,dz=z-v.z
      if(dx*dx+dy*dy+dz*dz>v.radius*v.radius*5.2)continue
      const equator=Math.sqrt(1-v.y*v.y)
      const east=v.t*dx-v.e*dz
      const meridian=gas?dy*equator-v.y*(v.e*dx+v.t*dz):dy/equator
      const north=meridian/v.ratio+v.lean*east
      const radius=Math.sqrt(east*east+north*north)/v.radius
      if(radius>=2.1)continue
      const angle=v.twist*Math.sign(v.y)*(1-ramp(.016,2.1,radius))*spin
      const a=Math.cos(angle),b=Math.sin(angle)
      const drift=east*a-north*b-east,shift=(east*b+north*a-north)*v.ratio
      sx+=v.t*drift-v.e*v.y*shift;sy+=shift*equator;sz-=v.e*drift+v.t*v.y*shift
      const edge=gas?radius*(1+.211*field(24*x,24*y,24*z)):radius
      const core=(1-ramp(gas ? .217:.11,gas?1.02:.19,edge))*v.strength
      if(core>eye){eye=core;colour=v.colour}
      ring=Math.max(ring,(1-ramp(.04,.23,Math.abs(edge-(gas ? .89:.25))))*v.strength*v.curtain)
      plume=Math.max(plume,(1-ramp(.46,1.91,radius))*v.strength)
    }

    // Interleaved zonal currents stretch the dye. All Cartesian samples stay
    // continuous at the longitude wrap, even in the strongly sheared jets.
    const shear=Math.sin(jets*sy+phase+.36*Math.sin(5.4*sy+phase))*.117
    const a=(sx+sz*shear)*frequency,b=sy*frequency,c=(sz-sx*shear)*frequency
    const curl=field(a*1.4,b*2.72,c*1.4),gyre=field(c*1.8+12,b*2.5,a*1.8)
    const u=a+gyre*.28,v=b+curl*.174,w=c+curl*.217
    const front=field(u,v*1.73,w),breaks=field(u*2.65,v*5.8,w*2.65)
    const wisps=field(w*4.35+front,v*13+breaks,u*4.35)
    const eddy=field(u*13+wisps*.3,v*24,w*13)
    const wind=.57*front+.28*breaks+.178*wisps+.107*eddy
    if(gas){
      const h=sy+.0087*wind+.0078*curl+.0043*gyre
      const bands=field(0,9.33*h,phase)+.75*field(4,19*h,phase)+.57*field(13,46*h,phase)
      const threads=field(3,96*h,16)+.58*field(4,245*h,29)
      const ribbon=Math.sin(jets*1.74*h+phase+.69*bands)+.39*Math.cos(4.13*jets*h+.83*gyre+1)
      const pattern=.485+.211*bands+.152*ribbon+.079*threads
      const cap=ramp(.654,.961,Math.abs(y))
      let polar=0
      if(cap>0){
        const k=polarScale
        const filaments=field(sx*k+.42*gyre,sy*k*1.7,sz*k+.37*curl)
        const plume=field(sz*k*2.9,sy*k*2.5+.54*filaments,sx*k*2.9)
        polar=.18*filaments+.135*plume+.11*wind
      }
      const zone=p.bands*((pattern-.5)*(1-.87*cap)+cap*polar)
      const rise=(colour===0 ? .29:-.137)*eye
      const base=clamp(.521+zone+.133*wind+.052*gyre+.147*ring+rise)
      d.elevation=base
      d.roughness=Math.max(-1,Math.min(1,eye*colour*(1.243+.38*wind)))
      // Store a tangent vector, in turns, instead of a longitude change.
      // The shader can reconstruct a Cartesian displacement even near a
      // pole. Project the difference to preserve zero on a calm surface.
      const r=Math.max(1e-9,Math.sqrt(x*x+z*z)),tau=Math.PI*2
      d.drift=(z*(sx-x)-x*(sz-z))/(tau*r)
      d.rise=(r*(sy-y)-y*(x*(sx-x)+z*(sz-z))/r)/tau
    }
    d.weather=clamp(.445+.536*wind+.096*gyre+.278*plume+.326*ring-.84*eye)
    d.veil=clamp(.35+.43*gyre+.26*front+.21*wisps+.33*ring)
  }
}

export function activity(p:Parameters){
  const field=noise3(p.seed^0xfa401)
  const regions=magneticRegions(p.seed)
  return (x:number,y:number,z:number,d:Deposit)=>{
    const region=field(x*5,y*7,z*5)
    const lanes=field(x*17+region,y*17,z*17)
    const flow=field(z*10,y*10+lanes*.17,x*10)+.34*lanes
    const grain=field(x*53,y*53,z*53)
    let closest=128,strength=0,stream=0
    for(const {n,e,across,width,spots} of regions){
      const radial=n[0]*x+n[1]*y+n[2]*z
      if(radial<.94)continue
      // Local tangent coordinates. Lines subtending a fixed angle between
      // the two footpoints are circles through both points. Keep the
      // cosine to avoid a branch cut through the middle of a region.
      const u=(e[0]*x+e[1]*y+e[2]*z)/radial
      const v=(across[0]*x+across[1]*y+across[2]*z)/radial
      const first=(u+width)**2+v*v,second=(u-width)**2+v*v
      closest=Math.min(closest,first/spots[0].radius**2,second/spots[1].radius**2)
      const size=.071+width*1.89
      const mask=1-ramp(.054,1,(u*u+1.56*v*v)/(size*size))
      const bend=v+width*(.189*flow+.072*grain)
      const b=u*u+bend*bend-width*width
      stream+=mask*b/Math.sqrt(b*b+4*width*width*bend*bend+1e-9)
      strength+=mask
    }
    const q=Math.sqrt(closest)*Math.max(.47,1+.204*flow+.31*grain)
    d.elevation=clamp(.515+.157*region+.117*lanes+.098*grain)
    d.roughness=1-(.566*ramp(.329,.595,q)+.434*ramp(.733,1.31,q))
    d.pigment=clamp(strength*(.868+.292*flow+.12*grain))
    d.arc=.5+.5*stream/Math.max(.22,strength)
  }
}
