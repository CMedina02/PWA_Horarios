import { useMemo, useState, type CSSProperties } from 'react'
import { flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { aggregate, blank, comparable, dataset, display, employee, filterRows, groups, iso, matches, period } from './data'
import { compatible, conflicts } from './importer'
import { aggregates, columnStyle, hik, type Column, type ColumnStyle, type RecordRow, type Report, type View } from './model'
import { alignColumns, missingFields, remap } from './templates'
import { exportReport, type Output } from './exporter'
import { EditorOptions, ExportOptions } from './EditorOptions'
import { ColumnSelect, Empty, errorMessage, Field, Filters, Panel } from './ui'

const matrixLabels:Record<string,string> = {punches:'Entrada y salida',[hik.inTime]:'Entrada',[hik.outTime]:'Salida',
  [hik.worked]:'Horas trabajadas',[hik.original]:'Estado de asistencia',[hik.status]:'Estado de fichaje'}
type Props = {reports:Report[];view:View;update:(view:View)=>void;
  configure:boolean;notify:(message:string,error?:boolean)=>void}
export function Editor({reports,view,update,configure,notify}:Props) {
  const [search,setSearch] = useState('')
  const [tools,setTools] = useState<'columns'|'filters'|'export'|null>(null)
  const [sort,setSort] = useState<SortingState>([])
  const [summaryMetric,setSummaryMetric] = useState('')
  const [summaryOperation,setSummaryOperation] = useState('count')
  const [selected,setSelected] = useState<Record<string,boolean>>({})
  const [exclusions,setExclusions] = useState<Record<string,boolean>>({})
  const [filename,setFilename] = useState('reporte')
  const [exporting,setExporting] = useState(false)
  const set = (part:Partial<View>) => update({...view,...part})
  const data = useMemo(()=>dataset(reports,view.formulas),[reports,view.formulas])
  const styles = useMemo(()=>alignColumns(view,data.columns,data.isHik).map(column=>{
    const sample = data.rows.slice(0,250)
    const longest = sample.reduce((length,row)=>Math.max(length,display(row.values[column.id],column.kind,view).length),column.label.length)
    return {...column,width:Math.max(90,Math.min(300,longest*8+32))}
  }),[view,data])
  const visible = styles.filter(column=>column.visible)
  function updateColumns(columns:ColumnStyle[]) {
    const available = new Set(styles.map(column=>column.id))
    set({columns:[...columns,...view.columns.filter(column=>!available.has(column.id))]})
  }
  function moveColumn(index:number, direction:number) {
    const next = index + direction
    if (!styles[next] || styles[next].pinned !== styles[index].pinned) return
    const columns = [...styles]
    ;[columns[index],columns[next]] = [columns[next],columns[index]]
    updateColumns(columns)
  }
  const missing = missingFields(view,data.columns)
  const dateColumn = data.columns.some(column=>column.id===hik.date) ? hik.date : data.columns.find(column=>column.kind==='date')?.id
  const filtered = useMemo(()=>{
    const term = search.trim().toLocaleLowerCase('es')
    const columns = data.columns.map(column=>view.columns.find(item=>item.id===column.id) ?? column)
    const filters = view.filters.filter(filter=>columns.some(column=>column.id===filter.column))
    return filterRows(data.rows.filter(row=>!exclusions[row.id] && (!term ||
      Object.values(row.values).some(value=>String(value ?? '').toLocaleLowerCase('es').includes(term)))),filters,columns)
  },[data,view.filters,view.columns,search,exclusions])
  const duplicateGroups = useMemo(()=>conflicts(data.rows),[data.rows])
  const firstDate = dateColumn ? data.rows.map(row=>iso(row.values[dateColumn])).filter(Boolean).sort()[0] : ''
  const dates = period(view.period,view.from,view.to,firstDate)
  const summaryColumn = styles.find(column=>column.id===summaryMetric)
  const summaryValue = aggregate(filtered,summaryOperation,summaryColumn)
  const groupBy = view.mode === 'department' ? (row:RecordRow)=>String(row.values[hik.department] ?? 'Sin departamento') : employee
  const text = (row:RecordRow,column:Column) => display(row.values[column.id],column.kind,view)
  const background = (row:RecordRow,column:Column) => view.rules.find(rule=>rule.column===column.id &&
    (rule.op==='empty' || rule.value.trim()) && matches(row.values[column.id],rule,column.kind))?.color
  const cols:ColumnDef<RecordRow>[] = visible.map(column=>({
    id:column.id, header:column.label, accessorFn:row=>comparable(row.values[column.id],column.kind) ?? undefined,
    sortUndefined:'last', sortingFn:(a,b,id)=>{
      const left = a.getValue<string|number>(id), right = b.getValue<string|number>(id)
      return typeof left==='number' && typeof right==='number' ? left-right : String(left).localeCompare(String(right),'es',{numeric:true})
    }, cell:info=>text(info.row.original,column),
  }))
  const table = useReactTable({data:filtered,columns:cols,getRowId:row=>row.id,
    state:{sorting:sort},onSortingChange:setSort,
    getCoreRowModel:getCoreRowModel(),getSortedRowModel:getSortedRowModel(),getPaginationRowModel:getPaginationRowModel(),
    initialState:{pagination:{pageSize:25}},
  })
  const sorted = table.getSortedRowModel().rows.map(row=>row.original)
  const selectedCount = data.rows.filter(row=>selected[row.id]).length
  const toggle = (row:RecordRow,flag:boolean) => setSelected(old=>({...old,[row.id]:flag}))
  function groupName(rows:RecordRow[]) {
    const name=rows[0]?.values[hik.name]
    return !blank(name) ? String(name) : ''
  }
  const offset = (column:ColumnStyle) => 42 + visible.slice(0,visible.indexOf(column)).filter(item=>item.pinned).reduce((total,item)=>total+item.width,0)
  const position = (column:ColumnStyle):CSSProperties => ({width:column.width,minWidth:column.width,maxWidth:column.width,left:column.pinned ? offset(column) : undefined})
  const rowCells = (row:RecordRow)=>visible.map(column=><td key={column.id} style={{...position(column),backgroundColor:background(row,column)}} className={column.pinned?'pinned':''}>{column.id===hik.status && !blank(row.values[column.id]) ? <span className={'status-pill '+({'Completo':'complete','Incompleto':'incomplete','Sin fichaje':'missing'}[String(row.values[column.id])] ?? '')}>{text(row,column)}</span> : text(row,column)}</td>)
  const rowCheckbox=(row:RecordRow)=><input type="checkbox" aria-label={'Seleccionar registro '+row.line+' de '+row.source} checked={!!selected[row.id]} onChange={event=>toggle(row,event.target.checked)}/>
  function matrix(rows:RecordRow[]) {
    const byPerson = groups(rows.filter(row=>dateColumn && dates.includes(iso(row.values[dateColumn]))),employee)
    return [...byPerson].map(([id,items])=>{
      const daily = groups(items,row=>iso(row.values[dateColumn ?? '']))
      return {id,name:groupName(items),cells:dates.map(date=>daily.get(date) ?? [])}
    })
  }
  function matrixValue(items: RecordRow[], formatting = view) {
    if (!items.length) return 'Sin datos'
    if (view.metric==='punches') {
      return items.map(item=>display(item.values[hik.inTime],'time',formatting)+' / '+display(item.values[hik.outTime],'time',formatting)).join(' | ')
    }
    const kind = data.columns.find(column=>column.id===view.metric)?.kind ?? 'text'
    return items.map(item=>display(item.values[view.metric],kind,formatting)).join(' | ')
  }
  function output(exportView:View):Output {
    const rows = exportView.scope === 'all' ? data.rows.filter(row=>!exclusions[row.id]) : exportView.scope === 'selected' ?
      data.rows.filter(row=>selected[row.id] && !exclusions[row.id]) : sorted
    if (view.mode==='matrix') return {
      columns:[columnStyle({id:'person',label:'Empleado',kind:'text'}),...dates.map(date=>columnStyle({id:date,label:display(date,'date',exportView),kind:'text'}))],
      rows:matrix(rows).map(item=>({cells:[[item.id,item.name].filter(Boolean).join(' · '),...item.cells.map(cells=>cells.length > 1 ? 'Conflicto: '+matrixValue(cells,exportView) : matrixValue(cells,exportView))]})),
    }
    const project = (row:RecordRow)=>({cells:visible.map(column=>row.values[column.id] ?? null),colors:visible.map(column=>background(row,column))})
    if (view.mode!=='table') return {
      columns:[columnStyle({id:'group',label:view.mode==='department'?'Grupo de departamento':'Grupo de empleado',kind:'text'}),...visible],
      rows:[...groups(rows,groupBy)].flatMap(([group,items])=>items.map(row=>{const item=project(row);return {cells:[group,...item.cells],colors:[undefined,...item.colors]}})),
    }
    return {columns:visible,rows:rows.map(project)}
  }
  async function exportFile(format:'csv'|'xlsx',exportView:View) {
    setExporting(true)
    try {await exportReport(format,output(exportView),exportView,filename);notify('Exportación preparada.')}
    catch(error){notify(errorMessage(error),true)}
    finally{setExporting(false)}
  }
  if (!reports.length) return <Empty title="Selecciona un reporte"><p>Abre un reporte local desde Inicio o el selector de datos.</p></Empty>
  const tableStyle = {'--table-accent':view.accent,'--cell-align':view.align,fontFamily:view.font,fontSize:view.size} as CSSProperties
  const currentMatrix = view.mode==='matrix' ? matrix(sorted) : []
  const tableClass = 'report-table' + (view.stripes?' striped':'') + (view.borders?' bordered':'')
  const attendance = data.isHik && data.columns.some(column=>column.id===hik.status)
  const statusCounts = ['Completo','Incompleto','Sin fichaje'].map(label=>({label,count:filtered.filter(row=>row.values[hik.status]===label).length}))
  const classifiedCount = statusCounts.reduce((total,item)=>total+item.count,0)
  const employees = new Set(filtered.filter(row=>!blank(row.values[hik.employee]) || !blank(row.values[hik.name])).map(employee)).size
  const dailyCounts = dateColumn ? [...groups(filtered.filter(row=>!!iso(row.values[dateColumn])),row=>iso(row.values[dateColumn]))]
    .sort(([a],[b])=>a.localeCompare(b)).map(([date,rows])=>({
      date, Completo:rows.filter(row=>row.values[hik.status]==='Completo').length,
      Incompleto:rows.filter(row=>row.values[hik.status]==='Incompleto').length,
      'Sin fichaje':rows.filter(row=>row.values[hik.status]==='Sin fichaje').length,
    })) : []
  return <div className={'workspace'+(configure || tools==='columns'?' has-inspector':'')}>
    <section className="stack editor-main">
      {!compatible(reports) && <p className="alert">Los reportes tienen columnas incompatibles. Se muestra la unión de campos y las celdas faltantes quedan vacías.</p>}
      {!!missing.length && <Panel title={'Campos pendientes de correspondencia · '+missing.length} open>
        {missing.map(id=><Field key={id} label={view.columns.find(column=>column.id===id)?.label ?? id}><ColumnSelect columns={data.columns} value="" empty="Elegir columna equivalente" set={value=>value && update(remap(view,id,value))}/></Field>)}
      </Panel>}
      <section className="surface stack editor-heading">
        <div className="report-heading-row">
          <div className="report-title">{view.logo && <img src={view.logo} alt="Logotipo de la empresa"/>}
            <div><h2>{view.title || (reports.length===1?reports[0].name.replace(/\.(xlsx|csv)$/i,''):'Reportes consolidados')}</h2>
              <p>{reports.length===1 ? 'Archivo: '+reports[0].name+' · '+reports[0].sheet : reports.length+' reportes seleccionados'} · {data.rows.length.toLocaleString('es-MX')} registros</p></div>
          </div>
          <div className="editor-toolbar">
            <Field label="Buscar"><input type="search" value={search} placeholder="Buscar en el reporte" onChange={event=>setSearch(event.target.value)}/></Field>
            <div className="actions">
              <button aria-expanded={tools==='filters'} onClick={()=>setTools(tools==='filters'?null:'filters')}>
                Filtrar{view.filters.length ? ' ('+view.filters.length+')' : ''}
              </button>
              <button aria-expanded={tools==='columns'} onClick={()=>setTools(tools==='columns'?null:'columns')}>Columnas ({visible.length}/{styles.length})</button>
              <button className="primary" aria-expanded={tools==='export'} onClick={()=>setTools(tools==='export'?null:'export')}>Exportar reporte</button>
            </div>
          </div>
        </div>
        {tools==='filters' && <div className="control-group"><Filters filters={view.filters} columns={styles} set={filters=>set({filters})}/></div>}
        {tools==='export' && <div className="control-group"><ExportOptions initialView={{...view,title:view.title || (reports.length===1?reports[0].name:'Reportes consolidados'),accent:'#f2f5f8'}} {...{filename,setFilename,exportFile,exporting}}/></div>}
        {selectedCount>0 && <p role="status">{selectedCount} registros seleccionados</p>}
      </section>
      {attendance && <section className="attendance-summary" aria-label="Resumen de fichajes filtrados">
        <div><span>Colaboradores</span><strong>{employees}</strong><small>Con identificador o nombre</small></div>
        {statusCounts.map(item=><div key={item.label}><span>{item.label==='Completo'?'Fichajes completos':item.label==='Incompleto'?'Fichajes incompletos':'Sin fichaje'}</span><strong>{item.count}</strong><small>Registros</small></div>)}
      </section>}
      {attendance && classifiedCount>0 && <section className="attendance-visuals">
        {dailyCounts.length>0 && <div className="surface attendance-chart"><h3>Fichajes por fecha</h3>
          <div className="attendance-chart-body"><ResponsiveContainer width="100%" height="100%"><BarChart data={dailyCounts} margin={{top:8,right:12,left:-12,bottom:0}}>
            <CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="date" tickFormatter={value=>display(value,'date',view)}/><YAxis allowDecimals={false}/><Tooltip/><Legend/>
            <Bar dataKey="Completo" fill="#4c9d80"/><Bar dataKey="Incompleto" fill="#d49b38"/><Bar dataKey="Sin fichaje" fill="#929dab"/>
          </BarChart></ResponsiveContainer></div>
        </div>}
        <div className="surface attendance-distribution"><h3>Distribución de fichajes</h3>
          {statusCounts.map((item,index)=><div className="distribution-row" key={item.label}><span>{item.label}</span><progress max={classifiedCount} value={item.count} className={'progress-'+index}/><strong>{item.count}</strong></div>)}
        </div>
      </section>}
      {configure && <Panel title="Resumen de registros filtrados">
        <div className="form-grid">
          <Field label="Agregación"><select value={summaryOperation} onChange={e=>setSummaryOperation(e.target.value)}>
            {Object.entries(aggregates).map(([id,label])=><option value={id} key={id}>{label}</option>)}
          </select></Field>
          {summaryOperation!=='count' && <Field label="Campo"><ColumnSelect columns={styles.filter(column=>summaryOperation==='unique' || ['number','time','duration'].includes(column.kind))} value={summaryMetric} set={setSummaryMetric} empty="Seleccionar campo"/></Field>}
        </div>
        <p role="status">Resultado · {summaryValue===null ? 'Sin datos' : display(summaryValue,summaryOperation==='count' || summaryOperation==='unique' ? 'text' : summaryColumn?.kind ?? 'number',view)}</p>
      </Panel>}
      {!!duplicateGroups.length && <Panel title={'Coincidencias por empleado y fecha · '+duplicateGroups.length}>
        <p>Marca las versiones que quieres incluir en el editor y sus exportaciones.</p>
        {duplicateGroups.map(([key,rows])=><details key={key} className="group">
          <summary>{employee(rows[0])} · {iso(rows[0].values[hik.date])} · {rows.length} registros</summary>
          <div className="stack group-content">{rows.map(row=><label className="check" key={row.id}>
            <input type="checkbox" checked={!exclusions[row.id]} onChange={event=>setExclusions({...exclusions,[row.id]:!event.target.checked})}/>
            {row.source}, fila {row.line} · {display(row.values[hik.inTime],'time',view)} / {display(row.values[hik.outTime],'time',view)}
          </label>)}</div>
        </details>)}
      </Panel>}
      {view.mode==='matrix' ? <section className="surface stack">
        <div className="form-grid">
          <Field label="Periodo"><select value={view.period} onChange={e=>set({period:e.target.value as View['period']})}>
            <option value="week">Semanal</option><option value="half">Quincenal</option><option value="custom">Personalizado</option></select></Field>
          <Field label={view.period==='custom'?'Desde':'Fecha de referencia'}><input type="date" value={view.from || firstDate || ''} onChange={e=>set({from:e.target.value})}/></Field>
          {view.period==='custom' && <Field label="Hasta"><input type="date" value={view.to} onChange={e=>set({to:e.target.value})}/></Field>}
          <Field label="Contenido"><select value={view.metric} onChange={e=>set({metric:e.target.value})}>{Object.entries(matrixLabels).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></Field>
        </div>
        {!dates.length || !dateColumn || !data.columns.some(column=>[hik.employee,hik.name].includes(column.id)) ?
          <Empty title="No se puede construir el concentrado"><p>Selecciona un periodo válido de hasta 366 días y un reporte con fecha y empleado.</p></Empty> :
          !currentMatrix.length ? <Empty title="Sin registros en el periodo"/> : <div className="table-scroll"><table className={tableClass} style={tableStyle}>
            <thead><tr><th>Empleado</th>{dates.map(date=><th key={date}>{display(date,'date',view)}</th>)}</tr></thead>
            <tbody>{currentMatrix.map(item=><tr key={item.id}><th scope="row">{item.id}<small>{item.name}</small></th>{item.cells.map((cells,index)=><td key={index}>
              {cells.length>1 ? <details><summary className="warning">Revisar {cells.length} registros</summary>{cells.map(row=><div key={row.id}>{rowCheckbox(row)} {row.source} · {row.line} · {matrixValue([row])}</div>)}</details> :
                <>{cells.length===1 && rowCheckbox(cells[0])} {matrixValue(cells)}</>}
            </td>)}</tr>)}</tbody></table></div>}
      </section> : !visible.length ? <Empty title="Selecciona alguna columna para mostrar el reporte"/> :
      !filtered.length ? <Empty title="Sin registros para los filtros actuales"/> :
      view.mode!=='table' ? <div className="stack">{[...groups(sorted,groupBy)].map(([name,rows])=><details className="surface group" key={name}>
        <summary>{name}{view.mode==='employee' && groupName(rows) ? ' · '+groupName(rows) : ''} · {rows.length} registros
          {view.mode==='department' ? ' · '+new Set(rows.map(employee)).size+' empleados' : ''}</summary>
        <div className="table-scroll group-content"><table className={tableClass} style={tableStyle}>
          <thead><tr><th className="select-cell">✓</th>{visible.map(column=><th key={column.id} className={column.pinned?'pinned':''} style={position(column)}>{column.label}</th>)}</tr></thead>
          <tbody>{rows.map(row=><tr key={row.id}><td className="select-cell">{rowCheckbox(row)}</td>{rowCells(row)}</tr>)}</tbody></table></div>
      </details>)}</div> :
      <section className="report-section">
        <h3>Registros de asistencia <span>({filtered.length.toLocaleString('es-MX')} filtrados de {data.rows.length.toLocaleString('es-MX')})</span></h3>
        <div className="surface flush report-table-container">
        <div className="table-scroll" role="region" aria-label="Tabla de registros de asistencia" tabIndex={0}><table className={tableClass} style={tableStyle}>
          <thead>{table.getHeaderGroups().map(group=><tr key={group.id}><th className="select-cell"><input type="checkbox" aria-label="Seleccionar página" checked={table.getRowModel().rows.every(row=>selected[row.id])} onChange={event=>{const checked=event.target.checked;setSelected(old=>({...old,...Object.fromEntries(table.getRowModel().rows.map(row=>[row.id,checked]))}))}}/></th>
            {group.headers.map(header=>{const column=visible.find(item=>item.id===header.id)!;return <th key={header.id} className={column.pinned?'pinned':''} style={position(column)} aria-sort={header.column.getIsSorted()==='asc'?'ascending':header.column.getIsSorted()==='desc'?'descending':'none'}>
              <button className="sort" onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header,header.getContext())}<span className="sort-indicator" aria-hidden="true">{header.column.getIsSorted()==='asc'?'↑':header.column.getIsSorted()==='desc'?'↓':'↕'}</span></button></th>})}</tr>)}</thead>
          <tbody>{table.getRowModel().rows.map(row=><tr key={row.id}><td className="select-cell">{rowCheckbox(row.original)}</td>{rowCells(row.original)}</tr>)}</tbody></table></div>
        <div className="pagination">
          <span className="pagination-count">Mostrando {table.getState().pagination.pageIndex*table.getState().pagination.pageSize+1}–{Math.min((table.getState().pagination.pageIndex+1)*table.getState().pagination.pageSize,filtered.length)} de {filtered.length} registros</span>
          <div className="pagination-controls">
            <button aria-label="Primera página" disabled={!table.getCanPreviousPage()} onClick={()=>table.firstPage()}>«</button>
            <button aria-label="Página anterior" disabled={!table.getCanPreviousPage()} onClick={()=>table.previousPage()}>‹</button>
            <span className="page-current">Página {table.getState().pagination.pageIndex+1} de {table.getPageCount()}</span>
            <button aria-label="Página siguiente" disabled={!table.getCanNextPage()} onClick={()=>table.nextPage()}>›</button>
            <button aria-label="Última página" disabled={!table.getCanNextPage()} onClick={()=>table.lastPage()}>»</button>
            <label>Filas <select value={table.getState().pagination.pageSize} onChange={e=>table.setPageSize(+e.target.value)}>{[10,25,50,100].map(size=><option key={size}>{size}</option>)}</select></label>
          </div>
        </div></div>
      </section>}
    </section>
    {tools==='columns' && <aside className="inspector column-inspector" aria-label="Configurar columnas">
      <div className="split"><h2>Configurar reporte</h2><button className="quiet" aria-label="Cerrar columnas" onClick={()=>setTools(null)}>×</button></div>
      <h3>Columnas del reporte</h3>
      {view.mode==='matrix' && <p>En el concentrado, las columnas representan las fechas del periodo.</p>}
      <div className="column-picker-list">
        {styles.map((column,index)=><div className="column-picker-row" key={column.id}>
          <label className="check"><input type="checkbox" checked={column.visible} onChange={event=>updateColumns(styles.map(item=>item.id===column.id ? {...item,visible:event.target.checked} : item))}/>{column.label}</label>
          <div className="actions">
            <button aria-label={'Mover '+column.label+' hacia arriba'} disabled={!styles[index-1] || styles[index-1].pinned!==column.pinned} onClick={()=>moveColumn(index,-1)}>↑</button>
            <button aria-label={'Mover '+column.label+' hacia abajo'} disabled={!styles[index+1] || styles[index+1].pinned!==column.pinned} onClick={()=>moveColumn(index,1)}>↓</button>
          </div>
        </div>)}
      </div>
    </aside>}
    {configure && tools!=='columns' && <aside className="inspector" aria-label="Personalización del reporte">
      <h2>Personalizar reporte</h2>
      <EditorOptions {...{view,set,columns:styles,available:data.columns,sample:filtered[0]}}/>
    </aside>}
  </div>
}
