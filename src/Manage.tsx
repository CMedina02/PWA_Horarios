import { useState } from 'react'
import { download } from './exporter'
import type { Settings, Template, View } from './model'
import { makeBackup, readBackup, remove, replaceState, saveSettings, saveTemplate, type State } from './storage'
import { privateView } from './templates'
import { makeTemplate, validateTemplate } from './validation'
import { errorMessage, Field, FileButton, readLogo } from './ui'

type Actions={refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void}
export function Templates({state,templates,view,apply,refresh,notify}:Actions & {
  state:State;templates:Template[];view:View;apply:(id:string)=>void;
}) {
  const [name,setName]=useState('')
  const [retain,setRetain]=useState(false)
  async function run(action:()=>Promise<unknown>,message:string) {
    try {await action();await refresh();notify(message)}catch(error){notify(errorMessage(error),true)}
  }
  function create() {
    if (!name.trim() || retain && !confirm('Los filtros y reglas pueden incluir datos personales. ¿Guardar los valores concretos?')) return
    void run(()=>saveTemplate({id:crypto.randomUUID(),name:name.trim(),view:retain ? view : privateView(view)}),'Plantilla guardada.')
    setName('')
  }
  return <div className="stack">
    <section className="surface stack"><h2>Nueva plantilla a partir del editor</h2>
      <div className="form-grid"><Field label="Nombre"><input value={name} onChange={e=>setName(e.target.value)} placeholder="Nombre de la plantilla"/></Field></div>
      <label className="check"><input type="checkbox" checked={retain} onChange={e=>setRetain(e.target.checked)}/> Incluir valores concretos de filtros y reglas</label>
      <div className="actions"><button className="primary" disabled={!name.trim()} onClick={create}>Guardar plantilla</button>
        <FileButton accept=".json" onFiles={([file])=>void run(async()=>{
          if(file.size>8*1024*1024) throw new Error('La plantilla supera el límite de 8 MB.')
          const item=validateTemplate(JSON.parse(await file.text()))
          await saveTemplate({...item,id:crypto.randomUUID()})
        },'Plantilla importada.')}>Importar JSON</FileButton></div>
    </section>
    <section className="surface stack"><h2>Biblioteca de plantillas</h2><div className="template-list">
      {templates.map(item=><article className="template-row" key={item.id}><div><h3>{item.name}</h3><small>{state.settings.template===item.id?'Plantilla predeterminada':
        ({table:'Tabla',employee:'Por empleado',department:'Por departamento',matrix:'Concentrado'})[item.view.mode]}</small></div>
        <div className="actions">
          <button onClick={()=>apply(item.id)}>Aplicar</button>
          <button onClick={()=>{const next=prompt('Nombre de la plantilla',item.name)?.trim();if(next) void run(()=>saveTemplate({...item,name:next}),'Plantilla renombrada.')}}>Renombrar</button>
          <button onClick={()=>{if(confirm('¿Reemplazar la configuración de esta plantilla por la vista actual?')) {
            if(retain && !confirm('¿Incluir los valores concretos de filtros y reglas?')) return
            void run(()=>saveTemplate({...item,view:retain?view:privateView(view)}),'Plantilla actualizada.')
          }}}>Actualizar con la vista</button>
          <button onClick={()=>void run(()=>saveTemplate({...item,id:crypto.randomUUID(),name:item.name+' (copia)'}),'Plantilla duplicada.')}>Duplicar</button>
          <button onClick={()=>{
            const hasValues=item.view.filters.some(filter=>filter.value) || item.view.rules.some(rule=>rule.value) || item.view.chartConfigs.some(chart=>chart.filters.some(filter=>filter.value))
            if(hasValues && !confirm('La plantilla puede contener datos personales en filtros o reglas. ¿Exportar con esos valores?')) return
            download(JSON.stringify(makeTemplate(item),null,2),item.name+'.json','application/json')
          }}>Exportar JSON</button>
          <button onClick={()=>void run(()=>saveSettings({...state.settings,template:state.settings.template===item.id?'':item.id}),'Preferencia guardada.')}>
            {state.settings.template===item.id?'Quitar preferencia':'Predeterminada'}</button>
          <button className="danger" onClick={()=>{if(confirm('¿Eliminar esta plantilla local?')) void run(async()=>{
            if(state.settings.template===item.id) await saveSettings({...state.settings,template:''})
            await remove('templates',item.id)
          },'Plantilla eliminada.')}}>Eliminar</button>
        </div></article>)}
    </div>{!templates.length && <p>No hay plantillas guardadas.</p>}</section>
  </div>
}
export function SettingsPage({state,templates,refresh,notify,install,offline,reset}:Actions & {
  state:State;templates:Template[];install?:()=>void;offline:boolean;reset:()=>void;
}) {
  const [prefs,setPrefs]=useState<Settings>(state.settings)
  const [usage,setUsage]=useState('')
  const [busy,setBusy]=useState(false)
  async function run(action:()=>Promise<unknown>,message:string,after?:()=>void) {
    setBusy(true)
    try {await action();await refresh();after?.();notify(message)}catch(error){notify(errorMessage(error),true)}
    finally{setBusy(false)}
  }
  return <div className="stack settings">
    <section className="surface stack"><h2>Preferencias de reportes</h2>
      <Field label="Empresa"><input value={prefs.company} onChange={e=>setPrefs({...prefs,company:e.target.value})}/></Field>
      <div className="actions">{prefs.logo && <img className="logo-preview" src={prefs.logo} alt="Logotipo predeterminado"/>}
        <FileButton accept="image/png,image/jpeg" onFiles={async([file])=>{try{setPrefs({...prefs,logo:await readLogo(file)})}catch(error){notify(errorMessage(error),true)}}}>Cargar logotipo</FileButton>
        {prefs.logo && <button onClick={()=>setPrefs({...prefs,logo:''})}>Quitar</button>}</div>
      <div className="form-grid"><Field label="Fecha"><select value={prefs.date} onChange={e=>setPrefs({...prefs,date:e.target.value})}><option value="dmy">DD/MM/AAAA</option><option value="iso">AAAA-MM-DD</option></select></Field>
        <Field label="Hora"><select value={prefs.time} onChange={e=>setPrefs({...prefs,time:e.target.value})}><option value="24">24 horas</option><option value="12">12 horas</option></select></Field>
        <Field label="Plantilla predeterminada"><select value={prefs.template} onChange={e=>setPrefs({...prefs,template:e.target.value})}><option value="">Vista inicial</option>{templates.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></Field></div>
      <button className="primary self-start" disabled={busy} onClick={()=>void run(()=>saveSettings(prefs),'Preferencias guardadas.')}>Guardar preferencias</button>
    </section>
    <section className="surface stack"><h2>Almacenamiento local</h2>
      <p>Borrar los datos del navegador puede eliminar los reportes. Guarda un respaldo y conserva los CSV y XLSX originales en una ubicación autorizada.</p>
      <div className="actions">
        {navigator.storage?.estimate && <button onClick={async()=>{try{const {usage,quota}=await navigator.storage.estimate();setUsage(usage===undefined?'Estimación no disponible.':(usage/1048576).toFixed(2)+' MB utilizados'+(quota?' de '+(quota/1048576).toFixed(0)+' MB disponibles':''))}catch(error){notify(errorMessage(error),true)}}}>Consultar espacio</button>}
        {navigator.storage?.persist && <button onClick={async()=>{try{notify(await navigator.storage.persist()?'Almacenamiento persistente concedido.':'El navegador no concedió almacenamiento persistente.')}catch(error){notify(errorMessage(error),true)}}}>Solicitar persistencia</button>}
      </div>{usage&&<p role="status">{usage}</p>}
      <div className="actions">
        <button disabled={busy} onClick={()=>download(JSON.stringify(makeBackup(state)),'report-studio.backup.json','application/json')}>Exportar respaldo</button>
        {!busy && <FileButton accept=".json" onFiles={async([file])=>{
          try {const backup=await readBackup(file);if(confirm('Respaldo válido con '+backup.reports.length+' reportes. ¿Reemplazar todos los datos locales?'))
            await run(()=>replaceState(backup),'Respaldo restaurado.',()=>{setPrefs(backup.settings);reset()})
          }catch(error){notify(errorMessage(error),true)}
        }}>Restaurar respaldo</FileButton>}
        <button disabled={busy} className="danger" onClick={()=>{if(confirm('¿Eliminar todos los reportes, plantillas, gráficas y preferencias locales?')) void run(()=>replaceState(),'Datos locales eliminados.',reset)}}>Limpiar datos locales</button>
      </div>
    </section>
    <section className="surface stack"><h2>Instalación de Estroktor Studio</h2>
      <p>Abre la versión de producción por HTTPS o localhost. Usa el menú de Chrome o Edge para instalar la aplicación.</p>
      <p>{offline?'Los recursos de la aplicación ya están disponibles sin conexión.':'El navegador preparará los recursos sin conexión tras la primera carga de producción.'}</p>
      {install && <button className="primary self-start" onClick={install}>Instalar Estroktor Studio</button>}
    </section>
  </div>
}
