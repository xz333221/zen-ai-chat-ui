<template>
  <!--
    消息列表。
    - 流式输出时自动滚动到底部（仅当用户已在底部附近，避免打断阅读）
    - 提供"回到底部"浮动按钮
    - 可选：渲染追问建议（每条 assistant 完成后，调用 followupProvider 或取静态 followupItems）
  -->
  <div ref="wrapRef" class="acu-message-list-wrap">
    <div ref="scrollRef" class="acu-message-list" @scroll="handleScroll">
      <div ref="innerRef" class="acu-message-list-inner">
        <template v-for="msg in messages" :key="msg.id">
          <MessageBubble
            :message="msg"
            :assistant-name="assistantName"
            :assistant-avatar="assistantAvatar"
            :user-avatar="userAvatar"
            :show-avatar="showAvatar"
            :tool-calls-config="toolCallsConfig"
            :plan-config="planConfig"
            :ask-user-labels="askUserLabels"
            :file-changes-labels="fileChangesLabels"
            :show-file-changes="fileChangesPosition !== 'session'"
            :file-changes-open-mode="fileChangesOpenMode"
            :file-changes-default-collapsed="fileChangesDefaultCollapsed"
            :thinking-config="thinkingConfig"
            :summary-config="summaryConfig"
            :actions-config="actionsConfig"
            :message-meta-config="messageMetaConfig"
            :is-last-assistant="msg.id === lastAssistantId"
            @retry="(m) => $emit('retry', m)"
          />
          <!-- 追问建议：assistant 气泡下方独立区域（豆包风格） -->
          <FollowupSuggestions
            v-if="shouldRenderFollowup(msg)"
            :items="followupMap[msg.id]?.items ?? []"
            :title="followupTitle"
            :loading="followupMap[msg.id]?.loading ?? false"
            @select="(q) => $emit('followup-select', q, msg)"
          />
        </template>

        <!--
          会话级文件改动：整段对话改过的文件汇总成一份，挂在消息末尾。
          默认不走这里 —— 清单跟着每条回复走（见 MessageBubble）；
          传 `fileChangesPosition="session"` 时才在末尾再汇总一份。
        -->
        <FileChangeList
          v-if="sessionFileChanges.length"
          class="acu-session-filechanges"
          :changes="sessionFileChanges"
          :labels="fileChangesLabels"
          :open-mode="fileChangesOpenMode"
          :default-collapsed="fileChangesDefaultCollapsed"
        />
      </div>

      <transition name="acu-fade">
        <button
          v-show="!atBottom && messages.length > 0"
          type="button"
          class="acu-scroll-btn"
          aria-label="回到底部"
          @click="scrollToBottom(true)"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </transition>
    </div>

    <!-- 侧边消息条：一条消息一根短横条，点击可跳转。
         left 由 MessageList 实测内容列位置后注入（见 measureRailLane）——
         MessageRail 自带的 CSS 公式只是没被量到时的兜底 -->
    <MessageRail
      v-if="railEnabled"
      :messages="messages"
      :active-id="activeMsgId"
      :config="messageRailConfig"
      :assistant-name="assistantName"
      :style="railStyle"
      @select="onRailSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, watch, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import type {
  AskUserLabels,
  ChatMessage,
  FileChange,
  FileChangeLabels,
  FileChangeOpenMode,
  FileChangePosition,
  PresetQuestion,
  FollowupConfig,
  ToolCallsConfig,
  PlanConfig,
  ThinkingConfig,
  SummaryConfig,
  MessageActionsConfig,
  MessageMetaConfig,
  MessageRailConfig
} from '@/types'
import MessageBubble from '@/components/MessageBubble/MessageBubble.vue'
import FollowupSuggestions from '@/components/FollowupSuggestions/FollowupSuggestions.vue'
import MessageRail from '@/components/MessageRail/MessageRail.vue'
import FileChangeList from '@/components/FileChangeList/FileChangeList.vue'
import { collectFileChanges } from '@/utils/fileChange'

interface PerMessageFollowup {
  items: PresetQuestion[]
  loading: boolean
}

const props = withDefaults(
  defineProps<{
    messages: ChatMessage[]
    assistantName?: string
    assistantAvatar?: string
    userAvatar?: string
    showAvatar?: boolean
    /** 追问配置（数组或对象）。为 undefined/不传时关闭追问 */
    followup?: FollowupConfig | PresetQuestion[]
    /** 工具调用展示配置（默认多个调用折叠成组、只展示最新一个） */
    toolCallsConfig?: ToolCallsConfig
    /** 计划块展示配置（计划类工具调用的标题 / 进度 / 文案） */
    planConfig?: PlanConfig
    /** 提问留档的文案覆盖（ask_user 答完之后那块的文案） */
    askUserLabels?: Partial<AskUserLabels>
    /** 文件改动清单的文案覆盖（哪些文件被改了那块） */
    fileChangesLabels?: FileChangeLabels
    /**
     * 文件改动清单挂在哪儿：
     * - `message`：每条 assistant 气泡末尾各自一份（默认）—— 改动跟着那一轮走
     * - `session`：整段会话汇总，挂在消息列表末尾
     * @default 'message'
     */
    fileChangesPosition?: FileChangePosition
    /**
     * 点开文件时 diff 放哪儿
     * @default 'drawer'
     */
    fileChangesOpenMode?: FileChangeOpenMode
    /**
     * 文件改动清单初始是否收起
     * @default true
     */
    fileChangesDefaultCollapsed?: boolean
    /** 思考块展示配置（默认正文超高后内部滚动） */
    thinkingConfig?: ThinkingConfig
    /** 阶段摘要展示配置（文案覆盖） */
    summaryConfig?: SummaryConfig
    /** 气泡下方操作栏配置（复制 / 重新生成） */
    actionsConfig?: MessageActionsConfig
    /** 元信息行配置（耗时 / token 用量 / 时间） */
    messageMetaConfig?: MessageMetaConfig
    /** 侧边消息条配置（一条消息一根短横条） */
    messageRailConfig?: MessageRailConfig
  }>(),
  {
    assistantName: 'AI 助手',
    assistantAvatar: '',
    userAvatar: '',
    showAvatar: true,
    followup: undefined,
    toolCallsConfig: undefined,
    planConfig: undefined,
    askUserLabels: undefined,
    fileChangesLabels: undefined,
    fileChangesPosition: 'message',
    fileChangesOpenMode: 'drawer',
    fileChangesDefaultCollapsed: true,
    thinkingConfig: undefined,
    summaryConfig: undefined,
    actionsConfig: undefined,
    messageMetaConfig: undefined,
    messageRailConfig: undefined
  }
)

const emit = defineEmits<{
  (e: 'retry', message: ChatMessage): void
  (e: 'followup-select', question: PresetQuestion, source: ChatMessage): void
}>()
// emit 通过 setup 自动暴露到模板的 $emit（保留 defineEmits 用于类型推断与文档）
void emit

// —— 追问：把入参归一为 config —— //
const followupConfig = computed<FollowupConfig | undefined>(() => {
  if (!props.followup) return undefined
  if (Array.isArray(props.followup)) {
    return { items: props.followup, mode: 'latest', autoSend: true }
  }
  return props.followup
})

const followupTitle = computed(
  () => followupConfig.value?.title ?? '继续追问'
)

const followupMode = computed<'after-answer' | 'latest'>(
  () => followupConfig.value?.mode ?? 'latest'
)

const showDuringStreaming = computed<boolean>(
  () => followupConfig.value?.showDuringStreaming ?? false
)

// —— 追问映射：messageId -> { items, loading } —— //
const followupMap = reactive<Record<string, PerMessageFollowup>>({})

// 已完成 assistant 的 id 集合（用于 mode='latest' 时定位最近一条）
const lastDoneAssistantId = computed<string | null>(() => {
  for (let i = props.messages.length - 1; i >= 0; i--) {
    const m = props.messages[i]
    if (m.role === 'assistant' && m.status === 'done') return m.id
  }
  return null
})

/** 最后一条 assistant 消息 id（「重新生成」按钮默认只挂在这一条上） */
const lastAssistantId = computed<string | null>(() => {
  for (let i = props.messages.length - 1; i >= 0; i--) {
    if (props.messages[i].role === 'assistant') return props.messages[i].id
  }
  return null
})

/**
 * 整段会话改过的文件（按路径合并）。
 *
 * 合并口径与 `collectFileChanges` 一致：同一文件多轮改动计数相加、patch 拼接，
 * 只留一行 —— 否则「改了 8 次的同一个文件」会在末尾列 8 遍。
 * `position === 'message'` 时不算（各气泡自己渲染），省掉这轮遍历。
 */
const sessionFileChanges = computed<FileChange[]>(() => {
  if (props.fileChangesPosition !== 'session') return []
  const merged = new Map<string, FileChange>()
  for (const message of props.messages) {
    if (message.role !== 'assistant') continue
    for (const change of collectFileChanges(message.toolCalls)) {
      const key = change.path.replace(/\\/g, '/')
      const prev = merged.get(key)
      if (!prev) {
        merged.set(key, { ...change })
        continue
      }
      prev.added = (prev.added || 0) + (change.added || 0)
      prev.removed = (prev.removed || 0) + (change.removed || 0)
      // 只要出现过整文件写入，就保留「整体写入」的说明（比 edit 更接近用户理解）
      if (change.kind === 'create') prev.kind = 'create'
      else if (change.kind === 'write' && prev.kind !== 'create') prev.kind = 'write'
      if (change.patch) prev.patch = prev.patch ? `${prev.patch}\n${change.patch}` : change.patch
    }
  }
  return Array.from(merged.values())
})

// 该消息是否应该展示追问（暴露给模板）
function shouldRenderFollowup(msg: ChatMessage): boolean {
  if (msg.role !== 'assistant') return false
  if (msg.status === 'error') return false
  if (msg.status === 'streaming' || msg.status === 'pending') {
    return showDuringStreaming.value
  }
  if (followupMode.value === 'latest') {
    return msg.id === lastDoneAssistantId.value
  }
  // after-answer：所有已完成的 assistant 都展示
  return msg.status === 'done'
}

/** 调 provider 拿追问；带 token 防过期覆盖 */
let runToken = 0

async function runProviderFor(msg: ChatMessage) {
  const cfg = followupConfig.value
  if (!cfg || typeof cfg.provider !== 'function') return

  // 静态 items 优先（与 provider 二选一）
  if (cfg.items && cfg.items.length) {
    followupMap[msg.id] = { items: cfg.items, loading: false }
    return
  }

  const myToken = ++runToken
  followupMap[msg.id] = { items: [], loading: true }
  try {
    const result = await cfg.provider(msg, props.messages)
    // 若期间被新调用/消息列表更新打断，丢弃结果
    if (myToken !== runToken) return
    const list = Array.isArray(result) ? result : []
    followupMap[msg.id] = { items: list, loading: false }
  } catch (e) {
    if (myToken !== runToken) return
    followupMap[msg.id] = { items: [], loading: false }
    // 静默失败：provider 报错不打扰用户；用户可自行刷新或换源
    // eslint-disable-next-line no-console
    console.warn('[ai-chat-ui] followup provider error:', e)
  }
}

// 监听消息列表变化：给新完成的 assistant 触发追问。
// 签名里**不放 content.length**：流式期间每来一个字都会变，会让这个 watcher 每 token
// 把整段会话遍历一遍。追问只关心「有没有新的 done」，状态变化才需要重算。
watch(
  () => {
    const last = props.messages[props.messages.length - 1]
    return (
      `${props.messages.length}:${last?.id ?? ''}:${lastDoneAssistantId.value ?? ''}:` +
      props.messages.map((m) => (m.role === 'assistant' ? (m.status ?? '') : '')).join(',')
    )
  },
  () => {
    recomputeFollowups()
  },
  { immediate: true }
)

/** 清理不再展示的追问（mode='latest' 时切到新的 done，清掉旧的） */
function cleanup() {
  const keep = new Set<string>()
  for (const m of props.messages) {
    if (shouldRenderFollowup(m)) keep.add(m.id)
  }
  for (const id of Object.keys(followupMap)) {
    if (!keep.has(id)) delete followupMap[id]
  }
}

/** 按当前 followupConfig + messages 重新计算 followupMap */
function recomputeFollowups() {
  const cfg = followupConfig.value
  if (!cfg) {
    for (const k of Object.keys(followupMap)) delete followupMap[k]
    return
  }
  if (cfg.items && cfg.items.length) {
    for (const m of props.messages) {
      if (shouldRenderFollowup(m)) {
        followupMap[m.id] = { items: cfg.items, loading: false }
      }
    }
    cleanup()
    return
  }
  if (typeof cfg.provider === 'function') {
    for (const m of props.messages) {
      if (shouldRenderFollowup(m) && !followupMap[m.id]) {
        runProviderFor(m)
      }
    }
    cleanup()
  }
}

// followup 入参整体变化时：清空映射 + 用新 config 立即重算一次
watch(
  () => props.followup,
  () => {
    for (const k of Object.keys(followupMap)) delete followupMap[k]
    runToken++ // 取消进行中的 provider
    // 立即按新配置重算（否则静态 items 切换后不会立刻出现）
    recomputeFollowups()
  }
)

// —— 滚动逻辑 —— //
const scrollRef = ref<HTMLElement | null>(null)
const innerRef = ref<HTMLElement | null>(null)
const atBottom = ref(true)
const THRESHOLD = 80

// —— 侧边消息条 —— //
const railEnabled = computed(() => props.messageRailConfig?.enable === true)
/** 视口中心所在的消息 id（侧边条据此高亮） */
const activeMsgId = ref<string | null>(null)

// —— 侧边条的车道（lane）——
//
// 条要站在内容列**左边**的空白里，但"内容列在哪"不能靠 --acu-max-width 的公式假设：
// 宿主随时可能把 inner 覆盖成全宽（zen-gitsync 的任务对话流就是 max-width:100%），
// 公式（50% - max/2 - 40px）会把自己算进内容里 —— 实测任务执行弹窗里条压进内容 60px，
// 正好盖住「思考」块和工具行（2026-10-08 用户截图）。
//
// 所以量真实的 inner 左边缘，按"放不放得下"分两种情况：
//   · 放得下（列左侧空白 ≥ 46px）→ 条站在 列左-40px 处，车道 0，与旧公式同位
//   · 放不下 → 撑出一条车道：消息列 / 输入框 / 提问面板的左 padding 一起加上它，
//     条退到 6px。车道变量（--acu-rail-lane）挂在 .acu-chat 上，footer / question
//     才能一起让位（MessageList 够不到它们的样式，只能从祖先下发变量）。
//
// 2026-11-01 起默认改成 `align: 'edge'`：条贴**对话面板**左缘（10px），不再跟着内容列走。
// 起因是宽面板下内容列居中（920px 上限），条被顶到面板中间偏左、看着像脱离了面板结构
// （用户截图）。贴边后位置是恒定的，窄面板同样交给车道去让位。
const wrapRef = ref<HTMLElement | null>(null)
const railLanePx = ref(0)
const railLeftPx = ref<number | null>(null)
let railRO: ResizeObserver | null = null

/** 条的右缘到内容列左缘的设计间距（沿用旧公式的 40px：最宽条 26 + 组件内边距 12 + 2） */
const RAIL_CLEARANCE = 40
const RAIL_MIN_LEFT = 6
/** `align: 'edge'` 时条离面板左缘的距离 */
const RAIL_EDGE_INSET = 10
/** 真的挤到内容上时，车道额外留的呼吸位 */
const RAIL_LANE_GAP = 8

const railStyle = computed(() =>
  railLeftPx.value === null ? undefined : { left: `${railLeftPx.value}px` }
)

/** 车道变量要挂在 footer / question 的共同祖先上；单独用 MessageList 时退回自身 */
function syncLaneVar(px: number) {
  // `closest` 的返回类型是 Element，`.style` 只在 HTMLElement 上 —— 显式带上泛型，
  // 否则 dts 那一步会报 TS2339（`.acu-chat` 本来就一定是 HTMLElement）
  const host = wrapRef.value?.closest<HTMLElement>('.acu-chat') || wrapRef.value
  host?.style.setProperty('--acu-rail-lane', `${px}px`)
}

function measureRailLane() {
  const wrap = wrapRef.value
  if (!wrap) return
  // ⚠️ 不能拿 `railRef.value.$el`：MessageRail 的根节点是 `v-if="bars.length > 1"`
  // + 模板开头有注释，条不渲染时 $el 是个**注释节点**（没有 getBoundingClientRect），
  // 一量就抛 `rail.getBoundingClientRect is not a function`，之后 railLeft 永远量不到，
  // 内联 left 也就永远不生效（只有 CSS 兜底公式在起作用）。直接查 DOM。
  const rail = wrap.querySelector<HTMLElement>('.acu-rail')
  const inner = wrap.querySelector<HTMLElement>('.acu-message-list-inner')
  if (!railEnabled.value || !rail || !inner) {
    // 条不在（未启用 / 只有 ≤1 轮）：车道归零，别把上一轮的让位残留在输入框上
    railLeftPx.value = null
    if (railLanePx.value !== 0) {
      railLanePx.value = 0
      syncLaneVar(0)
    }
    return
  }
  const wrapLeft = wrap.getBoundingClientRect().left
  // 车道本身会把内容列往右推：量「原始位置」要把它减掉，否则量一次缩一次
  const innerLeft0 = inner.getBoundingClientRect().left - wrapLeft - railLanePx.value
  const railWidth = rail.getBoundingClientRect().width || 38
  // 两种站位：贴面板左缘（默认）或跟着内容列（旧行为）
  const railLeft =
    props.messageRailConfig?.align === 'gutter'
      ? Math.max(RAIL_MIN_LEFT, innerLeft0 - RAIL_CLEARANCE)
      : RAIL_EDGE_INSET
  railLeftPx.value = railLeft
  // 只有真的压到内容上才撑车道（roomy 情况保持 2px 设计间距，不动旧几何）
  const overlap = railLeft + railWidth - innerLeft0
  const lane = overlap > 0 ? Math.ceil(overlap + RAIL_LANE_GAP) : 0
  if (lane !== railLanePx.value) {
    railLanePx.value = lane
    syncLaneVar(lane)
  }
}

watch(railEnabled, (on) => {
  if (on) nextTick(() => measureRailLane())
})

// 换站位（edge ↔ gutter）时要重量一次：railLeft 是量出来的，不是 CSS 算的
watch(
  () => props.messageRailConfig?.align,
  () => nextTick(() => measureRailLane())
)

watch(
  () => props.messages.length,
  () => {
    // 轮次增减会让条出现 / 消失，车道跟着重算；行缓存也必须失效
    rowsDirty = true
    nextTick(() => measureRailLane())
  }
)

onMounted(() => {
  if (railEnabled.value && typeof ResizeObserver !== 'undefined' && wrapRef.value) {
    railRO = new ResizeObserver(() => measureRailLane())
    railRO.observe(wrapRef.value)
  }
  nextTick(() => measureRailLane())
})

let contentRO: ResizeObserver | null = null

onBeforeUnmount(() => {
  railRO?.disconnect()
  railRO = null
  contentRO?.disconnect()
  contentRO = null
  if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf)
  if (activeRaf) cancelAnimationFrame(activeRaf)
  // 条没了车道也得撤，不然 footer 的让位会残留
  syncLaneVar(0)
})

/**
 * 消息行的 DOM 缓存。
 *
 * `computeActiveId` 在滚动时每帧都要跑；每次都 querySelectorAll + 逐行取 rect 的话，
 * 开销随消息条数线性增长（长会话滚动 / 流式贴底期间每帧都在做强制布局）。
 * 行元素只在消息增减时重建 —— 流式只改内容，不换行节点。
 */
let rowEls: HTMLElement[] = []
let rowsDirty = true

function rowsForList(el: HTMLElement): HTMLElement[] {
  if (rowsDirty || rowEls.length !== props.messages.length) {
    rowEls = Array.from(el.querySelectorAll<HTMLElement>('[data-msg-id]'))
    rowsDirty = false
  }
  return rowEls
}

/**
 * 以消息列表视口的**垂直中心**为基准，找最后一条跨越中心线的消息。
 * 用 getBoundingClientRect 而不是 offsetTop：前者天然把滚动偏移算进去，
 * 不用关心 offsetParent 是谁。
 */
function computeActiveId() {
  const el = scrollRef.value
  if (!el) return
  const listRect = el.getBoundingClientRect()
  const midY = listRect.top + listRect.height / 2
  let best: string | null = null
  for (const row of rowsForList(el)) {
    if (row.getBoundingClientRect().top <= midY) best = row.dataset.msgId ?? null
    else break
  }
  const next = best ?? props.messages[0]?.id ?? null
  // 值没变就不写：否则滚动每帧都会把 MessageList 整个重渲染一遍
  if (next !== activeMsgId.value) activeMsgId.value = next
}

let activeRaf = 0
/** 滚动事件的「当前轮」计算也合并到每帧一次 */
function scheduleActiveId() {
  if (activeRaf) return
  activeRaf = requestAnimationFrame(() => {
    activeRaf = 0
    computeActiveId()
  })
}

/** 点击侧边条 → 平滑滚动到对应消息 */
function onRailSelect(msg: ChatMessage) {
  const el = scrollRef.value
  if (!el) return
  const id = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(msg.id) : msg.id
  const row = el.querySelector<HTMLElement>(`[data-msg-id="${id}"]`)
  if (!row) return
  // offsetTop 相对 offsetParent（.acu-message-list 自身是定位元素），
  // 正好与 scrollTop 同一基准，不用再叠加 scrollTop
  el.scrollTo({ top: Math.max(0, row.offsetTop - 16), behavior: 'smooth' })
}

let lastAssignedTop: number | null = null

function handleScroll() {
  const el = scrollRef.value
  if (!el) return
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight
  if (distance < THRESHOLD) {
    atBottom.value = true
  } else if (lastAssignedTop === null || Math.abs(el.scrollTop - lastAssignedTop) > 1) {
    // scrollTop 真的离开了上次写入的位置，才是用户主动滚走了；
    // 否则只是内容长高后迟到的旧 scroll 事件，维持原来的贴底跟随状态。
    atBottom.value = false
  } else if (atBottom.value) {
    pinToBottomNow()
  }
  if (railEnabled.value) scheduleActiveId()
}

function scrollToBottom(smooth = false) {
  const el = scrollRef.value
  if (!el) return
  el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  lastAssignedTop = smooth ? null : el.scrollTop
  atBottom.value = true
}

/**
 * 内容增长时的自动贴底：合并到每帧最多一次。
 *
 * 每次读 `scrollHeight` 都会强制同步布局；流式期间 token 往往一帧来好几个，
 * 逐 token 贴底等于一帧做好几次整表重排。长对话里这是「越聊越卡」的直接来源之一。
 */
let autoScrollRaf = 0
function scheduleAutoScroll() {
  if (!atBottom.value || autoScrollRaf) return
  autoScrollRaf = requestAnimationFrame(() => {
    autoScrollRaf = 0
    if (atBottom.value) scrollToBottom(false)
  })
}

function contentSignature(): string {
  const last = props.messages[props.messages.length - 1]
  if (!last) return ''
  // 工具调用数量也算进来：会话末尾的改动清单会在第一个写文件调用后突然出现，
  // 不跟着滚的话它会被挤在视口下面，用户以为「没生效」
  const ss = last.summaries || []
  const lastS = ss.length ? ss[ss.length - 1] : undefined
  const summarySig = `${ss.length}:${lastS ? lastS.text.length : 0}`
  return `${props.messages.length}:${last.id}:${last.content.length}:${last.reasoning?.length ?? 0}:${last.toolCalls?.length ?? 0}:${summarySig}`
}

function pinToBottomNow() {
  const el = scrollRef.value
  if (!el || !atBottom.value) return
  el.scrollTop = el.scrollHeight
  lastAssignedTop = el.scrollTop
}

watch(contentSignature, scheduleAutoScroll)

watch(
  () => props.messages.length,
  () => {
    // 新增消息（含首条）直接滚到底
    nextTick(() => {
      scrollToBottom(false)
      if (railEnabled.value) computeActiveId()
    })
  }
)

watch(railEnabled, (on) => {
  if (on) {
    nextTick(() => {
      computeActiveId()
      measureRailLane()
    })
  }
})

onMounted(() => {
  scrollToBottom(false)
  nextTick(() => computeActiveId())
  // Markdown 50ms 节流渲染、mermaid / 表格异步增高、思考块展开等都会改变内容高度，
  // 仅 watch 字符串长度会在旧 DOM 高度上提前滚完。观察真实内容尺寸，贴底状态下跟着补滚。
  if (typeof ResizeObserver !== 'undefined' && innerRef.value) {
    contentRO = new ResizeObserver(() => pinToBottomNow())
    contentRO.observe(innerRef.value)
  }
})

defineExpose({ scrollToBottom })
</script>

<style lang="scss" scoped>
/* 侧边条要固定在视口内、不随内容滚动，所以必须在滚动容器**外面**，
   这一层负责提供定位上下文；放进 .acu-message-list 里会跟着滚走 */
.acu-message-list-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.acu-message-list {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  // 左右 gutter 打在这一层（滚动容器）而不是 .acu-message-list-inner：
  // inner 带 padding 会让内容列实际只有 max-width - 32 宽，而底部输入框的
  // gutter 在 .acu-chat-footer 上 —— 两边各算各的，输入框的框线会比消息列
  // 每侧多探出 16px。放到外层后内容列即 max-width 本身，和输入框对齐。
  //
  // 左侧在 gutter 之上再叠加 --acu-rail-lane（见 measureRailLane）：容器窄到
  // 侧边条放不下时，整个内容列往右让出一条车道，条就不再压在内容上。
  // 宽容器里车道恒为 0，几何与不开侧边条时完全一致。
  padding: 0 var(--acu-space-4) 0 calc(var(--acu-space-4) + var(--acu-rail-lane, 0px));
  @include acu-scrollbar;

  scroll-behavior: auto;
  // 自己管理贴底跟随，关掉浏览器 scroll anchoring，防止内容长高时浏览器先替我们改了 scrollTop
  overflow-anchor: none;
}

.acu-message-list-inner {
  display: flex;
  flex-direction: column;
  gap: var(--acu-turn-gap);
  max-width: var(--acu-max-width);
  width: 100%;
  margin: 0 auto;
  // 首屏顶部给足 24px：assistant 不再是气泡之后，第一段回答直接顶在容器边上
  // 会显得局促，顶部那口气全靠这段 padding
  padding: var(--acu-space-6) 0 var(--acu-space-6);
}

// 会话末尾的文件改动汇总：一条发丝线把它和上面的对话分开，
// 不加卡片描边 —— 它属于「这一整段会话的收尾」，不是一个独立容器
.acu-session-filechanges {
  margin-top: var(--acu-space-2);
  padding-top: var(--acu-space-3);
  border-top: 1px solid var(--acu-border);
}

.acu-scroll-btn {
  position: sticky;
  bottom: var(--acu-space-3);
  left: 50%;
  transform: translateX(-50%);
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--acu-border);
  background: var(--acu-bg);
  color: var(--acu-text-secondary);
  border-radius: var(--acu-radius-full);
  cursor: pointer;
  box-shadow: var(--acu-shadow);
  transition: color var(--acu-duration) var(--acu-easing),
    border-color var(--acu-duration) var(--acu-easing),
    background-color var(--acu-duration) var(--acu-easing),
    transform var(--acu-duration) var(--acu-easing);
  z-index: 2;
  margin: 0 auto;

  &:hover {
    color: var(--acu-primary);
    border-color: var(--acu-primary);
  }

  &:active {
    transform: translateX(-50%) translateY(1px);
  }
}

.acu-fade-enter-active,
.acu-fade-leave-active {
  transition: opacity var(--acu-duration) var(--acu-easing),
    transform var(--acu-duration) var(--acu-easing);
}
.acu-fade-enter-from,
.acu-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px);
}
</style>
