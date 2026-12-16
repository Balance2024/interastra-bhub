export interface DonationOption {
  id:'five'|'ten'|'custom'
  label:string
  description:string
  action:string
  url:string
}

export const donationCopy={
  title:'SUPPORT INTERASTRA',
  summary:'Interastra is free and ad-free. Your support helps cover ongoing development, hosting, and infrastructure costs.',
  note:'Secure checkout via Stripe · Opens in a new tab while your flight keeps running.'
} as const

export const donationOptions:readonly DonationOption[]=[
  {
    id:'five',
    label:'$5',
    description:'Help keep the servers running and ad-free',
    action:'Donate $5',
    url:'https://donate.stripe.com/5kQ5kC1XffW81N38ns00007'
  },
  {
    id:'ten',
    label:'$10',
    description:'Support ongoing development and new worlds',
    action:'Donate $10',
    url:'https://donate.stripe.com/14AbJ0bxP25iajzeLQ00008'
  },
  {
    id:'custom',
    label:'Custom donation',
    description:'Choose any amount you’d like on Stripe',
    action:'Choose amount',
    url:'https://donate.stripe.com/5kQeVceK15hu9fvdHM00009'
  }
] as const
