import { defaultSettings, type ChartConfig, type Report, type Settings, type Template } from './model'
import { validateBackup } from './validation'

export type State = {reports: Report[]; templates: Template[]; charts: ChartConfig[]; settings: Settings}
const stores = ['reports', 'templates', 'charts', 'settings'] as const
let connection: Promise<IDBDatabase> | undefined
function database() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('report-studio', 1)
    request.onupgradeneeded = () => stores.forEach(store => request.result.createObjectStore(store, {keyPath: 'id'}))
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); connection = undefined }
      resolve(db)
    }
    request.onerror = () => { connection = undefined; reject(new Error('No se pudo abrir el almacenamiento local.')) }
  })
  return connection
}
export async function loadState(): Promise<State> {
  const db = await database()
  const tx = db.transaction([...stores], 'readonly')
  const [reports, templates, charts, settings] = await Promise.all(stores.map(store => new Promise((resolve, reject) => {
    const request = tx.objectStore(store).getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('No se pudieron recuperar los datos locales.'))
  }))) as [Report[], Template[], ChartConfig[], {value: Settings}[]]
  return {reports: reports.sort((a,b) => b.imported.localeCompare(a.imported)), templates, charts, settings: settings[0]?.value ?? {...defaultSettings}}
}
async function write(names: (typeof stores)[number][], action: (tx: IDBTransaction) => void) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(new Error(tx.error?.name === 'ConstraintError' ? 'El archivo u hoja ya se había importado.' : 'No se pudo guardar el cambio en el almacenamiento local.'))
    try { action(tx) } catch (error) { tx.abort(); reject(error) }
  })
}
export const addReports = (reports: Report[]) => write(['reports'], tx => reports.forEach(report => tx.objectStore('reports').add(report)))
export const saveTemplate = (template: Template) => write(['templates'], tx => tx.objectStore('templates').put(template))
export const saveChart = (chart: ChartConfig) => write(['charts'], tx => tx.objectStore('charts').put(chart))
export const saveSettings = (settings: Settings) => write(['settings'], tx => tx.objectStore('settings').put({id: 'local', value: settings}))
export const remove = (store: 'reports' | 'templates' | 'charts', id: string) => write([store], tx => tx.objectStore(store).delete(id))
export function replaceState(state?: State) {
  return write([...stores], tx => {
    stores.forEach(store => tx.objectStore(store).clear())
    if (!state) return
    for (const store of ['reports', 'templates', 'charts'] as const) state[store].forEach(item => tx.objectStore(store).add(item))
    tx.objectStore('settings').put({id:'local', value:state.settings})
  })
}
export const makeBackup = (state: State) => ({type: 'report-studio-backup', version: 1, state})
export async function readBackup(file: File) {
  if (file.size > 250 * 1024 * 1024) throw new Error('El respaldo supera el límite de 250 MB.')
  return validateBackup(JSON.parse(await file.text()))
}