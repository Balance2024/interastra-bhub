// Seeded difficulty probe. Synthetic pilots measure sensitivity to reaction
// time and steering error. These are not human completion times.
import {Run,step,random} from '../../src/run/course.ts'
import {keyboard} from '../../src/run/steering.ts'
import {select} from './routes.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
const results={}
const seeds=Array.from({length:60},(_,i)=>Number(new Date(Date.UTC(2026,11,i+1)).toISOString().slice(0,10).replaceAll('-','')))
function summary(samples){
  const sorted=samples.sort((a,b)=>a-b)
  const result={}
  for(const q of [0,.1,.5,.9,.99,1])result['p'+Math.round(q*100)]=+sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))].toFixed(2)
  return result
}
for(const [name,paths] of [
  ['idle',[[]]],
  ['lateral',[['KeyA'],['KeyD']]],
  ['vertical',[['KeyS'],['KeyW']]],
  ['diagonal',[['KeyA','KeyS'],['KeyD','KeyS'],['KeyA','KeyW'],['KeyD','KeyW']]]
]){
  const times=[],dist=[],travel=[]
  for(const seed of seeds)for(const path of paths){
    const r=new Run(seed),keys=new Set(path)
    const target={x:0,y:0}
    while(!r.crashed&&r.pose.t<120){
      keyboard(keys,target,step,r.pose.speed)
      r.tick(target)
    }
    times.push(r.pose.t);dist.push(r.pose.s);travel.push(Math.hypot(r.pose.x,r.pose.y))
  }
  results[name]={seconds:summary(times),meters:summary(dist),across:summary(travel)}
  console.log(name,results[name].seconds,results[name].across.p50,'m from centre')
}
for(const [name,scatter,delay,horizon] of [['novice',18,.42,1.15],['casual',12,.32,1.44],['practised',8,.24,1.54],['expert',4,.155,1.71]]){
  const rng=random(21),times=[],dist=[],boosts=[]
  let turns=0
  for(let i=0;i<120;i++){
    const r=new Run(seeds[i%seeds.length])
    let x=0,y=0,reaction=delay*.87,decision=0,action
    while(!r.crashed&&r.pose.t<110){
      if(decision<=0&&!action){
        const target=select(r.course,r.pose,{delay,margin:13,horizon,side:i%2===0?1:-1})
        if(Math.hypot(target.x-r.pose.x,target.y-r.pose.y)>4){
          action=target
          reaction=delay*(rng()*.52+.72)
        }
        decision=.23
      }
      if(action&&reaction<=0){
        const angle=rng()*2*Math.PI
        const e=scatter*(rng()+rng()+rng())*.64
        x=action.x+Math.cos(angle)*e
        y=action.y+Math.sin(angle)*e
        turns++
        action=undefined
        decision=.22
      }
      r.tick({x,y});decision-=step;reaction-=step
    }
    times.push(r.pose.t);dist.push(r.pose.s);boosts.push(r.skims)
  }
  results[name]={seconds:summary(times),meters:summary(dist),skims:summary(boosts),turns:turns/times.length}
  console.log(name,results[name].seconds,'skims',results[name].skims.p50)
}
if(process.argv[2]){
  const folder='../artifacts/saturn-run/'+process.argv[2]
  await mkdir(folder,{recursive:true})
  await writeFile(folder+'/balance.json',JSON.stringify(results,null,2))
}
