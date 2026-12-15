import test from 'node:test'
import assert from 'node:assert/strict'
import {canEnterRun} from '../src/run/access.ts'

const orbit=(body,trip=null)=>JSON.stringify({flight:{
  version:2,systemId:'sol',bodyIds:['sol.earth','sol.saturn'],anchor:{body},trip
}})

test('public Saturn Run requires a saved Saturn orbit',()=>{
  assert.equal(canEnterRun('interastra.online',null),false)
  assert.equal(canEnterRun('interastra.online',orbit(0)),false)
  assert.equal(canEnterRun('interastra.online',orbit(1,{body:1})),false)
  assert.equal(canEnterRun('interastra.online',orbit(1)),true)
  assert.equal(canEnterRun('interastra.online','invalid'),false)
})

test('standalone local race preview remains playable',()=>{
  assert.equal(canEnterRun('127.0.0.1',null),true)
})
