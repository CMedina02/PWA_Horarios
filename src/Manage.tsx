import { useState } from 'react'
import { download } from './exporter'
import type { Settings } from './model'
import { makeBackup, readBackup, replaceState, saveSettings, type State } from './storage'
import { errorMessage, Field, FileButton, readLogo } from './ui'

type Actions={refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void}
export function SettingsPage({state,refresh,notify,install,offline,reset}:Actions & {
  state:State;install?:()=>void;offline:boolean;reset:()=>void;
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
      </div>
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
