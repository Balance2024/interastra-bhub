import * as T from 'three'
import {variety,chip,envelope} from './bodies.ts'
import {clamp} from './math.ts'

// Shared indexed icosphere. Each subdivision retains all earlier vertices,
// so silhouettes do not get re-randomised on approach. Each texture entry
// holds the surface radius, outward normal and local sky exposure at one
// direction. Drawing a whole level of detail takes one instanced draw call.
export function fragmentMeshes(){
  const directions:number[]=[],levels:Uint16Array[]=[]
  const parents:[number,number,number][]=[]
  const seed=new T.IcosahedronGeometry(1,0)
  const pos=seed.attributes.position
  const known=new Map<string,number>()
  const triangles=[]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const key=[x,y,z].join(',')
    if(!known.has(key)){
      known.set(key,directions.length/3)
      directions.push(x,y,z)
    }
    triangles.push(known.get(key)!)
  }
  levels.push(new Uint16Array(triangles))
  seed.dispose()
  while(levels.length<5){
    const edge=new Map<number,number>(),previous=levels.at(-1)!
    const next:number[]=[]
    function midpoint(a:number,b:number){
      const k=Math.min(a,b)*65536+Math.max(a,b)
      const found=edge.get(k)
      if(found!==undefined)return found
      const x=directions[a*3]+directions[b*3],y=directions[a*3+1]+directions[b*3+1],z=directions[a*3+2]+directions[b*3+2]
      const length=Math.hypot(x,y,z),index=directions.length/3
      directions.push(x/length,y/length,z/length)
      parents[index]=[a,b,levels.length]
      edge.set(k,index)
      return index
    }
    for(let i=0;i<previous.length;i+=3){
      const a=previous[i],b=previous[i+1],c=previous[i+2]
      const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a)
      next.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca)
    }
    levels.push(new Uint16Array(next))
  }
  const points=new T.Float32BufferAttribute(directions,3)
  const geometry=levels.map((level,lod)=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',points)
    g.setIndex(new T.BufferAttribute(level,1))
    // New vertices start at the midpoint of the previous, already
    // displaced edge. The GPU brings out relief as the rock gets closer.
    for(let j=0;j<2;j++){
      const edges=new T.BufferAttribute(new Float32Array(points.count*4),4)
      for(let i=0;i<points.count;i++){
        const pair=parents[i]
        if(!pair||pair[2]!==lod){edges.setW(i,-1);continue}
        const v=pair[j]
        edges.setXYZW(i,points.getX(v),points.getY(v),points.getZ(v),v)
      }
      g.setAttribute(j===0?'edgeA':'edgeB',edges)
    }
    return g
  })
  const width=1024,rows=Math.ceil(points.count/width)
  const data=new Float32Array(width*rows*variety*4)
  const displaced=new T.BufferGeometry(),faces=levels.at(-1)!
  const verts=new T.BufferAttribute(new Float32Array(directions.length),3)
  displaced.setIndex(new T.BufferAttribute(faces,1))
  displaced.setAttribute('position',verts)
  const neighbours=Array.from({length:points.count},()=>[] as number[])
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    neighbours[a].push(b);neighbours[b].push(c);neighbours[c].push(a)
  }
  const radii=new Float32Array(points.count)
  for(let id=0;id<variety;id++){
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),y=points.getY(i),z=points.getZ(i)
      const h=radii[i]=envelope(id,x,y,z)+chip(id,x,y,z)
      verts.setXYZ(i,h*x,h*y,h*z)
    }
    displaced.computeVertexNormals()
    const normals=displaced.attributes.normal
    for(let i=0;i<points.count;i++){
      const index=4*(id*width*rows+i)
      const h=radii[i]
      let laplacian=0
      for(const j of neighbours[i])laplacian+=radii[j]-h
      const exposure=clamp(.94-1.2*laplacian+(h-.88)*.31,.42,1.09)
      data[index]=normals.getX(i)*exposure
      data[index+1]=normals.getY(i)*exposure
      data[index+2]=normals.getZ(i)*exposure
      data[index+3]=h
    }
  }
  displaced.dispose()
  const atlas=new T.DataTexture(data,width,rows*variety,T.RGBAFormat,T.FloatType)
  atlas.needsUpdate=true
  return {geometry,atlas,rows}
}
