import { beforeEach, describe, expect, it, vi } from 'vitest'
import ExcelJS from 'exceljs'
vi.mock('../src/storage',()=>({loadState:vi.fn(),addReports:vi.fn()}))
import { addReports, loadState } from '../src/storage'
import { drainQueue } from '../src/receiverSync'
import { detectHeader, prepareReport, readFile } from '../src/importer'
const id='a'.repeat(64)
const csv='ID,Nombre completo,Fecha,Hora de fichaje a la entrada\n1,Persona,01/01/2025,08:00'
const file=new File([csv],'test.csv')
const report=prepareReport(await readFile(file),0,detectHeader((await readFile(file)).sheets[0].rows))
function mockFetch(){return vi.fn(async (_url:string,options?:RequestInit)=>options?.method==='POST'?{ok:true}:{ok:true,blob:async()=>new Blob([csv])})}
describe('Cola de recepción automática',()=>{
  beforeEach(()=>{vi.clearAllMocks();vi.mocked(loadState).mockResolvedValue({reports:[],charts:[],templates:[],settings:{company:'',logo:'',date:'dmy',time:'24',template:''}});vi.stubGlobal('fetch',mockFetch())})
  it('guarda el reporte antes de confirmar el archivo en cola',async()=>{
    expect(await drainQueue('http://localhost',[{id,name:'test.csv'}])).toEqual({changed:true,failures:0})
    expect(addReports).toHaveBeenCalledTimes(1)
    expect(vi.mocked(addReports).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(fetch).mock.invocationCallOrder[1])
  })
  it('confirma el duplicado sin guardar otro reporte',async()=>{
    vi.mocked(loadState).mockResolvedValue({reports:[report],charts:[],templates:[],settings:{company:'',logo:'',date:'dmy',time:'24',template:''}})
    expect(await drainQueue('http://localhost',[{id,name:'test.csv'}])).toEqual({changed:false,failures:0})
    expect(addReports).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('importa XLSX de asistencia por la misma cola',async()=>{
    const workbook=new ExcelJS.Workbook()
    const sheet=workbook.addWorksheet('Asistencia')
    sheet.addRow(['ID','Nombre completo','Fecha','Hora de fichaje a la entrada'])
    sheet.addRow(['1','Persona','01/01/2025','08:00'])
    const bytes=await workbook.xlsx.writeBuffer()
    vi.stubGlobal('fetch',vi.fn(async (_url:string,options?:RequestInit)=>options?.method==='POST'?{ok:true}:{ok:true,blob:async()=>new Blob([bytes])}))
    expect(await drainQueue('http://localhost',[{id,name:'test.xlsx'}])).toEqual({changed:true,failures:0})
    expect(addReports).toHaveBeenCalledTimes(1)
  })
  it('omite un XLSX que ya fue importado',async()=>{
    const workbook=new ExcelJS.Workbook()
    const sheet=workbook.addWorksheet('Asistencia')
    sheet.addRow(['ID','Fecha','Hora de fichaje a la entrada'])
    sheet.addRow(['1','01/01/2025','08:00'])
    const bytes=await workbook.xlsx.writeBuffer()
    const draft=await readFile(new File([bytes],'test.xlsx'))
    const saved=prepareReport(draft,0,detectHeader(draft.sheets[0].rows))
    vi.mocked(loadState).mockResolvedValue({reports:[saved],charts:[],templates:[],settings:{company:'',logo:'',date:'dmy',time:'24',template:''}})
    vi.stubGlobal('fetch',vi.fn(async (_url:string,options?:RequestInit)=>options?.method==='POST'?{ok:true}:{ok:true,blob:async()=>new Blob([bytes])}))
    expect(await drainQueue('http://localhost',[{id,name:'test.xlsx'}])).toEqual({changed:false,failures:0})
    expect(addReports).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('conserva XLSX si hay más de una hoja de asistencia',async()=>{
    const workbook=new ExcelJS.Workbook()
    for(const name of ['Primera','Segunda']) {const sheet=workbook.addWorksheet(name);sheet.addRow(['ID','Fecha','Hora de fichaje a la entrada']);sheet.addRow(['1','01/01/2025','08:00'])}
    const bytes=await workbook.xlsx.writeBuffer()
    vi.stubGlobal('fetch',vi.fn(async ()=>({ok:true,blob:async()=>new Blob([bytes])})))
    expect(await drainQueue('http://localhost',[{id,name:'test.xlsx'}])).toEqual({changed:false,failures:1})
    expect(addReports).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('conserva XLSX sin registros para que lo revise sistemas',async()=>{
    const workbook=new ExcelJS.Workbook()
    const sheet=workbook.addWorksheet('Asistencia')
    sheet.addRow(['ID','Fecha','Hora de fichaje a la entrada'])
    const bytes=await workbook.xlsx.writeBuffer()
    vi.stubGlobal('fetch',vi.fn(async ()=>({ok:true,blob:async()=>new Blob([bytes])})))
    expect(await drainQueue('http://localhost',[{id,name:'vacio.xlsx'}])).toEqual({changed:false,failures:1})
    expect(addReports).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('conserva el archivo pendiente si no se puede guardar',async()=>{
    vi.mocked(addReports).mockRejectedValue(new Error('almacenamiento'))
    expect(await drainQueue('http://localhost',[{id,name:'test.csv'}])).toEqual({changed:false,failures:1})
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
