// Copyright 2026 xzisme
//
// 终端输出（ANSI）解析探针（npm run verify:ansi）
//
// 为什么要有它：命令结果里全是 ESC 序列，解析错了同样安静 —— 用户看到的
// 只是「颜色没了」或者「多出几行重复的进度条」，不会报错。所以把「颜色码
// 还原」「回车覆盖写」「擦行」「光标回退」这几条钉成断言，跑的是真实 dist 产物。
//
// 依赖：先 npm run build

import { ansiToSegments, ansiSegmentStyle, hasAnsiCodes } from '../dist/ai-chat-ui.es.js'

let fail = 0

function check(label, actual, expected) {
  const ok =
    typeof expected === 'object' && expected !== null
      ? JSON.stringify(actual) === JSON.stringify(expected)
      : actual === expected
  if (!ok) fail++
  console.log(
    `${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(30)} ${JSON.stringify(actual)}` +
      (ok ? '' : ` (期望 ${JSON.stringify(expected)})`)
  )
}

/** 片段拼回纯文本：最常用的一条断言，先看「字对不对」再看「样式对不对」 */
const plain = (segs) => segs.map((s) => s.text).join('')

// ① 真实 npm 输出：加粗 + 96 号亮青，都是 SGR，没有光标动作
{
  const segs = ansiToSegments('\u001b[1mnpm\u001b[22m \u001b[96mnotice\u001b[39m')
  check('npm 行·文本', plain(segs), 'npm notice')
  check('npm 行·加粗段', segs[0].bold, true)
  check('npm 行·notice 色号', segs[2].fg, 14)
  check('npm 行·段数', segs.length, 3)
}

// ② 复合 SGR + 全复位
{
  const segs = ansiToSegments('\u001b[1;31ma\u001b[0mb')
  check('复合 SGR·文本', plain(segs), 'ab')
  check('复合 SGR·红色', segs[0].fg, 1)
  check('复合 SGR·加粗', segs[0].bold, true)
  check('全复位·后段无样式', ansiSegmentStyle(segs[1]), undefined)
}

// ③ 回车覆盖写（进度条）：后写的字覆盖行首，行尾保留
{
  check('回车覆盖', plain(ansiToSegments('abc\rXY')), 'XYc')
  check('回车后整行擦除', plain(ansiToSegments('aa\r\u001b[2Kbb')), 'bb')
}

// ④ 光标左移 + 擦到行尾：截断点之后的字必须消失
{
  check('擦行尾', plain(ansiToSegments('abcdef\u001b[3D\u001b[K')), 'abc')
}

// ⑤ 256 色与 truecolor：落到具体色值，不再走调色板变量
{
  check('256 色·红', ansiToSegments('\u001b[38;5;196mX')[0].fg, '#ff0000')
  check('256 色·灰阶', ansiToSegments('\u001b[38;5;232mX')[0].fg, '#080808')
  check('truecolor', ansiToSegments('\u001b[38;2;18;52;86mX')[0].fg, '#123456')
  check('背景色 41', ansiToSegments('\u001b[41mX')[0].bg, 1)
  check('前景复位 39', ansiToSegments('\u001b[31ma\u001b[39mb')[1].fg, undefined)
}

// ⑥ 制表位与光标上移：终端里 tab 补到 8 的倍数，光标上移后覆盖上一行
{
  check('制表位', plain(ansiToSegments('\u001b[31ma\tb')), `a${' '.repeat(7)}b`)
  check('光标上移覆盖', plain(ansiToSegments('a\nb\u001b[1AX')), 'aX\nb')
}

// ⑦ 不该漏进正文的：OSC 标题、被截断的 CSI、其它控制字符
{
  check('OSC 吞掉', plain(ansiToSegments('\u001b]0;title\u0007X')), 'X')
  check('截断 CSI 丢弃', plain(ansiToSegments('abc\u001b[3')), 'abc')
  check('BEL 丢弃', plain(ansiToSegments('a\u0007b')), 'ab')
}

// ⑧ 快路径：没有转义序列时原样返回单段，样式为空
{
  const segs = ansiToSegments('普通文本，无转义')
  check('快路径·段数', segs.length, 1)
  check('快路径·无样式', ansiSegmentStyle(segs[0]), undefined)
  check('hasAnsiCodes·纯文本', hasAnsiCodes('普通文本'), false)
  check('hasAnsiCodes·ESC', hasAnsiCodes('\u001b[1mx'), true)
  check('hasAnsiCodes·裸回车', hasAnsiCodes('a\rb'), true)
}

// ⑨ 同样式相邻片段合并（DOM 节点数压得住），不同样式不合并
{
  check('同段合并', ansiToSegments('\u001b[31mab\u001b[0mcd').length, 2)
  check('跨行不合并', ansiToSegments('\u001b[31ma\nb\u001b[0m').length, 3)
}

// ⑩ 反显：前景背景互换，缺省一侧回落到正文色
{
  const style = ansiSegmentStyle({ text: 'X', inverse: true })
  check('反显·字色', style.color, 'var(--acu-surface)')
  check('反显·底色', style.background, 'var(--acu-text)')
  const withFg = ansiSegmentStyle({ text: 'X', inverse: true, fg: 1 })
  check('反显·用前景色做底', withFg.background, 'var(--acu-ansi-1)')
}

// ⑪ 样式映射：0-15 号走主题变量（可换肤），具体色值原样输出
{
  check('色号 7 走变量', ansiSegmentStyle({ text: 'X', fg: 7 }).color, 'var(--acu-ansi-7)')
  check('具体色值原样', ansiSegmentStyle({ text: 'X', fg: '#abcdef' }).color, '#abcdef')
  check('加粗映射', ansiSegmentStyle({ text: 'X', bold: true }).fontWeight, 600)
  check('下划线 + 删除线', ansiSegmentStyle({ text: 'X', underline: true, strike: true }).textDecoration, 'underline line-through')
}

console.log(`\n${fail === 0 ? '全部通过' : `${fail} 项失败`}`)
process.exit(fail === 0 ? 0 : 1)
