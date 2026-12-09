import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Home } from './Home'
import { Editor } from './Editor'
import { Charts } from './Charts'
import { SettingsPage, Templates } from './Manage'
import { defaultSettings, defaultView, type View } from './model'
import { loadState, saveTemplate, type State } from './storage'
import { alignColumns, builtinTemplates, privateView } from './templates'
import { dataset } from './data'
import { errorMessage, Empty } from './ui'
import './style.css'

const pages = {home:'Inicio',editor:'Editor de reportes',charts:'Gráficas y estadísticas',templates:'Plantillas',settings:'Configuración'}
type Page=keyof typeof pages
type InstallEvent=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
const navPaths:Record<Page,string> = {
  home:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  editor:'M4 4h16v16H4z M4 9h16 M9 9v11 M14 9v11 M4 15h16',
  charts:'M4 3v17h17 M8 16v-4 M13 16V7 M18 16V4',
  templates:'M5 4h11v13H5z M8 20h12V7 M8 8h5 M8 11h5',
  settings:'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M15 10v4 M10 16v4',
}
function Icon({path}:{path:string}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
}

function App() {
  const [state,setState]=useState<State>({reports:[],templates:[],charts:[],settings:defaultSettings})
  const [loading,setLoading]=useState(true)
  const [problem,setProblem]=useState('')
  const [page,setPage]=useState<Page>('home')
  const [ids,setIds]=useState<string[]>([])
  const [view,setView]=useState<View>(defaultView)
  const [nav,setNav]=useState(()=>window.innerWidth>760)
  const [configure,setConfigure]=useState(()=>window.innerWidth>1050)
  const [notice,setNotice]=useState<{message:string;error:boolean}>()
  const [install,setInstall]=useState<InstallEvent>()
  const [settingsKey,setSettingsKey]=useState(0)
  const [version,setVersion]=useState(0)
  const {offlineReady:[offline],needRefresh:[needRefresh,setNeedRefresh],updateServiceWorker}=useRegisterSW()
  const templates=state.templates
  const reports=useMemo(()=>state.reports.filter(report=>ids.includes(report.id)),[state.reports,ids])
  async function refresh() {setState(await loadState())}
  useEffect(()=>{
    async function initialize() {
      setLoading(true);setProblem('')
      try {
        const stored=await loadState()
        // A persisted marker prevents deleted presets from being recreated.
        if(!localStorage.getItem('report-studio-presets-v1')) {
          if(!stored.templates.length) await Promise.all(builtinTemplates.map(saveTemplate))
          localStorage.setItem('report-studio-presets-v1','1')
        }
        await refresh()
      }catch(error){setProblem(errorMessage(error))}
      finally{setLoading(false)}
    }
    void initialize()
  },[version])
  useEffect(()=>{
    function capture(event:Event){event.preventDefault();setInstall(event as InstallEvent)}
    window.addEventListener('beforeinstallprompt',capture)
    return ()=>window.removeEventListener('beforeinstallprompt',capture)
  },[])
  const notify=(message:string,error=false)=>setNotice({message,error})
  function go(next:Page){setPage(next);if(window.innerWidth<=760)setNav(false);window.scrollTo({top:0})}
  function base():View {const {company,logo,date,time}=state.settings;return {...defaultView,company,logo,date,time}}
  function withTemplate(template:State['templates'][number]):View {
    const saved=structuredClone(template.view)
    return {...saved,company:saved.company || state.settings.company,logo:saved.logo || state.settings.logo}
  }
  function open(next:string[]) {
    setIds(next)
    const template=templates.find(item=>item.id===state.settings.template)
    setView(template?withTemplate(template):base())
    go('editor')
  }
  function apply(id:string) {
    const template=templates.find(item=>item.id===id)
    if(!template) return
    if(!reports.length && state.reports.length) setIds([state.reports[0].id])
    setView(withTemplate(template))
    go('editor')
    notify('Plantilla aplicada.')
  }
  function save() {
    const name=prompt('Nombre de la plantilla')?.trim()
    if(!name) return
    const retain=confirm('¿Guardar los valores concretos de filtros y reglas? Pueden incluir datos personales. Pulsa Cancelar para guardar solo la configuración.')
    void (async()=>{
      try {
        const {columns,isHik}=dataset(reports,view.formulas)
        const config={...view,columns:alignColumns(view,columns,isHik),chartConfigs:state.charts}
        await saveTemplate({id:crypto.randomUUID(),name,view:retain?config:privateView(config)})
        await refresh();notify('Plantilla guardada.')
      }catch(error){notify(errorMessage(error),true)}
    })()
  }
  function reset(){setIds([]);setView({...defaultView});setSettingsKey(key=>key+1)}
  const controls=page==='editor'||page==='charts'
  return <div className={'app'+(nav?' nav-open':'')}>
    <a className="skip" href="#main">Saltar al contenido</a>
    <nav className="sidebar" aria-label="Navegación principal">
      <div className="brand"><img src="/icons/studio.svg" alt="" width="36" height="36"/><div><strong>Report Studio</strong><small>Reportes locales</small></div></div>
      <div className="nav-items">{(Object.keys(pages) as Page[]).map(item=><button key={item} aria-current={page===item?'page':undefined} onClick={()=>go(item)}>
        <Icon path={navPaths[item]}/><span>{pages[item]}</span></button>)}</div>
      <div className="sidebar-foot"><span aria-hidden="true"></span> Almacenamiento local</div>
    </nav>
    {nav && <button className="nav-scrim" aria-label="Cerrar menú" onClick={()=>setNav(false)}/>}
    <div className="shell">
      <header className="topbar"><div className="topbar-left">
        <button className="icon-button" aria-label={nav?'Contraer menú':'Expandir menú'} aria-expanded={nav} onClick={()=>setNav(!nav)}><Icon path="M4 6h16 M4 12h16 M4 18h16"/></button>
        <h1>{pages[page]}</h1>
      </div>{controls && <button aria-expanded={configure} onClick={()=>setConfigure(!configure)}>{configure?'Ocultar panel':'Configurar'}</button>}</header>
      <main id="main" tabIndex={-1}>
        {needRefresh && <div className="alert split"><span>Hay una actualización disponible. Guarda los cambios de la vista antes de actualizar.</span><div className="actions"><button onClick={()=>void updateServiceWorker(true)}>Actualizar</button><button onClick={()=>setNeedRefresh(false)}>Más tarde</button></div></div>}
        {notice && <div className={'alert split'+(notice.error?' error':' success')} role={notice.error?'alert':'status'}><span>{notice.message}</span><button className="quiet" aria-label="Cerrar aviso" onClick={()=>setNotice(undefined)}>×</button></div>}
        {loading ? <p role="status">Cargando almacenamiento local…</p> : problem ? <Empty title={problem}><button onClick={()=>setVersion(value=>value+1)}>Reintentar</button></Empty> : <>
        {controls && <details className="data-picker surface"><summary>{reports.length ? (reports.length===1 ? reports[0].name : reports.length+' reportes seleccionados') : 'Seleccionar reportes locales'}</summary>
          <div className="data-options">{state.reports.length ? state.reports.map(report=><label className="check" key={report.id}><input type="checkbox" checked={ids.includes(report.id)} onChange={e=>{
            const next=e.target.checked?[...ids,report.id]:ids.filter(id=>id!==report.id)
            setIds(next)
            if(!ids.length && next.length) {
              const template=templates.find(item=>item.id===state.settings.template)
              setView(template?withTemplate(template):base())
            }
          }}/>{report.name} · {report.sheet}</label>) : <button onClick={()=>go('home')}>Ir a importar</button>}</div></details>}
        {page==='home' && <Home {...{reports:state.reports,open,refresh,notify}}/>}
        {page==='editor' && <Editor {...{reports,view,update:setView,templates,apply,configure,notify,save}}/>}
        {page==='charts' && <Charts {...{reports,view,configs:state.charts,configure,refresh,notify}}/>}
        {page==='templates' && <Templates {...{state,templates,view,apply,refresh,notify}}/>}
        {page==='settings' && <SettingsPage key={settingsKey} {...{state,templates,refresh,notify,reset,offline:offline || !!navigator.serviceWorker?.controller}}
          install={install?()=>{void install.prompt().then(()=>install.userChoice).then(()=>setInstall(undefined)).catch(error=>notify(errorMessage(error),true))}:undefined}/>}
        </>}
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)
