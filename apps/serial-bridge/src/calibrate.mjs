import { readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { calibration, strictJson, exact } from './protocol.mjs'

const finite=n=>typeof n==='number'&&Number.isFinite(n)
function mean(rows) {
  if(!Array.isArray(rows)||rows.length<10||rows.length>1000||!rows.every(n=>Number.isInteger(n)&&n>-8388608&&n<8388607))throw Error('At least 10 fresh, unsaturated raw samples per load are required')
  return rows.reduce((a,b)=>a+b,0)/rows.length
}
export function fitCalibration(input) {
  exact(input,['emptyRaw','references','holdouts','policy'])
  exact(input.policy,['maxSpreadGrams','minGrams','maxGrams','passageBlockedCm','passageClearCm'])
  const tareRaw=mean(input.emptyRaw)
  if(!Array.isArray(input.references)||input.references.length<2||!Array.isArray(input.holdouts)||input.holdouts.length<1)throw Error('Use two distinct known masses and an independent holdout')
  const refs=input.references.map(row=>({grams:row.grams,raw:mean(row.raw)}))
  if(!refs.every(row=>finite(row.grams)&&row.grams>0&&row.grams<=1000)||new Set(refs.map(row=>row.grams)).size<2)throw Error('Distinct positive reference masses required')
  const factor=refs.reduce((n,row)=>n+row.grams*(row.raw-tareRaw),0)/refs.reduce((n,row)=>n+row.grams**2,0)
  const candidate=calibration({id:randomUUID(),reviewed:true,tareRaw,countsPerGram:factor,...input.policy})
  const checks=[{grams:0,raw:input.emptyRaw},...input.references,...input.holdouts]
  for(const row of checks){
    if(!finite(row.grams)||row.grams<0||row.grams>1000)throw Error('Invalid holdout mass')
    const observed=(mean(row.raw)-tareRaw)/factor,spread=(Math.max(...row.raw)-Math.min(...row.raw))/Math.abs(factor)
    if(spread>candidate.maxSpreadGrams||Math.abs(observed-row.grams)>candidate.maxSpreadGrams)throw Error('Calibration or holdout exceeds the chosen tolerance')
  }
  if(!input.holdouts.some(row=>!refs.some(ref=>ref.grams===row.grams)))throw Error('Holdout must include an independent mass')
  return {...candidate,reviewed:false}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [, , source, target]=process.argv
  if(!source||!target)throw Error('Usage: node apps/serial-bridge/src/calibrate.mjs samples.json new-calibration.json')
  const result=fitCalibration(strictJson(readFileSync(source,'utf8')))
  writeFileSync(target,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
  console.log('Candidate calibration written. Review bench results, thresholds and wiring before setting reviewed=true. No device was opened.')
}
