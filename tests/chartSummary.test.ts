import { describe, expect, it } from 'vitest'
import { attendanceChartData, reportedDelaysByDepartment, reportedHoursByDate } from '../src/chartSummary'
import { hik, type Column, type RecordRow } from '../src/model'

const date:Column={id:hik.date,label:'Fecha',kind:'date'}
const worked:Column={id:hik.worked,label:'Horas trabajadas',kind:'duration'}
const row=(id:string,values:RecordRow['values']):RecordRow=>({id,source:'Prueba',line:1,values})
const rows=[
  row('1',{[hik.date]:'11/05/2025',[hik.department]:'Operaciones',[hik.status]:'Completo',[hik.worked]:'08:30',[hik.late]:'00:00'}),
  row('2',{[hik.date]:'11/05/2025',[hik.department]:'Oficina',[hik.status]:'Sin fichaje',[hik.worked]:'--',[hik.late]:'00:15'}),
  row('3',{[hik.date]:'12/05/2025',[hik.department]:'Operaciones',[hik.status]:'Incompleto',[hik.worked]:'00:00',[hik.late]:'--'}),
  row('4',{[hik.date]:'13/05/2025',[hik.department]:'Oficina',[hik.status]:'Completo',[hik.worked]:'--',[hik.late]:'--'}),
]

describe('Datos para gráficas de asistencia',()=>{
  it('agrupa fichajes por fecha y departamento',()=>{
    const result=attendanceChartData(rows,date)
    expect(result.daily[0]).toMatchObject({day:'2025-05-11',Completo:1,Incompleto:0,'Sin fichaje':1})
    expect(result.departments.find(item=>item.name==='Operaciones')).toMatchObject({Completo:1,Incompleto:1,'Sin fichaje':0})
  })
  it('conserva los ceros y omite fechas sin horas reportadas',()=>{
    expect(reportedHoursByDate(rows,date,worked)).toEqual([{day:'2025-05-11',value:510},{day:'2025-05-12',value:0}])
    expect(reportedHoursByDate(rows,date,undefined)).toEqual([])
  })
  it('cuenta solo retrasos reportados mayores a cero',()=>{
    expect(reportedDelaysByDepartment(rows)).toEqual([{name:'Oficina',value:1},{name:'Operaciones',value:0}])
  })
})
