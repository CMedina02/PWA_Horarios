import { useMemo, useState } from 'react'
import { iso } from './data'
import { addReports, remove } from './storage'
import { conflicts, detectHeader, prepareReport, readFile, type Draft } from './importer'
import { hik, type Report } from './model'
import { Empty, errorMessage, Field, FileButton } from './ui'

type Pending = {file: File; draft: Draft; encoding: string; sheets: {use:boolean; header:number}[]}
export function reportRange(report: Report) {
  let from = '', to = ''
  const date = report.columns.find(column=>column.id === hik.date) ?? report.columns.find(column=>column.kind === 'date')
  if (date) for (const row of report.rows) {
    const value = iso(row.values[date.id])
    if (!value) continue
    if (!from || value < from) from = value
    if (!to || value > to) to = value
  }
  return from ? from + (from !== to ? ' a ' + to : '') : 'Sin periodo identificado'
}
export function Home({reports, open, refresh, notify}: {
  reports:Report[];open:(ids:string[])=>void;refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void
}) {
  const [pending,setPending] = useState<Pending[]>([])
  const [focus,setFocus] = useState(0)
  const [sheet,setSheet] = useState(0)
  const [marked,setMarked] = useState<string[]>([])
  const [errors,setErrors] = useState<string[]>([])
  const [busy,setBusy] = useState(false)
  const active = pending[focus]
  const preview = active?.draft.sheets[sheet]
  const prepared = useMemo(()=>{
    const items:Report[] = [], problems:string[] = []
    const ids = new Set(reports.map(report=>report.id))
    for (const item of pending) item.sheets.forEach((option,index)=>{
      if (!option.use) return
      try {
        const report = prepareReport(item.draft,index,option.header)
        if (ids.has(report.id)) throw new Error('Esta hoja ya se importó o está repetida en el lote.')
        ids.add(report.id)
        items.push(report)
      } catch (error) { problems.push(item.file.name + ' · ' + item.draft.sheets[index].name + ' — ' + errorMessage(error)) }
    })
    return {items,problems}
  },[pending,reports])
  const collisions = useMemo(()=>{
    if (!prepared.items.length) return 0
    const newIds = new Set(prepared.items.flatMap(report=>report.rows.map(row=>row.id)))
    return conflicts([...reports,...prepared.items].flatMap(report=>report.rows)).filter(([,rows])=>rows.some(row=>newIds.has(row.id))).length
  },[prepared.items,reports])
  async function queue(files:File[]) {
    if (busy) return
    setBusy(true)
    const added:Pending[] = [], failures:string[] = []
    for (const file of files) {
      try {
        const draft = await readFile(file)
        added.push({draft,file,encoding:'auto',sheets:draft.sheets.map((item,index)=>({header:detectHeader(item.rows),use:index === 0}))})
      } catch (error) { failures.push(file.name + ' — ' + errorMessage(error)) }
    }
    setFocus(pending.length && added.length ? pending.length : 0)
    setSheet(0)
    setPending(existing=>[...existing,...added])
    setErrors(failures)
    setBusy(false)
  }
  function updateSheet(part:Partial<Pending['sheets'][number]>) {
    setPending(items=>items.map((item,index)=>index === focus ? {...item,sheets:item.sheets.map((config,i)=>i === sheet ? {...config,...part} : config)} : item))
  }
  async function encoding(value:string) {
    setBusy(true)
    try {
      const draft = await readFile(active.file,value)
      setPending(items=>items.map((item,index)=>index === focus ? {...item,encoding:value,draft,sheets:draft.sheets.map(item=>({use:true,header:detectHeader(item.rows)}))} : item))
    } catch (error) { notify(errorMessage(error),true) }
    finally { setBusy(false) }
  }
  async function commit() {
    setBusy(true)
    try {
      await addReports(prepared.items)
      await refresh()
      setPending([])
      setErrors([])
      notify(prepared.items.length + ' reporte(s) guardado(s).')
    } catch (error) { notify(errorMessage(error),true) }
    finally { setBusy(false) }
  }
  return <div className="stack">
    <section className="drop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void queue(Array.from(event.dataTransfer.files))}}>
      <div className="drop-mark" aria-hidden="true">↑</div>
      <h2>Importar reportes</h2>
      <p>Arrastra archivos aquí o selecciónalos desde tu equipo.</p>
      {!busy && <FileButton accept=".csv,.xlsx" multiple onFiles={files=>void queue(files)}>Seleccionar archivos</FileButton>}
      <small>{busy ? 'Procesando archivos…' : 'CSV y XLSX · Hasta 25 MB por archivo'}</small>
    </section>
    {errors.map(message=><p key={message} className="alert error" role="alert">{message}</p>)}
    {!!pending.length && active && preview && <section className="surface stack">
      <div className="split"><h2>Vista previa de importación</h2><button disabled={busy} onClick={()=>{setPending([]);setErrors([])}}>Cancelar lote</button></div>
      <div className="form-grid">
        <Field label="Archivo"><select disabled={busy} value={focus} onChange={event=>{setFocus(+event.target.value);setSheet(0)}}>
          {pending.map((item,index)=><option key={index} value={index}>{item.file.name} ({item.sheets.filter(sheet=>sheet.use).length})</option>)}
        </select></Field>
        <Field label="Hoja"><select value={sheet} onChange={event=>setSheet(+event.target.value)}>
          {active.draft.sheets.map((item,index)=><option key={index} value={index}>{item.name}{active.sheets[index].use ? ' ✓' : ''}</option>)}
        </select></Field>
        <Field label="Fila de encabezados"><input type="number" min={1} max={preview.rows.length} value={active.sheets[sheet].header + 1} onChange={event=>updateSheet({header:Math.max(0,+event.target.value-1)})}/></Field>
        {/\.csv$/i.test(active.file.name) && <Field label="Codificación"><select disabled={busy} value={active.encoding} onChange={event=>void encoding(event.target.value)}>
          <option value="auto">Automática</option><option value="utf-8">UTF-8</option><option value="windows-1252">Windows-1252</option><option value="utf-16le">UTF-16 LE</option><option value="utf-16be">UTF-16 BE</option>
        </select></Field>}
      </div>
      <label className="check"><input type="checkbox" checked={active.sheets[sheet].use} onChange={event=>updateSheet({use:event.target.checked})}/> Incluir esta hoja</label>
      <div className="table-scroll"><table><tbody>{preview.rows.slice(Math.max(0,active.sheets[sheet].header-3),active.sheets[sheet].header+7).map((row,index)=>{
        const i = Math.max(0,active.sheets[sheet].header-3)+index
        return <tr className={i === active.sheets[sheet].header ? 'preview-header' : ''} key={i}><th scope="row">{i+1}</th>{row.map((cell,col)=><td key={col}>{cell}</td>)}</tr>
      })}</tbody></table></div>
      {prepared.problems.map(message=><p key={message} className="alert error">{message}</p>)}
      {!!collisions && <p className="alert">{collisions} coincidencia(s) de empleado y fecha. Abre los reportes en el editor para revisar qué versiones incluir en la vista.</p>}
      <button className="primary self-start" disabled={!prepared.items.length || busy} onClick={()=>void commit()}>Guardar {prepared.items.length} reporte(s) válido(s)</button>
    </section>}
    <section className="surface stack">
      <div className="split"><div><h2>Reportes locales</h2><p>{reports.length} reportes · {reports.reduce((total,report)=>total+report.rows.length,0).toLocaleString('es-MX')} registros</p></div>
      <button disabled={!marked.some(id=>reports.some(report=>report.id === id))} onClick={()=>open(marked.filter(id=>reports.some(report=>report.id===id)))}>Abrir selección</button></div>
      {!reports.length ? <Empty title="Aún no hay reportes"><p>Importa un archivo para editarlo, analizarlo o exportarlo.</p></Empty> :
        <div className="table-scroll"><table><thead><tr><th>Selección</th><th>Archivo</th><th>Importado</th><th>Periodo</th><th>Registros</th><th>Acciones</th></tr></thead>
          <tbody>{reports.map(report=><tr key={report.id}><td><input type="checkbox" aria-label={'Seleccionar '+report.name+' '+report.sheet} checked={marked.includes(report.id)} onChange={event=>setMarked(event.target.checked ? [...marked,report.id] : marked.filter(id=>id!==report.id))}/></td>
          <td><strong>{report.name}</strong><small>{report.sheet} · {report.hik ? 'Hik-Connect' : 'Tabular'}</small></td>
          <td>{new Date(report.imported).toLocaleDateString('es-MX')}</td><td>{reportRange(report)}</td><td>{report.rows.length}</td>
          <td><div className="actions"><button onClick={()=>open([report.id])}>Abrir</button><button className="danger" onClick={async()=>{
            if (!confirm('¿Eliminar este reporte del almacenamiento local?')) return
            try { await remove('reports',report.id);await refresh();notify('Reporte eliminado.') } catch(error) {notify(errorMessage(error),true)}
          }}>Eliminar</button></div></td></tr>)}</tbody></table></div>}
    </section>
  </div>
}
