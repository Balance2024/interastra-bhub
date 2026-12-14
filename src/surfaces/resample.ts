// Work in map coordinates, never in display colour space. An image from
// the worker has one byte per texel. Direct callers may supply RGBA.
export type ScalarMap={width:number,data:Uint8Array,redOnly?:true}

// Apply the same 1-D kernel along parallels and meridians. Shrinking uses
// the exact area of the source cells under a pixel. Enlarging uses a
// Catmull–Rom spline clamped to the neighbouring pair, so it cannot invent
// a new ridge above the shoreline. The first and last columns are adjacent.
function filter(input:number,output:number,wrap:boolean){
  const scale=input/output
  const index=(i:number)=>wrap?(i%input+input)%input:Math.max(0,Math.min(input-1,i))
  const start=new Int32Array(output),end=new Int32Array(output)
  const before=new Int32Array(output),after=new Int32Array(output)
  const u=new Float64Array(output),v=new Float64Array(output)
  for(let j=0;j<output;j++){
    if(scale<1){
      const x=(j+.5)*scale-.5,i=Math.floor(x)
      before[j]=index(i-1);start[j]=index(i);end[j]=index(i+1);after[j]=index(i+2)
      u[j]=x-i
    }else{
      const a=j*scale,b=(j+1)*scale
      start[j]=Math.floor(a);end[j]=Math.min(input-1,Math.ceil(b)-1)
      u[j]=start[j]+1-a;v[j]=b-end[j]
    }
  }
  return (data:Uint8Array|Float32Array,base:number,step:number,j:number)=>{
    const a=start[j],b=end[j]
    const p=data[base+step*a],q=data[base+step*b]
    if(scale>=1){
      if(a===b)return p
      let sum=p*u[j]+q*v[j]
      for(let i=a+1;i<b;i++)sum+=data[base+step*i]
      return sum/scale
    }
    const l=data[base+step*before[j]],r=data[base+step*after[j]],t=u[j]
    const z=p+.5*t*((q-l)+t*((2*l-5*p+4*q-r)+t*(3*(p-q)+r-l)))
    return Math.min(Math.max(p,q),Math.max(Math.min(p,q),z))
  }
}

function sample(source:ScalarMap,width:number,sixteen:boolean,channel=0){
  const stride=source.redOnly?1:4
  const {data,width:w}=source
  const count=width*width/2
  const out=sixteen?new Uint16Array(count):new Uint8Array(count)
  const factor=sixteen?257:1
  if(width===w){
    for(let i=0;i<count;i++)out[i]=data[i*stride+channel]*factor
    return out
  }
  const row=filter(w,width,true),column=filter(w/2,width/2,false)
  const temp=new Float32Array(width*w/2)
  for(let y=0;y<w/2;y++)for(let x=0;x<width;x++){
    temp[y*width+x]=row(data,y*w*stride+channel,stride,x)
  }
  for(let y=0;y<width/2;y++)for(let x=0;x<width;x++){
    out[y*width+x]=Math.round(column(temp,x,width,y)*factor)
  }
  return out
}

export function sampleField(source:ScalarMap,width:number,sixteen:boolean){
  return sample(source,width,sixteen)
}

// Small albedo and normal charts use the same spherical footprint as the
// scalar masks. Close textures keep every pixel of the original survey.
export function resizeColor(source:ScalarMap,width:number){
  if(width===source.width)return source
  const data=new Uint8Array(width*width*2).fill(255)
  for(let k=0;k<3;k++){
    const values=sample(source,width,false,k)
    for(let i=0;i<values.length;i++)data[i*4+k]=values[i]
  }
  return {width,data}
}
