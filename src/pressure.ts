import * as T from 'three'
import {Vector3 as V} from 'three'
import {powder} from './trim.ts'
import {sills} from './lining.ts'
import {chamfer,conduit,ring,type Tools} from './metalwork.ts'
import {parts,rows,sections,paint,lit,steel,gray,graphite,orange,deep,ivory,lamp} from './ship.ts'

const seal=paint(0x111418,.24,.63),silk=powder(0x867b6c,.387,.452)
const lining=paint(0x3c3a39,.16,.59),sand=powder(0xb2a693,.27,.46)
const champagne=paint(0xb59162,.67,.32),clamp=paint(0x434039,.69,.34)
const honey=lit(0xffae49),indirect=lit(0xff8c32)
honey.color.multiplyScalar(5.8);indirect.color.multiplyScalar(1.42)
const PI=Math.PI,half=PI*.5,signs=[-1,1]
export function fastening(t:Tools,x:number,y:number,z:number,r:number,rx=0,ry=0){
  const d=new V(0,0,1).applyAxisAngle(new V(1,0,0),rx).applyAxisAngle(new V(0,1,0),ry)
  t.tube(seal,x,y,z,r,r*.48,rx+half,ry,r,12)
  t.tube(steel,x+d.x*r*.23,y+d.y*r*.23,z+d.z*r*.23,r*.72,r*.31,rx+half,ry,r*.72,12)
  t.tube(deep,x+d.x*r*.42,y+d.y*r*.42,z+d.z*r*.42,r*.37,r*.14,rx+half,ry,r*.34,6)
}

// A continuous return from the transverse head rail to each raked
// mullion. The outer endpoint is the actual upper corner of the glass.
function arch(t:Tools,s:number,b:V){
  const at=(x:number,y:number,z:number)=>b.clone().add(new V(s*x,y,z))
  const inside=new T.CubicBezierCurve3(at(-.526,-.105,.242),at(-.101,-.105,.242),
    at(-.092,-.104,.18),at(.099,-.293,-.02))
  const outside=new T.CubicBezierCurve3(at(-.514,.128,.296),at(-.074,.128,.296),
    at(.025,.026,.109),at(.247,-.251,-.043))
  const p=(u:number,v:number,h=0)=>{
    const q=inside.getPoint(u).lerp(outside.getPoint(u),v)
    q.z+=h
    return q
  }
  const layers=[
    [seal,.0,-.082],[seal,.001,-.008],[seal,.061,.006],
    [champagne,.106,.009],[clamp,.144,.006],[lining,.218,.029],
    [sand,.26,.041],[sand,.91,.041],[silk,.994,.012],
    [seal,1.,-.06],[seal,.0,-.082]
  ] as const
  for(let i=1;i<layers.length;i++){
    const [m,v,h]=layers[i],[,w,d]=layers[i-1]
    for(let j=0;j<22;j++){
      const a=j/22,c=(j+1)/22
      t.quad(m,p(a,w,d),p(c,w,d),p(c,v,h),p(a,v,h),s<0)
    }
  }
  for(const f of [0,1]){
    const verts=layers.slice(1).map(([,v,h])=>new T.Vector2(v,h))
    const geo=new T.BufferGeometry().setFromPoints(verts.map(v=>p(f,v.x,v.y)))
    geo.setIndex(T.ShapeUtils.triangulateShape(verts,[]).flatMap(indices=>s*(1-2*f)<0?indices.reverse():indices))
    geo.setAttribute('uv',new T.Float32BufferAttribute(verts.flatMap(v=>v.toArray()),2))
    geo.computeVertexNormals()
    t.add(lining,geo)
  }
  for(const u of [.398,.639,.853]){
    const a=p(u,.567,.041)
    fastening(t,a.x,a.y,a.z,.011,0,s*(u-.23)*.71)
  }
}

function canopy(t:Tools){
  const {bar,box,tube,quad}=t
  // Opaque backing on the inboard face of the skin. The visor is open in
  // these layers. Structural ribs, interior seals and cladding share vertices.
  for(const s of signs){
    const lines=rows.map(row=>sections(row,s))
    for(const j of [0,1,2,3,5,6,7]){
      const a=lines[j],b=lines[j+1]
      for(let k=1;k<a.length;k++){
        quad(j>3?lining:graphite,a[k-1],a[k],b[k],b[k-1],s<0)
      }
    }
    const low=lines[4],high=lines[5]
    quad(lining,low[5],low[6],high[6],high[5],s<0)
    for(const end of [1,3,4,5]){
      const a=low[end],b=high[end]
      const d=new V(-s*.059,.008,.065)
      const near=a.clone().add(d),far=b.clone().add(d)
      bar(seal,near,far,end===1?.119:.143,.116,.027)
      const shift=new V(-s*.038,0,.068)
      bar(end===1?clamp:sand,near.add(shift),far.add(shift),end===1?.061:.089,.072,.016)
      const trim=new V(s*.028,0,.034)
      bar(champagne,near.clone().add(trim),far.clone().add(trim),.01,.023,.004)
      if(end!==1)continue
      arch(t,s,b)
      for(let j=0;j<5;j++){
        const p=near.clone().lerp(far,.129+j*.177)
        fastening(t,p.x,p.y,p.z+.039,.0095)
      }
    }
    for(let j=1;j<low.length;j++){
      // Follow each change in horizontal normal. A fixed offset lets
      // the lower compression strip show through the raked side skin.
      const inset=(k:number)=>{
        const v=low[Math.min(k+1,low.length-1)].clone().sub(low[k]).normalize()
        if(k>0)v.add(low[k].clone().sub(low[k-1]).normalize()).normalize()
        return low[k].clone().add(new V(-s*.184*v.z,-.082,s*.124*v.x))
      }
      const y=new V(-s*.064,.041,j===1?.204:j===2?.127:.058)
      bar(seal,inset(j-1),inset(j),.192,.185,.041)
      bar(seal,high[j-1].clone().add(y),high[j].clone().add(y),.211,.193,.034)
      const a=new V(-s*.068,-.041,.101)
      bar(clamp,high[j-1].clone().add(a),high[j].clone().add(a),.051,.046,.01)
      if(j>2){
        const b=new V(-s*.116,.048,.12)
        bar(sand,high[j-1].clone().add(b),high[j].clone().add(b),.169,.178,.029)
      }
    }
  }
  // Upholstered overhead and warm light channels.
  box(graphite,0,1.789,-9.952,4.75,.429,7.529,.13)
  box(seal,0,1.625,-15.385,3.566,.199,.216,.046)
  box(silk,0,1.622,-15.411,3.53,.198,.181,.036)
  box(clamp,0,1.51,-15.35,3.474,.056,.049,.013)
  for(const s of signs){
    // Detailed engraved mounting plates right at the top of the pilot's view.
    chamfer(t,sand,s*.718,1.513,-15.301,.906,.218,.073,.029,.011,.321)
    chamfer(t,lining,s*.75,1.515,-15.264,.787,.161,.027,.025,.006,.321)
    chamfer(t,silk,s*.745,1.51,-15.251,.772,.144,.015,.019,.004,.321)
    chamfer(t,sand,s*1.355,1.497,-15.288,.459,.218,.105,.039,.016,.297)
    chamfer(t,clamp,s*1.317,1.428,-15.232,.225,.058,.043,.012,.006,.282)
    chamfer(t,seal,s*1.317,1.426,-15.207,.196,.046,.026,.009,.004,.282)
    chamfer(t,indirect,s*1.317,1.418,-15.19,.169,.03,.018,.005,.003,.273)
    chamfer(t,honey,s*1.317,1.417,-15.177,.131,.016,.01,.003,.0018,.273)
    for(const j of [1.073,.41,1.547])fastening(t,s*j,1.484,-15.223,.016,.301)
    // Flush captive latches on the forward brow covers.
    const sx=s*.936
    chamfer(t,seal,sx,1.467,-15.251,.069,.052,.009,.006,.002,.321)
    chamfer(t,clamp,sx,1.465,-15.245,.058,.044,.01,.004,.002,.321)
    box(sand,sx,1.46,-15.239,.028,.03,.008,.002,.321)
    box(seal,sx,1.46,-15.234,.005,.019,.004,0,.321)
    chamfer(t,sand,1.634*s,1.537,-15.315,.117,.209,.055,.018,.01,.168)
    box(lamp,s*1.46,1.503,-15.335,.309,.008,.019)
    for(let j=0;j<4;j++){
      const z=-14.709+j*.961
      box(j%2?lining:silk,s*.721,1.599,z,1.387,.082,.942,.032)
      const cx=s*.714
      if(j<2){
        chamfer(t,clamp,cx,1.552,z,1.014,.684,.016,.068,.004,half)
        chamfer(t,j?sand:silk,cx,1.547,z,.999,.666,.017,.068,.004,half)
        for(const u of signs){
          chamfer(t,seal,cx+u*.394,1.536,z-.197,.082,.044,.01,.007,.002,half)
          box(silk,cx+u*.394,1.531,z-.197,.062,.01,.031,.004)
          fastening(t,cx+u*.394,1.526,z-.197,.009,half)
          fastening(t,cx+u*.367,1.537,z+.227,.009,half)
        }
        if(!j){
          chamfer(t,lining,cx,1.536,z+.206,.352,.074,.009,.011,.002,half)
          for(let l=0;l<9;l++)box(seal,cx-.138+l*.034,1.53,z+.206,.019,.009,.045,.003)
        }
      }
      box(seal,s*1.57,1.57,z,.242,.157,.944,.026)
      box(steel,s*1.561,1.501,z,.213,.038,.714,.009)
      box(lamp,s*1.559,1.477,z,.037,.016,.583,.005)
      for(const dx of signs)for(const dz of signs)fastening(t,s*.721+dx*.554,1.552,z+dz*.351,.018,half)
    }
    box(gray,s*1.993,1.667,-11.58,.652,.264,5.02,.077)
    for(let j=0;j<8;j++)box(deep,s*2.121,1.507,-14.638+j*.174,.342,.04,.091,.016)
  }
  chamfer(t,sand,0,1.556,-15.274,.742,.256,.121,.035,.015,.32)
  chamfer(t,seal,0,1.55,-15.218,.626,.19,.085,.027,.013,.32)
  for(let j=0;j<20;j++)box(tile,(j-9.5)*.029,1.539,-15.163,.008,.16,.017,.003,.31)
  for(let j=0;j<3;j++)box(clamp,0,1.498+j*.039,-15.17+.014*j,.608,.008,.023,0,.32)
  box(seal,0,1.51,-15.278,.635,.043,.038,.007)
}
const tile=paint(0x565248,.36,.56)
// A sealed pressure hatch on the aft bulkhead. The handle, inspection
// port and latches share the cabin's existing material batches.
function aftHatch(t:Tools){
  const {box,tube}=t
  chamfer(t,seal,0,.14,-9.451,1.24,2.32,.134,.217,.024)
  chamfer(t,steel,0,.14,-9.503,1.187,2.265,.083,.206,.018)
  chamfer(t,deep,0,.14,-9.544,1.106,2.185,.058,.188,.012)
  chamfer(t,sand,0,.14,-9.563,1.025,2.101,.071,.161,.014)
  chamfer(t,silk,0,.14,-9.591,.89,1.944,.034,.132,.009)
  const y=.555
  tube(seal,0,y,-9.616,.336,.045,half,0,.336,48)
  ring(t,steel,0,y,-9.639,.292,.021)
  tube(graphite,0,y,-9.642,.265,.026,half,0,.265,48)
  ring(t,champagne,0,y,-9.657,.237,.008)
  tube(deep,0,y,-9.656,.226,.014,half,0,.226,48)
  for(let i=0;i<12;i++){
    const a=i*PI/6
    fastening(t,.317*Math.cos(a),y+.317*Math.sin(a),-9.641,.011,0,PI)
  }
  chamfer(t,seal,0,-.061,-9.61,.704,.238,.045,.043,.009)
  chamfer(t,graphite,0,-.061,-9.636,.673,.205,.016,.037,.005)
  tube(steel,0,-.061,-9.651,.082,.053)
  box(orange,0,-.061,-9.703,.581,.062,.061,.015)
  tube(clamp,0,-.061,-9.738,.049,.025,half,0,.048,8)
  chamfer(t,lining,0,-.529,-9.612,.702,.519,.028,.081,.007)
  chamfer(t,sand,0,-.529,-9.627,.669,.485,.021,.075,.006)
  for(let j=0;j<7;j++)box(seal,0,-.412-j*.039,-9.639,.437,.017,.016)
  for(const s of signs){
    box(graphite,s*1.856,-.948,-9.315,.943,.552,.985,.043)
    box(seal,s*1.856,-.91,-9.821,.771,.242,.064,.015)
    for(let j=0;j<9;j++)box(tile,s*1.856+(j-4)*.077,-.91,-9.856,.024,.226,.026)
    box(steel,s*.693,-1.204,-10.983,.086,.029,3.34,.007)
    box(seal,s*.693,-1.184,-10.983,.038,.016,3.34)
    box(gray,s*.771,1.532,-10.633,1.462,.119,1.82,.034)
    box(graphite,s*.771,1.47,-10.633,1.341,.039,1.696,.019)
    box(lining,s*.771,1.45,-10.633,1.312,.034,1.673,.016)
    box(clamp,s*1.632,1.449,-10.663,.234,.14,2.201,.023)
    box(indirect,s*1.632,1.37,-10.663,.052,.021,1.937,.006)
    for(const h of [-.55,.07,.78]){
      box(graphite,s*.54,h,-9.577,.147,.188,.107,.012)
      tube(steel,s*.538,h,-9.634,.034,.149,0)
    }
    for(const h of [-.201,1.006]){
      const x=s*.976
      chamfer(t,lining,x,h,-9.536,.494,.411,.053,.049,.009)
      chamfer(t,gray,x,h,-9.564,.455,.369,.027,.043,.006)
      box(graphite,x,h-.01,-9.586,.225,.073,.032,.009)
      box(steel,x,h-.007,-9.609,.157,.028,.034,.005)
    }
    const x=s*1.337
    conduit(t,orange,[[x,-.541,-9.44],[x,-.46,-9.67],[x,-.369,-9.738],
      [x,.676,-9.738],[x,.781,-9.67],[x,.848,-9.44]],.032)
    for(const h of [-.541,.848])tube(clamp,x,h,-9.48,.069,.103)
    for(let j=0;j<3;j++){
      const h=.913-j*.742
      box(seal,s*1.835,h,-9.894,.355,.099,.056,.017)
      box(steel,s*1.835,h,-9.927,.263,.036,.047,.008)
      box(indirect,s*2.107,h+.143,-9.887,.061,.013,.006)
    }
  }
  box(graphite,0,1.371,-9.517,.957,.122,.148,.027)
  box(honey,0,1.348,-9.595,.765,.032,.017,.005)
}
function liningAndSeat(t:Tools){
  const {box,tube}=t
  box(blackWall,0,-1.553,-9.239,6.96,.282,10.14,.12)
  box(lining,0,-1.31,-10.235,6.788,.189,8.729,.05)
  box(seal,0,.09,-6.037,8.543,3.547,.443,.14)
  box(lining,0,.08,-6.342,6.871,3.135,.24,.071)
  box(sand,0,.321,-9.071,3.537,2.74,.491,.118)
  chamfer(t,graphite,0,.41,-9.344,2.817,2.227,.183,.203,.041)
  aftHatch(t)
  // Keep the fixed seat and bolsters below the pilot's over-shoulder
  // sightline. At eye height the former cushion filled the entire view.
  box(graphite,0,-.858,-12.914,.591,.93,.638,.074)
  box(gray,0,-.405,-12.704,.742,.867,.272,.106,.094)
  box(seal,0,.026,-12.596,.596,.241,.209,.067,.112)
  box(lining,0,.039,-12.73,.553,.202,.18,.057,.087)
  box(graphite,0,-.211,-12.537,.281,.557,.247,.078)
  for(const side of signs){
    box(deep,side*.373,-.323,-12.855,.165,.74,.423,.056,.18)
    box(lining,side*.391,-.224,-13.189,.142,.133,.647,.042)
    tube(steel,side*.096,-.07,-12.62,.039,.248,0)
    // Cabinets and beams only. There is no navigable interior.
    box(graphite,side*2.98,-.811,-9.473,1.21,1.034,7.791,.106)
    for(let k=0;k<6;k++){
      const z=-12.826+k*1.28
      box(silk,side*2.798,-.284,z,.497,.2,1.216,.031)
      box(seal,side*2.721,-.178,z,.296,.042,1.041,.012)
      for(let h=0;h<8;h++)box(tile,side*2.723,-.146,z-.426+h*.118,.261,.049,.053,.008)
      box(indirect,side*2.545,-.198,z,.064,.036,.612,.007)
    }
    box(graphite,side*3.313,.114,-6.441,1.693,3.285,.316,.079)
    chamfer(t,sand,side*2.947,.31,-6.64,.853,2.657,.16,.118,.029)
    box(gray,side*3.23,.129,-7.14,.22,2.686,1.405,.065)
    box(lamp,side*3.18,1.21,-7.875,.11,.068,1.624,.021)
    for(let j=0;j<3;j++){
      box(seal,side*1.77,.311,-8.981,.643,2.33,1.369,.074)
      box(gray,side*1.854,.912-j*.742,-9.731,.969,.665,.177,.051)
      box(graphite,side*1.833,.941-j*.742,-9.839,.798,.494,.061,.033)
    }
    chamfer(t,silk,side*.921,.42,-9.459,.78,1.843,.131,.127,.025)
    box(seal,side*.923,.53,-9.542,.62,.117,.077,.023)
    box(honey,side*.92,.534,-9.593,.523,.065,.025)
    // Sill follow-through to side windows.
    box(sand,side*2.56,-.471,-13.13,1.398,.537,2.436,.093)
    box(graphite,side*2.819,-.19,-13.74,.947,.116,1.043,.044)
    conduit(t,orange,[[side*.551,-.72,-12.849],[side*.551,-.488,-12.747],[side*.491,-.416,-12.637],[side*.391,-.416,-12.558]],.026)
    ring(t,steel,side*.38,-.291,-12.756,.057,.009)
  }
}
const blackWall=paint(0x181a1f,.22,.48)
export function pressureCell(){
  const t=parts()
  canopy(t);liningAndSeat(t);sills(t)
  const group=t.finish()
  const accents=signs.map(s=>{
    const l=new T.PointLight(0xff9d4b,.34,1.56,2)
    l.position.set(s*1.337,1.417,-15.05)
    group.add(l);return l
  })
  const back=new T.PointLight(0xffb267,4.4,6,2)
  back.position.set(0,1.266,-10.63)
  group.add(back)
  return {group,light(value:number){
    honey.color.set(0xffae48).multiplyScalar(4.47*value)
    indirect.color.set(0xff9742).multiplyScalar(1.02*value)
    for(const a of accents)a.intensity=.22*value
    back.intensity=4.4*value
  }}
}
