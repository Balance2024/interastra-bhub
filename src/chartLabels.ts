import type {Marker} from './chartProjection.ts'

type Box={x:number,y:number,width:number}

// Place the ship, intercept and current selection first. Keep their names
// readable even on narrow plots. In a crowded cluster the remaining names
// can yield to a hovered world. Their ray targets and index entries stay live.
export function chartLabels(w:number,h:number,objects:Marker[],mobile=false){
  const occupied:Box[]=[]
  const span=Math.max(0,w-14)
  function place(p:Marker,width:number,priority=false,above=false){
    width=Math.min(span,width)
    const dx=width/2+6
    let best:Box|undefined
    let cost=Infinity
    for(let ring=0;ring<6;ring++){
      if(cost<ring*17)break
      for(const [j,a] of [0,Math.PI,Math.PI/2,-Math.PI/2,.83,-.83,2.31,-2.31].entries()){
        const tx=p.x+Math.sin(a)*(p.r+dx+ring*25)
        const ty=p.y+Math.cos(a)*(above?-1:1)*(p.r+22+ring*21)
        const x=Math.min(w-dx,Math.max(dx,tx))
        const y=Math.min(h-18,Math.max(18,ty))
        if(mobile){
          if(y>h-70&&(x+dx>w-150||x-dx<108||w>=516&&Math.abs(x-w/2)<dx+85))continue
        }else if(y>h-85&&(x-dx<420||x+dx>w-152))continue
        if(occupied.some(q=>Math.abs(y-q.y)<34&&Math.abs(x-q.x)<dx+q.width*.5))continue
        let score=ring*17+j+Math.hypot(tx-x,ty-y)*.8
        if(score>=cost)continue
        for(const q of objects){
          if(!q.visible)continue
          const a=Math.max(0,Math.abs(x-q.x)-width*.5),b=Math.max(0,Math.abs(y-q.y)-14)
          if(a*a+b*b<(q.r+4)**2)score+=200
        }
        if(score<cost){
          cost=score;best={x,y,width}
        }
      }
    }
    if(best&&(priority||cost<128)){
      occupied.push(best)
      return best
    }
  }
  return {place,limit:Math.min(22,Math.max(7,Math.ceil(w*h/28500)))}
}

// Keep the designation at the end of a long name. Prefer complete words,
// and never split a letter from its accent or a supplementary character.
// The catalogue, accessible name, tooltip and flight plan keep the original.
export function chartNames(names:string[],fits:(text:string)=>boolean){
  const clip=(parts:string[],join:string)=>{
    for(let keep=parts.length-1;keep>=2;keep--){
      const first=parts.slice(0,Math.ceil(keep/2)).join(join).trimEnd()
      const last=parts.slice(-Math.floor(keep/2)).join(join).trimStart()
      const text=first+join+'…'+join+last
      if(fits(text))return text
    }
  }
  const letters=(s:string):string[]=>s.match(/\P{M}\p{M}*/gu)??[]
  const display=names.map(name=>{
    if(fits(name))return name
    return clip(name.split(/ +/),' ')??clip(letters(name),'')??'…'
  })
  // A numbered family can also put its identifying token in the middle.
  // Reveal that token in place of the shared prefix and suffix.
  const groups=new Map<string,number[]>()
  for(const [i,name] of display.entries()){
    const key=name.toLowerCase()
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(i)
  }
  for(const group of groups.values()){
    if(group.length<2)continue
    const parts=group.map(i=>letters(names[i]))
    for(const [j,i] of group.entries()){
      // Find the closest sibling. Different branches of a naming scheme
      // can share one, two or several words before their designations.
      let skip=0
      for(const row of parts){
        if(row===parts[j])continue
        let k=0
        while(k<parts[j].length-1&&row[k]===parts[j][k])k++
        skip=Math.max(skip,k)
      }
      // Prefer the whole word or number, even if its first digit is shared.
      const boundary=skip>0?parts[j].lastIndexOf(' ',skip-1):-1
      const tail=parts[j].slice(boundary<0?skip:boundary+1).join('').trim()
      const token=tail.split(/ +/)[0],prefix=names[i].split(' ')[0]
      const variants=['…'+tail,prefix+' … '+token,'…'+token+'…']
      display[i]=variants.find(fits)??clip(['…',...parts[j].slice(skip)],'')??display[i]
    }
  }
  return display
}
