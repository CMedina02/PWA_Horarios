import { detectHeader, isHik, prepareReport, readFile } from './importer'
import { addReports, loadState } from './storage'

type Body = {attachmentId?:string; data?:string; size?:number}
type Part = {filename?:string; body?:Body; parts?:Part[]}
type Message = {id:string; payload?:Part}
const api = 'https://gmail.googleapis.com/gmail/v1/users/me'
const maxSize = 25 * 1024 * 1024
async function get<T>(token:string,path:string):Promise<T> {
  const response = await fetch(api+path,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
  if(response.status===401) throw new Error('La autorización de Gmail venció. Vuelve a conectar la cuenta.')
  if(!response.ok) throw new Error('No se pudo consultar Gmail (código '+response.status+').')
  return response.json() as Promise<T>
}
export function csvParts(part:Part | undefined):Part[] {
  if(!part) return []
  return [...(/\.csv$/i.test(part.filename ?? '') && part.body ? [part] : []),...(part.parts ?? []).flatMap(csvParts)]
}
export function decodeAttachment(data:string):Uint8Array<ArrayBuffer> {
  const raw=atob(data.replace(/-/g,'+').replace(/_/g,'/'))
  return Uint8Array.from(raw,character=>character.charCodeAt(0))
}
export type MailResult = {imported:number;duplicates:number;errors:string[];limited:boolean}
export async function importGmail(token:string,sender:string,account:string):Promise<MailResult> {
  if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(account)) throw new Error('Indica una dirección de recepción válida.')
  if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(sender)) throw new Error('Indica una dirección de remitente válida.')
  const profile=await get<{emailAddress:string}>(token,'/profile')
  if(profile.emailAddress.toLowerCase()!==account.toLowerCase()) throw new Error('Selecciona la cuenta de recepción configurada para los reportes.')
  let pageToken:string | undefined, pages=0
  const ids:string[]=[]
  do {
    const params=new URLSearchParams({q:'from:'+sender+' has:attachment filename:csv',maxResults:'100'})
    if(pageToken) params.set('pageToken',pageToken)
    const page=await get<{messages?:{id:string}[];nextPageToken?:string}>(token,'/messages?'+params)
    ids.push(...(page.messages ?? []).map(item=>item.id));pageToken=page.nextPageToken;pages++
  } while(pageToken && pages<5)
  const result:MailResult={imported:0,duplicates:0,errors:[],limited:!!pageToken}
  const known=new Set((await loadState()).reports.map(report=>report.id))
  for(const id of ids) {
    try {
      const message=await get<Message>(token,'/messages/'+encodeURIComponent(id)+'?format=full')
      for(const part of csvParts(message.payload)) {
        try {
          if((part.body?.size ?? 0)>maxSize) throw new Error('El archivo supera 25 MB.')
          let data=part.body?.data
          if(!data && part.body?.attachmentId) data=(await get<Body>(token,'/messages/'+encodeURIComponent(id)+'/attachments/'+encodeURIComponent(part.body.attachmentId))).data
          if(!data) throw new Error('No se encontró el contenido del archivo.')
          if(data.length>Math.ceil(maxSize*4/3)+4) throw new Error('El archivo supera 25 MB.')
          const file=new File([decodeAttachment(data)],part.filename!,{type:'text/csv'})
          const draft=await readFile(file)
          const header=detectHeader(draft.sheets[0].rows)
          if(!isHik(draft.sheets[0].rows[header])) throw new Error('No se identificaron encabezados de asistencia; impórtalo manualmente para revisarlo.')
          const report=prepareReport(draft,0,header)
          if(known.has(report.id)) {result.duplicates++;continue}
          await addReports([report]);known.add(report.id);result.imported++
        } catch(error) {result.errors.push((part.filename || 'Adjunto')+': '+(error instanceof Error?error.message:'No se pudo procesar.'))}
      }
    } catch(error) {if(error instanceof Error && error.message.includes('autorización de Gmail venció')) throw error;result.errors.push('No se pudo revisar un correo.')}
  }
  return result
}

