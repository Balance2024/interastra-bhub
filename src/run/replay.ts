import {capture,type Movie} from './clip.ts'
import {type Pose,type RunEvent} from './course.ts'
import {type FlightTape} from './recorder.ts'
import type {AudioDeck} from './sound.ts'

export type Cue={t:number,event:RunEvent,chain:number}

// One timeline for the playback view and the encoded clip. The final
// tracking shot slows as the ship reaches the ice. No flight integration.
export class Replay {
  private tape:FlightTape
  private elapsed=0
  private duration:number
  private slowdown:number
  private recording?:ReturnType<typeof capture>
  private cues:Cue[]
  time=0
  hit=-1
  pose:Pose
  constructor(tape:FlightTape,cues:Cue[],canvas:HTMLCanvasElement,audio:AudioDeck,record:boolean){
    this.tape=tape
    this.pose=tape.sample(0)
    this.cues=cues.filter(c=>c.t>this.pose.t)
    this.slowdown=Math.min(tape.duration*.41,.63)
    this.duration=tape.duration+this.slowdown
    if(record){
      try{this.recording=capture(canvas,audio.stream)}catch{/* Playback can continue. */}
    }
  }
  advance(dt:number,audio:AudioDeck){
    this.elapsed+=dt
    const normal=this.tape.duration-this.slowdown
    this.time=Math.min(this.elapsed,normal)+Math.max(this.elapsed-normal,0)*.5
    this.hit=this.elapsed-this.duration
    this.pose=this.tape.sample(this.time)
    while(this.cues.length&&this.cues[0].t<=this.pose.t){
      const cue=this.cues.shift()!
      audio.cue(cue.event,cue.chain)
    }
    audio.drive(this.hit>=0?undefined:this.pose)
  }
  get progress(){return Math.min(1,this.elapsed/this.duration)}
  paint(){
    this.recording?.paint(this.pose,this.hit)
    return this.hit>1.17
  }
  async close(keep:boolean):Promise<Movie|undefined>{
    try{return await this.recording?.finish(keep)}catch{return}
  }
}
