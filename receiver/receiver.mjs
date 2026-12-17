import { createServer } from 'node:http'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { readFile, writeFile, mkdir, rename, unlink, appendFile, readdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'

const directory=join(process.env.LOCALAPPDATA ?? '', 'EstroktorStudio', 'receiver')
const queue=join(directory,'queue')
const configPath=join(directory,'config.protected')
const statePath=join(directory,'state.json')
const gmail='https://gmail.googleapis.com/gmail/v1/users/me'
const origins=new Set(['http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:4173','http://localhost:4173'])
const port=38761
const maxSize=25*1024*1024
const email=/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
if(process.platform!=='win32' || !process.env.LOCALAPPDATA) throw new Error('Este servicio requiere Windows y un perfil de usuario local.')
await mkdir(queue,{recursive:true})

// DPAPI vincula las credenciales al usuario de Windows actual; no se imprimen ni se guardan en texto plano.
function protect(data, decrypt=false) {
  const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($s); $r=[Security.Cryptography.ProtectedData]::"+(decrypt?'Unprotect':'Protect')+"($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))"
  return new Promise((ok,fail)=>{
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','pipe']})
    let output='';child.stdout.setEncoding('utf8');child.stdout.on('data',value=>output+=value)
    child.on('error',fail);child.on('close',code=>code===0?ok(Buffer.from(output,'base64')):fail(new Error('No se pudieron proteger o recuperar las credenciales del usuario de Windows.')))
    child.stdin.end(Buffer.from(data).toString('base64'))
  })
}
async function atomic(path,data) {const temporary=path+'.'+randomBytes(6).toString('hex')+'.tmp';await writeFile(temporary,data,{mode:0o600});await rename(temporary,path)}
async function tokenRequest(params) {
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params),signal:AbortSignal.timeout(30000)})
  const body=await response.json()
  if(!response.ok) throw new Error(body.error==='invalid_grant'?'La autorización venció o fue revocada. Sistemas debe volver a conectar la cuenta.':'Google rechazó la autorización ('+response.status+').')
  return body
}
async function setup() {
  const prompt=createInterface({input:stdin,output:stdout})
  try {
    const path=(await prompt.question('Ruta del JSON del cliente OAuth de escritorio descargado por sistemas: ')).trim().replace(/^"|"$/g,'')
    const credentials=JSON.parse(await readFile(resolve(path),'utf8')).installed
    if(!credentials?.client_id || !credentials?.client_secret) throw new Error('El archivo debe ser un cliente OAuth de tipo aplicación de escritorio.')
    const account=(await prompt.question('Correo de recepción: ')).trim().toLowerCase()
    const sender=(await prompt.question('Correo del remitente autorizado: ')).trim().toLowerCase()
    if(!email.test(account)||!email.test(sender))throw new Error('Escribe direcciones de correo válidas.')
    const verifier=randomBytes(48).toString('base64url'), state=randomBytes(32).toString('base64url')
    const server=createServer()
    const codePromise=new Promise((ok,fail)=>{
      const timeout=setTimeout(()=>{server.close();fail(new Error('La autorización tardó demasiado.'))},300000)
      server.on('request',(req,res)=>{
        const u=new URL(req.url,'http://127.0.0.1')
        if(u.pathname!=='/callback'){res.writeHead(404).end();return}
        const returned=u.searchParams.get('state') ?? ''
        if(returned.length!==state.length || !timingSafeEqual(Buffer.from(returned),Buffer.from(state))){res.writeHead(400).end('Solicitud inválida');return}
        const code=u.searchParams.get('code');res.writeHead(code?200:400,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end(code?'Autorización recibida. Puedes cerrar esta ventana.':'Autorización cancelada.')
        clearTimeout(timeout);server.close();if(code)ok(code);else fail(new Error('Autorización cancelada.'))
      })
    })
    await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
    const redirect='http://127.0.0.1:'+server.address().port+'/callback'
    const params=new URLSearchParams({client_id:credentials.client_id,redirect_uri:redirect,response_type:'code',scope:'https://www.googleapis.com/auth/gmail.readonly',access_type:'offline',prompt:'consent',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state,login_hint:account})
    console.log('\nAbre esta dirección en tu navegador y autoriza la cuenta de recepción:\nhttps://accounts.google.com/o/oauth2/v2/auth?'+params+'\n')
    const code=await codePromise
    const tokens=await tokenRequest({client_id:credentials.client_id,client_secret:credentials.client_secret,code,code_verifier:verifier,redirect_uri:redirect,grant_type:'authorization_code'})
    if(!tokens.refresh_token)throw new Error('Google no devolvió un permiso renovable; repite la autorización.')
    const profile=await request(tokens.access_token,'/profile')
    if(profile.emailAddress?.toLowerCase()!==account)throw new Error('La cuenta autorizada no coincide con la cuenta de recepción.')
    await atomic(configPath,await protect(JSON.stringify({clientId:credentials.client_id,clientSecret:credentials.client_secret,refreshToken:tokens.refresh_token,account,sender})))
    console.log('Conexión guardada de forma protegida en el perfil local de Windows.')
  } finally {prompt.close()}
}
async function request(token,path) {
  const response=await fetch(gmail+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)})
  if(!response.ok)throw new Error('Gmail respondió con el código '+response.status+'.')
  return response.json()
}
function parts(part) {return part?[...(/\.(csv|xlsx)$/i.test(part.filename??'')&&part.body?[part]:[]),...(part.parts??[]).flatMap(parts)]:[]}
async function readState() {try {return JSON.parse(await readFile(statePath,'utf8'))}catch(error){if(error.code==='ENOENT')return {seen:[],lastCheck:null};throw error}}
async function poll(config) {
  const state=await readState();const seen=new Set(state.seen);let added=0
  const access=(await tokenRequest({client_id:config.clientId,client_secret:config.clientSecret,refresh_token:config.refreshToken,grant_type:'refresh_token'})).access_token
  const profile=await request(access,'/profile')
  if(profile.emailAddress?.toLowerCase()!==config.account) throw new Error('La cuenta autorizada no coincide con la configurada.')
  let pageToken;let pages=0
  do {
    const params=new URLSearchParams({q:'from:'+config.sender+' has:attachment {filename:csv filename:xlsx}',maxResults:'100'})
    if(pageToken)params.set('pageToken',pageToken)
    const page=await request(access,'/messages?'+params);pageToken=page.nextPageToken;pages++
    for(const item of page.messages??[]) {
      if(seen.has(item.id))continue
      const message=await request(access,'/messages/'+encodeURIComponent(item.id)+'?format=full')
      for(const [index,part] of parts(message.payload).entries()) {
        if((part.body.size??0)>maxSize)throw new Error('Un adjunto supera el límite de 25 MB; sistemas debe revisarlo.')
        let data=part.body.data
        if(!data && part.body.attachmentId)data=(await request(access,'/messages/'+encodeURIComponent(item.id)+'/attachments/'+encodeURIComponent(part.body.attachmentId))).data
        if(!data || data.length>Math.ceil(maxSize*4/3)+4)throw new Error('Un adjunto es inválido o supera 25 MB.')
        const bytes=Buffer.from(data,'base64url');if(!bytes.length || bytes.length>maxSize)throw new Error('Un adjunto es inválido o supera 25 MB.')
        const id=createHash('sha256').update(item.id+'\0'+index).digest('hex')
        const extension=part.filename.toLowerCase().endsWith('.xlsx')?'.xlsx':'.csv'
        await atomic(join(queue,id+extension),bytes)
        await atomic(join(queue,id+'.json'),JSON.stringify({id,name:part.filename}))
        added++
      }
      seen.add(item.id);state.seen=[...seen];await atomic(statePath,JSON.stringify(state))
    }
  }while(pageToken && pages<5)
  state.lastCheck=new Date().toISOString();state.error=pageToken?'Hay más mensajes de los que se pueden revisar en una sola consulta.':null
  await atomic(statePath,JSON.stringify(state));return added
}
async function loadConfig() {
  let protectedConfig
  try {protectedConfig=await readFile(configPath)}catch(error){throw new Error('No se pudo leer la configuración local ('+(error.code ?? 'error')+').')}
  try {return JSON.parse((await protect(protectedConfig,true)).toString('utf8'))}catch {throw new Error('No se pudo desbloquear la configuración del usuario de Windows.')}
}
async function configureSender() {
  const config=await loadConfig()
  const prompt=createInterface({input:stdin,output:stdout})
  try {
    const sender=(await prompt.question('Correo del remitente autorizado: ')).trim().toLowerCase()
    if(!email.test(sender))throw new Error('Escribe una dirección de correo válida.')
    config.sender=sender
    await atomic(configPath,await protect(JSON.stringify(config)))
    console.log('Remitente actualizado de forma protegida.')
  } finally {prompt.close()}
}
async function serve() {
  const config=await loadConfig()
  let running=false;let status={lastCheck:null,error:null}
  async function tick() {if(running)return;running=true;try{await poll(config);const state=await readState();status={lastCheck:state.lastCheck,error:state.error}}catch(error){status={...status,error:error.message}}finally{running=false}}
  const server=createServer(async(req,res)=>{
    const allowed=origins.has(req.headers.origin) && ['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host??'')
    if(!allowed){res.writeHead(403).end();return}
    const headers={'Access-Control-Allow-Origin':req.headers.origin,'Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
    if(req.method==='OPTIONS'){res.writeHead(204,{...headers,'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'X-Estroktor-Request'}).end();return}
    try {
      if(req.method==='GET' && req.url==='/status'){res.writeHead(200,{...headers,'Content-Type':'application/json'}).end(JSON.stringify(status));return}
      if(req.method==='GET' && req.url==='/queue'){
        const names=(await readdir(queue)).filter(name=>/^[a-f0-9]{64}\.json$/.test(name))
        const list=await Promise.all(names.map(async name=>JSON.parse(await readFile(join(queue,name),'utf8'))))
        res.writeHead(200,{...headers,'Content-Type':'application/json'}).end(JSON.stringify(list));return
      }
      const match=/^\/queue\/([a-f0-9]{64})$/.exec(req.url??'')
      if(match && req.method==='GET'){const meta=JSON.parse(await readFile(join(queue,match[1]+'.json'),'utf8'));const extension=/\.xlsx$/i.test(meta.name)?'.xlsx':'.csv';const data=await readFile(join(queue,match[1]+extension));res.writeHead(200,{...headers,'Content-Type':'application/octet-stream'}).end(data);return}
      if(match && req.method==='POST' && req.headers['x-estroktor-request']==='ack'){
        const meta=JSON.parse(await readFile(join(queue,match[1]+'.json'),'utf8'));const extension=/\.xlsx$/i.test(meta.name)?'.xlsx':'.csv';await unlink(join(queue,match[1]+'.json'));await unlink(join(queue,match[1]+extension)).catch(()=>{});res.writeHead(204,headers).end();return
      }
      res.writeHead(404,headers).end()
    }catch{res.writeHead(500,headers).end()}
  })
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok)})
  console.log('Recepción local iniciada.');void tick();setInterval(()=>void tick(),5*60*1000)
}
export { poll, parts, protect }
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {if(process.argv.includes('--setup')) await setup();else if(process.argv.includes('--sender')) await configureSender();else await serve()}catch(error){console.error(error.message);await appendFile(join(directory,'service-error.log'),new Date().toISOString()+' — '+error.message+'\n').catch(()=>{});process.exitCode=1}
}
