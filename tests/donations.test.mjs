import test from 'node:test'
import assert from 'node:assert/strict'
import {donationCopy,donationOptions,supportMessages} from '../src/donations.ts'

test('donation options expose $5, $10 and custom Stripe Payment Links',()=>{
  assert.deepEqual(donationOptions.map(o=>o.id),['five','ten','custom'])
  assert.equal(donationOptions[0].label,'$5')
  assert.equal(donationOptions[1].label,'$10')
  assert.match(donationOptions[2].label,/custom/i)
  for(const option of donationOptions){
    const url=new URL(option.url)
    assert.equal(url.protocol,'https:')
    assert.equal(url.hostname,'donate.stripe.com')
    assert.ok(url.pathname.length>1)
  }
  assert.match(donationCopy.summary,/ad-free/i)
  assert.match(donationCopy.summary,/development|infrastructure/i)
})

test('quiet support milestone messages cover arrival, resume and mini-games',()=>{
  assert.match(supportMessages.arrival,/ad-free/i)
  assert.match(supportMessages.resume,/ad-free/i)
  assert.match(supportMessages.game,/ad-free/i)
})
