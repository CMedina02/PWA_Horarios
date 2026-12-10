import { readFile as readDisk } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { dataset } from '../src/data'
import { detectHeader, prepareReport, readFile } from '../src/importer'
import { hik } from '../src/model'
import { compatibleFormulaColumns, formulaResultKind } from '../src/formulaColumns'

const reference = process.env.REPORT_STUDIO_REFERENCE
describe.skipIf(!reference)('Referencia local de Hik-Connect',()=>{
  it('verifica el esquema y los estados sin exponer datos personales',async()=>{
    const buffer=await readDisk(reference!)
    const draft=await readFile(new File([new Uint8Array(buffer)],'referencia.xlsx'))
    expect(draft.sheets.map(sheet=>sheet.name)).toEqual(['Sheet0'])
    expect(detectHeader(draft.sheets[0].rows)).toBe(3)
    const report=prepareReport(draft,0,3)
    expect(report.hik).toBe(true)
    expect(report.columns).toHaveLength(33)
    expect(report.rows).toHaveLength(47)
    expect(report.columns.map(column=>column.kind)).toEqual([
      'text','text','text','text','text','date','text','text',
      'date','time','date','time','date','time','text','text','text',
      'date','time','text','text','text','text',
      'duration','duration','duration','duration','duration','duration','duration','duration','duration','text',
    ])
    const hiddenDuration = report.columns.find(column=>column.id===hik.late)!
    const formula = {id:'test',label:'Prueba',op:'duration',inputs:[],parameter:'',kind:formulaResultKind('duration')}
    expect(compatibleFormulaColumns(formula,report.columns,0)).toContainEqual(hiddenDuration)
    const {rows}=dataset([report],[])
    expect(rows.every(row=>row.values[hik.original]==='Ausente')).toBe(true)
    expect(rows.some(row=>row.values[hik.status]==='Completo')).toBe(true)
  })
})
