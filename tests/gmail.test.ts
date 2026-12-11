import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/storage',()=>({loadState:vi.fn(),addReports:vi.fn()}))
import { addReports, loadState } from '../src/storage'
import { csvParts, decodeAttachment, importGmail } from '../src/gmail'

const csv='ID,Nombre completo,Fecha,Hora de fichaje a la entrada\n1,Persona,01/01/2025,08:00'
const data=Buffer.from(csv).toString('base64url')
function mockApi(account='recepcion@example.com') {
  vi.stubGlobal('fetch',vi.fn(async (url:string)=>{
    const body=url.endsWith('/profile')?{emailAddress:account}:url.includes('/messages?')?{messages:[{id:'one'},{id:'two'}]}:{id:'one',payload:{parts:[{filename:'prueba.csv',body:{data,size:csv.length}}]}}
    return {ok:true,status:200,json:async()=>body}
  }))
}
describe('Recepción de CSV desde Gmail',()=>{
  beforeEach(()=>{vi.clearAllMocks();vi.mocked(loadState).mockResolvedValue({reports:[],templates:[],charts:[],settings:{company:'',logo:'',date:'dmy',time:'24',template:''}});mockApi()})
  it('encuentra CSV anidados y decodifica base64url',()=>{
    expect(csvParts({parts:[{filename:'uno.csv',body:{data}},{filename:'otro.pdf',body:{data}}]})).toHaveLength(1)
    expect(new TextDecoder().decode(decodeAttachment(data))).toBe(csv)
  })
  it('reutiliza el importador y no guarda adjuntos repetidos',async()=>{
    const result=await importGmail('token','prueba@example.com','recepcion@example.com')
    expect(result).toMatchObject({imported:1,duplicates:1,errors:[]})
    expect(addReports).toHaveBeenCalledTimes(1)
    expect(vi.mocked(addReports).mock.calls[0][0][0].rows).toHaveLength(1)
  })
  it('rechaza una cuenta distinta antes de leer mensajes',async()=>{
    mockApi('otra@example.com')
    await expect(importGmail('token','prueba@example.com','recepcion@example.com')).rejects.toThrow('cuenta de recepción')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('no consulta Gmail con un remitente inválido',async()=>{
    await expect(importGmail('token','invalido','recepcion@example.com')).rejects.toThrow('remitente válida')
    expect(fetch).not.toHaveBeenCalled()
  })
})
