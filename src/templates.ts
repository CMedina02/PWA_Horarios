import { columnStyle, defaultHik, defaultView, hik, type Column, type Template, type View } from './model'

const labels: Record<string,string> = {
  [hik.employee]:'ID', [hik.name]:'Nombre completo', [hik.department]:'Departamento', [hik.date]:'Fecha',
  [hik.inTime]:'Hora de entrada', [hik.outTime]:'Hora de salida', [hik.worked]:'Horas trabajadas', [hik.status]:'Estado de fichaje',
  [hik.original]:'Estado de asistencia', [hik.elapsed]:'Tiempo entre fichajes', [hik.late]:'Duración del retraso',
}
function base(id: string, name: string, fields: string[], overrides: Partial<View> = {}): Template {
  return {id, name, view:{...defaultView, ...overrides, columns:fields.map(id => columnStyle({
    id, label:labels[id], kind:id === hik.date ? 'date' : [hik.inTime,hik.outTime].includes(id) ? 'time' :
      [hik.worked,hik.elapsed,hik.late].includes(id) ? 'duration' : 'text',
  }))}}
}
export const builtinTemplates = [
  base('daily','Asistencia diaria',defaultHik),
  base('weekly','Concentrado semanal',defaultHik,{mode:'matrix'}),
  base('half','Concentrado quincenal',defaultHik,{mode:'matrix',period:'half'}),
  base('department','Reporte por departamento',defaultHik,{mode:'department'}),
  base('incidents','Revisión de incidencias',[...defaultHik,hik.original,hik.late],{
    filters:[{column:hik.status,op:'neq',value:'Completo'}],
    rules:[{column:hik.status,op:'neq',value:'Completo',color:'#fff0cd'}],
  }),
  base('admin','Reporte administrativo',[...defaultHik,hik.original,hik.elapsed]),
]
export function alignColumns(view: View, columns: Column[], attendance: boolean) {
  const existing = new Set(view.columns.map(column => column.id))
  const available = new Set(columns.map(column => column.id))
  const preferred = [...defaultHik.map(id => columns.find(column => column.id === id)).filter((item): item is Column => !!item),
    ...columns.filter(column => !defaultHik.includes(column.id))]
  const ordered = attendance && !view.columns.length ? preferred : columns
  return [...view.columns.filter(column => available.has(column.id)), ...ordered.filter(column => !existing.has(column.id))
    .map(column => columnStyle(column, !view.columns.length && (!attendance || defaultHik.includes(column.id))))].sort((a,b) => Number(b.pinned) - Number(a.pinned))
}
export function privateView(view: View) {
  return {...view, filters:view.filters.map(filter => ({...filter, value:''})),
    rules:view.rules.filter(rule => rule.op === 'empty'),
    chartConfigs:view.chartConfigs.map(chart => ({...chart, filters:chart.filters.map(filter => ({...filter,value:''}))}))}
}
export function missingFields(view: View, columns: Column[]) {
  const available = new Set(columns.map(column => column.id))
  return [...new Set([...view.columns.map(column => column.id), ...view.filters.map(filter => filter.column),
    ...view.rules.map(rule => rule.column), ...view.formulas.flatMap(formula => formula.inputs),
    ...view.chartConfigs.flatMap(chart => [chart.group,chart.series,chart.metric,...chart.filters.map(filter => filter.column)])])]
    .filter(id => id && !available.has(id))
}
export function remap(view: View, before: string, after: string): View {
  const replace = (id: string) => id === before ? after : id
  const hasSource = view.columns.some(column=>column.id===before)
  return {...view, columns:view.columns.filter(column => !hasSource || column.id !== after).map(column => ({...column,id:replace(column.id)})),
    filters:view.filters.map(filter => ({...filter,column:replace(filter.column)})),
    rules:view.rules.map(rule => ({...rule,column:replace(rule.column)})),
    formulas:view.formulas.map(formula => ({...formula,inputs:formula.inputs.map(replace)})),
    chartConfigs:view.chartConfigs.map(chart => ({...chart, group:replace(chart.group),series:replace(chart.series),metric:replace(chart.metric),
      filters:chart.filters.map(filter => ({...filter,column:replace(filter.column)}))})),
  }
}
