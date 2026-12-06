<template>
  <!--
    消息侧边条：贴在消息列表左边缘的一条竖直「刻度串」。
    **一轮问答 = 一根短横条**（用户提问开启新的一轮，其后到下一个提问之前的
    消息都算这一轮），条数随对话轮次增长。悬停某根条会浮出「提问 + 回答摘要」，
    点击跳转到那一轮的提问。形态参考 Codex 侧边那组小横条。

    定位契约：本组件是 `position: absolute`，宿主需是定位容器
    （MessageList 已满足）。默认贴左边缘、垂直居中。
  -->
  <div
    v-if="bars.length > 1"
    class="acu-rail"
    :style="{ '--acu-rail-idle': idleOpacity }"
    role="navigation"
    aria-label="对话轮次导航"
    @mouseenter="onRailEnter"
    @mouseleave="onRailLeave"
  >
    <div
      ref="stackRef"
      class="acu-rail-stack"
      :style="{ maxHeight: `${maxHeight}px` }"
      @scroll="onStackScroll"
    >
      <!--
        每一"轮"占**一整行**（高 = 条高 + 间距），视觉上的那根短条只是行内的一根线。
        为什么不是"按钮就是那根 3px 的条"（2026-11-01 用户反馈「可 hover 的区域太小，
        稍微一动就失去 hover」）：3px 的条之间还隔着 10px 的空隙，指针稍微歪一点就
        掉进空隙，浮层跟着闪。整行做命中区之后，竖向上没有任何死区，横向上也吃满
        整条侧栏的宽度（悬停判定和点击目标一起变大），而条的视觉尺寸完全不变。
      -->
      <!--
        v-memo：流式期间 bars 每 token 重建一次，但真正变化的只有「当前那一轮的条宽」。
        不 memo 的话每来一个字都要把 n 根条全部 patch 一遍，开销随轮次线性增长。
      -->
      <button
        v-for="(bar, i) in bars"
        :key="bar.id"
        v-memo="[bar.id, bar.label, bar.width, bar.streaming, bar.id === activeBarId, i === hotIndex, step]"
        type="button"
        class="acu-rail-bar"
        :class="{ 'is-active': bar.id === activeBarId, 'is-streaming': bar.streaming, 'is-hot': i === hotIndex }"
        :style="{ height: `${step}px` }"
        :data-turn-id="bar.id"
        :aria-label="bar.label"
        :aria-current="bar.id === activeBarId ? 'true' : undefined"
        @click="onPick(i)"
        @mouseenter="hotIndex = i"
        @focus="hotIndex = i"
      >
        <span class="acu-rail-mark" :style="{ width: `${bar.width}px`, height: `${barHeight}px` }" />
      </button>
    </div>

    <div v-if="showTooltip && hotTip" class="acu-rail-tip" :style="{ top: `${tipTop}px` }">
      <div v-if="hotTip.question" class="acu-rail-tip-q">{{ hotTip.question }}</div>
      <div class="acu-rail-tip-a">{{ hotTip.answer }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { ChatMessage, MessageRailConfig } from '@/types'

/** 一根条 = 一轮问答 */
interface RailBar {
  /** 该轮的锚点消息 id（提问那条；没有提问时退化为该轮第一条） */
  id: string
  /** aria-label（只取提问开头一小段，见 excerpt） */
  label: string
  width: number
  streaming: boolean
}

const props = withDefaults(
  defineProps<{
    messages: ChatMessage[]
    /** 当前选中（视口中心）的消息 id——组件会解析成它所属的那一轮 */
    activeId?: string | null
    config?: MessageRailConfig
    assistantName?: string
  }>(),
  {
    activeId: null,
    config: undefined,
    assistantName: 'AI'
  }
)

const emit = defineEmits<{
  (e: 'select', message: ChatMessage, turnIndex: number): void
}>()

const cfg = computed<Required<Omit<MessageRailConfig, 'enable'>>>(() => {
  const c = props.config ?? {}
  return {
    align: c.align ?? 'edge',
    widthBy: c.widthBy ?? 'length',
    minWidth: c.minWidth ?? 8,
    maxWidth: c.maxWidth ?? 26,
    barHeight: c.barHeight ?? 3,
    maxGap: c.maxGap ?? 10,
    maxHeight: c.maxHeight ?? 320,
    idleOpacity: c.idleOpacity ?? 0.3,
    showTooltip: c.showTooltip ?? true,
    clickToScroll: c.clickToScroll ?? true
  }
})

const barHeight = computed(() => cfg.value.barHeight)
/** 一行的高度（条 + 间距）——命中区就是这一整行，见模板里的注释 */
const step = computed(() => barHeight.value + gap.value)
const maxHeight = computed(() => cfg.value.maxHeight)
const idleOpacity = computed(() => cfg.value.idleOpacity)
const showTooltip = computed(() => cfg.value.showTooltip)

/** 压平空白 + 截断，浮层里用（只压**一条**消息，且只在悬停时调） */
function plain(m: ChatMessage): string {
  return (m.content || m.reasoning || '').replace(/\s+/g, ' ').trim()
}
function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s
}
/**
 * 条上的 aria-label 摘要。
 *
 * **先截断再压空白**：这个函数每 token 都会为每根条跑一次，直接对全文做 replace
 * 会让开销随会话总字数线性增长（长对话实测单次 2ms+，每帧都在做）。只取开头
 * 一两百字符，成本就是常数。
 */
function excerpt(m: ChatMessage, n: number): string {
  return clip((m.content || '').slice(0, n * 4).replace(/\s+/g, ' ').trim(), n)
}

interface RailTurn {
  anchor: ChatMessage
  /**
   * 这一轮最后一条有正文的 assistant。
   *
   * 只存引用、**不存摘要文本**：摘要每 token 都会变，放进 turns 会让整个 computed 在
   * 流式期间反复拷贝全部历史消息；浮层文案改为 hotTip 里按需算（只有悬停时才读）。
   */
  answerMsg: ChatMessage | null
  /** 这一轮包含的所有消息 id——用来把「视口中心的消息」解析成「哪一轮」 */
  msgIds: string[]
  /** 这一轮的总字数（正文 + 思考按半权计），条宽据此编码 */
  chars: number
  streaming: boolean
}

/**
 * 把消息按「轮」分组：**用户提问开启新的一轮**，其后到下一个提问之前的
 * assistant / system 消息都归入这一轮。
 *
 * 没有提问开头的消息（例如会话最初就是一条 assistant）会自成一「轮」，
 * 这样任何一条消息都必定归属于某一轮，active 判定不会落空。
 */
const turns = computed<RailTurn[]>(() => {
  const list: RailTurn[] = []
  for (const m of props.messages) {
    let t = list[list.length - 1]
    if (m.role === 'user' || !t) {
      t = { anchor: m, answerMsg: null, msgIds: [], chars: 0, streaming: false }
      list.push(t)
    }
    t.msgIds.push(m.id)
    t.chars += (m.content?.length ?? 0) + (m.reasoning?.length ?? 0) * 0.5
    if (m.status === 'streaming' || m.status === 'pending') t.streaming = true
    // 一轮里可能有多条 assistant（工具调用后的续写），取最后一条有内容的
    if (m.role !== 'user' && (m.content || m.reasoning)) t.answerMsg = m
  }
  return list
})

/**
 * 条宽。
 * - `even`：全部等宽（贴 max），节奏整齐，适合只看「聊了几轮」。
 * - `length`：**相对本轮对话归一**——把最短的一轮贴 min、最长的一轮贴 max，
 *   中间按对数插值。
 *
 * 为什么不做「绝对」刻度（例如写死 2000 字封顶）：真实对话里一轮就是几十到几百字，
 * 中文尤其「字少信息多」，绝对刻度会把这些轮次全压在同一小段宽度里 ——
 * 实测 6 轮的长度 64~160 字，绝对刻度只画出 17/18/19 三种宽度，肉眼看不出差别，
 * 「条宽反映篇幅」这个信号等于失效。归一化后同样的数据能铺满 min..max。
 * 代价是跨会话不可比（长短是相对这台对话的），但导航刻度本来就是看**节奏**的。
 */
const widths = computed<number[]>(() => {
  const list = turns.value
  const { widthBy, minWidth, maxWidth } = cfg.value
  if (!list.length) return []
  if (widthBy === 'even') return list.map(() => maxWidth)

  const chars = list.map((t) => Math.max(4, t.chars))
  const lo = Math.min(...chars)
  const hi = Math.max(...chars)
  // 各轮长度几乎一样 → 差异没有意义，统一贴 max 反而更整齐
  if (hi - lo < 1) return list.map(() => maxWidth)

  const llo = Math.log10(lo)
  const span = Math.log10(hi) - llo
  return chars.map((c) => {
    const ratio = Math.min(1, Math.max(0, (Math.log10(c) - llo) / span))
    return Math.round(minWidth + ratio * (maxWidth - minWidth))
  })
})

const bars = computed<RailBar[]>(() =>
  turns.value.map((t, i) => {
    const label = t.anchor.role === 'user' ? excerpt(t.anchor, 40) : ''
    return {
      id: t.anchor.id,
      label: label || `第 ${i + 1} 轮对话`,
      width: widths.value[i] ?? cfg.value.minWidth,
      streaming: t.streaming
    }
  })
)

/** 视口中心那条消息落在哪一轮，就高亮哪一根 */
const activeBarId = computed<string | null>(() => {
  const id = props.activeId
  if (!id) return null
  const hit = turns.value.find((t) => t.msgIds.includes(id))
  return hit?.anchor.id ?? null
})

/**
 * 间距自适应：轮次多时压缩间距，下限 4px。
 * 所以条组总高 = n*(barHeight+gap) - gap，超过 maxHeight 时由条组内部滚动兜底。
 */
const gap = computed(() => {
  const n = bars.value.length
  if (n <= 1) return cfg.value.maxGap
  const { maxGap, maxHeight: mh, barHeight: h } = cfg.value
  const step = (mh - h) / (n - 1)
  return Math.round(Math.min(maxGap, Math.max(4, step - h)))
})

// —— 悬停态 —— //
const hovering = ref(false)
const hotIndex = ref(-1)
const stackRef = ref<HTMLElement | null>(null)
const stackScroll = ref(0)

/**
 * 悬停浮层的文案：只有真的悬停了某根条才去压平正文。
 *
 * 之前浮层文案跟着 turns 每 token 重算，等于每次吐字都把整段会话压一遍空白；
 * 拆出来后静止期间零成本，悬停期间也只处理「那一轮」的两条消息。
 */
const hotTip = computed(() => {
  const i = hotIndex.value
  if (i < 0) return null
  const turn = turns.value[i]
  if (!turn) return null
  const question = turn.anchor.role === 'user' ? clip(plain(turn.anchor), 40) : ''
  const answer = turn.answerMsg
    ? clip(plain(turn.answerMsg), 72)
    : turn.streaming
      ? '正在生成…'
      : '（暂无回答）'
  return { question, answer }
})

/** 浮层的纵坐标 = 该条所在行的中线 - 条组已滚动的距离 */
const tipTop = computed(() => {
  return hotIndex.value * step.value + step.value / 2 - stackScroll.value
})

function onStackScroll() {
  stackScroll.value = stackRef.value?.scrollTop ?? 0
}

/**
 * 悬停的"宽限"：离开侧栏后延迟收起。
 *
 * 侧栏本身只有 38px 宽，指针往右挪一点（想去读浮层）就会先离开元素；
 * 不留宽限的话浮层会在半路消失，手感就是"稍微一动 hover 就没了"。
 * 200ms 足够跨过缝隙，又短到不会让浮层赖着不走。
 */
let leaveTimer: ReturnType<typeof setTimeout> | null = null

function onRailEnter() {
  if (leaveTimer) {
    clearTimeout(leaveTimer)
    leaveTimer = null
  }
  hovering.value = true
}

function onRailLeave() {
  if (leaveTimer) clearTimeout(leaveTimer)
  leaveTimer = setTimeout(() => {
    hovering.value = false
    hotIndex.value = -1
    leaveTimer = null
  }, 200)
}

onBeforeUnmount(() => {
  if (leaveTimer) clearTimeout(leaveTimer)
})

/** 点击 → 跳到这一轮的**提问**处（而不是这条 assistant 回答的中间） */
function onPick(i: number) {
  if (!cfg.value.clickToScroll) return
  const t = turns.value[i]
  if (t) emit('select', t.anchor, i)
}

// —— 当前条自动带回视野（条组内部滚动时） —— //
watch(activeBarId, () => {
  const idx = bars.value.findIndex((b) => b.id === activeBarId.value)
  const el = stackRef.value
  if (idx < 0 || !el) return
  const step = barHeight.value + gap.value
  const top = idx * step
  if (top < el.scrollTop) el.scrollTop = top
  else if (top + step > el.scrollTop + el.clientHeight) {
    el.scrollTop = top + step - el.clientHeight
  }
})

defineExpose({ hovering })
</script>

<style lang="scss" scoped>
.acu-rail {
  position: absolute;
  // 兜底落点：贴对话面板左缘 10px（`align: 'edge'` 的默认站位）。
  // ⚠️ MessageList 量完会注入 inline left 覆盖这里（edge → 10px，gutter → 内容列左 - 40px）。
  // 这里只负责「还没量到」的那一帧，别把定位逻辑重新写回 CSS 公式：
  // 公式假设「内容列 = --acu-max-width 且居中」，宿主把 inner 改全宽时会把条算进内容里。
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: var(--acu-space-1-5);
  border-radius: var(--acu-radius);
}

.acu-rail-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

/*
  一行一轮：命中区是整行（高 = 条高 + 间距，宽 = 最宽那条），
  视觉上只画行内那根 3px 的线。行与行首尾相接，指针在条与条之间移动时不会掉进空隙。
*/
.acu-rail-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
}

.acu-rail-mark {
  display: block;
  border-radius: var(--acu-radius-full);
  background: var(--acu-text-muted);
  // 淡出的是「每一根条」，不是整组：悬停只让指针下那根显形，
  // 其余保持静止态，条串的节奏不被一次性点亮（2026-11-07 用户反馈
  // 「只高亮 hover 上去的当前横条，而不是所有的」）
  opacity: var(--acu-rail-idle, 0.3);
  transition:
    background-color var(--acu-duration) var(--acu-easing),
    opacity var(--acu-duration) var(--acu-easing);

  .acu-rail-bar:hover &,
  .acu-rail-bar.is-hot & {
    background: var(--acu-text-secondary);
    opacity: 1;
  }

  .acu-rail-bar.is-active & {
    // 只换颜色、不动宽度：宽度是数据（这一轮的长度）的编码，
    // 再叠一个 scaleX 会让「这轮更长」这个语义失真。
    // 当前轮常驻满不透明：它是「读到哪」的定位点，淡了就失去参照
    background: var(--acu-primary);
    opacity: 1;
  }

  .acu-rail-bar.is-streaming & {
    // ease-in-out 而非全局 --acu-easing：往返关键帧需要对称曲线才是「呼吸」
    animation: acu-rail-pulse 1.2s ease-in-out infinite;
  }

  // 呼吸动画也写 opacity，会盖掉上面的 1；指针停在这根上时先手停掉，
  // 否则「hover 了却还在闪」，看着像没选中
  .acu-rail-bar.is-streaming:hover &,
  .acu-rail-bar.is-streaming.is-hot & {
    animation: none;
  }
}

// 焦点环画在那根线上：整行 40px 宽的矩形框会显得莫名其妙
.acu-rail-bar:focus-visible .acu-rail-mark {
  @include acu-focus-ring(2px);
}

@keyframes acu-rail-pulse {
  0%,
  100% {
    opacity: 0.35;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .acu-rail-bar.is-streaming .acu-rail-mark {
    animation: none;
  }
}

/* —— 悬停浮层：提问 + 回答摘要 —— */
.acu-rail-tip {
  position: absolute;
  left: 100%;
  margin-left: 8px;

  // 桥：把条与浮层之间那 8px 空隙也算进浮层的命中区。
  // 否则指针想挪过去看摘要时，先掉出 .acu-rail → mouseleave → 浮层消失，
  // 看着就像「稍微一动 hover 就没了」。
  &::before {
    content: '';
    position: absolute;
    right: 100%;
    top: 0;
    bottom: 0;
    width: 8px;
  }
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: max-content;
  min-width: 150px;
  max-width: 260px;
  padding: var(--acu-space-1-5) var(--acu-space-2-5);
  background: var(--acu-text);
  color: var(--acu-bg);
  border-radius: var(--acu-radius-sm);
  font-size: var(--acu-font-size-xs);
  line-height: 1.45;
  // 可悬停：摘要有两行以上，想读完就得能把指针移上去。
  // 配合下面的桥，指针从条挪到浮层这一路都还在 .acu-rail 里，不会触发 mouseleave
  pointer-events: auto;
  z-index: 4;
}

/* 两行都做行数钳制：浮层贴着条走，太长会盖住整屏 */
.acu-rail-tip-q,
.acu-rail-tip-a {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.acu-rail-tip-q {
  -webkit-line-clamp: 2;
  font-weight: 600;
}

.acu-rail-tip-a {
  -webkit-line-clamp: 2;
  opacity: 0.68;
}
</style>
