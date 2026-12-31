// ============================================================
// Markdown 表格列宽拖拽
//
// 用法：v-html 渲染完调一次 enhanceTables(root, store) —— 给每张表头的右缘挂一根拖拽把手，
// 拖动时把表格切到 table-layout: fixed，用 colgroup 的 px 宽度来改列宽（表格总宽跟着变，
// 超出容器时由外层 .acu-table-wrap 横向滚动）。
//
// 为什么不用 Vue：表格 HTML 是 markdown-it 的产物（v-html），没有组件生命周期，
// 只能等 DOM 落地后自己挂事件（和代码块复制按钮同一路数）。
//
// 宽度存在传入的 store（组件实例级的 Map）里，key = 表格序号 + 表头文字：
// 流式输出 / 重渲染会把整段 v-html 换掉，靠这个把用户拖过的列宽重新贴回去。
// ============================================================

/** 保存各表列宽：key → 每列 px 宽度 */
export type TableWidthStore = Map<string, number[]>

const MIN_COL_WIDTH = 48
const HANDLE_CLASS = 'acu-col-resize'
const WRAP_CLASS = 'acu-table-wrap'
const RESIZING_BODY_CLASS = 'acu-col-resizing'

function headerCells(table: HTMLTableElement): HTMLTableCellElement[] {
  const row = table.tHead?.rows[0] ?? table.rows[0]
  return row ? (Array.from(row.cells) as HTMLTableCellElement[]) : []
}

function headerKey(cells: HTMLTableCellElement[]): string {
  return cells.map((c) => (c.textContent || '').trim()).join('\u0000')
}

/** 拿到/补齐 colgroup 的 col 列表（数量与列数一致） */
function ensureCols(table: HTMLTableElement, count: number): HTMLTableColElement[] {
  let cg = table.querySelector<HTMLTableColElement>(':scope > colgroup')
  if (!cg) {
    cg = document.createElement('colgroup')
    table.insertBefore(cg, table.firstChild)
  }
  while (cg.children.length < count) cg.appendChild(document.createElement('col'))
  while (cg.children.length > count) cg.lastElementChild?.remove()
  return Array.from(cg.children) as HTMLTableColElement[]
}

/** 把 px 列宽写进表格（切到 fixed 布局） */
function applyWidths(table: HTMLTableElement, widths: number[]): void {
  const cols = ensureCols(table, widths.length)
  let total = 0
  widths.forEach((w, i) => {
    const px = Math.max(MIN_COL_WIDTH, Math.round(w))
    cols[i].style.width = `${px}px`
    total += px
  })
  table.classList.add('is-col-fixed')
  table.style.tableLayout = 'fixed'
  table.style.width = `${total}px`
}

/** 还原成自动列宽（width: 100%，浏览器自己分） */
function resetWidths(table: HTMLTableElement): void {
  table.style.tableLayout = ''
  table.style.width = ''
  table.classList.remove('is-col-fixed')
  table.querySelector(':scope > colgroup')?.remove()
}

/** 表格放进横向滚动容器（不拖时宽度 100%，与原来视觉一致） */
function ensureWrap(table: HTMLTableElement): void {
  const parent = table.parentElement
  if (parent?.classList.contains(WRAP_CLASS)) return
  const wrap = document.createElement('div')
  wrap.className = WRAP_CLASS
  parent?.insertBefore(wrap, table)
  wrap.appendChild(table)
}

function startResize(
  e: PointerEvent,
  handle: HTMLElement,
  table: HTMLTableElement,
  colIndex: number,
  key: string,
  store: TableWidthStore
): void {
  if (e.button !== 0 && e.pointerType === 'mouse') return
  const cells = headerCells(table)
  if (!cells.length) return
  e.preventDefault()
  e.stopPropagation()

  // 把当前渲染出来的列宽冻结成 px（之后拖的只有这一列变，别的不动）
  const startWidths = cells.map((c) => Math.round(c.getBoundingClientRect().width))
  const startW = startWidths[colIndex] ?? MIN_COL_WIDTH
  const startTotal = startWidths.reduce((a, b) => a + b, 0)
  const cols = ensureCols(table, cells.length)
  applyWidths(table, startWidths)

  const startX = e.clientX
  const pointerId = e.pointerId
  try {
    handle.setPointerCapture(pointerId)
  } catch {
    // 合成事件（测试）没有真实 pointerId，捕获不了也能靠 handle 上的监听收到
  }
  handle.classList.add('is-active')
  table.classList.add('is-resizing')
  document.body.classList.add(RESIZING_BODY_CLASS)

  const onMove = (ev: PointerEvent) => {
    const w = Math.max(MIN_COL_WIDTH, Math.round(startW + (ev.clientX - startX)))
    cols[colIndex].style.width = `${w}px`
    table.style.width = `${startTotal + (w - startW)}px`
    store.set(
      key,
      startWidths.map((x, i) => (i === colIndex ? w : x))
    )
  }
  const onEnd = () => {
    handle.removeEventListener('pointermove', onMove)
    handle.removeEventListener('pointerup', onEnd)
    handle.removeEventListener('pointercancel', onEnd)
    try {
      handle.releasePointerCapture(pointerId)
    } catch {
      /* noop */
    }
    handle.classList.remove('is-active')
    table.classList.remove('is-resizing')
    document.body.classList.remove(RESIZING_BODY_CLASS)
  }
  handle.addEventListener('pointermove', onMove)
  handle.addEventListener('pointerup', onEnd)
  handle.addEventListener('pointercancel', onEnd)
}

/**
 * 给 root 里所有 markdown 表格挂上列宽拖拽。
 * 幂等：同一次 DOM 里重复调用不会挂第二个把手（重渲染后是新 DOM，会重新挂）。
 */
export function enhanceTables(root: HTMLElement | null, store: TableWidthStore): void {
  if (!root) return
  const tables = Array.from(root.querySelectorAll<HTMLTableElement>('table'))
  tables.forEach((table, tableIndex) => {
    if (table.dataset.acuTableEnhanced === '1') return
    const cells = headerCells(table)
    if (!cells.length) return
    table.dataset.acuTableEnhanced = '1'
    ensureWrap(table)

    const key = `${tableIndex}|${headerKey(cells)}`
    const saved = store.get(key)
    if (saved && saved.length === cells.length) {
      applyWidths(table, saved)
    }

    cells.forEach((th, colIndex) => {
      if (th.querySelector(`:scope > .${HANDLE_CLASS}`)) return
      const handle = document.createElement('span')
      handle.className = HANDLE_CLASS
      handle.setAttribute('aria-hidden', 'true')
      handle.title = '拖动调整列宽，双击恢复'
      handle.addEventListener('pointerdown', (e) =>
        startResize(e, handle, table, colIndex, key, store)
      )
      // 双击把手：丢掉这张表记住的列宽，恢复自动布局
      handle.addEventListener('dblclick', (e) => {
        e.preventDefault()
        e.stopPropagation()
        store.delete(key)
        resetWidths(table)
      })
      th.appendChild(handle)
    })
  })
}
