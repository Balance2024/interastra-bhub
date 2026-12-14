import items from './catalogue.json'

type Entry=typeof items[number]
const find=<T extends HTMLElement=HTMLElement>(selector:string)=>document.querySelector<T>(selector)!
const photographs=[
  ['earth','Earth orbit','Meridian flying over the sunlit edge of Earth'],
  ['iridal','Iridal · Calyx','Meridian facing a black hole with a copper accretion disk'],
  ['salt-loom','The Salt Loom · Nacre','A ship over violet clouds and turquoise water'],
  ['earth-seat','Meridian · Flight deck','Earth from Meridian’s cockpit']
]
let frame=0
function move(step:number){
  frame=(frame+step+photographs.length)%photographs.length
  const [key,place,alt]=photographs[frame]
  const picture=find<HTMLImageElement>('.cover')
  picture.src='/views/'+key+'.jpg'
  picture.alt=alt
  find('#location').textContent=place
}
find('#prev').onclick=()=>move(-1)
find('#next').onclick=()=>move(1)

const detail=find<HTMLDialogElement>('#detail')
const list=find('#entries')
const more=find('#more')
const field=find<HTMLInputElement>('#search')
const filters=document.querySelectorAll<HTMLButtonElement>('.filters button')
let filter='all',expanded=false
function view(item:Entry){
  find<HTMLImageElement>('#portrait').src='/views/'+item.id+'.jpg'
  find('#category').textContent=item.mode+'  /  v'+item.version
  find('#world-name').textContent=item.name
  find('#stats').textContent=`Start at ${item.start} · ${item.bodies} ${item.bodies===1?'body':'bodies'} · ${item.notes} notes`
  find('#description').textContent=item.description
  find<HTMLAnchorElement>('#review').href='/play/?worlds='+encodeURIComponent(item.id)
  find<HTMLAnchorElement>('#package').href='/worlds/'+item.file
  find('#credit').textContent=item.by+' · '+item.license+' · '+Math.ceil(item.bytes/1024)+' KB'
  detail.showModal()
  detail.scrollTop=0
}
detail.onclick=e=>{
  if(e.target!==detail)return
  const r=detail.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)detail.close()
}
function card(item:Entry){
  const card=document.createElement('button')
  card.className='world'
  card.setAttribute('aria-haspopup','dialog')
  const picture=new Image()
  picture.alt=''
  picture.loading='lazy'
  picture.src='/views/'+item.id+'.jpg'
  const image=document.createElement('span')
  image.className='frame'
  image.append(picture)
  const heading=document.createElement('span')
  heading.className='name'
  heading.textContent=item.name
  const line=document.createElement('span')
  line.className='tease'
  line.textContent=item.title
  const meta=document.createElement('small')
  meta.textContent=`${item.mode}  ·  ${item.bodies} ${item.bodies===1?'body':'bodies'}`
  card.append(image,meta,heading,line)
  card.onclick=()=>view(item)
  return card
}
function show(){
  const q=field.value.toLocaleLowerCase().trim()
  const results=items.filter(w=>(filter==='all'||w.mode===filter)&&
    [w.name,w.title,w.description,w.start,w.by].some(t=>t.toLocaleLowerCase().includes(q)))
  const limited=!expanded&&!q&&results.length>6
  list.replaceChildren(...(limited?results.slice(0,6):results).map(card))
  find('#empty').hidden=results.length>0
  more.hidden=!limited
  more.textContent='Show all '+results.length+' worlds ↓'
}
for(const button of filters)button.onclick=()=>{
  for(const b of filters)b.setAttribute('aria-pressed',String(b===button))
  filter=button.dataset.mode!
  expanded=false
  show()
}
more.onclick=()=>{
  expanded=true
  show()
  list.querySelectorAll('button')[6]?.focus({preventScroll:true})
}
field.oninput=()=>{expanded=false;show()}
show()
const copy=find('#copy')
copy.onclick=async()=>{
  const text=find('#example')
  try{
    await navigator.clipboard.writeText(text.textContent!)
    copy.textContent='Copied ✓'
  }catch{
    window.getSelection()?.selectAllChildren(text)
    copy.textContent='Select and copy the prompt'
  }
  setTimeout(()=>{copy.textContent='Copy prompt'},2700)
}
