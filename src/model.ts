export type Cell = string | number | null
export type Column = {id: string; label: string; kind: 'text' | 'date' | 'time' | 'duration' | 'number'}
export type RecordRow = {id: string; source: string; line: number; values: Record<string, Cell>}
export type Report = {id: string; hash: string; name: string; sheet: string; imported: string; hik: boolean; columns: Column[]; rows: RecordRow[]}
export type Filter = {column: string; op: 'contains' | 'eq' | 'empty' | 'gte' | 'lte' | 'neq'; value: string}
export type Formula = {id: string; label: string; op: string; inputs: string[]; parameter: string; kind: Column['kind']}
export type ColumnStyle = {id: string; label: string; visible: boolean; width: number; pinned: boolean; kind: Column['kind']}
export type ChartConfig = {id: string; title: string; type: string; group: string; series: string; metric: string; aggregate: string; color: string; legend: boolean; labels: boolean; sort: string; filters: Filter[]}
export type View = {
  mode: 'table' | 'employee' | 'department' | 'matrix'; columns: ColumnStyle[]; filters: Filter[];
  formulas: Formula[]; rules: (Filter & {color: string})[]; chartConfigs: ChartConfig[];
  period: 'week' | 'half' | 'custom'; from: string; to: string; metric: string;
  title: string; company: string; logo: string; accent: string; font: string; size: number; align: 'left' | 'center' | 'right';
  stripes: boolean; borders: boolean; empty: string; date: string; time: string; duration: string; decimals: number;
  delimiter: string; scope: 'all' | 'filtered' | 'selected';
}
export type Template = {id: string; name: string; view: View}
export type Settings = {company: string; logo: string; date: string; time: string; template: string}
export const defaultSettings: Settings = {company: '', logo: '', date: 'dmy', time: '24', template: ''}
export const defaultView: View = {
  mode: 'table', columns: [], filters: [], formulas: [], rules: [], chartConfigs: [],
  period: 'week', from: '', to: '', metric: 'punches', title: '', company: '', logo: '',
  accent: '#224b92', font: 'Arial', size: 13, align: 'left', stripes: true, borders: true,
  empty: '—', date: 'dmy', time: '24', duration: 'clock', decimals: 2, delimiter: ',', scope: 'filtered',
}
export const hik = {
  employee: 'id', name: 'nombre-completo', department: 'departamento', date: 'fecha',
  inDate: 'fecha-de-fichaje-a-la-entrada', inTime: 'hora-de-fichaje-a-la-entrada',
  outDate: 'fecha-de-fichaje-a-la-salida', outTime: 'hora-de-fichaje-a-la-salida',
  original: 'estado-de-asistencia', worked: 'horas-trabajadas', late: 'duracion-del-retraso',
  status: '@fichaje', elapsed: '@transcurrido',
}
export const derived: Column[] = [
  {id: hik.status, label: 'Estado de fichaje', kind: 'text'},
  {id: hik.elapsed, label: 'Tiempo entre fichajes', kind: 'duration'},
]
export const defaultHik = [hik.employee, hik.name, hik.department, hik.date, hik.inTime, hik.outTime, hik.worked, hik.status]
export const columnStyle = (column: Column, visible = true): ColumnStyle => ({
  ...column, visible, width: 165, pinned: false,
})
export const defaultChart: ChartConfig = {
  id: '', title: 'Registros por departamento', type: 'bar', group: hik.department, series: '',
  metric: '', aggregate: 'count', color: '#224b92', legend: true, labels: false, sort: 'category', filters: [],
}
export const operations: Record<string, string> = {
  concat: 'Unir textos', add: 'Sumar', subtract: 'Restar', multiply: 'Multiplicar', divide: 'Dividir',
  difference: 'Diferencia entre fechas u horas', duration: 'Sumar duraciones', part: 'Extraer parte de una fecha',
  condition: 'Comparar con un valor', empty: 'Identificar valor vacío',
}
export const aggregates: Record<string, string> = {count: 'Conteo', unique: 'Valores únicos', sum: 'Suma', avg: 'Promedio', max: 'Máximo', min: 'Mínimo'}
