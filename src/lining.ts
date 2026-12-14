import {parts,paint,lit,steel,gray,graphite,deep,orange,lamp} from './ship.ts'
import {chamfer,conduit,ring,type Tools} from './metalwork.ts'

const charcoal=paint(0x191c22,.37,.56),alloy=paint(0x81776d,.68,.31)
const chalk=paint(0xb8ae9f,.35,.41),braid=paint(0x282620,.48,.69)
const rubber=paint(0x14171b,.09,.73),stainless=paint(0xc3b298,.84,.29)
const dim=lit(0xbc7143)
const h=Math.PI/2
const sides=[-1,1]
function screw(t:Tools,x:number,y:number,z:number,r=.006){
  t.tube(charcoal,x,y,z,r,r*.32,h,0,r,12)
  t.tube(stainless,x,y,z+r*.22,r*.77,r*.46,h,0,r*.72,12)
  t.tube(rubber,x,y,z+r*.52,r*.35,r*.232,h,0,r*.329,6)
}
function moduleAt(t:Tools,x:number,y:number,z:number,ry:number,rx=0){
  const sub=parts()
  const group=sub.group
  group.rotation.set(rx,ry,0,'YXZ')
  group.position.set(x,y,z)
  t.group.add(group)
  return sub
}

// Two low, inward-canted blower housings, with rotary air outlets and
// finger guards. Fixed mechanical details, no imitation screen controls.
export function cheeks(t:Tools){
  for(const s of sides){
    const plate=moduleAt(t,s*1.23,-.374,-.739,-s*.53,.016)
    const {box,tube}=plate
    chamfer(plate,rubber,0,-.027,-.136,.642,.453,.289,.089,.034)
    chamfer(plate,chalk,0,-.025,-.053,.611,.427,.184,.098,.031)
    chamfer(plate,alloy,0,-.022,.012,.569,.387,.084,.074,.018)
    chamfer(plate,graphite,0,-.022,.038,.554,.371,.054,.072,.011)
    const x=s*.097
    // Fabricated vent stack.
    chamfer(plate,rubber,x,.003,.075,.249,.245,.028,.032,.007)
    chamfer(plate,alloy,x,.003,.083,.226,.217,.027,.034,.006)
    chamfer(plate,deep,x,.003,.094,.21,.199,.022,.029,.005)
    for(let k=0;k<9;k++){
      box(graphite,x,.08-k*.019,.106,k===0||k===8?.148:.183,.008,.019,.002,-.34)
    }
    box(steel,x,.002,.118,.009,.174,.009,.002)
    for(const i of sides){
      box(charcoal,x+i*.068,-.141,.068,.084,.033,.018,.003)
      box(i===s?lamp:dim,x+i*.068,-.14,.079,.056,.007,.005,.0015)
    }
    const u=-s*.151
    tube(charcoal,u,-.017,.084,.106,.036,h,0,.104,44)
    ring(plate,alloy,u,-.017,.098,.097,.007)
    tube(steel,u,-.017,.107,.085,.018,h,0,.078,44)
    tube(deep,u,-.017,.118,.074,.027,h,0,.067,44)
    ring(plate,graphite,u,-.017,.13,.064,.008)
    for(let j=0;j<15;j++){
      const angle=j*Math.PI*2/15
      box(alloy,u+Math.cos(angle)*.042,Math.sin(angle)*.042-.017,.13,.037,.005,.009,.001,.23,0,angle+.24)
    }
    tube(charcoal,u,-.017,.132,.028,.021,h,0,.022,24)
    tube(steel,u,-.017,.146,.012,.01)
    for(const i of sides)for(const j of sides)screw(plate,i*.219,-.022+j*.144,.069,.008)
    // Narrow inboard cover catches a rim of light above the hand rests.
    chamfer(plate,braid,0,.168,-.081,.48,.218,.027,.033,.007,-h)
    for(let k=0;k<9;k++)box(charcoal,s*(.114-k*.028),.185,-.084,.016,.012,.141,.002,0,0,.094)
    plate.finish()
    t.box(graphite,s*1.053,-.475,-.962,.175,.129,.339,.023,0,-s*.32)
    t.box(alloy,s*1.063,-.399,-.963,.134,.043,.273,.01,0,-s*.32)
  }
}

export function sills(t:Tools){
  for(const s of sides){
    const top=moduleAt(t,s*2.17,-.192,-13.136,-h*s,-h)
    chamfer(top,graphite,0,0,-.007,2.215,.439,.065,.061,.015)
    chamfer(top,alloy,0,0,.012,2.167,.394,.041,.057,.009)
    for(let j=0;j<3;j++){
      const x=-.708+j*.708
      chamfer(top,j===1?rubber:graphite,x,0,.033,.687,.357,.021,.046,.005)
      if(j===1){
        chamfer(top,charcoal,x,0,.041,.624,.296,.023,.048,.006)
        for(let k=0;k<19;k++)top.box(alloy,x-.254+k*.028,.012,.056,.011,.196,.016,.002,0,.26)
        top.box(steel,x,.011,.069,.548,.014,.018,.004)
      }else{
        chamfer(top,chalk,x,0,.047,.621,.282,.029,.036,.006)
        chamfer(top,charcoal,x,.059,.063,.153,.056,.018,.009,.004)
        top.box(steel,x,.057,.073,.111,.017,.011,.003)
      }
      for(const k of sides)for(const l of sides)screw(top,x+k*.263,l*.097,.064,.011)
    }
    top.finish()
    const wall=moduleAt(t,s*1.858,-.489,-13.134,-h*s)
    chamfer(wall,alloy,0,-.005,.016,2.319,.466,.052,.066,.016)
    chamfer(wall,chalk,0,-.003,.035,2.294,.446,.055,.064,.014)
    chamfer(wall,rubber,0,.035,.07,2.128,.227,.039,.036,.008)
    chamfer(wall,charcoal,0,.035,.086,2.079,.184,.028,.043,.006)
    for(let j=0;j<3;j++){
      const x=-.69+j*.69
      for(let k=0;k<15;k++)wall.box(graphite,x-.273+k*.039,.014,.105,.016,.114,.038,.003,0,.282)
      wall.box(dim,x,.099,.101,.56,.009,.005,.002)
      for(const sign of sides)screw(wall,x+.301*sign,-.142,.067,.013)
    }
    for(const i of sides){
      wall.box(steel,.342*i,.023,.11,.044,.181,.046,.007)
      wall.box(gray,.342*i,.039,.124,.023,.046,.024,.005)
    }
    wall.finish()
    conduit(t,orange,[[s*1.88,-.458,-13.783],[s*1.809,-.454,-13.78],[s*1.723,-.393,-13.747],[s*1.695,-.368,-13.676],[s*1.695,-.368,-12.626],[s*1.725,-.403,-12.554],[s*1.831,-.45,-12.491],[s*1.884,-.45,-12.49]],.037,14)
    for(const z of [-13.823,-12.479]){
      t.tube(rubber,1.846*s,-.449,z,.071,.174,h,h)
      t.tube(steel,1.765*s,-.449,z,.066,.072,h,h,.062,12)
    }
    // Trim channels directly under the window posts.
    for(let j=0;j<4;j++){
      const z=-13.036+1.236*j
      t.box(steel,s*3.133,-.188,z,.15,.053,1.189,.011)
      for(let k=0;k<3;k++){
        t.box(rubber,s*3.134,-.15,z-.334+.327*k,.103,.037,.247,.01)
        t.box(dim,s*3.132,-.127,z-.334+.327*k,.046,.019,.156,.004)
      }
    }
    // Removable trim around the footwell and seat restraints.
    t.box(steel,s*.664,-1.033,-13.546,.118,.292,1.993,.037)
    t.box(charcoal,s*.659,-.898,-13.478,.097,.102,1.824,.028)
    t.box(graphite,s*.421,-1.186,-13.808,.33,.111,.706,.027,.27)
    for(let j=0;j<7;j++)t.box(gray,s*.424,-1.049-j*.025,-14.036+j*.067,.269,.019,.027,.005,.31)
  }
}

export function shelf(t:Tools){
  const {box,tube}=t
  for(const s of sides){
    const cheek=moduleAt(t,s*.578,-.493,-.57,-s*.14)
    chamfer(cheek,alloy,0,0,0,.146,.143,.06,.024,.008)
    chamfer(cheek,chalk,0,0,.013,.129,.129,.051,.02,.008)
    chamfer(cheek,charcoal,0,.009,.039,.087,.061,.014,.009,.003)
    for(let i=0;i<4;i++)cheek.box(alloy,-.027+i*.018,.009,.048,.006,.044,.006,.002)
    for(const i of sides)screw(cheek,i*.04,-.041,.041,.005)
    cheek.finish()
    box(brass,s*.507,-.443,-.845,.046,.039,.073,.011)
    box(charcoal,s*.342,-.422,-.832,.054,.06,.054,.011)
    tube(steel,s*.342,-.39,-.83,.006,.006,0)
  }
  const base=moduleAt(t,0,-.558,-.719,0)
  chamfer(base,charcoal,0,0,-.02,.613,.184,.14,.038,.017)
  chamfer(base,braid,0,0,.029,.582,.154,.046,.026,.01)
  chamfer(base,rubber,0,.011,.049,.552,.089,.028,.016,.006)
  for(let j=0;j<30;j++)base.box(graphite,-.243+j*.0168,.01,.059,.008,.071,.014,.002,-.22)
  for(const s of sides)screw(base,.271*s,-.049,.052,.007)
  base.finish()
}
const brass=paint(0xad8256,.73,.28)
