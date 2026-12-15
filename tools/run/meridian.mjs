// node tools/run/meridian.mjs — bake Meridian's exterior to a single mobile draw.
// No textures or third-party meshes. Bake occlusion from 42 orthographic views.
import {MeshStandardMaterial,Vector3} from 'three'
import {MeshoptSimplifier as simplifier} from 'three/addons/libs/meshopt_simplifier.module.js'
import {writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {shell} from '../../src/ship.ts'
import {details} from '../../src/fuselage.ts'
import {propulsion} from '../../src/drives.ts'

const hull=shell(new MeshStandardMaterial({color:0x18344d,metalness:.9}))
hull.add(details(),propulsion().group)
const positions=[],atts=[],faces=[],lookup=new Map()
hull.traverse(({geometry:g,material:m})=>{
  if(!g||!m.color)return // the engine effect is drawn dynamically
  const {normal:n,position:p}=g.attributes
  const color=m.color.clone().convertLinearToSRGB().toArray().map(c=>Math.min(1,c))
  const mat=m.isMeshBasicMaterial?1:m.metalness*.85
  for(let i=0;i<p.count;i++){
    const xyz=[p.getX(i),p.getY(i),p.getZ(i)].map(c=>Math.round(c*1700)/1700)
    const a=[n.getX(i),n.getY(i),n.getZ(i),...color,mat].map(c=>Math.round(c*127)/127)
    const code=[...xyz,...a].join(',')
    if(!lookup.has(code)){
      lookup.set(code,positions.length/3)
      positions.push(...xyz)
      atts.push(...a)
    }
    faces.push(lookup.get(code))
  }
})
await simplifier.ready
const [indices]=simplifier.simplifyWithAttributes(new Uint32Array(faces),new Float32Array(positions),3,
  new Float32Array(atts),7,[.002,.002,.002,.005,.005,.005,.003],null,34000*3,.004,['Permissive','Prune'])
const [remap,num]=simplifier.compactMesh(indices)
console.log(num,'vertices',indices.length/3,'triangles')
const pos=new Float32Array(num*3),data=new Float32Array(num*7)
for(let i=0;i<remap.length;i++){
  if(remap[i]>=num)continue
  pos.set(positions.slice(3*i,3*i+3),3*remap[i])
  data.set(atts.slice(7*i,7*i+7),7*remap[i])
}

const side=1024,scale=side/42
const depth=new Float32Array(side*side)
const u=new Float32Array(num),v=new Float32Array(num),z=new Float32Array(num)
const exposed=new Float32Array(num),total=new Float32Array(num)
const dir=new Vector3(),up=new Vector3(0,1,0),left=new Vector3(),top=new Vector3()
for(let view=0;view<42;view++){
  dir.setFromSphericalCoords(1,Math.acos(2*(view+.5)/42-1),view*2.399963)
  left.crossVectors(up,dir).normalize()
  top.crossVectors(dir,left)
  depth.fill(-Infinity)
  for(let i=0;i<num;i++){
    const x=pos[3*i],y=pos[3*i+1],d=pos[3*i+2]
    u[i]=(x*left.x+y*left.y+d*left.z)*scale+side/2
    v[i]=(x*top.x+y*top.y+d*top.z)*scale+side/2
    z[i]=(x*dir.x+y*dir.y+d*dir.z)*scale
  }
  for(let j=0;j<indices.length;j+=3){
    const a=indices[j],b=indices[j+1],c=indices[j+2]
    const A=u[b]-u[a],B=u[c]-u[a],C=v[b]-v[a],D=v[c]-v[a]
    const det=A*D-B*C
    if(det<=0)continue
    const x0=Math.ceil(Math.min(u[a],u[b],u[c])),x1=Math.max(u[a],u[b],u[c])
    const y0=Math.ceil(Math.min(v[a],v[b],v[c])),y1=Math.max(v[a],v[b],v[c])
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const r=((x-u[a])*D-(y-v[a])*B)/det,t=((y-v[a])*A-(x-u[a])*C)/det
      if(r<0||t<0||r+t>1)continue
      const pixel=x+y*side
      depth[pixel]=Math.max(depth[pixel],z[a]+r*(z[b]-z[a])+t*(z[c]-z[a]))
    }
  }
  for(let i=0;i<num;i++){
    const w=Math.max(0,dir.x*data[i*7]+dir.y*data[i*7+1]+dir.z*data[i*7+2])
    total[i]+=w
    if(z[i]+1.45>=depth[Math.round(u[i])+Math.round(v[i])*side])exposed[i]+=w
  }
}
// Header, positions, normals, surface RGB + metallic/lit flag, occlusion, faces.
const bytes=Buffer.alloc(4+14*num+indices.length*2)
if(num>=65536)throw Error('Meridian index overflow')
bytes.writeUInt32LE(num)
for(let i=0;i<num;i++){
  for(let k=0;k<3;k++){
    bytes.writeInt16LE(Math.round(pos[3*i+k]*1700),4+6*i+2*k)
    bytes.writeInt8(Math.round(127*data[7*i+k]),4+6*num+3*i+k)
  }
  for(let k=0;k<4;k++)bytes[4+9*num+4*i+k]=Math.round(255*data[7*i+k+3])
  bytes[4+13*num+i]=Math.round(255*exposed[i]/Math.max(.001,total[i]))
}
for(const [i,index] of indices.entries())bytes.writeUInt16LE(index,4+14*num+i*2)
const bytesOut=gzipSync(bytes,{level:9})
await writeFile('src/run/meridian.bin.gz',bytesOut)
console.log(bytesOut.length,'bytes')
