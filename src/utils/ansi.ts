// ============================================================
// ai-chat-ui · ANSI 转义序列 → 着色片段
//
// 命令类工具（run_command / Bash / shell）的结果是**终端字节流**：颜色、
// 加粗、进度条回写全在里面。原样塞进 <pre> 时 ESC 被浏览器当不可见字符
// 吞掉，屏幕上只剩 `[1m`、`[22m`、`[96m` 这些「尸体」——比不渲染更难看，
// 而且一眼就能看出这工具没处理好。
//
// 这里做了一个**最小终端**：维护行数组 + 光标（row/col），只实现真正会出现
// 在输出里的控制序列（SGR 着色、回车回写、行/屏擦除、光标上下左右）。
// 它不是 xterm 的替代品，目标只有一个：把一次性的命令输出还原成「在终端里
// 看着的样子」，尤其是 `\r` 覆盖写的那一行（进度条）不能变成一串重复行。
//
// 颜色不写死色值：0-15 号调色板吐 `var(--acu-ansi-N)`，由主题变量决定深浅
// 两套色板（见 styles/theme.scss）。256 色 / truecolor 才落到具体 #rrggbb。
// ============================================================

/** 一段带样式的文本。连续的同样式文本会合并成一段，DOM 节点数才压得住 */
export interface AnsiSegment {
  text: string
  /** 前景色：调色板序号 0-15，或 #rrggbb（256 色 / truecolor） */
  fg?: number | string
  /** 背景色：同上 */
  bg?: number | string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  /** SGR 7 反显：渲染时前景背景互换 */
  inverse?: boolean
}

interface Style {
  fg?: number | string
  bg?: number | string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  inverse?: boolean
}

const ESC = '\u001b'
const BEL = '\u0007'
/** 制表位间隔（终端默认 8 列） */
const TAB_WIDTH = 8

/**
 * 这段文本是否需要走终端还原。
 *
 * 除了 ESC，`\r` 和 `\b` 也算：HTML 解析时孤立回车会被规范化成换行，
 * 一行进度条会凭空多出几行，必须先把光标语义吃掉。
 */
export function hasAnsiCodes(text: string): boolean {
  return typeof text === 'string' && /[\u001b\u009b\u0007\r\b]/.test(text)
}

/** 终端字节流 → 着色片段（含 `\n` 分隔段） */
export function ansiToSegments(input: string): AnsiSegment[] {
  if (!input) return []
  if (!hasAnsiCodes(input)) return [{ text: input }]

  const lines: AnsiSegment[][] = [[]]
  // 与 lines 同步的行宽（可见字符数）。光标覆盖写要靠它判断「够不够写」
  const widths: number[] = [0]
  let row = 0
  let col = 0
  let style: Style = {}

  const ensureRow = (r: number) => {
    while (lines.length <= r) {
      lines.push([])
      widths.push(0)
    }
  }

  const sameStyle = (seg: AnsiSegment) =>
    seg.fg === style.fg &&
    seg.bg === style.bg &&
    !!seg.bold === !!style.bold &&
    !!seg.dim === !!style.dim &&
    !!seg.italic === !!style.italic &&
    !!seg.underline === !!style.underline &&
    !!seg.strike === !!style.strike &&
    !!seg.inverse === !!style.inverse

  const append = (text: string) => {
    const line = lines[row]
    const last = line[line.length - 1]
    if (last && sameStyle(last)) {
      last.text += text
      return
    }
    line.push({ ...style, text })
  }

  /** 把某行从 at 列之后的内容砍掉（覆盖写 / 擦除行尾都靠它） */
  const truncate = (r: number, at: number) => {
    if (at >= widths[r]) return
    const line = lines[r]
    let acc = 0
    for (let i = 0; i < line.length; i += 1) {
      const seg = line[i]
      const end = acc + seg.text.length
      if (end <= at) {
        acc = end
        continue
      }
      const keep = at - acc
      if (keep > 0) {
        seg.text = seg.text.slice(0, keep)
        line.length = i + 1
      } else {
        line.length = i
      }
      break
    }
    widths[r] = at
  }

  /**
   * 覆盖写一个字符（光标落在行中间时）。
   *
   * 终端里回车之后接着写的字只盖住「自己那一格」，行尾剩下的内容留着 ——
   * `abc\rXY` 的结果是 `XYc`，不是 `XY`。所以这里不能整行截断：截断是擦除
   * （`ESC[K`）的语义，不是写入的语义。踩过一次，`abc\rXY` 少了一个 c。
   */
  const overwriteChar = (ch: string) => {
    const line = lines[row]
    let acc = 0
    for (let i = 0; i < line.length; i += 1) {
      const seg = line[i]
      const start = acc
      const end = acc + seg.text.length
      acc = end
      if (col < start || col >= end) continue
      const offset = col - start
      const pieces: AnsiSegment[] = []
      const before = seg.text.slice(0, offset)
      const after = seg.text.slice(offset + 1)
      if (before) pieces.push({ ...seg, text: before })
      pieces.push({ ...style, text: ch })
      if (after) pieces.push({ ...seg, text: after })
      line.splice(i, 1, ...pieces)
      return
    }
  }

  const writeChar = (ch: string) => {
    ensureRow(row)
    if (col < widths[row]) {
      overwriteChar(ch)
      col += 1
      return
    }
    if (col > widths[row]) {
      // 光标跳过了行尾：终端里那段就是空格，不补的话后面的字会整体左移
      append(' '.repeat(col - widths[row]))
    }
    append(ch)
    widths[row] = col + 1
    col += 1
  }

  const eraseLine = (mode: number) => {
    if (mode === 0) {
      truncate(row, col)
    } else if (mode === 2) {
      lines[row] = []
      widths[row] = 0
    }
    // mode 1（擦到行首）实测输出里几乎不出现，留空比写错安全
  }

  const eraseDisplay = (mode: number) => {
    if (mode === 0) {
      truncate(row, col)
      lines.length = row + 1
      widths.length = row + 1
    } else if (mode === 1) {
      for (let r = 0; r < row; r += 1) {
        lines[r] = []
        widths[r] = 0
      }
    } else {
      for (let r = 0; r < lines.length; r += 1) {
        lines[r] = []
        widths[r] = 0
      }
    }
  }

  const setColor = (slot: 'fg' | 'bg', value: number | string | undefined) => {
    if (value === undefined) delete style[slot]
    else style[slot] = value
  }

  const applySgr = (nums: number[]) => {
    if (nums.length === 0) {
      style = {}
      return
    }
    for (let i = 0; i < nums.length; i += 1) {
      const n = nums[i]
      if (n === 0) {
        style = {}
      } else if (n === 1) {
        style.bold = true
      } else if (n === 2) {
        style.dim = true
      } else if (n === 3) {
        style.italic = true
      } else if (n === 4) {
        style.underline = true
      } else if (n === 7) {
        style.inverse = true
      } else if (n === 9) {
        style.strike = true
      } else if (n === 22) {
        style.bold = false
        style.dim = false
      } else if (n === 23) {
        style.italic = false
      } else if (n === 24) {
        style.underline = false
      } else if (n === 27) {
        style.inverse = false
      } else if (n === 29) {
        style.strike = false
      } else if (n === 39) {
        setColor('fg', undefined)
      } else if (n === 49) {
        setColor('bg', undefined)
      } else if (n >= 30 && n <= 37) {
        style.fg = n - 30
      } else if (n >= 40 && n <= 47) {
        style.bg = n - 40
      } else if (n >= 90 && n <= 97) {
        style.fg = n - 90 + 8
      } else if (n >= 100 && n <= 107) {
        style.bg = n - 100 + 8
      } else if (n === 38 || n === 48) {
        // 扩展色：38;5;N（256 色）或 38;2;R;G;B（truecolor）
        const slot = n === 38 ? 'fg' : 'bg'
        const mode = nums[i + 1]
        if (mode === 5) {
          const idx = nums[i + 2]
          if (Number.isFinite(idx)) {
            setColor(slot, palette256(idx))
            i += 2
          } else {
            i += 1
          }
        } else if (mode === 2) {
          const [r, g, b] = [nums[i + 2], nums[i + 3], nums[i + 4]]
          if ([r, g, b].every(Number.isFinite)) {
            setColor(slot, rgbToHex(r, g, b))
            i += 4
          } else {
            i += 1
          }
        } else {
          i += 1
        }
      }
      // 其余（5 闪烁 / 8 隐藏 / 53 上划线…）一律忽略：对话里的命令输出用不上
    }
  }

  const applyCsi = (rawParams: string, final: string) => {
    // 私有模式（?25l 隐藏光标之类）只需把前缀剥掉，参数照样是数字
    const clean = rawParams.replace(/^[?>=!]/, '')
    const nums = clean === '' ? [] : clean.split(';').map((p) => (p === '' ? 0 : Number(p)))
    const step = Math.max(1, nums[0] || 1)
    switch (final) {
      case 'm':
        applySgr(nums)
        break
      case 'K':
        eraseLine(nums[0] ?? 0)
        break
      case 'J':
        eraseDisplay(nums[0] ?? 0)
        break
      case 'A':
        row = Math.max(0, row - step)
        break
      case 'B':
        row += step
        ensureRow(row)
        break
      case 'C':
        col += step
        break
      case 'D':
        col = Math.max(0, col - step)
        break
      case 'E':
        row += step
        ensureRow(row)
        col = 0
        break
      case 'F':
        row = Math.max(0, row - step)
        col = 0
        break
      case 'G':
        col = Math.max(0, (nums[0] || 1) - 1)
        break
      case 'H':
      case 'f':
        row = Math.max(0, (nums[0] || 1) - 1)
        col = Math.max(0, (nums[1] || 1) - 1)
        ensureRow(row)
        break
      default:
        // 设置滚动区、切换备用屏… 对一次性的命令输出没有意义
        break
    }
  }

  let i = 0
  while (i < input.length) {
    const ch = input[i]

    if (ch === ESC || ch === '\u009b') {
      // 单字节 CSI（0x9b）等价于 ESC [，老式输出里偶有出现
      const csiStart = ch === '\u009b' ? i + 1 : i + 1
      const next = ch === '\u009b' ? '[' : input[i + 1]

      if (next === '[') {
        let j = csiStart + 1
        while (j < input.length) {
          const code = input.charCodeAt(j)
          if (code >= 0x40 && code <= 0x7e) break
          j += 1
        }
        // 序列被截断（输出正好切在一半）：丢掉这一截，别把 ESC 漏进正文
        if (j >= input.length) break
        applyCsi(input.slice(csiStart + 1, j), input[j])
        i = j + 1
        continue
      }

      if (next === ']') {
        // OSC（窗口标题、超链接）：吞到 BEL 或 ST 为止
        let j = csiStart + 1
        while (j < input.length && input[j] !== BEL && !(input[j] === ESC && input[j + 1] === '\\')) {
          j += 1
        }
        i = input[j] === ESC ? j + 2 : j + 1
        continue
      }

      // 其余 ESC 双字节序列（选字符集、单次移位）：整段吞掉
      i += 2
      continue
    }

    if (ch === '\n') {
      row += 1
      ensureRow(row)
      col = 0
      i += 1
      continue
    }
    if (ch === '\r') {
      // 回车 = 光标回行首，接着写就是覆盖。进度条全靠这一条
      col = 0
      i += 1
      continue
    }
    if (ch === '\b') {
      col = Math.max(0, col - 1)
      i += 1
      continue
    }
    if (ch === '\t') {
      // 终端制表位：补到下一个 8 的倍数
      const target = Math.floor(col / TAB_WIDTH) * TAB_WIDTH + TAB_WIDTH
      while (col < target) writeChar(' ')
      i += 1
      continue
    }
    const code = ch.charCodeAt(0)
    if (code < 0x20) {
      // BEL 与其余控制字符：不可见，直接丢
      i += 1
      continue
    }

    writeChar(ch)
    i += 1
  }

  const out: AnsiSegment[] = []
  for (let r = 0; r < lines.length; r += 1) {
    if (r > 0) out.push({ text: '\n' })
    for (const seg of lines[r]) out.push(seg)
    // 行尾空格是光标跳位补出来的，没有语义，去掉省得复制时一堆尾随空白
    const tail = out[out.length - 1]
    if (tail && tail.text) tail.text = tail.text.replace(/[ ]+$/, '')
  }
  return out.filter((s) => s.text !== '')
}

/**
 * 片段的行内样式。
 *
 * 0-15 号走主题变量（`--acu-ansi-N`），深色/浅色各自一套色板；
 * 256 色与 truecolor 是算出来的具体色值，没有可换肤的余地。
 */
export function ansiSegmentStyle(seg: AnsiSegment): Record<string, string | number> | undefined {
  const style: Record<string, string | number> = {}
  const fg = colorCss(seg.fg)
  const bg = colorCss(seg.bg)

  if (seg.inverse) {
    // 反显：前景背景互换。缺省的一侧回落到正文色 / 面板底色
    style.color = 'var(--acu-surface)'
    style.background = bg ?? fg ?? 'var(--acu-text)'
  } else {
    if (fg) style.color = fg
    if (bg) style.background = bg
  }

  if (seg.bold) style.fontWeight = 600
  // 终端 dim 是「把字压暗」，这里有主题色兜着，用透明度实现最稳
  if (seg.dim) style.opacity = 0.65
  if (seg.italic) style.fontStyle = 'italic'

  const deco: string[] = []
  if (seg.underline) deco.push('underline')
  if (seg.strike) deco.push('line-through')
  if (deco.length) style.textDecoration = deco.join(' ')

  return Object.keys(style).length > 0 ? style : undefined
}

function colorCss(color: number | string | undefined): string | undefined {
  if (color === undefined) return undefined
  return typeof color === 'number' ? `var(--acu-ansi-${color})` : color
}

/** 256 色索引 → 调色板序号或 #rrggbb */
function palette256(index: number): number | string {
  if (index < 16) return index
  if (index >= 232) {
    const v = 8 + (index - 232) * 10
    return rgbToHex(v, v, v)
  }
  // 16-231：6×6×6 色立方，每级 0/95/135/175/215/255
  const n = index - 16
  const level = (v: number) => (v === 0 ? 0 : 55 + v * 40)
  return rgbToHex(level(Math.floor(n / 36)), level(Math.floor((n % 36) / 6)), level(n % 6))
}

function rgbToHex(r: number, g: number, b: number): string {
  const hex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}
