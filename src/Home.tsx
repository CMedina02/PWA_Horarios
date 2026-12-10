import { useMemo, useState } from 'react'
import { blank, iso, key, numeric } from './data'
import { addReports, remove } from './storage'
import { conflicts, detectHeader, isHik, prepareReport, readFile, type Draft } from './importer'
import { hik, type Report, type Template } from './model'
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
export function Home({reports, templates, open, refresh, notify}: {
  reports:Report[];templates:Template[];open:(ids:string[],templateId?:string)=>void;refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void
}) {
  const [pending,setPending] = useState<Pending[]>([])
  const [focus,setFocus] = useState(0)
  const [sheet,setSheet] = useState(0)
  const [marked,setMarked] = useState<string[]>([])
  const [errors,setErrors] = useState<string[]>([])
  const [busy,setBusy] = useState(false)
  const [options,setOptions] = useState(false)
  const [quickReport,setQuickReport] = useState('')
  const attendanceReports = reports.filter(report=>report.hik)
  const shortcuts = ['daily','weekly'].flatMap(id=>templates.filter(template=>template.id===id))
  const quickId = attendanceReports.some(report=>report.id===quickReport) ? quickReport : attendanceReports[0]?.id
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
  const headerIndex = active?.sheets[sheet]?.header ?? 0
  const headings = preview?.rows[headerIndex]?.filter(value=>!blank(value)) ?? []
  const nextRecord = preview?.rows.slice(headerIndex+1).find(row=>row.some(value=>!blank(value)))
  const recognizable = isHik(headings) || (headings.length>=2 &&
    headings.every(value=>typeof value==='string' && !!key(value) && numeric(value)===null && !iso(value)) &&
    new Set(headings.map(value=>key(String(value)))).size===headings.length &&
    nextRecord?.length===preview?.rows[headerIndex]?.length)
  const abbreviated = pending.length===1 && active?.sheets.length===1 && prepared.items.length===1 &&
    recognizable && !prepared.problems.length && !errors.length
  const showOptions = options || !abbreviated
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
    if(!pending.length) setOptions(false)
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
      setOptions(false)
      notify(prepared.items.length===1 ? 'Reporte importado.' : prepared.items.length+' reportes importados.')
      if(abbreviated) open([prepared.items[0].id])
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
      <div className="split"><div><h2>Revisar importación</h2>{abbreviated && <p>{active.file.name} · {prepared.items[0].rows.length} registros</p>}</div>
        <div className="actions">
          {abbreviated && <button aria-expanded={showOptions} onClick={()=>setOptions(!options)}>{options?'Ocultar opciones':'Cambiar opciones'}</button>}
          <button className="quiet" disabled={busy} onClick={()=>{setPending([]);setErrors([]);setOptions(false)}}>Cancelar</button>
        </div>
      </div>
      {showOptions && <div className="form-grid">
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
      </div>}
      {showOptions && <label className="check"><input type="checkbox" checked={active.sheets[sheet].use} onChange={event=>updateSheet({use:event.target.checked})}/> Incluir esta hoja</label>}
      <div className="table-scroll"><table><tbody>{preview.rows.slice(showOptions ? Math.max(0,active.sheets[sheet].header-3) : active.sheets[sheet].header,active.sheets[sheet].header+(showOptions ? 7 : 4)).map((row,index)=>{
        const i = (showOptions ? Math.max(0,active.sheets[sheet].header-3) : active.sheets[sheet].header)+index
        return <tr className={i === active.sheets[sheet].header ? 'preview-header' : ''} key={i}><th scope="row">{i+1}</th>{row.map((cell,col)=>i===active.sheets[sheet].header?<th key={col} scope="col">{cell}</th>:<td key={col}>{cell}</td>)}</tr>
      })}</tbody></table></div>
      {prepared.problems.map(message=><p key={message} className="alert error">{message}</p>)}
      {!!collisions && <p className="alert">{collisions} coincidencia(s) de empleado y fecha. Abre los reportes en el editor para revisar qué versiones incluir en la vista.</p>}
      <button className="primary self-start" disabled={!prepared.items.length || busy} onClick={()=>void commit()}>{prepared.items.length===1 ? 'Importar' : 'Importar '+prepared.items.length+' reportes válidos'}</button>
    </section>}
    {quickId && !!shortcuts.length && !pending.length && <section className="surface stack">
      <h2>Abrir con una plantilla</h2>
      <div className="quick-start">
        {attendanceReports.length>1 && <Field label="Reporte de asistencia"><select value={quickId} onChange={event=>setQuickReport(event.target.value)}>
          {attendanceReports.map(report=><option key={report.id} value={report.id}>{report.name} · {report.sheet}</option>)}
        </select></Field>}
        <div className="actions">{shortcuts.map(template=><button key={template.id} onClick={()=>open([quickId],template.id)}>{template.name}</button>)}</div>
      </div>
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
