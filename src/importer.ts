import Papa from 'papaparse'
import { blank, conflictKey, groups, iso, key, numeric } from './data'
import { hik, type Cell, type Column, type RecordRow, type Report } from './model'

export type Sheet = {name: string; rows: Cell[][]}
export type Draft = {name: string; hash: string; sheets: Sheet[]}
const MAX_BYTES = 25 * 1024 * 1024
const MAX_ROWS = 100_000
const MAX_COLUMNS = 256
const aliases: Record<string, string> = {
  'id-de-empleado': hik.employee, 'employee-id': hik.employee, 'employee-name': hik.name,
  department: hik.department, date: hik.date, 'attendance-status': hik.original,
  'check-in-time': hik.inTime, 'check-out-time': hik.outTime, 'worked-hours': hik.worked,
}
const identifier = (value: Cell) => key(String(value ?? ''))
const recognized = (value: Cell) => aliases[identifier(value)] ?? identifier(value)
export const isHik = (cells: Cell[]) => {
  const found = new Set(cells.map(recognized))
  return found.has(hik.date) && (found.has(hik.employee) || found.has(hik.name)) &&
    [hik.inTime, hik.outTime, hik.worked, hik.original].some(id => found.has(id))
}

export function detectHeader(rows: Cell[][]) {
  const attendance = rows.findIndex(row => isHik(row))
  if (attendance >= 0) return attendance
  const candidates = rows.slice(0, 40)
  let best = -Infinity
  let chosen = candidates.findIndex(row => row.some(value => !blank(value)))
  candidates.forEach((row, index) => {
    const entries = row.filter(value => !blank(value))
    if (!entries.length) return
    const next = candidates.slice(index + 1, index + 4).filter(row => row.some(value => !blank(value)))
    const matches = next.filter(following => Math.abs(following.filter(value => !blank(value)).length - entries.length) <= 1)
    const score = Math.min(entries.length, 15) + matches.length * 2 +
      entries.filter(value => typeof value === 'string' && !iso(value) && numeric(value) === null).length / entries.length - index / 4
    if (score > best) { best = score; chosen = index }
  })
  return Math.max(0, chosen)
}

export function readCsv(buffer: ArrayBuffer, encoding = 'auto'): Sheet {
  let decoded: string
  if (encoding === 'auto' && new Uint8Array(buffer)[0] === 255 && new Uint8Array(buffer)[1] === 254) {
    decoded = new TextDecoder('utf-16le').decode(buffer)
  } else if (encoding === 'auto' && new Uint8Array(buffer)[0] === 254 && new Uint8Array(buffer)[1] === 255) {
    decoded = new TextDecoder('utf-16be').decode(buffer)
  } else if (encoding === 'auto') {
    try { decoded = new TextDecoder('utf-8', {fatal: true}).decode(buffer) }
    catch { decoded = new TextDecoder('windows-1252').decode(buffer) }
  } else {
    decoded = new TextDecoder(encoding, {fatal: true}).decode(buffer)
  }
  if (decoded.includes('\0')) throw new Error('El archivo contiene datos binarios. Comprueba su formato o codificación.')
  const sample = decoded.split(/[\r\n]+/, 40).filter(Boolean).join('\n')
  const delimiters = [',', ';', '\t']
  const delimiter = delimiters.map(delimiter => {
    const rows = Papa.parse<string[]>(sample, {delimiter}).data
    const widths = new Map<number, number>()
    rows.forEach(row => { if (row.length > 1) widths.set(row.length, (widths.get(row.length) ?? 0) + 1) })
    return {delimiter, score: Math.max(0, ...[...widths].map(([width, count]) => count * 10 + Math.min(width, 9)))}
  }).sort((a, b) => b.score - a.score)[0].delimiter
  const result = Papa.parse<string[]>(decoded, {delimiter, dynamicTyping: false})
  if (result.errors.length) throw new Error('El CSV contiene campos entrecomillados incorrectos.')
  return {name: 'CSV', rows: result.data}
}

export async function readFile(file: File, encoding = 'auto'): Promise<Draft> {
  if (file.size === 0 || file.size > MAX_BYTES) throw new Error('El archivo debe pesar entre 1 byte y 25 MB.')
  if (!/\.(xlsx|csv)$/i.test(file.name)) throw new Error('Selecciona un archivo CSV o XLSX.')
  const buffer = await file.arrayBuffer()
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), byte => byte.toString(16).padStart(2, '0')).join('')
  let sheets: Sheet[]
  if (/\.csv$/i.test(file.name)) {
    sheets = [readCsv(buffer, encoding)]
  } else {
    const {default: ExcelJS} = await import('exceljs')
    const workbook = new ExcelJS.Workbook()
    try { await workbook.xlsx.load(buffer) }
    catch { throw new Error('No se pudo abrir el XLSX. Comprueba que sea válido y esté sin contraseña.') }
    sheets = workbook.worksheets.map(sheet => {
      if (sheet.rowCount > MAX_ROWS || sheet.columnCount > MAX_COLUMNS) throw new Error('Una hoja supera el límite de 100 000 filas o 256 columnas.')
      const rows = Array.from({length: sheet.rowCount}, (_, index) => {
        const row = sheet.getRow(index + 1)
        return Array.from({length: row.cellCount}, (_, col) => {
          const cell = row.getCell(col + 1)
          if (cell.isMerged && cell.master.address !== cell.address) return null
          const value = cell.value
          if (value instanceof Date) {
            const format = cell.numFmt?.replace(/"[^"]*"/g, '') ?? ''
            if (/\[h+\]/i.test(format)) return (+value - Date.UTC(1899, 11, workbook.properties.date1904 ? 30 + 1462 : 30)) / 60000
            if (/[hs]/i.test(format) && !/[dy]/i.test(format)) return value.toISOString().slice(11, 16)
            return value.toISOString().slice(0, 10)
          }
          if (typeof value === 'number') {
            if (/^0{2,}$/.test(cell.numFmt ?? '') && Number.isInteger(value) && value >= 0) return String(value).padStart(cell.numFmt.length, '0')
            if (/\[h+\]/i.test(cell.numFmt ?? '')) return value * 1440
            return value
          }
          if (cell.formula) {
            const result = cell.result
            if (typeof result === 'number' || typeof result === 'string') return result
            if (result instanceof Date) return result.toISOString().slice(0, 10)
            return typeof result === 'boolean' ? String(result) : null
          }
          return cell.text || null
        })
      })
      return {name: sheet.name, rows}
    })
  }
  sheets = sheets.filter(sheet => sheet.rows.some(row => row.some(value => !blank(value))))
  if (!sheets.length) throw new Error('El archivo no contiene datos.')
  if (sheets.some(sheet => sheet.rows.length > MAX_ROWS || sheet.rows.some(row => row.length > MAX_COLUMNS))) {
    throw new Error('El archivo supera el límite de 100 000 filas o 256 columnas.')
  }
  return {name: file.name, hash, sheets}
}

export function prepareReport(draft: Draft, sheetIndex: number, headerIndex: number): Report {
  const sheet = draft.sheets[sheetIndex]
  const header = sheet?.rows[headerIndex]
  if (!header?.some(value => !blank(value))) throw new Error('Selecciona una fila con encabezados.')
  const data = sheet.rows.slice(headerIndex + 1)
  const width = data.reduce((max, row) => Math.max(max, row.length), header.length)
  const seen = new Set<string>()
  const attendance = isHik(header)
  const columns: Column[] = Array.from({length: width}, (_, index) => {
    const label = blank(header[index]) ? 'Columna ' + (index + 1) : String(header[index]).trim()
    const base = (attendance ? recognized(label) : key(label)) || 'columna-' + (index + 1)
    let id = base
    for (let sequence = 2; seen.has(id); sequence++) id = base + '-' + sequence
    seen.add(id)
    const sample = data.slice(0, 250).map(row => row[index]).filter(value => !blank(value))
    let kind: Column['kind'] = 'text'
    if (id === 'fecha' || /^fecha-|(?:^|-)date$/.test(id) || (sample.length && sample.every(iso))) kind = 'date'
    else if (/^duracion(?:-|$)|^horas-trabajadas$/.test(id)) kind = 'duration'
    else if (/^hora-/.test(id) || id === hik.inTime || id === hik.outTime) kind = 'time'
    else if (!/(?:^|-)id(?:-|$)|codigo|identificador/.test(id) && sample.length &&
      sample.every(value => numeric(value) !== null && !/^0\d/.test(String(value)))) kind = 'number'
    return {id, label, kind}
  })
  const id = draft.hash + '/' + sheetIndex
  const rows = data.flatMap((row, index): RecordRow[] => {
    if (row.every(value => value == null || String(value).trim() === '')) return []
    const line = index + headerIndex + 2
    return [{id: id + '/' + line, source: draft.name + (sheet.name === 'CSV' ? '' : ' · ' + sheet.name), line,
      values: Object.fromEntries(columns.map((column, col) => [column.id, row[col] ?? null]))}]
  })
  if (!rows.length) throw new Error('No hay registros debajo de los encabezados.')
  return {id, hash: draft.hash, name: draft.name, sheet: sheet.name, imported: new Date().toISOString(), hik: attendance, columns, rows}
}

export function conflicts(rows: RecordRow[]) {
  return [...groups(rows, conflictKey)].filter(([key, group]) => key && group.length > 1)
}
export function compatible(reports: Report[]) {
  if (reports.length <= 1) return true
  const signature = (report: Report) => JSON.stringify(report.columns.map(column => column.id + ':' + column.kind).sort())
  return reports.every(report => signature(report) === signature(reports[0]))
}
