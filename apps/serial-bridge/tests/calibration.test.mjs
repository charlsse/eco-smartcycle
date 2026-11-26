import test from 'node:test'
import assert from 'node:assert/strict'
import { fitCalibration } from '../src/calibrate.mjs'
const raw=n=>Array(10).fill(n)
const fixture=()=>({emptyRaw:raw(1000),references:[{grams:20,raw:raw(-1000)},{grams:50,raw:raw(-4000)}],holdouts:[{grams:30,raw:raw(-2000)}],policy:{maxSpreadGrams:0.5,minGrams:2,maxGrams:100,passageBlockedCm:8,passageClearCm:15}})
test('offline multi-mass calibration supports negative factors and remains unapproved',()=>{const c=fitCalibration(fixture());assert.equal(c.tareRaw,1000);assert.equal(c.countsPerGram,-100);assert.equal(c.reviewed,false)})
test('calibration rejects unstable readings, wrong holdouts, zero slope and insufficient samples',()=>{
  const bad=fixture();bad.holdouts[0].raw=raw(-1000);assert.throws(()=>fitCalibration(bad))
  const zero=fixture();zero.references.forEach(r=>r.raw=raw(1000));assert.throws(()=>fitCalibration(zero))
  const noise=fixture();noise.emptyRaw=[...raw(1000),2000];assert.throws(()=>fitCalibration(noise))
  const short=fixture();short.emptyRaw=[1000];assert.throws(()=>fitCalibration(short))
})
