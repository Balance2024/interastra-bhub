import * as T from 'three'
import {Vector3 as V} from 'three'
import type {Coaming} from './canopyFit.ts'
import {pilot,rows,sections,drives} from './ship.ts'

/** All coordinates here are in metres in the ship frame, bow along -Z. */
export interface Airframe {
  origin:V
  sourceScale:number
  rotation:T.Quaternion
  eye:V
  deskScale:number
  sill:number
  surround:[V,V][]
  coaming?:Coaming[]
  ports:{position:V,radius:number}[]
  length:number
}
export const meridian:Airframe={
  origin:new V(),sourceScale:1,rotation:new T.Quaternion(),
  eye:pilot,deskScale:1,sill:rows[4][0],length:34.15,
  ports:drives.map(position=>({position,radius:1.535})),
  surround:[-1,1].flatMap(sign=>{
    const lower=sections(rows[4],sign),upper=sections(rows[5],sign)
    const edges:[V,V][]=[]
    for(const row of [lower,upper])for(let i=1;i<row.length;i++)edges.push([row[i-1],row[i]])
    for(const j of [1,3,4,5,6])edges.push([lower[j],upper[j]])
    return edges
  })
}
