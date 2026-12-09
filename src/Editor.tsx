import { useMemo, useState, type CSSProperties } from 'react'
import { flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table'
import { aggregate, blank, comparable, dataset, display, employee, filterRows, groups, iso, matches, period } from './data'
import { compatible, conflicts } from './importer'
import { aggregates, columnStyle, defaultView, hik, type Column, type ColumnStyle, type RecordRow, type Report, type Template, type View } from './model'
import { alignColumns, missingFields, remap } from './templates'
import { exportReport, type Output } from './exporter'
import { EditorOptions } from './EditorOptions'
import { ColumnSelect, Empty, errorMessage, Field, Panel } from './ui'

const matrixLabels:Record<string,string> = {punches:'Entrada y salida',[hik.inTime]:'Entrada',[hik.outTime]:'Salida',
  [hik.worked]:'Horas trabajadas',[hik.original]:'Estado de asistencia',[hik.status]:'Estado de fichaje'}
type Props = {reports:Report[];view:View;update:(view:View)=>void;templates:Template[];apply:(id:string)=>void;
  configure:boolean;notify:(message:string,error?:boolean)=>void;save:()=>void}
export function Editor({reports,view,update,templates,apply,configure,notify,save}:Props) {
  const [search,setSearch] = useState('')
  const [sort,setSort] = useState<SortingState>([])
  const [summaryMetric,setSummaryMetric] = useState('')
  const [summaryOperation,setSummaryOperation] = useState('count')
  const [selected,setSelected] = useState<Record<string,boolean>>({})
  const [exclusions,setExclusions] = useState<Record<string,boolean>>({})
  const [filename,setFilename] = useState('reporte')
  const [exporting,setExporting] = useState(false)
  const [template,setTemplate] = useState('')
  const set = (part:Partial<View>) => update({...view,...part})
  const data = useMemo(()=>dataset(reports,view.formulas),[reports,view.formulas])
  const styles = alignColumns(view,data.columns,data.isHik)
  const visible = styles.filter(column=>column.visible)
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
  const rowCells = (row:RecordRow)=>visible.map(column=><td key={column.id} style={{...position(column),backgroundColor:background(row,column)}} className={column.pinned?'pinned':''}>{text(row,column)}</td>)
  const rowCheckbox=(row:RecordRow)=><input type="checkbox" aria-label={'Seleccionar registro '+row.line+' de '+row.source} checked={!!selected[row.id]} onChange={event=>toggle(row,event.target.checked)}/>
  function matrix(rows:RecordRow[]) {
    const byPerson = groups(rows.filter(row=>dateColumn && dates.includes(iso(row.values[dateColumn]))),employee)
    return [...byPerson].map(([id,items])=>{
      const daily = groups(items,row=>iso(row.values[dateColumn ?? '']))
      return {id,name:groupName(items),cells:dates.map(date=>daily.get(date) ?? [])}
    })
  }
  function matrixValue(items: RecordRow[]) {
    if (!items.length) return 'Sin datos'
    if (view.metric==='punches') {
      return items.map(item=>display(item.values[hik.inTime],'time',view)+' / '+display(item.values[hik.outTime],'time',view)).join(' | ')
    }
    const kind = data.columns.find(column=>column.id===view.metric)?.kind ?? 'text'
    return items.map(item=>display(item.values[view.metric],kind,view)).join(' | ')
  }
  function output():Output {
    const rows = view.scope === 'all' ? data.rows.filter(row=>!exclusions[row.id]) : view.scope === 'selected' ?
      data.rows.filter(row=>selected[row.id] && !exclusions[row.id]) : sorted
    if (view.mode==='matrix') return {
      columns:[columnStyle({id:'person',label:'Empleado',kind:'text'}),...dates.map(date=>columnStyle({id:date,label:display(date,'date',view),kind:'text'}))],
      rows:matrix(rows).map(item=>({cells:[[item.id,item.name].filter(Boolean).join(' · '),...item.cells.map(cells=>cells.length > 1 ? 'Conflicto: '+matrixValue(cells) : matrixValue(cells))]})),
    }
    const project = (row:RecordRow)=>({cells:visible.map(column=>row.values[column.id] ?? null),colors:visible.map(column=>background(row,column))})
    if (view.mode!=='table') return {
      columns:[columnStyle({id:'group',label:view.mode==='department'?'Grupo de departamento':'Grupo de empleado',kind:'text'}),...visible],
      rows:[...groups(rows,groupBy)].flatMap(([group,items])=>items.map(row=>{const item=project(row);return {cells:[group,...item.cells],colors:[undefined,...item.colors]}})),
    }
    return {columns:visible,rows:rows.map(project)}
  }
  async function exportFile(format:'csv'|'xlsx') {
    setExporting(true)
    try {await exportReport(format,output(),view,filename);notify('Exportación preparada.')}
    catch(error){notify(errorMessage(error),true)}
    finally{setExporting(false)}
  }
  if (!reports.length) return <Empty title="Selecciona un reporte"><p>Abre un reporte local desde Inicio o el selector de datos.</p></Empty>
  const tableStyle = {'--table-accent':view.accent,'--cell-align':view.align,fontFamily:view.font,fontSize:view.size} as CSSProperties
  const currentMatrix = view.mode==='matrix' ? matrix(sorted) : []
  const tableClass = 'report-table' + (view.stripes?' striped':'') + (view.borders?' bordered':'')
  return <div className={'workspace'+(configure?' has-inspector':'')}>
    <section className="stack editor-main">
      {!compatible(reports) && <p className="alert">Los reportes tienen columnas incompatibles. Se muestra la unión de campos y las celdas faltantes quedan vacías.</p>}
      {!!missing.length && <Panel title={'Campos pendientes de correspondencia · '+missing.length} open>
        {missing.map(id=><Field key={id} label={view.columns.find(column=>column.id===id)?.label ?? id}><ColumnSelect columns={data.columns} value="" empty="Elegir columna equivalente" set={value=>value && update(remap(view,id,value))}/></Field>)}
      </Panel>}
      <section className="surface stack">
        <div className="split"><div className="report-title">{view.logo && <img src={view.logo} alt="Logotipo de la empresa"/>}<div><h2>{view.title || (reports.length===1?reports[0].name:'Reportes consolidados')}</h2>{view.company && <p>{view.company}</p>}</div></div>
        <button onClick={save}>Guardar como plantilla</button></div>
        <div className="form-grid">
          <Field label="Visualización"><select value={view.mode} onChange={event=>set({mode:event.target.value as View['mode']})}><option value="table">Tabla</option><option value="employee">Por empleado</option><option value="department">Por departamento</option><option value="matrix">Concentrado</option></select></Field>
          <Field label="Buscar"><input type="search" value={search} placeholder="Buscar en el reporte" onChange={event=>setSearch(event.target.value)}/></Field>
          <Field label="Plantilla"><select value={template} onChange={event=>{setTemplate(event.target.value);if(event.target.value) apply(event.target.value)}}>
            <option value="">Seleccionar plantilla</option>{templates.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        </div>
        <div className="split"><p role="status">{filtered.length.toLocaleString('es-MX')} visibles de {data.rows.length.toLocaleString('es-MX')} registros · {selectedCount} seleccionados</p>
        <button className="quiet" onClick={()=>{if(confirm('¿Restablecer la vista actual?')) {update({...defaultView});setSort([]);setTemplate('');setSearch('');setSelected({});setExclusions({})}}}>Restablecer vista</button></div>
      </section>
      <Panel title="Resumen de registros filtrados">
        <div className="form-grid">
          <Field label="Agregación"><select value={summaryOperation} onChange={e=>setSummaryOperation(e.target.value)}>
            {Object.entries(aggregates).map(([id,label])=><option value={id} key={id}>{label}</option>)}
          </select></Field>
          {summaryOperation!=='count' && <Field label="Campo"><ColumnSelect columns={styles.filter(column=>summaryOperation==='unique' || ['number','time','duration'].includes(column.kind))} value={summaryMetric} set={setSummaryMetric} empty="Seleccionar campo"/></Field>}
        </div>
        <p role="status">Resultado · {summaryValue===null ? 'Sin datos' : display(summaryValue,summaryOperation==='count' || summaryOperation==='unique' ? 'text' : summaryColumn?.kind ?? 'number',view)}</p>
      </Panel>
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
      </section> : !visible.length ? <Empty title="Activa alguna columna en el panel de personalización"/> :
      !filtered.length ? <Empty title="Sin registros para los filtros actuales"/> :
      view.mode!=='table' ? <div className="stack">{[...groups(sorted,groupBy)].map(([name,rows])=><details className="surface group" key={name}>
        <summary>{name}{view.mode==='employee' && groupName(rows) ? ' · '+groupName(rows) : ''} · {rows.length} registros
          {view.mode==='department' ? ' · '+new Set(rows.map(employee)).size+' empleados' : ''}</summary>
        <div className="table-scroll group-content"><table className={tableClass} style={tableStyle}>
          <thead><tr><th className="select-cell">✓</th>{visible.map(column=><th key={column.id} className={column.pinned?'pinned':''} style={position(column)}>{column.label}</th>)}</tr></thead>
          <tbody>{rows.map(row=><tr key={row.id}><td className="select-cell">{rowCheckbox(row)}</td>{rowCells(row)}</tr>)}</tbody></table></div>
      </details>)}</div> :
      <section className="surface flush">
        <div className="table-scroll"><table className={tableClass} style={tableStyle}>
          <thead>{table.getHeaderGroups().map(group=><tr key={group.id}><th className="select-cell"><input type="checkbox" aria-label="Seleccionar página" checked={table.getRowModel().rows.every(row=>selected[row.id])} onChange={event=>{const checked=event.target.checked;setSelected(old=>({...old,...Object.fromEntries(table.getRowModel().rows.map(row=>[row.id,checked]))}))}}/></th>
            {group.headers.map(header=>{const column=visible.find(item=>item.id===header.id)!;return <th key={header.id} className={column.pinned?'pinned':''} style={position(column)} aria-sort={header.column.getIsSorted()==='asc'?'ascending':header.column.getIsSorted()==='desc'?'descending':'none'}>
              <button className="sort" onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header,header.getContext())} {header.column.getIsSorted()==='asc'?'↑':header.column.getIsSorted()==='desc'?'↓':''}</button></th>})}</tr>)}</thead>
          <tbody>{table.getRowModel().rows.map(row=><tr key={row.id}><td className="select-cell">{rowCheckbox(row.original)}</td>{rowCells(row.original)}</tr>)}</tbody></table></div>
        <div className="pagination"><button disabled={!table.getCanPreviousPage()} onClick={()=>table.previousPage()}>Anterior</button>
          <span>Página {table.getState().pagination.pageIndex+1} de {table.getPageCount()}</span><button disabled={!table.getCanNextPage()} onClick={()=>table.nextPage()}>Siguiente</button>
          <label>Filas <select value={table.getState().pagination.pageSize} onChange={e=>table.setPageSize(+e.target.value)}>{[10,25,50,100].map(size=><option key={size}>{size}</option>)}</select></label></div>
      </section>}
    </section>
    {configure && <aside className="inspector" aria-label="Personalización del reporte">
      <h2>Personalizar reporte</h2>
      <EditorOptions {...{view,set,columns:styles,available:data.columns,sample:filtered[0],filename,setFilename,exportFile,exporting}}/>
    </aside>}
  </div>
}
