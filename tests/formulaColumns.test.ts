import { describe, expect, it } from 'vitest'
import { compatibleFormulaColumns, validFormulaSources } from '../src/formulaColumns'
import type { Column, Formula } from '../src/model'

const columns:Column[] = [
  {id:'id',label:'ID',kind:'text'},
  {id:'number',label:'Importe',kind:'number'},
  {id:'date',label:'Fecha',kind:'date'},
  {id:'date2',label:'Otra fecha',kind:'date'},
  {id:'time',label:'Hora',kind:'time'},
  {id:'duration',label:'Duración',kind:'duration'},
]
const formula = (op:string,inputs:string[]=[]):Formula => ({id:'',label:'',op,inputs,parameter:'',kind:'text'})

describe('Compatibilidad de columnas',()=>{
  it('ofrece tipos adecuados para las operaciones numéricas, de duración y fecha',()=>{
    expect(compatibleFormulaColumns(formula('add'),columns,0).map(item=>item.id)).toEqual(['number'])
    expect(compatibleFormulaColumns(formula('duration'),columns,0).map(item=>item.id)).toEqual(['duration'])
    expect(compatibleFormulaColumns(formula('part'),columns,0).map(item=>item.id)).toEqual(['date','date2'])
    expect(compatibleFormulaColumns(formula('concat'),columns,0)).toEqual(columns)
  })
  it('restringe diferencias a dos fechas o dos horas',()=>{
    expect(compatibleFormulaColumns(formula('difference',['date']),columns,1).map(item=>item.id)).toEqual(['date','date2'])
    expect(validFormulaSources(formula('difference',['date','time']),columns)).toBe(false)
    expect(validFormulaSources(formula('difference',['date','date2']),columns)).toBe(true)
    expect(validFormulaSources(formula('add',['number','id']),columns)).toBe(false)
  })
})
