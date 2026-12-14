import type {Parameters} from './parameters.ts'
import {chartWidth,clamp,mix,ramp} from './parameters.ts'
import {activity,circulation,geology,type Deposit} from './fields.ts'
import {filteredSpectrum} from './magnetism.ts'
import {sampleField,type ScalarMap} from './resample.ts'

export {chartWidth}
export type Raster={width:number,data:Uint8Array}
export type Inputs<T>={height?:T,albedo?:T,normal?:T,cloudMap?:T}
export type Atlas={
  width:number
  field:Uint8Array
  weather?:Uint8Array
  suppliedHeight?:boolean
  level:number
  cutoff:number
  albedo?:Raster
  normal?:Raster
  miniature?:Uint8Array
}

export function unpack(data:Uint8Array,offset:number){
  return (data[offset]*256+data[offset+1])/65535
}

// An equal-area cut, independent of the latitude distortion of the actual
// map. All LODs use the same set of spherical samples for generated relief.
export function quantile(samples:Float32Array,fraction:number){
  if(fraction<=0)return -.01
  if(fraction>=1)return 1.01
  samples.sort()
  return samples[Math.floor(fraction*samples.length)]
}
function waterline(p:Parameters,evaluate:(x:number,y:number,z:number,d:Deposit)=>void,height?:ScalarMap){
  if(p.seaLevel!==undefined&&p.lava===0)return p.seaLevel
  const fraction=p.ocean||p.lava
  if(fraction<=0)return -.01
  if(fraction>=1)return 1.01
  const d=newDeposit(),sample=new Float32Array(8192)
  for(let i=0;i<sample.length;i++){
    const y=(i+.5)*2/sample.length-1,a=i*2.399963229728653
    if(height){
      const col=Math.floor((a/(2*Math.PI)%1)*height.width)
      const row=Math.floor((Math.asin(y)/Math.PI+.5)*(height.width>>1))
      sample[i]=height.data[(row*height.width+col)*(height.redOnly?1:4)]/255
    }else{
      const ring=Math.sqrt(1-y*y)
      evaluate(ring*Math.cos(a),y,ring*Math.sin(a),d)
      sample[i]=d.elevation
    }
  }
  return quantile(sample,fraction)
}
const newDeposit=():Deposit=>({elevation:0,roughness:0,pigment:0,weather:0,veil:0})

// The stable chart texture is deliberately small. It depicts the same
// continents, cloud coverage, albedo, bands and storm centres as the mesh.
// CPU data starts at the south edge. Canvas and PNG writers flip once.
export function colorMap(p:Parameters,a:Atlas,overlays=true){
  const n=a.width,b=new Uint8Array(n*n*2)
  const {field,weather,level,cutoff,albedo}=a
  const spectrum=p.star?filteredSpectrum(p.ground):null
  for(let i=0;i<n*n/2;i++){
    const h=p.gas||p.star?field[4*i]/255:unpack(field,4*i)
    const north=Math.abs(Math.cos((Math.floor(i/n)+.5)*2*Math.PI/n))
    const u=field[4*i+2]/255,v=field[4*i+3]/255
    const shelf=ramp(level-.076,level,h)
    const snow=p.ice===0?0:ramp(.96,1.04,north+p.ice+(v-.5)*.16)
    const high=p.gas?ramp(.112,.893,h):p.wet?ramp(.035,.306,h-level+.115*(v-.44)):ramp(.28,.78,h+.195*(v-.5))
    const cloud=weather?ramp(cutoff-.075,cutoff+.23,weather[i*2]/255):0
    const light=spectrum ? .057+.94*h+.14*v-.44*u:0
    for(let k=0;k<3;k++){
      let c=mix(p.ground[k],p.highland[k],high)
      if(p.gas){
        // BA encode the horizontal displacement. They are not pigment.
        // Use only the large-scale cloud colours and the signed storm mask
        // on this unlit map. Foamy edges and shadows belong to the sphere.
        const storm=(field[4*i+1]-128)/127
        const strength=ramp(.034,.913,Math.abs(storm))
        if(p.icy)c=mix(mix(p.ground[k],p.highland[k],.021+.454*high),p.accent[k],.183)
        const stain=mix(p.ground[k]*.81,p.accent[k],ramp(-.061,.216,storm))
        c=mix(c,stain,.966*strength)
        c=mix(c,p.highland[k],ramp(.665,.936,north)*(p.icy ? .28:.102)*(1-strength))
      }
      else if(spectrum){
        const warm=mix(spectrum.lane[k],spectrum.granule[k],ramp(.168,.56,light))
        c=mix(warm,spectrum.hot[k],ramp(.471,.836,light))*(.97-.7*ramp(.52,.847,u))
      }
      else if(h<level)c=p.lava?p.accent[k]:p.water[k]*(.71+.58*shelf)
      if(p.ejecta)c*=1+p.ejecta*(.68+.10*k)*(v-.456)
      if(albedo)c=albedo.data[4*i+k]/255
      if(overlays){
        c=mix(c,p.iceTint[k],snow)
        c=mix(c,.95,.92*cloud)
      }
      b[i*4+k]=Math.round(clamp(c)*255)
    }
    b[4*i+3]=255
  }
  return b
}

// Signed offsets are concentrated near zero. Square-root companding gives
// the slight departures of small vortices extra resolution at no memory cost.
function jet(x:number){
  return 128+Math.round(127*Math.sign(x)*Math.sqrt(clamp(Math.abs(x)/.083)))
}

// Rendering the rows in small batches is useful in the reduced-detail mode
// for a browser that has refused to start a module worker.
export function prepare(p:Parameters,width:number,images:Inputs<Raster>={}){
  const n=width>>1
  const field=new Uint8Array(width*n*4)
  const weather=p.clouds>0?new Uint8Array(width*n*2):undefined
  const shape=p.star?activity(p):p.gas?circulation(p):geology(p)
  const sky=weather&&!p.gas&&!images.cloudMap?circulation(p):undefined
  const level=waterline(p,shape,images.height)
  const cutoff=images.cloudMap?1-p.clouds:p.clouds>=1?-.08:.445+.392*(.5-p.clouds)+.59*(.5-p.clouds)**3
  const d=newDeposit(),x=new Float64Array(width),z=x.slice()
  for(let i=0;i<width;i++){
    const a=((i+.5)/width-.5)*Math.PI*2
    x[i]=Math.cos(a);z[i]=-Math.sin(a)
  }
  const custom=images.height&&sampleField(images.height,width,true)
  const cover=images.cloudMap&&sampleField(images.cloudMap,width,false)
  let j=0,row=0
  return (rows:number)=>{
    const end=Math.min(n,row+rows)
    for(;row<end;row++){
      const lat=((row+.5)/n-.5)*Math.PI,y=Math.sin(lat),r=Math.cos(lat)
      for(let i=0;i<width;i++,j++){
        const X=x[i]*r,Z=z[i]*r
        shape(X,y,Z,d)
        if(p.star){
          // Convection, bipolar arc, spot and facular coverage. No height
          // map is used for a star, so these fit in the existing RGBA tile.
          field[j*4]=Math.round(d.elevation*255)
          field[j*4+1]=Math.round(d.arc!*255)
          field[j*4+2]=Math.round(d.roughness*255)
          field[j*4+3]=Math.round(d.pigment*255)
        }else if(p.gas){
          field[j*4]=Math.round(d.elevation*255)
          field[j*4+1]=128+Math.round(127*d.roughness)
          field[j*4+2]=jet(d.drift!)
          field[j*4+3]=jet(d.rise!)
        }else{
          const h=custom?custom[j]:Math.round(d.elevation*65535)
          field[j*4]=h>>8;field[j*4+1]=h&255
          field[j*4+2]=Math.round(d.roughness*255)
          field[j*4+3]=Math.round(d.pigment*255)
        }
        if(weather){
          sky?.(X,y,Z,d)
          weather[j*2]=cover?cover[j]:Math.round(d.weather*255)
          weather[j*2+1]=cover?cover[j]:Math.round(d.veil*255)
        }
      }
    }

    if(row<n)return
    const result:Atlas={width,field,weather,level,cutoff,suppliedHeight:!!custom,albedo:images.albedo,normal:images.normal}
    if(width===chartWidth)result.miniature=colorMap(p,result)
    return result
  }
}

export function bake(p:Parameters,width:number,images:Inputs<Raster>={}):Atlas{
  return prepare(p,width,images)(width/2)!
}
