import { aggregate, blank, groups, iso, minutes } from './data'
import { hik, type Column, type RecordRow } from './model'

export const punchStates = ['Completo','Incompleto','Sin fichaje']

export function attendanceChartData(rows:RecordRow[], dateColumn?:Column) {
  const byDate = dateColumn ? groups(rows.filter(row=>iso(row.values[dateColumn.id])),row=>iso(row.values[dateColumn.id])) : new Map<string,RecordRow[]>()
  const daily = [...byDate].sort(([a],[b])=>a.localeCompare(b)).map(([day,items])=>({
    day, ...Object.fromEntries(punchStates.map(status=>[status,items.filter(row=>row.values[hik.status]===status).length])),
  }))
  const byDepartment = groups(rows.filter(row=>!blank(row.values[hik.department])),row=>String(row.values[hik.department]))
  const departments = [...byDepartment].map(([name,items])=>({
    name, ...Object.fromEntries(punchStates.map(status=>[status,items.filter(row=>row.values[hik.status]===status).length])),
  })).sort((a,b)=>a.name.localeCompare(b.name,'es'))
  return {daily,departments}
}

export function reportedHoursByDate(rows:RecordRow[], date:Column | undefined, worked:Column | undefined) {
  if (!date || !worked) return []
  const dated = rows.filter(row=>iso(row.values[date.id]))
  return [...groups(dated,row=>iso(row.values[date.id]))].sort(([a],[b])=>a.localeCompare(b)).flatMap(([day,items])=>{
    const value = aggregate(items,'sum',worked)
    return value===null ? [] : [{day,value}]
  })
}

export function reportedDelaysByDepartment(rows:RecordRow[]) {
  const withDepartment = rows.filter(row=>!blank(row.values[hik.department]) && minutes(row.values[hik.late])!==null)
  return [...groups(withDepartment,row=>String(row.values[hik.department]))]
    .map(([name,items])=>({name,value:items.filter(row=>(minutes(row.values[hik.late]) ?? 0)>0).length}))
    .sort((a,b)=>b.value-a.value)
}
