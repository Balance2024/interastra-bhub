// The title shot rides the same exterior orbit rig as the pilot. Values
// are bearing and height in radians, follow distance and camera bank.
// Travel from starboard around the jets to the lit port bow. After a
// complete pass the view settles into a gentle inspection of the glass.
export const openingPoses=[
  [.783,.177,44.93,-.032],[.641,.18,45.27,-.009],[.41,.187,45.48,.016],
  [.102,.207,43.3,.073],[-.261,.245,43.21,.132],[-.632,.282,44.8,.123],
  [-1.003,.276,45.7,.039],[-1.346,.283,45.3,-.081],[-1.719,.327,44.49,-.167],
  [-2.026,.376,42.7,-.106],[-2.232,.412,40.12,.015],[-2.377,.428,38.71,.082]
]
const span=11.4
export const boardingDuration=span*(openingPoses.length-1)
export function boarding(seconds:number){
  const t=Math.max(0,seconds)/span
  const end=openingPoses.length-1
  const pose=(key:number)=>openingPoses[Math.max(0,Math.min(end,key))]
  function at(id:number){
    if(t>=end){
      const extra=seconds-boardingDuration
      return pose(end)[id]+[.111,.041,1.34,.038][id]*(1-Math.exp(-extra*.18))*Math.sin(extra*[.053,.104,.071,-.086][id])
    }
    const i=Math.floor(t),u=t-i
    const a=pose(i-1)[id],b=pose(i)[id],c=pose(i+1)[id],d=pose(i+2)[id]
    const entry=i===0?c-b:.5*(c-a),exit=i===end-1?0:.5*(d-b)
    return b+(c-b)*u*u*(3-2*u)+entry*u*(1-u)**2-exit*u*u*(1-u)
  }
  return {az:at(0),elevation:at(1),distance:at(2),bank:at(3)}
}
