import { detectHeader, isHik, prepareReport, readFile } from './importer'
import { addReports, loadState } from './storage'

export type QueueItem={id:string;name:string}
export async function drainQueue(endpoint:string,list:QueueItem[]) {
  const known=new Set((await loadState()).reports.map(report=>report.id))
  let changed=false, failures=0
  for(const item of list) {
    try {
      if(!/^[a-f0-9]{64}$/.test(item.id)||!/\.(csv|xlsx)$/i.test(item.name ?? ''))throw new Error('invalid')
      const data=await fetch(endpoint+'/queue/'+item.id,{cache:'no-store',signal:AbortSignal.timeout(30000)})
      if(!data.ok)throw new Error('unavailable')
      const draft=await readFile(new File([await data.blob()],item.name))
      const sheets=draft.sheets.map((sheet,index)=>({index,header:detectHeader(sheet.rows)})).filter(({index,header})=>isHik(draft.sheets[index].rows[header]))
      if(sheets.length!==1)throw new Error('No se identificó una única hoja de asistencia.')
      const report=prepareReport(draft,sheets[0].index,sheets[0].header)
      if(!known.has(report.id)){await addReports([report]);known.add(report.id);changed=true}
      const ack=await fetch(endpoint+'/queue/'+item.id,{method:'POST',headers:{'X-Estroktor-Request':'ack'},signal:AbortSignal.timeout(4000)})
      if(!ack.ok)throw new Error('unavailable')
    } catch {failures++}
  }
  return {changed,failures}
}
