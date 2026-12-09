import { derived, hik, type Cell, type Column, type Filter, type Formula, type RecordRow, type Report, type View } from './model'

export const blank = (value: Cell | undefined) => value == null || String(value).trim() === '' || String(value).trim() === '--'
export const key = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const iso = (value: Cell | undefined): string => {
  const text = String(value ?? '').trim()
  const parts = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)
  const candidate = parts ? [parts[3], parts[2].padStart(2, '0'), parts[1].padStart(2, '0')].join('-') : text
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return ''
  const date = new Date(candidate + 'T00:00:00Z')
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === candidate ? candidate : ''
}
export function minutes(value: Cell | undefined, clock = false): number | null {
  if (blank(value)) return null
  if (typeof value === 'number') return clock && (value < 0 || value >= 1440) ? null : value
  const parts = /^(-?)(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(String(value).trim())
  if (!parts || (clock && (parts[1] || +parts[2] >= 24))) return null
  const total = (+parts[2] * 60 + +parts[3] + +(parts[4] ?? 0) / 60) * (parts[1] ? -1 : 1)
  return Number.isFinite(total) ? total : null
}
export function numeric(value: Cell | undefined) {
  if (blank(value)) return null
  const text = String(value).trim().replace(',', '.')
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) && Number.isFinite(+text) ? +text : null
}
const day = (value: string) => Date.parse(value + 'T00:00:00Z') / 86400000
export const shift = (value: string, days: number) => new Date((day(value) + days) * 86400000).toISOString().slice(0, 10)
export const formatMinutes = (value: number) => {
  const whole = Math.round(Math.abs(value))
  return (value < 0 ? '-' : '') + Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}
export function elapsed(values: Record<string, Cell>) {
  const start = minutes(values[hik.inTime], true)
  const end = minutes(values[hik.outTime], true)
  if (start === null || end === null) return null
  const startDate = iso(values[hik.inDate])
  const endDate = iso(values[hik.outDate])
  const result = end - start + (startDate && endDate ? (day(endDate) - day(startDate)) * 1440 : 0)
  return result >= 0 ? result : null
}
export const employee = (row: RecordRow) => {
  const {values} = row
  if (!blank(values[hik.employee])) return 'ID ' + values[hik.employee]
  if (!blank(values[hik.name])) return String(values[hik.name]) + ' · ' + (values[hik.department] ?? '')
  return 'Sin identificador · ' + row.id
}
export const conflictKey = (row: RecordRow) => iso(row.values[hik.date]) && (!blank(row.values[hik.employee]) || !blank(row.values[hik.name])) ? JSON.stringify([employee(row), iso(row.values[hik.date])]) : ''
export function groups<T>(values: T[], by: (value: T) => string) {
  const map = new Map<string, T[]>()
  for (const value of values) {
    const label = by(value)
    const group = map.get(label)
    if (group) group.push(value)
    else map.set(label, [value])
  }
  return map
}
export function period(mode: View['period'], from: string, to: string, fallback: string): string[] {
  const anchor = iso(from) || iso(fallback)
  if (!anchor) return []
  let start = anchor
  let end = iso(to)
  if (mode === 'week') {
    start = shift(anchor, -((new Date(anchor).getUTCDay() + 6) % 7))
    end = shift(start, 6)
  }
  if (mode === 'half') {
    const prefix = anchor.slice(0, 8)
    const first = +anchor.slice(8) <= 15
    start = prefix + (first ? '01' : '16')
    end = first ? prefix + '15' : shift(shift(prefix + '01', 32).slice(0, 8) + '01', -1)
  }
  const count = day(end) - day(start) + 1
  if (!Number.isFinite(count) || count < 1 || count > 366) return []
  return Array.from({length: count}, (_, index) => shift(start, index))
}
export function calculate(formula: Formula, values: Record<string, Cell>): Cell {
  const inputs = formula.inputs.map(id => values[id] ?? null)
  const [a, b] = inputs
  if (formula.op === 'empty') return blank(a) ? 'Sí' : 'No'
  if (formula.op === 'concat') return inputs.filter(value => !blank(value)).join(formula.parameter)
  if (formula.op === 'condition') return blank(a) ? null : String(a) === formula.parameter ? 'Sí' : 'No'
  if (formula.op === 'part') {
    const date = iso(a)
    const part = {año: 0, mes: 1, día: 2}[formula.parameter]
    return date && part !== undefined ? Number(date.split('-')[part]) : null
  }
  if (formula.op === 'difference') {
    const first = iso(a), second = iso(b)
    if (first && second) return (day(second) - day(first)) * 1440
    const start = minutes(a, true), end = minutes(b, true)
    return start === null || end === null || end < start ? null : end - start
  }
  const numbers = inputs.map(value => formula.op === 'duration' ? minutes(value) : numeric(value))
  if (numbers.length < 2 || numbers.some(value => value === null)) return null
  const [first, ...rest] = numbers as number[]
  const result = rest.reduce((total, item) => {
    switch (formula.op) {
      case 'add': case 'duration': return total + item
      case 'subtract': return total - item
      case 'multiply': return total * item
      case 'divide': return item === 0 ? NaN : total / item
      default: return NaN
    }
  }, first)
  return Number.isFinite(result) ? result : null
}
export function dataset(reports: Report[], formulas: Formula[]) {
  const columns = new Map<string, Column>()
  for (const report of reports) for (const column of report.columns) if (!columns.has(column.id)) columns.set(column.id, column)
  const isHik = reports.some(report => report.hik)
  if (isHik) derived.forEach(column => columns.set(column.id, column))
  if (reports.length) columns.set('@origen', {id:'@origen', label:'Archivo de origen', kind:'text'})
  formulas.forEach(({id, label, kind}) => columns.set(id, {id, label, kind}))
  const rows = reports.flatMap(report => report.rows.map(row => {
    const values: Record<string, Cell> = {...row.values, '@origen': row.source}
    if (report.hik) {
      const punches = Number(!blank(values[hik.inTime])) + Number(!blank(values[hik.outTime]))
      Object.assign(values, {[hik.status]: ['Sin fichaje', 'Incompleto', 'Completo'][punches], [hik.elapsed]: elapsed(values)})
    }
    for (const formula of formulas) Object.assign(values, {[formula.id]: calculate(formula, values)})
    return {...row, values}
  }))
  return {rows, columns: [...columns.values()], isHik}
}
export function comparable(value: Cell | undefined, kind: Column['kind'] = 'text'): Cell {
  if (blank(value)) return null
  if (kind === 'date') return iso(value) || null
  if (kind === 'time' || kind === 'duration') return minutes(value, kind === 'time')
  if (kind === 'number') return numeric(value)
  return String(value)
}
export function matches(value: Cell | undefined, filter: Filter, kind?: Column['kind']) {
  if (filter.op === 'empty') return blank(value)
  if (!filter.value.trim()) return true
  if (filter.op === 'contains') return !blank(value) && String(value).toLocaleLowerCase('es').includes(filter.value.toLocaleLowerCase('es'))
  const a = comparable(value, kind), b = comparable(filter.value, kind)
  if (a === null || b === null) return false
  if (filter.op === 'gte') return a >= b
  if (filter.op === 'lte') return a <= b
  return filter.op === 'eq' ? a === b : a !== b
}
export function filterRows(rows: RecordRow[], filters: Filter[], columns: Column[]) {
  const kinds = new Map(columns.map(column => [column.id, column.kind]))
  return rows.filter(row => filters.every(filter => matches(row.values[filter.column], filter, kinds.get(filter.column))))
}
export function display(value: Cell | undefined, kind: Column['kind'], view: View): string {
  if (blank(value)) return view.empty
  const normalized = comparable(value, kind)
  if (normalized === null) return String(value)
  if (kind === 'date') return view.date === 'iso' ? String(normalized) : String(normalized).split('-').reverse().join('/')
  if (kind === 'duration') return view.duration === 'minutes' ? new Intl.NumberFormat('es-MX', {maximumFractionDigits: view.decimals}).format(Number(normalized)) : formatMinutes(Number(normalized))
  if (kind === 'time') {
    const total = Math.round(Number(normalized)) % 1440
    if (view.time === '24') return formatMinutes(total).padStart(5, '0')
    return formatMinutes((Math.floor(total / 60) % 12 || 12) * 60 + total % 60) + (total >= 720 ? ' p. m.' : ' a. m.')
  }
  if (kind === 'number') return new Intl.NumberFormat('es-MX', {minimumFractionDigits: view.decimals, maximumFractionDigits: view.decimals}).format(Number(normalized))
  return String(normalized)
}
export function aggregate(rows: RecordRow[], operation: string, column?: Column): number | null {
  if (operation === 'count') return rows.length
  if (!column) return null
  const values = rows.map(row => comparable(row.values[column.id], column.kind)).filter(value => value !== null)
  if (!values.length) return null
  if (operation === 'unique') return new Set(values).size
  const numbers = values.filter((value): value is number => typeof value === 'number')
  if (!numbers.length) return null
  return numbers.reduce((total, value) => {
    if (operation === 'max') return Math.max(total, value)
    if (operation === 'min') return Math.min(total, value)
    return total + value / (operation === 'avg' ? numbers.length : 1)
  }, operation === 'max' ? -Infinity : operation === 'min' ? Infinity : 0)
}
