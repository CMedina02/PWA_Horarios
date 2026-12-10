import { useEffect, useState } from 'react'
import { download } from './exporter'
import type { Settings } from './model'
import { makeBackup, readBackup, replaceState, saveSettings, type State } from './storage'
import { errorMessage, Field, FileButton, readLogo } from './ui'

type Actions={refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void}
function bytes(value:number) {return value < 1048576 ? (value/1024).toFixed(1)+' KB' : (value/1048576).toFixed(1)+' MB'}
export function SettingsPage({state,refresh,notify,install,offline,reset,updateAvailable,applyUpdate}:Actions & {
  state:State;install?:()=>void;offline:boolean;reset:()=>void;updateAvailable:boolean;applyUpdate:()=>void;
}) {
  const [prefs,setPrefs]=useState<Settings>(state.settings)
  const [usage,setUsage]=useState<number>()
  const [online,setOnline]=useState(navigator.onLine)
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true
    if(navigator.storage?.estimate) void navigator.storage.estimate().then(result=>{if(active)setUsage(result.usage)}).catch(()=>{})
    const update=()=>setOnline(navigator.onLine)
    window.addEventListener('online',update);window.addEventListener('offline',update)
    return ()=>{active=false;window.removeEventListener('online',update);window.removeEventListener('offline',update)}
  },[state.reports.length])
  async function run(action:()=>Promise<unknown>,message:string,after?:()=>void) {
    setBusy(true)
    try {await action();await refresh();after?.();notify(message)}catch(error){notify(errorMessage(error),true)}
    finally{setBusy(false)}
  }
  return <div className="settings-page">
    <div className="settings-heading"><span>ESTROKTOR STUDIO</span><h2>Configuración</h2><p>Personaliza tus exportaciones y administra los datos guardados en este dispositivo.</p></div>
    <div className="settings-grid">
      <section className="surface settings-card"><div className="settings-card-heading"><span className="settings-icon" aria-hidden="true">✦</span><div><h3>Datos para exportar</h3><p>Se agregan por defecto a tus reportes exportados.</p></div></div>
        <Field label="Nombre de la empresa"><input placeholder="Nombre de la empresa" value={prefs.company} onChange={e=>setPrefs({...prefs,company:e.target.value})}/></Field>
        <div><strong className="settings-label">Logotipo</strong><p className="settings-hint">PNG o JPG. Puedes cambiarlo al exportar.</p>
          <div className="actions settings-logo">{prefs.logo && <img className="logo-preview" src={prefs.logo} alt="Logotipo predeterminado"/>}
            <FileButton accept="image/png,image/jpeg" onFiles={async([file])=>{try{const logo=await readLogo(file);setPrefs(current=>({...current,logo}))}catch(error){notify(errorMessage(error),true)}}}>{prefs.logo?'Cambiar logotipo':'Cargar logotipo'}</FileButton>
            {prefs.logo && <button onClick={()=>setPrefs({...prefs,logo:''})}>Quitar</button>}</div>
        </div>
        <button className="primary self-start" disabled={busy} onClick={()=>void run(()=>saveSettings(prefs),'Preferencias guardadas.')}>Guardar cambios</button>
      </section>
      <section className="surface settings-card"><div className="settings-card-heading"><span className="settings-icon" aria-hidden="true">▤</span><div><h3>Almacenamiento local</h3><p>Administra tus reportes y crea una copia de seguridad.</p></div></div>
        <div className="settings-stats"><div><span>Reportes guardados</span><strong>{state.reports.length}</strong></div><div><span>Espacio utilizado</span><strong>{usage===undefined?'No disponible':bytes(usage)}</strong></div></div>
        <p className="settings-hint">Los datos se guardan en este navegador. Conserva un respaldo y los archivos originales.</p>
        <div className="actions"><button disabled={busy} onClick={()=>download(JSON.stringify(makeBackup(state)),'estroktor-studio.backup.json','application/json')}>Descargar respaldo</button>
          {!busy && <FileButton accept=".json" onFiles={async([file])=>{try {const backup=await readBackup(file);if(confirm('Respaldo válido con '+backup.reports.length+' reportes. ¿Reemplazar todos los datos locales?')) await run(()=>replaceState(backup),'Respaldo restaurado.',()=>{setPrefs(backup.settings);reset()})}catch(error){notify(errorMessage(error),true)}}}>Restaurar respaldo</FileButton>}</div>
        <details className="settings-danger"><summary>Eliminar datos locales</summary><p>Se eliminarán los reportes, gráficas y preferencias de este navegador.</p><button disabled={busy} className="danger" onClick={()=>{if(confirm('¿Eliminar todos los reportes, plantillas, gráficas y preferencias locales?')) void run(()=>replaceState(),'Datos locales eliminados.',reset)}}>Eliminar datos</button></details>
      </section>
      <section className="surface settings-card"><div className="settings-card-heading"><span className="settings-icon" aria-hidden="true">⇩</span><div><h3>Aplicación</h3><p>Instalación, conexión y actualizaciones.</p></div></div>
        <div className="settings-status"><div><span>Versión</span><strong>{import.meta.env.VITE_APP_VERSION}</strong></div><div><span>Conexión</span><strong>{online?'En línea':'Sin conexión'}</strong></div><div><span>Actualizaciones</span><strong>{updateAvailable?'Actualización disponible':'Sin actualización detectada'}</strong></div></div>
        <p className="settings-hint">{offline?'La aplicación está preparada para utilizarse sin conexión.':'La aplicación prepara sus recursos sin conexión después de instalarse o cargarse en producción.'}</p>
        <div className="actions">{install && <button className="primary" onClick={install}>Instalar aplicación</button>}{updateAvailable && <button className="primary" onClick={applyUpdate}>Actualizar aplicación</button>}</div>
        {!install && <p className="settings-hint">Para instalarla, usa la opción de instalación del navegador cuando esté disponible.</p>}
        {updateAvailable && <p className="settings-hint">Guarda los cambios de la vista antes de actualizar; la aplicación se volverá a cargar.</p>}
      </section>
      <section className="surface settings-card"><div className="settings-card-heading"><span className="settings-icon" aria-hidden="true">?</span><div><h3>Ayuda rápida</h3><p>Respuestas para las tareas más frecuentes.</p></div></div>
        <div className="settings-help"><details><summary>¿Cómo importo un archivo?</summary><p>En Importar Excel / CSV, selecciona uno o varios archivos, revisa sus hojas y confirma la importación.</p></details>
          <details><summary>¿Cómo creo una columna?</summary><p>En el editor abre Personalizar reporte, selecciona Crear columna y elige la operación y las columnas de origen.</p></details>
          <details><summary>¿Cómo exporto un reporte?</summary><p>En el editor selecciona Exportar, revisa las opciones y elige el formato que necesitas.</p></details>
          <details><summary>¿Dónde se guardan mis datos?</summary><p>En el almacenamiento local de este navegador. Descargar respaldos ayuda a recuperarlos en otro dispositivo o si se borran los datos.</p></details></div>
      </section>
    </div>
  </div>
}

