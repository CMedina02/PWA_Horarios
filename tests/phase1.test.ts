import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { aggregate, calculate, dataset, display, employee, filterRows, groups, iso, minutes, period } from '../src/data'
import { buildXlsx, csvOutput } from '../src/exporter'
import { compatible, conflicts, detectHeader, prepareReport, readFile } from '../src/importer'
import { columnStyle, defaultSettings, defaultView, hik } from '../src/model'
import { builtinTemplates, missingFields, privateView, remap } from '../src/templates'
import { makeBackup } from '../src/storage'
import { makeTemplate, validateBackup, validateTemplate } from '../src/validation'

const headers = ['Nombre','Apellido','Nombre completo','ID','Departamento','Fecha','Día laborable','Horario',
  'Fecha de inicio del trabajo','Hora de inicio del trabajo','Fecha final del trabajo','Hora final del trabajo',
  'Fecha de fichaje a la entrada','Hora de fichaje a la entrada','Fuente de fichaje de entrada','Dispositivo de fichaje de entrada',
  'Área de fichaje de entrada','Fecha de fichaje a la salida','Hora de fichaje a la salida','Fuente de fichaje de salida',
  'Dispositivo de fichaje de salida','Área de fichaje de salida','Estado de asistencia','Horas trabajadas','Duración de ausencia',
  'Duración del retraso','Duración de salida anticipada','Duración de la pausa','Duración de permiso laboral',
  'Duración de las horas extras','Duración de las horas extra del día laboral','Duración de las horas extra del fin de semana','Tipo de permiso']
function csv(content:string, name='prueba.csv') { return new File([content],name) }
async function reportFrom(content:string) {
  const draft=await readFile(csv(content))
  return prepareReport(draft,0,detectHeader(draft.sheets[0].rows))
}
const attendance = [
  'ID;Nombre completo;Departamento;Fecha;Fecha de fichaje a la entrada;Hora de fichaje a la entrada;Fecha de fichaje a la salida;Hora de fichaje a la salida;Estado de asistencia;Horas trabajadas',
  '0007;Persona sintética A;Área A;11/05/2025;11/05/2025;22:00;12/05/2025;06:15;Ausente;26:15',
  '0007;Persona sintética A;Área A;11/05/2025;11/05/2025;22:00;--;--;Ausente;--',
  '0008;Persona sintética A;Área B;12/05/2025;--;--;--;--;Ausente;00:00',
].join('\n')
describe('Importación local',()=>{
  it('reconoce las 33 columnas de Hik-Connect después de tres filas combinadas y conserva los 47 registros',async()=>{
    const book = new ExcelJS.Workbook()
    const sheet=book.addWorksheet('Sheet0')
    for(const row of [1,2,3]){sheet.mergeCells(row,1,row,33);sheet.getCell(row,1).value='Metadato '+row}
    sheet.addRow(headers)
    for(let index=0;index<47;index++){
      const row=sheet.addRow(['Nombre de prueba','Apellido de prueba','Persona de prueba',index,'Departamento de prueba','11/05/2025'])
      row.getCell(4).numFmt='0000'
      row.getCell(23).value='Ausente'
    }
    book.addWorksheet('Alterna').addRows([['Clave','Total'],['0008',100]])
    const buffer=await book.xlsx.writeBuffer()
    const draft=await readFile(new File([new Uint8Array(buffer as ArrayBuffer)],'sintetico.xlsx'))
    expect(draft.sheets.map(sheet=>sheet.name)).toEqual(['Sheet0','Alterna'])
    expect(detectHeader(draft.sheets[0].rows)).toBe(3)
    expect(detectHeader(draft.sheets[1].rows)).toBe(0)
    const report=prepareReport(draft,0,3)
    expect(report.hik).toBe(true)
    expect(report.columns).toHaveLength(33)
    expect(report.rows).toHaveLength(47)
    expect(report.rows[0].values.id).toBe('0000')
    expect(report.rows.every(row=>row.values[hik.original]==='Ausente')).toBe(true)
    expect(prepareReport(draft,1,0).rows[0].values.clave).toBe('0008')
  })
  it.each([',',';','\t'])('lee CSV con BOM, metadatos y delimitador %s',async delimiter=>{
    const report=await reportFrom(['\uFEFFReporte de prueba','ID'+delimiter+'Nombre'+delimiter+'Total',
      '001'+delimiter+'"Ámbito'+delimiter+' norte"'+delimiter+'8','002'+delimiter+'""'+delimiter+'9'].join('\n'))
    expect(report.rows).toHaveLength(2)
    expect(report.rows[0].values).toEqual({id:'001',nombre:'Ámbito'+delimiter+' norte',total:'8'})
    expect(report.rows[1].values.nombre).toBe('')
    expect(report.columns[0].kind).toBe('text')
  })
  it('reconoce Windows-1252 y UTF-16 con BOM',async()=>{
    const latin = new File([Uint8Array.from([73,68,44,78,10,48,49,44,209])],'latin.csv')
    const utf16 = new File([Uint8Array.from([255,254,73,0,68,0,44,0,78,0,10,0,48,0,49,0,44,0,209,0])],'utf16.csv')
    for(const file of [latin,utf16]){
      const draft=await readFile(file)
      expect(prepareReport(draft,0,0).rows[0].values.n).toBe('Ñ')
    }
  })
  it('rechaza archivos inválidos o vacíos',async()=>{
    await expect(readFile(csv('texto','archivo.txt'))).rejects.toThrow('CSV o XLSX')
    await expect(readFile(csv('texto','archivo.xlsx'))).rejects.toThrow('XLSX')
    await expect(readFile(csv(''))).rejects.toThrow('25 MB')
    await expect(readFile(csv('ID,Nombre\n"sin cerrar'))).rejects.toThrow('entrecomillados')
  })
  it('usa hash de contenido, conserva procedencia y avisa por esquemas incompatibles',async()=>{
    const [one,two,three]=await Promise.all([
      readFile(csv('ID,Nombre\n001,Prueba','origen.csv')),
      readFile(csv('ID,Nombre\n001,Prueba','copia.csv')),
      readFile(csv('ID\n002','origen.csv')),
    ])
    expect(one.hash).toBe(two.hash)
    expect(one.hash).not.toBe(three.hash)
    const reports=[prepareReport(one,0,0),prepareReport(three,0,0)]
    expect(compatible(reports)).toBe(false)
    expect(dataset(reports,[]).rows).toHaveLength(2)
    expect(reports[0].rows[0].source).toBe('origen.csv')
  })
})
describe('Transformación y análisis',()=>{
  it('separa ausencia original, fichajes, tiempo transcurrido y horas reportadas',async()=>{
    const report=await reportFrom(attendance)
    const {rows,columns}=dataset([report],[])
    expect(rows.map(row=>row.values[hik.status])).toEqual(['Completo','Incompleto','Sin fichaje'])
    expect(rows.map(row=>row.values[hik.elapsed])).toEqual([495,null,null])
    expect(rows[0].values[hik.original]).toBe('Ausente')
    expect(report.rows[0].values).not.toHaveProperty(hik.elapsed)
    expect(conflicts(rows).map(([,rows])=>rows.length)).toEqual([2])
    expect([...groups(rows,employee).values()].map(rows=>rows.length)).toEqual([2,1])
    const filtered=filterRows(rows,[{column:hik.worked,op:'gte',value:'24:00'},{column:hik.date,op:'eq',value:'2025-05-11'}],columns)
    expect(filtered.map(row=>row.id)).toEqual([rows[0].id])
    const metric=columns.find(column=>column.id===hik.worked)
    expect(aggregate(rows,'sum',metric)).toBe(1575)
    expect(aggregate(rows,'avg',metric)).toBe(787.5)
    expect(aggregate(rows,'sum',columns.find(column=>column.id===hik.employee))).toBe(null)
    expect(aggregate([], 'sum',metric)).toBe(null)
    expect(aggregate([rows[2]],'sum',metric)).toBe(0)
    expect(aggregate(rows,'unique',columns.find(column=>column.id===hik.employee))).toBe(2)
  })
  it('interpreta fechas y duraciones sin zona horaria y limita periodos',()=>{
    expect(iso('29/02/2024')).toBe('2024-02-29')
    expect(iso('29/02/2025')).toBe('')
    expect(minutes('26:15')).toBe(1575)
    expect(minutes('26:15',true)).toBe(null)
    expect(display(1575,'duration',defaultView)).toBe('26:15')
    expect(period('week','2025-05-11','','')).toEqual(['2025-05-05','2025-05-06','2025-05-07','2025-05-08','2025-05-09','2025-05-10','2025-05-11'])
    expect(period('half','2024-02-18','','').at(-1)).toBe('2024-02-29')
    expect(period('half','2025-12-16','','').at(-1)).toBe('2025-12-31')
    expect(period('custom','2024-01-01','2025-12-31','')).toEqual([])
  })
  it('combina campos, valida aritmética y extrae partes de fechas',()=>{
    const fields={a:'Área',b:'Norte',c:'5',d:'0',e:'04/12/2025',f:'05/12/2025'}
    const calc=(op:string,inputs:string[],parameter='')=>calculate({id:'test',label:'Prueba',kind:'text',op,inputs,parameter},fields)
    expect(calc('concat',['a','b'],' / ')).toBe('Área / Norte')
    expect(calc('divide',['c','d'])).toBeNull()
    expect(calc('add',['a','c'])).toBeNull()
    expect(calc('multiply',['c','c'])).toBe(25)
    expect(calc('difference',['e','f'])).toBe(1440)
    expect(calc('part',['e'],'mes')).toBe(12)
    expect(calc('condition',['c'],'5')).toBe('Sí')
    expect(calc('empty',['missing'])).toBe('Sí')
  })
})
describe('Plantillas, respaldos y exportación',()=>{
  it('valida esquemas y permite corregir correspondencias sin mover los registros',async()=>{
    const report=await reportFrom('Código,Persona,Total\n001,Prueba,8')
    const item=builtinTemplates[0]
    expect(validateTemplate(JSON.parse(JSON.stringify(makeTemplate(item))))).toEqual(item)
    expect(()=>validateTemplate({...makeTemplate(item),version:2})).toThrow()
    expect(()=>validateTemplate(makeTemplate({...item,view:{...item.view,columns:[{...item.view.columns[0],width:-1}]}}))).toThrow()
    expect(missingFields(item.view,report.columns)).toContain(hik.employee)
    const view=remap(item.view,hik.employee,'codigo')
    expect(missingFields(view,report.columns)).not.toContain('codigo')
    expect(privateView({...view,filters:[{column:'codigo',op:'eq',value:'001'}]}).filters[0].value).toBe('')
    const backup=makeBackup({reports:[report],templates:[item],charts:[],settings:defaultSettings})
    expect(validateBackup(JSON.parse(JSON.stringify(backup)))).toEqual(backup.state)
    expect(()=>validateBackup({...backup,state:{...backup.state,reports:[report,report]}})).toThrow()
  })
  it('exporta CSV seguro y XLSX tipado con encabezados, estilos y duraciones acumuladas',async()=>{
    const output={columns:[
      columnStyle({id:'code',label:'Clave personalizada',kind:'text'}),
      columnStyle({id:'amount',label:'Duración',kind:'duration'}),
      columnStyle({id:'text',label:'Detalle',kind:'text'}),
    ], rows:[{cells:['0007',1575,'  =1+1'],colors:['#fff0cd']}]}
    const view={...defaultView,title:'Prueba sintética',delimiter:';'}
    const csv=csvOutput(output,view)
    expect(csv.startsWith('\uFEFFClave personalizada;Duración;Detalle')).toBe(true)
    expect(csv).toContain("0007;26:15;\"'  =1+1\"")
    const buffer=await buildXlsx(output,view)
    const book=new ExcelJS.Workbook()
    await book.xlsx.load(buffer)
    const sheet=book.getWorksheet('Reporte')!
    expect(sheet.getCell('A2').value).toBe('Clave personalizada')
    expect(sheet.getCell('A3').value).toBe('0007')
    expect(sheet.getCell('B3').numFmt).toBe('[h]:mm')
    expect(sheet.getCell('B3').value).toEqual(new Date('1899-12-31T02:15:00.000Z'))
    const draft=await readFile(new File([new Uint8Array(buffer as ArrayBuffer)],'exportado.xlsx'))
    expect(prepareReport(draft,0,1).rows[0].values.duracion).toBe(1575)
    expect(sheet.getCell('A3').fill).toMatchObject({fgColor:{argb:'FFFFF0CD'}})
    expect(sheet.getCell('C3').type).toBe(ExcelJS.ValueType.String)
  })
  it('exporta un encabezado claro legible y destaca el estado de fichaje',async()=>{
    const output={columns:[columnStyle({id:hik.status,label:'Fichaje',kind:'text'})],
      rows:[{cells:['Completo']}]}
    const buffer=await buildXlsx(output,{...defaultView,accent:'#f2f5f8'})
    const book=new ExcelJS.Workbook()
    await book.xlsx.load(buffer)
    const sheet=book.getWorksheet('Reporte')!
    expect(sheet.getCell('A1').font.color?.argb).toBe('FF253449')
    expect(sheet.getCell('A1').fill).toMatchObject({fgColor:{argb:'FFF2F5F8'}})
    expect(sheet.getCell('A2').fill).toMatchObject({fgColor:{argb:'FFD9F2E5'}})
  })
})
