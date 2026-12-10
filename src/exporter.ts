import Papa from 'papaparse'
import { comparable, display } from './data'
import { hik, type Cell, type ColumnStyle, type View } from './model'

export type Output = {columns:ColumnStyle[]; rows:{cells:Cell[];colors?:(string|undefined)[]}[]}
export function download(content:BlobPart, name:string, type:string) {
  const url = URL.createObjectURL(new Blob([content],{type}))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),10_000)
}
export function csvOutput(output:Output, view:View) {
  return '\uFEFF' + Papa.unparse([
    output.columns.map(column=>column.label),
    ...output.rows.map(row=>row.cells.map((cell,index)=>{
      const column = output.columns[index]
      const value = comparable(cell,column.kind)
      return column.kind === 'number' && typeof value === 'number' ? value : display(cell,column.kind,view)
    })),
  ],{delimiter:view.delimiter,escapeFormulae:/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/})
}
const argb = (color:string) => 'FF'+color.slice(1).toUpperCase()
function headerText(color:string) {
  const channels = [1,3,5].map(index=>parseInt(color.slice(index,index+2),16)/255)
  const luminance = channels.map(value=>value<=0.04045 ? value/12.92 : ((value+0.055)/1.055)**2.4)
  return luminance[0]*0.2126+luminance[1]*0.7152+luminance[2]*0.0722 > 0.179 ? 'FF253449' : 'FFFFFFFF'
}
export async function buildXlsx(output:Output, view:View) {
  const {default:ExcelJS} = await import('exceljs')
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet('Reporte')
  for (const heading of [view.title,view.company].filter(Boolean)) {
    const row = sheet.addRow([heading])
    row.font = {name:view.font,size:view.size+2,bold:true}
    if (output.columns.length > 1) sheet.mergeCells(row.number,1,row.number,output.columns.length)
  }
  if (view.logo) {
    const id = book.addImage({base64:view.logo,extension:view.logo.startsWith('data:image/png') ? 'png' : 'jpeg'})
    sheet.addImage(id,{tl:{col:0,row:sheet.rowCount},ext:{width:100,height:44}})
    sheet.addRow([]).height = 38
  }
  const header = sheet.addRow(output.columns.map(column=>column.label))
  sheet.views = [{state:'frozen',ySplit:header.number}]
  for (const [index,column] of output.columns.entries()) sheet.getColumn(index+1).width = Math.max(10,column.width/8)
  header.eachCell(cell=>{
    cell.font = {name:view.font,bold:true,color:{argb:headerText(view.accent)},size:view.size}
    cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:argb(view.accent)}}
  })
  output.rows.forEach((row,index)=>{
    const target = sheet.addRow([])
    row.cells.forEach((value,col)=>{
      const column = output.columns[col]
      const cell = target.getCell(col+1)
      const normalized = comparable(value,column.kind)
      cell.value = display(value,column.kind,view)
      if (column.kind === 'date' && normalized) {
        cell.value = new Date(String(normalized)+'T00:00:00Z')
        cell.numFmt = view.date === 'iso' ? 'yyyy-mm-dd' : 'dd/mm/yyyy'
      } else if (typeof normalized === 'number') {
        const decimals = view.decimals ? '.'+'0'.repeat(view.decimals) : ''
        cell.value = normalized
        cell.numFmt = '#,##0'+decimals
        if (column.kind === 'time') {
          cell.value = normalized/1440
          cell.numFmt = view.time === '12' ? 'h:mm AM/PM' : 'hh:mm'
        }
        if (column.kind === 'duration' && view.duration === 'clock') {
          cell.value = normalized >= 0 ? normalized/1440 : display(value,column.kind,view)
          cell.numFmt = '[h]:mm'
        }
      }
      cell.font = {name:view.font,size:view.size}
      cell.alignment = {horizontal:view.align}
      const statusColor:Record<string,string> = {'Completo':'#d9f2e5','Incompleto':'#ffefce','Sin fichaje':'#f4e6eb'}
      const fill = row.colors?.[col] ?? (column.id===hik.status ? statusColor[String(value)] : undefined) ??
        (view.stripes && index % 2 ? '#f9fbfd' : undefined)
      if (fill) cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:argb(fill)}}
      if (view.borders) cell.border = {bottom:{style:'thin',color:{argb:'FFDCE3ED'}}}
    })
  })
  return book.xlsx.writeBuffer()
}
export async function exportReport(format:'csv'|'xlsx', output:Output, view:View, filename:string) {
  const safeName = filename.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/\.(xlsx|csv)$/i,'') || 'reporte'
  if (!output.columns.length || !output.rows.length) throw new Error('Selecciona columnas y registros para exportar.')
  if (format === 'csv') return download(csvOutput(output,view),safeName+'.csv','text/csv;charset=utf-8')
  const buffer = await buildXlsx(output,view)
  download(new Uint8Array(buffer as ArrayBuffer),safeName+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
export async function chartPng(svg: SVGSVGElement, name:string) {
  const clone = svg.cloneNode(true) as SVGSVGElement
  const box = svg.getBoundingClientRect()
  clone.setAttribute('xmlns','http://www.w3.org/2000/svg')
  clone.setAttribute('width',String(box.width))
  clone.setAttribute('height',String(box.height))
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}))
  try {
    const image = new Image()
    await new Promise<void>((resolve,reject)=>{
      image.onload=()=>resolve()
      image.onerror=()=>reject(new Error('No se pudo preparar la imagen.'))
      image.src=url
    })
    const canvas = document.createElement('canvas')
    canvas.width=box.width*2
    canvas.height=box.height*2
    const context=canvas.getContext('2d')
    if (!context) throw new Error('Este navegador no puede generar PNG.')
    context.fillStyle='white'
    context.fillRect(0,0,canvas.width,canvas.height)
    context.drawImage(image,0,0,canvas.width,canvas.height)
    const png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve))
    if (!png) throw new Error('No se pudo generar PNG.')
    download(png,(name.trim() || 'grafica')+'.png','image/png')
  } finally { URL.revokeObjectURL(url) }
}
