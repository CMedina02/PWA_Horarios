import { useState } from 'react'
import { calculate, display } from './data'
import { compatibleFormulaColumns, formulaResultKind, validFormulaSources } from './formulaColumns'
import { operations, type Column, type ColumnStyle, type Formula, type RecordRow, type View } from './model'
import { ColumnSelect, errorMessage, Field, FileButton, Panel, readLogo } from './ui'

export type EditorOptionsProps = {
  view:View; set:(part:Partial<View>)=>void; columns:ColumnStyle[]; available:Column[]; sample?:RecordRow;
}
const initialFormula:Formula = {id:'',label:'',op:'concat',inputs:[],parameter:' ',kind:'text'}
export function EditorOptions({view,set,columns,available,sample}:EditorOptionsProps) {
  const [formula,setFormula] = useState(initialFormula)
  const [error,setError] = useState('')
  const [columnId,setColumnId] = useState('')
  const column = columns.find(item=>item.id === columnId) ?? columns[0]
  const actualColumns = available.map(item=>columns.find(column=>column.id === item.id) ?? item)
  function storeColumns(ordered:ColumnStyle[]) {
    set({columns:[...ordered,...view.columns.filter(item=>!columns.some(column=>column.id === item.id))]})
  }
  function changeColumn(part:Partial<ColumnStyle>) { storeColumns(columns.map(item=>item.id === column.id ? {...item,...part} : item)) }
  function move(direction:number) {
    const ordered = [...columns], from = ordered.findIndex(item=>item.id === column.id), to = from + direction
    if (!ordered[to] || ordered[to].pinned !== column.pinned) return
    ordered.splice(to,0,ordered.splice(from,1)[0])
    storeColumns(ordered)
  }
  const formulaIndex = view.formulas.findIndex(item=>item.id===formula.id)
  const allowedCalculations = new Set(view.formulas.slice(0,formulaIndex<0 ? undefined : formulaIndex).map(item=>item.id))
  const formulaSources = actualColumns.filter(item=>!item.id.startsWith('@calc-') || allowedCalculations.has(item.id))
  const unary = ['part','condition','empty'].includes(formula.op)
  function saveFormula() {
    const count = formula.inputs.filter(Boolean).length
    if (!formula.label.trim() || (unary ? count !== 1 : formula.op === 'difference' ? count !== 2 : count < 2) || count !== formula.inputs.length) {
      setError('Indica un nombre y completa las columnas de origen requeridas.')
      return
    }
    if (!validFormulaSources(formula,formulaSources)) {
      setError('Una o más columnas no son compatibles con esta operación. Selecciona otras columnas de origen.')
      return
    }
    const id = formula.id || '@calc-'+crypto.randomUUID()
    const item = {...formula,id,label:formula.label.trim(),kind:formulaResultKind(formula.op)}
    const updatedSources = actualColumns.filter(column=>column.id!==id).concat({id,label:item.label,kind:item.kind})
    const incompatible = view.formulas.find(existing=>existing.inputs.includes(id) && !validFormulaSources(existing,updatedSources))
    if (incompatible) {
      setError('Este cambio no es compatible con la columna «'+incompatible.label+'», que utiliza este resultado.')
      return
    }
    const style:ColumnStyle = {id,label:item.label,kind:item.kind,visible:true,width:165,pinned:false}
    const formulas = formulaIndex<0 ? [...view.formulas,item] : view.formulas.map(existing=>existing.id===id ? item : existing)
    set({formulas,
      columns:columns.some(column=>column.id === id) ? columns.map(column=>column.id===id ? {...column,label:item.label,kind:item.kind} : column) : [...columns,style]})
    setFormula(initialFormula)
    setError('')
  }
  return <div className="option-stack">
    <Panel title="Columnas" open>
      {column && <>
        <Field label="Columna"><ColumnSelect columns={columns} value={column.id} set={setColumnId}/></Field>
        <div className="actions">
          <button onClick={()=>move(-1)} aria-label="Mover columna a la izquierda">←</button>
          <button onClick={()=>move(1)} aria-label="Mover columna a la derecha">→</button>
          <label className="check"><input type="checkbox" checked={column.pinned} onChange={e=>changeColumn({pinned:e.target.checked})}/> Fijar</label>
        </div>
        <fieldset className="column-list"><legend>Columnas visibles</legend>{columns.map(item=><label key={item.id} className="check">
          <input type="checkbox" checked={item.visible} onChange={e=>storeColumns(columns.map(column=>column.id===item.id ? {...column,visible:e.target.checked} : column))}/>{item.label}
        </label>)}</fieldset>
      </>}
    </Panel>
    <Panel title="Crear columna">
      {view.formulas.map(item=><div className="split control-group" key={item.id}><span>{item.label}</span><div className="actions">
        <button onClick={()=>{setFormula(item);setError('')}}>Editar</button>
        <button onClick={()=>{
          const dependent = view.formulas.find(existing=>existing.inputs.includes(item.id))
          if (dependent) { setError('La columna «'+dependent.label+'» utiliza este resultado. Modifícala antes de eliminarlo.'); return }
          if(confirm('¿Eliminar esta columna calculada de la vista?')) set({formulas:view.formulas.filter(formula=>formula.id!==item.id),columns:view.columns.filter(column=>column.id!==item.id),filters:view.filters.filter(filter=>filter.column!==item.id),rules:view.rules.filter(rule=>rule.column!==item.id)})
        }}>Quitar</button>
      </div></div>)}
      <Field label="Nombre de la columna"><input value={formula.label} onChange={e=>setFormula({...formula,label:e.target.value})}/></Field>
      <Field label="Qué quieres hacer"><select value={formula.op} onChange={e=>{
        const op=e.target.value
        const kind = formulaResultKind(op)
        setError('')
        setFormula({...formula,op,kind,inputs:[],parameter:op==='concat'?' ':op==='part'?'año':''})
      }}>{Object.entries(operations).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
      {compatibleFormulaColumns(formula,formulaSources,formula.inputs.length).length===0 &&
        <p>No hay columnas compatibles con esta operación en el reporte.</p>}
      {formula.inputs.map((input,index)=><div className="actions" key={index}>
        <Field label={'Columna de origen '+(index+1)}><ColumnSelect columns={compatibleFormulaColumns(formula,formulaSources,index)} value={input} empty="Seleccionar" set={value=>{setError('');setFormula({...formula,inputs:formula.inputs.map((item,i)=>i===index ? value : item)})}}/></Field>
        <button aria-label={'Quitar origen '+(index+1)} onClick={()=>setFormula({...formula,inputs:formula.inputs.filter((_,i)=>i!==index)})}>×</button>
      </div>)}
      <button disabled={unary && formula.inputs.length>=1 || formula.op==='difference' && formula.inputs.length>=2 || compatibleFormulaColumns(formula,formulaSources,formula.inputs.length).length===0} onClick={()=>setFormula({...formula,inputs:[...formula.inputs,'']})}>Agregar columna de origen</button>
      {['concat','condition'].includes(formula.op) && <Field label={formula.op === 'concat' ? 'Separador' : 'Valor esperado'}><input value={formula.parameter} onChange={e=>setFormula({...formula,parameter:e.target.value})}/></Field>}
      {formula.op === 'part' && <Field label="Parte de la fecha"><select value={formula.parameter} onChange={e=>setFormula({...formula,parameter:e.target.value})}><option>año</option><option>mes</option><option>día</option></select></Field>}
      {sample && !!formula.inputs.length && <p>Vista previa · {display(calculate(formula,sample.values),formulaResultKind(formula.op),view)}</p>}
      {error && <p className="alert error">{error}</p>}
      <button onClick={saveFormula}>{formula.id ? 'Actualizar columna' : 'Crear columna'}</button>
    </Panel>
    <Panel title="Reglas condicionales">
      {view.rules.map((rule,index)=>{
        const update=(part:Partial<typeof rule>)=>set({rules:view.rules.map((item,i)=>i===index ? {...item,...part} : item)})
        return <div key={index} className="control-group">
          <Field label="Columna"><ColumnSelect columns={actualColumns} value={rule.column} set={column=>update({column})}/></Field>
          <Field label="Condición"><select value={rule.op} onChange={e=>update({op:e.target.value as typeof rule.op})}>
            <option value="eq">Igual a</option><option value="neq">Distinto de</option><option value="empty">Vacío</option><option value="contains">Contiene</option><option value="gte">Mayor o igual</option><option value="lte">Menor o igual</option>
          </select></Field>
          {rule.op!=='empty' && <Field label="Valor"><input value={rule.value} onChange={e=>update({value:e.target.value})}/></Field>}
          <Field label="Fondo"><input type="color" value={rule.color} onChange={e=>update({color:e.target.value})}/></Field>
          <button onClick={()=>set({rules:view.rules.filter((_,i)=>i!==index)})}>Quitar regla</button>
        </div>
      })}
      <button disabled={!actualColumns.length} onClick={()=>set({rules:[...view.rules,{column:actualColumns[0].id,op:'empty',value:'',color:'#fff0cd'}]})}>Añadir regla</button>
    </Panel>
  </div>
}

export function ExportOptions({initialView,filename,setFilename,exportFile,exporting}: {
  initialView:View;filename:string;setFilename:(value:string)=>void;
  exportFile:(format:'csv'|'xlsx',view:View)=>void;exporting:boolean;
}) {
  const [view,setView] = useState(initialView)
  const [error,setError] = useState('')
  const set = (part:Partial<View>) => setView(current=>({...current,...part}))
  return <div className="stack">
      <Field label="Nombre del archivo"><input value={filename} onChange={e=>setFilename(e.target.value)}/></Field>
      <Field label="Registros"><select value={view.scope} onChange={e=>set({scope:e.target.value as View['scope']})}><option value="all">Todos</option><option value="filtered">Filtrados</option><option value="selected">Seleccionados</option></select></Field>
      <Field label="Separador CSV"><select value={view.delimiter} onChange={e=>set({delimiter:e.target.value})}><option value=",">Coma</option><option value=";">Punto y coma</option><option value={'\t'}>Tabulador</option></select></Field>
    <Panel title="Apariencia de exportación">
      {(['title','company','empty'] as const).map((key,index)=><Field key={key} label={['Título','Empresa','Valores vacíos'][index]}><input value={view[key]} onChange={e=>set({[key]:e.target.value})}/></Field>)}
      <div className="actions"><FileButton accept="image/png,image/jpeg" onFiles={async ([file])=>{
        try {set({logo:await readLogo(file)});setError('')} catch(error){setError(errorMessage(error))}
      }}>Cargar logotipo</FileButton>{view.logo && <button onClick={()=>set({logo:''})}>Quitar</button>}</div>
      {error && <p className="alert error">{error}</p>}
      <Field label="Color del encabezado"><input type="color" value={view.accent} onChange={e=>set({accent:e.target.value})}/></Field>
      <Field label="Tipografía"><select value={view.font} onChange={e=>set({font:e.target.value})}>{['Arial','Calibri','Georgia','Verdana'].map(font=><option key={font}>{font}</option>)}</select></Field>
      <Field label="Tamaño"><input type="range" min={10} max={24} value={view.size} onChange={e=>set({size:+e.target.value})}/></Field>
      <Field label="Alineación"><select value={view.align} onChange={e=>set({align:e.target.value as View['align']})}><option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option></select></Field>
      <label className="check"><input type="checkbox" checked={view.stripes} onChange={e=>set({stripes:e.target.checked})}/> Alternar filas</label>
      <label className="check"><input type="checkbox" checked={view.borders} onChange={e=>set({borders:e.target.checked})}/> Mostrar bordes</label>
      <Field label="Fecha"><select value={view.date} onChange={e=>set({date:e.target.value})}><option value="dmy">DD/MM/AAAA</option><option value="iso">AAAA-MM-DD</option></select></Field>
      <Field label="Hora"><select value={view.time} onChange={e=>set({time:e.target.value})}><option value="24">24 horas</option><option value="12">12 horas</option></select></Field>
      <Field label="Duraciones"><select value={view.duration} onChange={e=>set({duration:e.target.value})}><option value="clock">Horas y minutos</option><option value="minutes">Minutos</option></select></Field>
      <Field label={'Decimales · '+view.decimals}><input type="range" min={0} max={8} value={view.decimals} onChange={e=>set({decimals:+e.target.value})}/></Field>
    </Panel>
      <p>CSV guarda una tabla de texto. El diseño, tipografías, bordes e imágenes se conservan en XLSX.</p>
      <div className="actions"><button className="primary" disabled={exporting} onClick={()=>exportFile('xlsx',view)}>Descargar XLSX</button><button disabled={exporting} onClick={()=>exportFile('csv',view)}>Descargar CSV</button></div>
  </div>
}
