import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  it('conserva el archivo pendiente si no se puede guardar',async()=>{
    vi.mocked(addReports).mockRejectedValue(new Error('almacenamiento'))
    expect(await drainQueue('http://localhost',[{id,name:'test.csv'}])).toEqual({changed:false,failures:1})
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
