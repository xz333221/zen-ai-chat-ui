// 摘要块 / 文件清单默认收起的契约自检（先 npm run build）
import * as lib from '../dist/ai-chat-ui.es.js'
import fs from 'node:fs'

let fail = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '  ok  ' : '  !!  '} ${name}${extra ? '  ' + extra : ''}`)
  if (!ok) fail++
}

const propDefault = (comp, key) => {
  const p = comp?.props?.[key]
  if (p && typeof p === 'object' && 'default' in p) return p.default
  return p
}

check('导出 SummaryBlock 组件', typeof lib.SummaryBlock === 'object' || typeof lib.SummaryBlock === 'function')
const itemDef = propDefault(lib.SummaryBlock, 'items')
const defaultItems = typeof itemDef === 'function' ? itemDef() : itemDef
check('SummaryBlock 默认 items 为空数组', Array.isArray(defaultItems) && defaultItems.length === 0)
check('FileChangeList 默认 defaultCollapsed 为 true', propDefault(lib.FileChangeList, 'defaultCollapsed') === true)

for (const name of ['ChatContainer', 'MessageList', 'MessageBubble']) {
  const comp = lib[name]
  check(`${name} 支持 summaryConfig`, !!comp?.props?.summaryConfig)
  check(`${name} 的 fileChangesDefaultCollapsed 默认 true`, propDefault(comp, 'fileChangesDefaultCollapsed') === true)
}

const dtsPath = fs.existsSync(new URL('../dist/types/index.d.ts', import.meta.url))
  ? new URL('../dist/types/index.d.ts', import.meta.url)
  : new URL('../dist/index.d.ts', import.meta.url)
const dts = fs.readFileSync(dtsPath, 'utf8')
check('类型声明含 SummaryItem / SummaryConfig', dts.includes('SummaryItem') && dts.includes('SummaryConfig'))
check('ChatMessage 声明含 summaries 字段', /\bsummaries\?:\s*SummaryItem\[\]/.test(dts))

if (fail) {
  console.error(`\n${fail} 项未通过`)
  process.exit(1)
}
console.log('\n摘要与文件清单默认收起契约全部通过')
