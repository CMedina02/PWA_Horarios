import { useState } from 'react'
import { iso } from './data'
import { remove } from './storage'
import { hik, type Report } from './model'
import { Empty, errorMessage } from './ui'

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

export function Home({reports, open, refresh, notify, importFiles}: {
  reports:Report[];open:(ids:string[])=>void;refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void;importFiles:()=>void
}) {
  const [marked,setMarked] = useState<string[]>([])
  return <div className="stack">
    <section className="surface stack">
      <div className="split"><div><h2>Reportes locales</h2><p>{reports.length} reportes · {reports.reduce((total,report)=>total+report.rows.length,0).toLocaleString('es-MX')} registros</p></div>
      <button disabled={!marked.some(id=>reports.some(report=>report.id === id))} onClick={()=>open(marked.filter(id=>reports.some(report=>report.id===id)))}>Abrir selección</button></div>
      {!reports.length ? <Empty title="Aún no hay reportes"><p>Importa un archivo para editarlo, analizarlo o exportarlo.</p><button className="primary" onClick={importFiles}>Importar archivos</button></Empty> :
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
