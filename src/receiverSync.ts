import { detectHeader, isHik, prepareReport, readFile } from './importer'
import { addReports, loadState } from './storage'

export type QueueItem={id:string;name:string}
export async function drainQueue(endpoint:string,list:QueueItem[]) {
  const known=new Set((await loadState()).reports.map(report=>report.id))
  let changed=false, failures=0
  for(const item of list) {
    try {
      if(!/^[a-f0-9]{64}$/.test(item.id)||!item.name?.toLowerCase().endsWith('.csv'))throw new Error('invalid')
      const data=await fetch(endpoint+'/queue/'+item.id,{cache:'no-store',signal:AbortSignal.timeout(30000)})
      if(!data.ok)throw new Error('unavailable')
      const draft=await readFile(new File([await data.blob()],item.name,{type:'text/csv'}))
      const header=detectHeader(draft.sheets[0].rows)
      if(!isHik(draft.sheets[0].rows[header]))throw new Error('invalid')
      const report=prepareReport(draft,0,header)
      if(!known.has(report.id)){await addReports([report]);known.add(report.id);changed=true}
      const ack=await fetch(endpoint+'/queue/'+item.id,{method:'POST',headers:{'X-Estroktor-Request':'ack'},signal:AbortSignal.timeout(4000)})
      if(!ack.ok)throw new Error('unavailable')
    } catch {failures++}
  }
  return {changed,failures}
}
