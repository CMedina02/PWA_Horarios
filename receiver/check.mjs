import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const temporary=await mkdtemp(join(tmpdir(),'estroktor-receiver-test-'))
process.env.LOCALAPPDATA=temporary
const {poll,parts,protect}=await import('./receiver.mjs')
const protectedValue=await protect('solo-prueba')
assert.notEqual(protectedValue.toString('utf8'),'solo-prueba')
assert.equal((await protect(protectedValue,true)).toString('utf8'),'solo-prueba')
const csv=Buffer.from('ID,Fecha,Hora de fichaje a la entrada\n1,2025-01-01,08:00')
const workbook=Buffer.from('datos-de-prueba-xlsx')
let downloads=0
const json=value=>({ok:true,status:200,json:async()=>value})
globalThis.fetch=async(url)=>{
  if(String(url).includes('oauth2.googleapis.com'))return json({access_token:'test'})
  if(String(url).endsWith('/profile'))return json({emailAddress:'recepcion@example.com'})
  if(String(url).includes('/messages?'))return json({messages:[{id:'message-one'},{id:'message-two'}]})
  if(String(url).includes('/attachments/')){downloads++;return json({data:(String(url).includes('message-two')?workbook:csv).toString('base64url')})}
  if(String(url).includes('/messages/message-one'))return json({payload:{parts:[{filename:'test.csv',body:{attachmentId:'a',size:csv.length}}]}})
  if(String(url).includes('/messages/message-two'))return json({payload:{parts:[{filename:'test.xlsx',body:{attachmentId:'b',size:workbook.length}}]}})
  throw new Error('unexpected request')
}
const config={clientId:'test',clientSecret:'test',refreshToken:'test',account:'recepcion@example.com',sender:'sender@example.com'}
assert.equal(parts({parts:[{filename:'a.csv',body:{}},{filename:'b.xlsx',body:{}},{filename:'c.txt',body:{}}]}).length,2)
assert.equal(await poll(config),2)
assert.equal(await poll(config),0)
assert.equal(downloads,2)
const queue=join(temporary,'EstroktorStudio','receiver','queue')
const names=await readdir(queue)
assert.equal(names.filter(name=>name.endsWith('.csv')).length,1)
assert.equal(names.filter(name=>name.endsWith('.xlsx')).length,1)
assert.equal(names.filter(name=>name.endsWith('.json')).length,2)
assert.deepEqual(await readFile(join(queue,names.find(name=>name.endsWith('.xlsx')))),workbook)
assert.deepEqual(await readFile(join(queue,names.find(name=>name.endsWith('.csv')))),csv)
console.log('Recepción en segundo plano: descarga y duplicados correctos.')
