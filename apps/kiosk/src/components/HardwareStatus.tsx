import { useEffect, useState } from 'react'
import { localRequest } from '../services/localApi'

type Status = { mode:'usb-serial'; connection:'connected'|'disconnected'; calibrated:boolean; servoEnabled:false; rewardsEnabled:false; fault?:string|null; presence?:boolean|null; raw?:number|null; weightGrams?:number|null; distanceCm?:number|null; passage?:'waiting'|'blocked'|'observed' }
export function HardwareStatus({ enabled, fil = false }: { enabled:boolean; fil?:boolean }) {
  const [status,setStatus]=useState<Status|null>(null)
  useEffect(()=>{
    if(!enabled)return
    let stopped=false, timer:ReturnType<typeof setTimeout>|undefined
    const poll=async()=>{
      try {
        const response=await localRequest('/readiness',undefined,undefined,AbortSignal.timeout(4000)) as {hardware?:Status}
        const value=response.hardware
        if(!value||value.mode!=='usb-serial'||!['connected','disconnected'].includes(value.connection)||typeof value.calibrated!=='boolean'||value.servoEnabled!==false||value.rewardsEnabled!==false)throw Error('Invalid hardware status')
        if(!stopped)setStatus(value.connection === 'connected' ? value : {...value,presence:null,raw:null,weightGrams:null,distanceCm:null,passage:'waiting'})
      } catch {if(!stopped)setStatus(null)}
      finally{if(!stopped)timer=setTimeout(()=>void poll(),1000)}
    }
    void poll();return()=>{stopped=true;clearTimeout(timer)}
  },[enabled])
  if(!enabled)return null
  const connected=status?.connection==='connected'
  return <aside className="hardware-status" aria-label="Physical sensor status" onClick={event=>event.stopPropagation()}>
    <p role="status"><strong>{fil?'Mga sensor: ':'Sensors: '}{connected?(fil?'Konektado':'Connected'):(fil?'Hindi konektado':'Disconnected')}</strong> · {status?.calibrated?(fil?'May kalibrasyon':'Calibrated'):(fil?'Kailangan ang kalibrasyon':'Calibration required')}</p>
    <p>{fil?'Hindi pinapagana ang gate. Manu-manong pagdaan ng bote; nakahinto ang Eco-Points hanggang may aprubadong patakaran.':'Gate disabled. Bottle passage is manual; Eco-Points await an approved reward policy.'}</p>
    {status?.passage==='observed'&&<p role="status">{fil?'May tumawid sa drop path. Hindi ito pagkilala sa PET o kumpirmadong transaksyon.':'Drop-path passage observed. This does not identify PET or confirm a transaction.'}</p>}
    {status?.fault&&<p role="alert">{fil?'Nakahinto ang recycling workflow. Patuloy ang live diagnostic readings kapag konektado.':'Recycling workflow paused. Live diagnostic readings continue while connected.'} <small>({status.fault})</small></p>}
    <details open><summary>{fil?'Detalye ng sensor':'Sensor diagnostics'}</summary><dl>
      <dt>IR</dt><dd>{status?.presence===true?'Beam blocked / object present':status?.presence===false?'Beam clear':'Unavailable — check wiring review, power and signal'}</dd>
      <dt>HX711 raw</dt><dd>{typeof status?.raw==='number'?status.raw:'Unavailable — check wiring review, power, DT/SCK and saturation'}</dd>
      <dt>Weight</dt><dd>{typeof status?.weightGrams==='number'?`${status.weightGrams.toFixed(2)} g`:'Awaiting a calibrated reading'}</dd>
      <dt>Drop-path distance</dt><dd>{typeof status?.distanceCm==='number'?`${status.distanceCm.toFixed(1)} cm`:'Unavailable — no valid echo; check wiring review, target and power'}</dd>
    </dl></details>
  </aside>
}

