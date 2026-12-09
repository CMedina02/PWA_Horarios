import { aggregates, operations, type ChartConfig, type Filter, type Report, type Settings, type Template, type View } from './model'
import type { State } from './storage'

const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const text = (x: unknown): x is string => typeof x === 'string'
const bool = (x: unknown): x is boolean => typeof x === 'boolean'
const number = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const one = (x: unknown, values: string[]) => text(x) && values.includes(x)
const bounded = (x: unknown, min: number, max: number) => number(x) && x >= min && x <= max
const color = (x: unknown) => text(x) && /^#[0-9a-f]{6}$/i.test(x)
const logo = (x: unknown) => text(x) && (x === '' || (x.length <= 2_800_000 && /^data:image\/(?:png|jpeg);base64,[a-z0-9+/=]+$/i.test(x)))
const kind = (x: unknown) => one(x, ['text','number','date','time','duration'])
const every = (x: unknown, test: (item: unknown) => boolean): x is unknown[] => Array.isArray(x) && x.every(test)
const field = (x: unknown) => object(x) && text(x.id) && text(x.label) && kind(x.kind)
const unique = (x: unknown[]) => new Set(x.map(item => object(item) && item.id)).size === x.length
const filter = (x: unknown): x is Filter => object(x) && text(x.column) && text(x.value) && one(x.op, ['contains','eq','empty','gte','lte','neq'])

function chart(x: unknown): x is ChartConfig {
  return object(x) && [x.id,x.title,x.group,x.series,x.metric].every(text) &&
    one(x.type, ['bar','horizontal','grouped','line','pie','donut','number']) &&
    one(x.aggregate, Object.keys(aggregates)) && one(x.sort, ['category','asc','desc']) &&
    color(x.color) && bool(x.legend) && bool(x.labels) && every(x.filters, filter)
}
function validView(x: unknown): x is View {
  return object(x) && one(x.mode, ['table','employee','department','matrix']) &&
    every(x.columns, column => object(column) && field(column) && bool(column.visible) && bool(column.pinned) && bounded(column.width,70,600)) && unique(x.columns) &&
    every(x.filters, filter) && every(x.rules, rule => object(rule) && color(rule.color) && filter(rule)) &&
    every(x.formulas, item => object(item) && field(item) && one(item.op,Object.keys(operations)) && every(item.inputs,text) && text(item.parameter)) && unique(x.formulas) &&
    every(x.chartConfigs, chart) && unique(x.chartConfigs) && one(x.period, ['week','half','custom']) &&
    [x.from,x.to,x.metric,x.title,x.company,x.empty].every(text) && logo(x.logo) && color(x.accent) &&
    one(x.font, ['Arial','Calibri','Georgia','Verdana']) && bounded(x.size,10,24) &&
    one(x.align,['left','center','right']) && bool(x.stripes) && bool(x.borders) &&
    one(x.date,['dmy','iso']) && one(x.time,['12','24']) && one(x.duration,['clock','minutes']) &&
    bounded(x.decimals,0,8) && Number.isInteger(x.decimals) && one(x.delimiter,[',',';','\t']) && one(x.scope,['all','filtered','selected'])
}
const template = (x: unknown): x is Template => object(x) && text(x.id) && text(x.name) && x.name.trim().length > 0 && validView(x.view)
const settings = (x: unknown): x is Settings => object(x) && text(x.company) && logo(x.logo) && text(x.template) && one(x.date,['dmy','iso']) && one(x.time,['12','24'])
function report(x: unknown): x is Report {
  return object(x) && [x.id,x.name,x.sheet,x.imported].every(text) && text(x.hash) && /^[a-f0-9]{64}$/.test(x.hash) &&
    bool(x.hik) && every(x.columns, field) && unique(x.columns) &&
    every(x.rows, row => object(row) && text(row.id) && text(row.source) && number(row.line) &&
      object(row.values) && Object.values(row.values).every(value => value === null || text(value) || number(value))) && unique(x.rows)
}
export function validateBackup(x: unknown): State {
  if (!object(x) || x.type !== 'report-studio-backup' || x.version !== 1 || !object(x.state)) throw new Error('Formato o versión de respaldo incompatible.')
  const {reports, templates, charts, settings: prefs} = x.state
  if (!Array.isArray(reports) || !reports.every(report) || !unique(reports) ||
      !Array.isArray(templates) || !templates.every(template) || !unique(templates) ||
      !Array.isArray(charts) || !charts.every(chart) || !unique(charts) || !settings(prefs)) throw new Error('El respaldo contiene datos o configuraciones inválidos.')
  return {reports, templates, charts, settings: prefs}
}
export const makeTemplate = (item: Template) => ({type:'report-studio-template', version:1, template:item})
export function validateTemplate(x: unknown): Template {
  if (!object(x) || x.type !== 'report-studio-template' || x.version !== 1 || !template(x.template)) throw new Error('Plantilla inválida o de versión incompatible.')
  return x.template
}
