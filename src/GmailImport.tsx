import { useEffect, useRef, useState } from 'react'
import { importGmail, type MailResult } from './gmail'
import { errorMessage, Field } from './ui'

type TokenResponse={access_token?:string;error?:string;expires_in?:number}
type GoogleWindow=Window & {google?:{accounts:{oauth2:{initTokenClient:(options:{client_id:string;scope:string;callback:(response:TokenResponse)=>void;error_callback:()=>void})=>{requestAccessToken:()=>void};revoke:(token:string,callback:()=>void)=>void}}}}
function googleLibrary():Promise<void> {
  if((window as GoogleWindow).google?.accounts?.oauth2) return Promise.resolve()
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true
    script.onload=()=>resolve();script.onerror=()=>{script.remove();reject(new Error('No se pudo cargar el acceso de Google. Revisa tu conexión.'))};document.head.append(script)
  })
}
export function GmailImport({refresh,notify}:{refresh:()=>Promise<void>;notify:(message:string,error?:boolean)=>void}) {
  const [client,setClient]=useState('')
  const [sender,setSender]=useState('')
  const [account,setAccount]=useState('')
  const [token,setToken]=useState('')
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState<MailResult>()
  const [checked,setChecked]=useState('')
  const busyRef=useRef(false)
  const alive=useRef(true)
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  async function check(access:string,from:string) {
    if(busyRef.current) return
    busyRef.current=true;setBusy(true)
    try {const output=await importGmail(access,from,account.trim());await refresh();if(alive.current){setResult(output);setChecked(new Date().toLocaleString('es-MX'))}}
    catch(error){if(alive.current){if(errorMessage(error).includes('autorización de Gmail venció') || errorMessage(error).includes('cuenta de recepción')) setToken('');notify(errorMessage(error),true)}await refresh()}
    finally{busyRef.current=false;if(alive.current)setBusy(false)}
  }
  useEffect(()=>{
    if(!token || !sender) return
    const timer=window.setInterval(()=>void check(token,sender),5*60*1000)
    return ()=>window.clearInterval(timer)
  },[token,sender])
  async function connect() {
    if(!client.trim() || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(sender.trim()) || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(account.trim())) {notify('Indica el ID de cliente, la cuenta de recepción y un remitente válidos.',true);return}
    setBusy(true)
    try {await googleLibrary();const google=(window as GoogleWindow).google!;google.accounts.oauth2.initTokenClient({client_id:client.trim(),scope:'https://www.googleapis.com/auth/gmail.readonly',callback:response=>{
      if(!alive.current)return
      setBusy(false)
      if(!response.access_token){notify('No se autorizó el acceso a Gmail.',true);return}
      setToken(response.access_token);void check(response.access_token,sender.trim())
    },error_callback:()=>{if(alive.current){setBusy(false);notify('No se pudo completar el acceso a Google.',true)}}}).requestAccessToken()}
    catch(error){setBusy(false);notify(errorMessage(error),true)}
  }
  function disconnect(){if(token)(window as GoogleWindow).google?.accounts.oauth2.revoke(token,()=>{});setToken('');setResult(undefined);setChecked('')}
  return <details className="surface gmail-import"><summary>Importar desde Gmail</summary><div className="stack gmail-content">
    <p>Recibe CSV de la cuenta de recepción. La revisión se realiza cada 5 minutos mientras esta pantalla permanezca abierta y la autorización siga activa.</p>
    <div className="form-grid"><Field label="Cuenta de recepción"><input type="email" value={account} disabled={!!token || busy} onChange={e=>setAccount(e.target.value)} placeholder="cuenta@gmail.com"/></Field><Field label="ID de cliente de Google"><input value={client} disabled={!!token || busy} onChange={e=>setClient(e.target.value)} placeholder="ID de cliente OAuth" autoComplete="off"/></Field><Field label="Correo del remitente autorizado"><input type="email" value={sender} disabled={!!token || busy} onChange={e=>setSender(e.target.value)} placeholder="remitente@ejemplo.com"/></Field></div>
    <p className="settings-hint">Puedes usar un remitente de prueba hasta conocer el de Hik-Connect. El acceso es de solo lectura; no se borran ni modifican correos. El remitente ayuda a filtrar, pero por sí solo no garantiza la autenticidad del mensaje.</p>
    <div className="actions">{!token?<button disabled={busy} onClick={()=>void connect()}>Conectar Gmail</button>:<><button disabled={busy} onClick={()=>void check(token,sender.trim())}>Revisar ahora</button><button disabled={busy} onClick={disconnect}>Desconectar</button></>}</div>
    <p role="status">{busy?'Revisando…':token?'Conectado durante esta sesión.':'Sin conexión a Gmail.'}{checked && ' Última revisión: '+checked}</p>
    {result && <div className="alert"><p>Importados: {result.imported} · Duplicados: {result.duplicates} · Errores: {result.errors.length}</p>{result.limited && <p>Se alcanzó el límite de 500 mensajes; quedan correos sin revisar.</p>}{result.errors.map((error,index)=><p key={index}>{error}</p>)}</div>}
  </div></details>
}
