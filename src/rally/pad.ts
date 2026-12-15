// Standard controller mapping only. Keyboard and touch stay available even
// after a pad has connected. The sticks never write to the vehicle state.
export function axis(value:number){
  const unit=Math.min(1,Math.max(0,(Math.abs(value)-.116)/.884))
  return unit?Math.sign(value)*unit*(.55+.45*unit):0
}
const mapped=[0,1,2,3,5,9] as const
const commands=['go','back','jump','retry','pitch','pause'] as const
type Command=typeof commands[number]
export class Pad {
  steer=0
  pedal=0
  drift=false
  active=false
  private available=true
  private held=0
  poll():Command|undefined{
    if(!this.available)return
    let p:Gamepad|undefined
    try{
      const pads=navigator.getGamepads?.()
      if(pads)for(const device of pads){
        if(device?.connected&&device.mapping==='standard'){p=device;break}
      }
    }catch{this.available=false}
    if(!p){
      this.pedal=this.steer=this.held=0
      this.active=this.drift=false
      return
    }
    const trigger=(i:number)=>Math.max(0,((p.buttons[i]?.value??0)-.055)/.945)
    this.steer=Number(!!p.buttons[15]?.pressed)-Number(!!p.buttons[14]?.pressed)||axis(p.axes[0]??0)
    this.drift=!!p.buttons[4]?.pressed
    this.pedal=trigger(7)-trigger(6)
    let next=0,edge:Command|undefined
    for(let i=0;i<mapped.length;i++)if(p.buttons[mapped[i]]?.pressed){
      next|=1<<i
      if(!(this.held&(1<<i)))edge=commands[i]
    }
    this.held=next
    if(this.pedal||this.steer||this.drift||next)this.active=true
    return edge
  }
}
