import { useMemo, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell as Slice, LabelList, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { aggregate, blank, dataset, employee, filterRows, formatMinutes, groups, iso, minutes } from './data'
import { chartPng } from './exporter'
import { aggregates, defaultChart, hik, type ChartConfig, type Column, type Filter, type Report, type View } from './model'
import { remove, saveChart } from './storage'
import { ColumnSelect, Empty, errorMessage, Field, Filters, Panel } from './ui'

const chartTypes:Record<string,string> = {bar:'Barras verticales',horizontal:'Barras horizontales',grouped:'Barras agrupadas',line:'Líneas',pie:'Circular',donut:'Dona',number:'Indicador numérico'}
const palette = ['#167c83','#b25e1a','#8251a8','#47773c','#9b3d61','#536b9b','#92721a']
const fmt = new Intl.NumberFormat('es-MX',{maximumFractionDigits:2})
type Props = {reports:Report[];view:View;configs:ChartConfig[];refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void}

export function Charts({reports,view,configs,refresh,notify}:Props) {
  const data=useMemo(()=>dataset(reports,view.formulas),[reports,view.formulas])
  const columns=useMemo(()=>data.columns.map(column=>view.columns.find(item=>item.id===column.id) ?? column),[data,view.columns])
  const initial = {...defaultChart,group:columns.some(column=>column.id===hik.department) ? hik.department : columns[0]?.id ?? ''}
  const choices = [...configs,...view.chartConfigs.filter(chart=>!configs.some(item=>item.id===chart.id))]
  const [config,setConfig] = useState<ChartConfig>(()=>choices[0] ?? initial)
  const [editing,setEditing] = useState(false)
  const [previous,setPrevious] = useState<ChartConfig>()
  const [global,setGlobal] = useState({from:'',to:'',employee:'',department:''})
  const image=useRef<HTMLDivElement>(null)
  const field=(id:string)=>columns.find(column=>column.id===id)
  const metric=field(config.metric)
  const group=field(config.group)
  const series=field(config.series)
  const update=(part:Partial<ChartConfig>)=>setConfig({...config,...part})
  const date=field(hik.date) ?? columns.find(column=>column.kind==='date')
  const options = (id:string)=>[...new Set(data.rows.map(row=>row.values[id]).filter(value=>!blank(value)).map(String))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}))
  const employeeNames = new Map(data.rows.filter(row=>!blank(row.values[hik.name])).map(row=>[employee(row),String(row.values[hik.name])]))
  const people = [...new Set(data.rows.map(employee))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}))
  const departments = options(hik.department)
  const globalFilters:Filter[] = [
    {column:date?.id ?? '',op:'gte',value:global.from},
    {column:date?.id ?? '',op:'lte',value:global.to},
    {column:hik.department,op:'eq',value:global.department},
  ]
  const shared = view.filters.filter(filter=>field(filter.column))
  const base=filterRows(data.rows.filter(row=>!global.employee || employee(row)===global.employee),[...shared,...globalFilters],columns)
  const rows=filterRows(base,config.filters,columns)
  const category = (id:string,value:unknown)=>id===hik.employee ? 'ID '+value : field(id)?.kind==='date' ? iso(String(value ?? '')) || 'Sin dato' : blank(value as string) ? 'Sin dato' : String(value)
  const subdivisions = config.type==='grouped' && series ? [...groups(rows,row=>category(series.id,row.values[series.id])).keys()].sort() : []
  const points=group ? [...groups(rows,row=>group.id===hik.employee ? employee(row) : category(group.id,row.values[group.id]))].map(([name,items])=>{
    const value=aggregate(items,config.aggregate,metric)
    return Object.assign({name,value},Object.fromEntries(subdivisions.map((label,i)=>['series'+i,aggregate(items.filter(row=>category(series!.id,row.values[series!.id])===label),config.aggregate,metric)])))
  }).filter(item=>item.value!==null) : []
  points.sort((a,b)=>config.sort==='category' || config.type==='line' ? a.name.localeCompare(b.name,'es',{numeric:true}) : (config.sort==='asc'?1:-1)*(Number(a.value)-Number(b.value)))
  const overall=aggregate(rows,config.aggregate,metric)
  const numbers = (value:number|null, column?:Column) => value === null ? 'Sin datos' :
    column?.kind==='duration' && !['count','unique'].includes(config.aggregate) ? formatMinutes(value)+' h' : fmt.format(value)
  const eligibleReports=reports.filter(report=>report.hik && [hik.inTime,hik.outTime].every(id=>report.columns.some(column=>column.id===id)))
  const eligibleIds=new Set(eligibleReports.map(report=>report.id))
  const attendanceRows=base.filter(row=>eligibleIds.has(row.id.slice(0,row.id.lastIndexOf('/'))))
  const statuses=groups(attendanceRows.filter(row=>!blank(row.values[hik.status])),row=>String(row.values[hik.status]))
  const defaultMetric=(id:string)=>aggregate(base,'sum',field(id))
  const stats:[string,string][] = [['Registros',fmt.format(base.length)]]
  if(base.some(row=>!blank(row.values[hik.employee]) || !blank(row.values[hik.name]))) stats.unshift(['Empleados',fmt.format(new Set(base.filter(row=>!blank(row.values[hik.employee]) || !blank(row.values[hik.name])).map(employee)).size)])
  if(statuses.size) for(const label of ['Completo','Incompleto','Sin fichaje']) stats.push([label,fmt.format(statuses.get(label)?.length ?? 0)])
  for (const [id,label] of [[hik.worked,'Horas reportadas'],[hik.late,'Retrasos reportados']]) {
    const value=defaultMetric(id)
    if(value!==null) stats.push([label,formatMinutes(value)+' h'])
  }
  const pie=['pie','donut'].includes(config.type)
  let issue=''
  if(!rows.length) issue='Sin registros para los filtros actuales'
  else if(config.type!=='number' && !group) issue='Selecciona un campo de agrupación'
  else if(config.type==='grouped' && (!series || subdivisions.length>12)) issue='Selecciona un campo de serie con hasta 12 categorías'
  else if(config.type==='line' && group && !['date','number','time','duration'].includes(group.kind)) issue='Selecciona un campo cronológico o numérico para ordenar la línea'
  else if(pie && (points.length>12 || points.some(item=>Number(item.value)<0))) issue='La gráfica circular requiere hasta 12 categorías con valores no negativos'
  else if(config.type==='number' ? overall===null : !points.length || pie && !points.some(item=>Number(item.value)>0)) issue='Sin datos suficientes para calcular la gráfica'
  const useFormat = (value:number) => numbers(value,metric)
  const tooltipFormat = (value:unknown) => typeof value === 'number' ? useFormat(value) : 'Sin datos'
  const hasChart = editing || choices.some(item=>item.id===config.id)
  function edit(item:ChartConfig) {setPrevious(config);setConfig(item);setEditing(true)}
  function cancel() {setConfig(previous ?? choices[0] ?? initial);setEditing(false)}
  async function persist(duplicate=false) {
    try {
      const item = {...config,id:duplicate || !configs.some(item=>item.id===config.id) ? crypto.randomUUID() : config.id,
        title:(config.title.trim() || 'Gráfica')+(duplicate?' (copia)':'')}
      await saveChart(item);await refresh();setConfig(item);setEditing(false);notify('Gráfica guardada.')
    } catch(error){notify(errorMessage(error),true)}
  }
  async function png() {
    try {
      const svg=image.current?.querySelector('svg')
      if(!svg) throw new Error('La gráfica todavía no está disponible.')
      await chartPng(svg,config.title);notify('Imagen preparada.')
    } catch(error){notify(errorMessage(error),true)}
  }
  if(!reports.length) return <Empty title="Selecciona un reporte para ver sus estadísticas"/>
  const activeConfig=configs.find(item=>item.id===config.id)
  const dateValues=date ? base.map(row=>iso(row.values[date.id])).filter(Boolean).sort() : []
  const distribution=field(hik.department) ? [...groups(base,row=>blank(row.values[hik.department])?'Sin departamento':String(row.values[hik.department]))].map(([name,items])=>({name,value:items.length})).sort((a,b)=>b.value-a.value) : []
  const attendanceStatus=['Completo','Incompleto','Sin fichaje']
  const attendanceColors=['#43ad7e','#e9a744','#a1acbb']
  const statusData=attendanceStatus.map((name,index)=>({name,value:attendanceRows.filter(row=>row.values[hik.status]===name).length,color:attendanceColors[index]}))
  const dateGroups=date ? groups(attendanceRows.filter(row=>iso(row.values[date.id])),row=>iso(row.values[date.id])) : new Map<string,typeof attendanceRows>()
  const daily=[...dateGroups].sort(([a],[b])=>a.localeCompare(b)).map(([day,items])=>({
    day, ...Object.fromEntries(attendanceStatus.map(status=>[status,items.filter(row=>row.values[hik.status]===status).length])),
  }))
  const delayRows=base.filter(row=>minutes(row.values[hik.late])!==null)
  const delayByDepartment=field(hik.department) && field(hik.late) ?
    [...groups(delayRows,row=>blank(row.values[hik.department])?'Sin departamento':String(row.values[hik.department]))]
      .map(([name,items])=>({name,value:items.filter(row=>(minutes(row.values[hik.late]) ?? 0)>0).length}))
      .sort((a,b)=>b.value-a.value) : []
  const weekdayNames=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
  const weekday=weekdayNames.map((name,index)=>{
    const rows=attendanceRows.filter(row=>date && iso(row.values[date.id]) && (new Date(iso(row.values[date.id])+'T00:00:00Z').getUTCDay()+6)%7===index)
    return {name, Incompleto:rows.filter(row=>row.values[hik.status]==='Incompleto').length,
      'Sin fichaje':rows.filter(row=>row.values[hik.status]==='Sin fichaje').length}
  })
  return <div className={'workspace'+(editing?' has-inspector':'')}>
    <div className="stack editor-main statistics">
      <section className="statistics-heading">
        <div><h2>Gráficas y estadísticas</h2>
          <p>{dateValues.length ? dateValues[0]+' a '+dateValues.at(-1) : 'Sin periodo identificado'} · {reports.length===1 ? reports[0].name : reports.length+' reportes'}</p></div>
        {!editing && <button className="primary" onClick={()=>edit({...initial,title:'Nueva gráfica'})}>Crear gráfica</button>}
      </section>
      <section className="surface statistics-filters" aria-label="Filtros de estadísticas">
          {date && <><Field label="Desde"><input type="date" value={global.from} onChange={e=>setGlobal({...global,from:e.target.value})}/></Field>
            <Field label="Hasta"><input type="date" value={global.to} onChange={e=>setGlobal({...global,to:e.target.value})}/></Field></>}
          {!!people.length && field(hik.employee) && <Field label="Empleado"><select value={global.employee} onChange={e=>setGlobal({...global,employee:e.target.value})}><option value="">Todos</option>{people.map(id=><option key={id} value={id}>{id}{employeeNames.get(id)?' · '+employeeNames.get(id):''}</option>)}</select></Field>}
          {!!departments.length && <Field label="Departamento"><select value={global.department} onChange={e=>setGlobal({...global,department:e.target.value})}><option value="">Todos</option>{departments.map(value=><option key={value}>{value}</option>)}</select></Field>}
      </section>
      <div className="statistics-metrics">{stats.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong><small>{label==='Horas reportadas' || label==='Retrasos reportados' ? 'Duración reportada' : 'Periodo seleccionado'}</small></div>)}</div>
      {eligibleReports.length>0 && eligibleReports.length<reports.length && <p className="alert">Las gráficas de fichajes incluyen los reportes con columnas de entrada y salida.</p>}
      <div className="statistics-grid">
        {daily.length>0 && <section className="surface dashboard-chart"><h3>Fichajes por día</h3><p>Registros según sus fichajes</p>
          <div className="dashboard-plot" role="img" aria-label="Fichajes completos, incompletos y sin fichaje por fecha">
            <ResponsiveContainer width="100%" height="100%"><LineChart data={daily} margin={{top:8,right:14,left:-15,bottom:0}}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="day" tickFormatter={value=>String(value).slice(5)}/><YAxis allowDecimals={false}/><Tooltip/><Legend/>
              {attendanceStatus.map((status,index)=><Line key={status} type="linear" dataKey={status} stroke={attendanceColors[index]} strokeWidth={2} dot={daily.length===1} isAnimationActive={false}/>)}
            </LineChart></ResponsiveContainer>
          </div>
        </section>}
        {attendanceRows.length>0 && <section className="surface dashboard-chart"><h3>Distribución de fichajes</h3><p>{fmt.format(attendanceRows.length)} registros con campos de entrada y salida</p>
          <div className="dashboard-plot" role="img" aria-label="Distribución de fichajes completos, incompletos y sin fichaje">
            <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={statusData} dataKey="value" nameKey="name" innerRadius="48%" outerRadius="70%" isAnimationActive={false}>
              {statusData.map(item=><Slice key={item.name} fill={item.color}/>)}</Pie><Tooltip/><Legend/></PieChart></ResponsiveContainer>
          </div>
        </section>}
        {!!delayByDepartment.length && <section className="surface dashboard-chart"><h3>Retrasos reportados por departamento</h3><p>Registros con duración de retraso mayor a cero</p>
          <div className="dashboard-plot" role="img" aria-label="Cantidad de retrasos reportados por departamento">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={delayByDepartment} layout="vertical" margin={{top:5,right:22,left:10,bottom:5}}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false}/><XAxis type="number" allowDecimals={false}/><YAxis type="category" dataKey="name" width={110}/><Tooltip/><Bar dataKey="value" name="Registros" fill="#ee8a4a" isAnimationActive={false}/>
            </BarChart></ResponsiveContainer>
          </div>
        </section>}
        {!!daily.length && <section className="surface dashboard-chart"><h3>Fichajes por día de la semana</h3><p>Registros incompletos y sin fichaje</p>
          <div className="dashboard-plot" role="img" aria-label="Fichajes incompletos y sin fichaje por día de la semana">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={weekday} margin={{top:8,right:12,left:-15,bottom:0}}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name" tickFormatter={value=>String(value).slice(0,3)}/><YAxis allowDecimals={false}/><Tooltip/><Legend/>
              <Bar dataKey="Incompleto" fill="#e9a744" isAnimationActive={false}/><Bar dataKey="Sin fichaje" fill="#a1acbb" isAnimationActive={false}/>
            </BarChart></ResponsiveContainer>
          </div>
        </section>}
        {!!distribution.length && !delayByDepartment.length && <section className="surface dashboard-chart"><h3>Registros por departamento</h3>
          <div className="distribution">{distribution.map(item=><div key={item.name}><span>{item.name}</span><progress max={base.length} value={item.value}/><strong>{item.value}</strong></div>)}</div>
        </section>}
      </div>
      {!base.length && <Empty title="No hay registros para los filtros seleccionados"/>}
      <section className="surface stack saved-charts">
        <div className="split"><div><h2>Gráficas personalizadas</h2><p>Configuraciones guardadas para tus reportes</p></div></div>
        {!!choices.length && !editing && <Field label="Gráfica"><select value={config.id} onChange={e=>{const chart=choices.find(item=>item.id===e.target.value);if(chart)setConfig(chart)}}>
          {choices.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>}
        {hasChart && <div className="split"><h3>{config.title || 'Gráfica sin título'}</h3><div className="actions">
          {!editing && <button onClick={()=>edit(config)}>Editar gráfica</button>}
          <button disabled={!!issue} onClick={()=>void png()}>Descargar PNG</button>
        </div></div>}
        {!hasChart ? <Empty title="Aún no hay gráficas guardadas"/> : issue ? <Empty title={issue}/> : <div className="chart" ref={image}>
          {config.type==='number' ? <svg viewBox="0 0 600 180" role="img" aria-label={config.title} width="100%" height="100%">
            <text x="300" y="65" textAnchor="middle" fontSize="22" fill="#263957">{config.title}</text>
            <text x="300" y="130" textAnchor="middle" fontWeight="bold" fontSize="48" fill={config.color}>{useFormat(overall!)}</text>
          </svg> : <ResponsiveContainer width="100%" height="100%">
            {pie ? <PieChart><Pie isAnimationActive={false} data={points} dataKey="value" nameKey="name" innerRadius={config.type==='donut'?'42%':0} outerRadius="68%" label={config.labels}>
              {points.map((item,index)=><Slice key={item.name} fill={index===0?config.color:palette[(index-1)%palette.length]}/>)}</Pie><Tooltip formatter={tooltipFormat}/>{config.legend && <Legend/>}</PieChart> :
            config.type==='line' ? <LineChart data={points} margin={{top:24,right:18,left:10,bottom:12}}><CartesianGrid strokeDasharray="4 4"/><XAxis dataKey="name"/><YAxis tickFormatter={useFormat}/><Tooltip formatter={tooltipFormat}/>{config.legend&&<Legend/>}
              <Line isAnimationActive={false} dataKey="value" name={metric?.label ?? 'Registros'} stroke={config.color} strokeWidth={2}>{config.labels&&<LabelList position="top"/>}</Line></LineChart> :
            <BarChart data={points} layout={config.type==='horizontal'?'vertical':'horizontal'} margin={{top:24,right:24,left:12,bottom:12}}>
              <CartesianGrid strokeDasharray="4 4"/>{config.type==='horizontal' ? <><XAxis type="number" tickFormatter={useFormat}/><YAxis type="category" dataKey="name" width={115}/></> : <><XAxis dataKey="name"/><YAxis tickFormatter={useFormat}/></>}
              <Tooltip formatter={tooltipFormat}/>{config.legend&&<Legend/>}
              {(subdivisions.length?subdivisions:[metric?.label ?? 'Registros']).map((label,i)=><Bar key={label} isAnimationActive={false} name={label} dataKey={subdivisions.length?'series'+i:'value'} fill={i===0?config.color:palette[(i-1)%palette.length]}>
                {config.labels&&<LabelList position={config.type==='horizontal'?'right':'top'}/>}
              </Bar>)}</BarChart>}
          </ResponsiveContainer>}
        </div>}
        {hasChart && !issue && config.type!=='number' && <Panel title="Datos de la gráfica"><div className="table-scroll"><table><thead><tr><th>Categoría</th>{(subdivisions.length?subdivisions:['Valor']).map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
          {points.map(point=><tr key={point.name}><th scope="row">{point.name}</th>{(subdivisions.length?subdivisions:['Valor']).map((label,i)=><td key={label}>{numbers((subdivisions.length?(point as Record<string,unknown>)['series'+i]:point.value) as number|null,metric)}</td>)}</tr>)}
        </tbody></table></div></Panel>}
      </section>
    </div>
    {editing && <aside className="inspector" aria-label="Configuración de gráfica"><h2>Configurar gráfica</h2><div className="surface stack">
      <Field label="Título"><input value={config.title} onChange={e=>update({title:e.target.value})}/></Field>
      <Field label="Tipo"><select value={config.type} onChange={e=>update({type:e.target.value})}>{Object.entries(chartTypes).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></Field>
      {config.type!=='number' && <Field label="Agrupar por"><ColumnSelect columns={columns} value={config.group} set={group=>update({group})} empty="Seleccionar campo"/></Field>}
      {config.type==='grouped' && <Field label="Separar series por"><ColumnSelect columns={columns} value={config.series} set={series=>update({series})} empty="Seleccionar campo"/></Field>}
      <Field label="Agregación"><select value={config.aggregate} onChange={e=>update({aggregate:e.target.value})}>{Object.entries(aggregates).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Field>
      {config.aggregate!=='count' && <Field label="Métrica"><ColumnSelect columns={columns.filter(column=>config.aggregate==='unique' || ['number','duration','time'].includes(column.kind))} value={config.metric} set={metric=>update({metric})} empty="Seleccionar campo"/></Field>}
      <Field label="Color principal"><input type="color" value={config.color} onChange={e=>update({color:e.target.value})}/></Field>
      {!['line','number'].includes(config.type) && <Field label="Orden"><select value={config.sort} onChange={e=>update({sort:e.target.value})}><option value="category">Por categoría</option><option value="asc">Valor ascendente</option><option value="desc">Valor descendente</option></select></Field>}
      {config.type!=='number' && <><label className="check"><input type="checkbox" checked={config.legend} onChange={e=>update({legend:e.target.checked})}/> Mostrar leyenda</label>
        <label className="check"><input type="checkbox" checked={config.labels} onChange={e=>update({labels:e.target.checked})}/> Mostrar etiquetas</label></>}
      <Panel title="Filtros de la gráfica"><Filters filters={config.filters} columns={columns} set={filters=>update({filters})}/></Panel>
      <div className="actions"><button className="primary" onClick={()=>void persist()}>Guardar gráfica</button><button onClick={cancel}>Cancelar</button></div>
      {activeConfig && <div className="actions"><button onClick={()=>void persist(true)}>Duplicar</button><button className="danger" onClick={async()=>{
        if(!confirm('¿Eliminar esta configuración de gráfica?')) return
        try {await remove('charts',activeConfig.id);await refresh();setConfig(choices.find(item=>item.id!==activeConfig.id) ?? initial);setEditing(false);notify('Gráfica eliminada.')}catch(error){notify(errorMessage(error),true)}
      }}>Eliminar</button></div>}
    </div></aside>}
  </div>
}
