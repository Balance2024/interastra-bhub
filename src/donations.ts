export interface DonationOption {
  id:'five'|'ten'|'custom'
  label:string
  description:string
  action:string
  url:string
}

export const donationCopy={
  title:'SUPPORT INTERASTRA',
  summary:'Built by an independent developer — free, ad-free, and no account required. If Interastra gave you a quiet moment in space, your support helps fund ongoing development, hosting, and new worlds.',
  note:'Secure checkout via Stripe · Opens in a new tab while your flight keeps running.'
} as const

export const donationOptions:readonly DonationOption[]=[
  {
    id:'five',
    label:'$5',
    description:'Buy a coffee and help keep Interastra ad-free',
    action:'Donate $5',
    url:'https://donate.stripe.com/5kQ5kC1XffW81N38ns00007'
  },
  {
    id:'ten',
    label:'$10',
    description:'Fuel ongoing development, new worlds & experiences',
    action:'Donate $10',
    url:'https://donate.stripe.com/14AbJ0bxP25iajzeLQ00008'
  },
  {
    id:'custom',
    label:'Custom donation',
    description:'Any amount — $3, $5, or whatever feels right on Stripe',
    action:'Choose amount',
    url:'https://donate.stripe.com/5kQeVceK15hu9fvdHM00009'
  }
] as const

export const supportMessages={
  arrival:'Enjoying the flight? Interastra is independent & ad-free.',
  resume:'Welcome back, pilot. Interastra is free & ad-free.',
  game:'Enjoyed the run? Interastra is free & ad-free.'
} as const

const seenKey='interastra.support.seen'
export function supportPromptSeen():boolean{
  try{return localStorage.getItem(seenKey)==='1'}catch{return true}
}
export function markSupportPromptSeen(){
  try{localStorage.setItem(seenKey,'1')}catch{}
}

const heartSvg=`<svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17.2 3.3 10.7a4.3 4.3 0 0 1 6.1-6.1l.6.6.6-.6a4.3 4.3 0 0 1 6.1 6.1Z"/></svg>`
const externalSvg=`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 16 16 4M5 4h11v11"/></svg>`

/**
 * Lightweight, self-contained support dialog for standalone experience pages
 * (Moon Rally, Moonshot, Saturn Run). Never opens automatically.
 */
export function createSupportDialog(onOpen?:()=>void,onPick?:(id:DonationOption['id'])=>void){
  const dialog=document.createElement('dialog')
  dialog.className='interastra-support-dialog'
  dialog.setAttribute('aria-labelledby','interastra-support-title')
  dialog.innerHTML=`
    <div class="isd-card">
      <div class="isd-head">
        <span class="isd-title" id="interastra-support-title">${heartSvg}<span>${donationCopy.title}</span></span>
        <button type="button" class="isd-close" aria-label="Close">×</button>
      </div>
      <p class="isd-summary">${donationCopy.summary}</p>
      <div class="isd-options"></div>
      <p class="isd-note">${donationCopy.note}</p>
    </div>`
  const list=dialog.querySelector<HTMLElement>('.isd-options')!
  for(const option of donationOptions){
    const link=document.createElement('a')
    link.href=option.url
    link.target='_blank'
    link.rel='noopener noreferrer'
    link.dataset.tier=option.id
    link.setAttribute('aria-label',`${option.action} via Stripe in a new tab`)
    link.innerHTML=`<span><strong>${option.label}</strong><small>${option.description}</small></span><span class="isd-action">${option.action}</span>${externalSvg}`
    link.addEventListener('click',()=>onPick?.(option.id))
    link.addEventListener('auxclick',e=>{if(e.button===1)onPick?.(option.id)})
    list.append(link)
  }
  dialog.querySelector<HTMLButtonElement>('.isd-close')!.onclick=()=>dialog.close()
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()})
  document.body.append(dialog)
  return {
    dialog,
    open(){
      if(dialog.open)return
      onOpen?.()
      dialog.showModal()
    }
  }
}
