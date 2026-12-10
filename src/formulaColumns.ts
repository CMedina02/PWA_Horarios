import type { Column, Formula } from './model'

export function formulaResultKind(operation: string): Column['kind'] {
  if (['duration','difference'].includes(operation)) return 'duration'
  if (['add','subtract','multiply','divide','part'].includes(operation)) return 'number'
  return 'text'
}

export function compatibleFormulaColumns(formula: Formula, columns: Column[], index: number): Column[] {
  const first = columns.find(column=>column.id===formula.inputs[index===0 ? 1 : 0])
  return columns.filter(column=>{
    if (['add','subtract','multiply','divide'].includes(formula.op)) return column.kind==='number'
    if (formula.op==='duration') return column.kind==='duration'
    if (formula.op==='part') return column.kind==='date'
    if (formula.op==='difference') {
      return ['date','time'].includes(column.kind) && (!first || column.kind===first.kind)
    }
    return true
  })
}

export function validFormulaSources(formula: Formula, columns: Column[]): boolean {
  return formula.inputs.every((id,index)=>compatibleFormulaColumns(formula,columns,index).some(column=>column.id===id))
}
