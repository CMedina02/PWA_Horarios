import { useEffect, useRef, useState } from 'react'
import { drainQueue, type QueueItem } from './receiverSync'

type ReceiverStatus={available:boolean;lastCheck:string|null;pending:number;problem:boolean}
const endpoint='http://127.0.0.1:38761'
export function useReceiver(refresh:()=>Promise<void>) {
  const [status,setStatus]=useState<ReceiverStatus>({available:false,lastCheck:null,pending:0,problem:false})
  const busy=useRef(false)
  useEffect(()=>{
    let active=true
    async function sync() {
      if(busy.current)return
      busy.current=true
      try {
        const response=await fetch(endpoint+'/status',{cache:'no-store',signal:AbortSignal.timeout(4000)})
        if(!response.ok)throw new Error('unavailable')
        const service=await response.json() as {lastCheck:string|null;error:string|null}
        const listResponse=await fetch(endpoint+'/queue',{cache:'no-store',signal:AbortSignal.timeout(4000)})
        if(!listResponse.ok)throw new Error('unavailable')
        const list=await listResponse.json() as QueueItem[]
        const {changed,failures}=await drainQueue(endpoint,list)
        if(changed)await refresh()
        if(active)setStatus({available:true,lastCheck:service.lastCheck,pending:failures,problem:!!service.error||failures>0})
      } catch {if(active)setStatus(previous=>({...previous,available:false}))}
      finally{busy.current=false}
    }
    void sync();const timer=window.setInterval(()=>void sync(),30000)
    return ()=>{active=false;window.clearInterval(timer)}
  },[refresh])
  return status
}
export function ReceiverStatus({status}:{status:ReceiverStatus}) {
  return <section className="surface receiver-status"><div><h2>Recepción automática</h2><p>{!status.available?'No disponible en este equipo. Contacta al área de sistemas.':status.problem?'Hay archivos o una conexión que requieren revisión de sistemas.':status.lastCheck?'Recepción activa y al día.':'Preparando la recepción automática.'}</p>
    {status.available && status.lastCheck && <small>Última revisión: {new Date(status.lastCheck).toLocaleString('es-MX')}</small>}
  </div><span className={'receiver-indicator '+(status.available&&!status.problem?'receiver-ok':'')} aria-hidden="true"/></section>
}
