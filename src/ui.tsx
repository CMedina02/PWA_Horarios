import type { ChangeEvent, ReactNode } from 'react'
import type { Column, Filter } from './model'

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'La operación no pudo completarse.'
export function Field({label, children}: {label:string; children:ReactNode}) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Panel({title, children, open}: {title:string;children:ReactNode;open?:boolean}) {
  return <details className="panel" open={open}><summary>{title}</summary><div className="panel-body">{children}</div></details>
}
export function Empty({title, children}: {title:string;children?:ReactNode}) {
  return <div className="empty"><strong>{title}</strong>{children && <div>{children}</div>}</div>
}
export function FileButton({children, accept, multiple, onFiles}: {
  children:ReactNode;accept:string;multiple?:boolean;onFiles:(files:File[])=>void
}) {
  function change(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length) onFiles(files)
  }
  return <label className="button file-button">{children}<input aria-label={typeof children === 'string' ? children : 'Seleccionar archivo'} type="file" accept={accept} multiple={multiple} onChange={change}/></label>
}
export function ColumnSelect({columns, value, set, empty}: {columns:Column[];value:string;set:(value:string)=>void;empty?:string}) {
  return <select value={value} onChange={event=>set(event.target.value)}>
    {empty !== undefined && <option value="">{empty}</option>}
    {value && !columns.some(column=>column.id === value) && <option value={value}>Sin correspondencia · {value}</option>}
    {columns.map(column=><option key={column.id} value={column.id}>{column.label}</option>)}
  </select>
}
const filterOptions = {contains:'Contiene',eq:'Igual a',neq:'Distinto de',empty:'Está vacío',gte:'Mayor o igual',lte:'Menor o igual'}
export function Filters({filters, columns, set}: {filters:Filter[];columns:Column[];set:(filters:Filter[])=>void}) {
  return <div className="stack">{filters.map((filter,index) => {
    const update = (part:Partial<Filter>) => set(filters.map((item,i)=>i === index ? {...item,...part} : item))
    const kind = columns.find(column=>column.id === filter.column)?.kind
    return <div className="control-group" key={index}>
      <Field label="Campo"><ColumnSelect columns={columns} value={filter.column} set={column=>update({column,value:''})}/></Field>
      <Field label="Operador"><select value={filter.op} onChange={event=>update({op:event.target.value as Filter['op']})}>
        {Object.entries(filterOptions).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></Field>
      {filter.op !== 'empty' && <Field label="Valor"><input type={kind === 'date' && filter.op !== 'contains' ? 'date' : 'text'} value={filter.value} onChange={event=>update({value:event.target.value})}/></Field>}
      <button className="quiet" onClick={()=>set(filters.filter((_,i)=>i !== index))}>Quitar filtro</button>
    </div>
  })}<button disabled={!columns.length} onClick={()=>set([...filters,{column:columns[0].id,op:'contains',value:''}])}>Añadir filtro</button></div>
}
export async function readLogo(file: File): Promise<string> {
  if (!['image/png','image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) throw new Error('Selecciona un PNG o JPEG de hasta 2 MB.')
  return new Promise((resolve,reject)=>{
    const reader = new FileReader()
    reader.onerror=()=>reject(new Error('No se pudo leer el logotipo.'))
    reader.onload=()=>{
      const image = new Image()
      image.onload=()=>resolve(String(reader.result))
      image.onerror=()=>reject(new Error('La imagen no es válida.'))
      image.src=String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}
