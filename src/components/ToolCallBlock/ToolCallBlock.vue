<template>
  <!--
    工具调用块：渲染 LLM 的 function call 及其执行结果。
    - 折叠式：默认收起，点击展开查看参数和结果
    - 状态图标：running 旋转、done 勾、error 叉
    - 工具名 + 参数预览 → 结果（可滚动）

    计划类调用（update_plan / TodoWrite …）例外：它整块渲染成 PlanBlock 清单。
    原始参数 JSON 仍可展开查看，但默认不展开 —— 一坨 JSON 对读计划没用。

    提问类调用（ask_user）同理例外：答完之后整块渲染成只读留档的 AskUserPanel。
    这一轮问答本来就该留在对话里跟着滚，折成一坨 `ask_user {…}` 的 JSON 等于没留。
    还没答（面板正等用户点选）时不渲染，交回普通工具行 —— 那种时刻面板由宿主摆着。
  -->
  <AskUserPanel
    v-if="askUser"
    class="acu-toolcall-askuser"
    :question="askUser.question"
    :options="askUser.options"
    :multiple="askUser.multiple"
    :allow-free-text="askUser.allowFreeText"
    :answers="askUser.answers"
    :labels="askUserLabels"
  />
  <div v-else-if="plan" class="acu-plan-wrap">
    <PlanBlock
      :steps="plan.steps"
      :note="plan.note"
      :status="status"
      :config="planConfig"
    />
    <!-- 原始参数仍然可查：清单是给人看的，JSON 是给排查 / 复制用的 -->
    <details v-if="toolCall.arguments" class="acu-plan-raw">
      <summary>{{ rawLabel }}</summary>
      <pre>{{ formatArgs(toolCall.arguments) }}</pre>
    </details>
  </div>
  <div v-else class="acu-toolcall">
    <button
      type="button"
      class="acu-toolcall-header"
      :class="{ expanded }"
      @click="expanded = !expanded"
    >
      <!-- 状态图标 -->
      <span class="acu-toolcall-status" :class="`is-${status}`">
        <svg v-if="status === 'running'" class="acu-spin" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
        <svg v-else-if="status === 'done'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
        <svg v-else-if="status === 'error'" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
        </svg>
        <!-- 后台运行中：脉冲圆点（不是转圈，也不是勾 —— 这一轮已经返回了，只是进程还活着） -->
        <span v-else-if="status === 'background'" class="acu-toolcall-bgdot" aria-hidden="true">
          <span class="acu-toolcall-bgdot-core" />
        </span>
        <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </span>

      <!-- 工具图标 -->
      <span class="acu-toolcall-icon">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      </span>

      <!-- 工具名 + 参数预览 -->
      <span class="acu-toolcall-name">{{ toolCall.name }}</span>
      <span v-if="toolCall.argsPreview" class="acu-toolcall-args">{{ toolCall.argsPreview }}</span>

      <!-- 展开/收起箭头 -->
      <svg class="acu-toolcall-chevron" :class="{ expanded }" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <!-- 展开内容 -->
    <transition name="acu-toolcall-slide">
      <div v-if="expanded" class="acu-toolcall-body">
        <!-- 参数 -->
        <div v-if="toolCall.arguments" class="acu-toolcall-section">
          <div class="acu-toolcall-section-label">参数</div>
          <pre class="acu-toolcall-pre">{{ formatArgs(toolCall.arguments) }}</pre>
        </div>
        <!-- 结果 -->
        <!-- 命令输出的结果里带 ANSI 转义序列（颜色 / 加粗 / 进度条回写）。
             纯文本插值只会把 ESC 吞掉、留下一堆 `[1m` 尸体，所以交给 AnsiText
             还原成终端里看到的样子；不含转义序列时它走快路径，代价可忽略 -->
        <div v-if="toolCall.result !== undefined" class="acu-toolcall-section">
          <div class="acu-toolcall-section-label">结果</div>
          <pre class="acu-toolcall-pre acu-toolcall-result" :class="`is-${status}`"><AnsiText :text="toolCall.result" /></pre>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { AskUserLabels, PlanConfig, ToolCall, ToolCallStatus } from '@/types'
import { readPlan } from '@/utils/plan'
import { readAskUser } from '@/utils/askUser'
import PlanBlock from '@/components/PlanBlock/PlanBlock.vue'
import AskUserPanel from '@/components/AskUserPanel/AskUserPanel.vue'
import AnsiText from '@/components/AnsiText/AnsiText.vue'

const props = withDefaults(
  defineProps<{
    toolCall: ToolCall
    /** 计划块展示配置（只在 plan 调用上生效） */
    planConfig?: PlanConfig
    /** 提问留档的文案覆盖（只在 ask_user 调用上生效） */
    askUserLabels?: Partial<AskUserLabels>
    /**
     * 后台调用是否自动展开。
     *
     * 默认 `true`：后台命令的价值全在持续滚动的日志上，折着等于没显示。
     * 输入框上方的「后台任务条」传 `false` —— 那里默认整体折叠，先给一行任务名，
     * 想看日志再点开，否则一开条带就把输入框顶走。
     * @default true
     */
    expandBackground?: boolean
  }>(),
  { planConfig: undefined, askUserLabels: undefined, expandBackground: true }
)

const status = computed<ToolCallStatus>(() => props.toolCall.status || 'pending')

// 后台命令默认展开：它的价值全在持续滚动的日志上，折着就等于没显示。
// 初值之外还要 watch —— 卡片创建时状态是 running，变成 background 是在工具返回之后。
// `expandBackground=false` 时整条规则让位（后台任务条里每个条目都要先折着）。
const expanded = ref(status.value === 'background' && props.expandBackground)
watch(status, (s) => {
  if (s === 'background' && props.expandBackground) expanded.value = true
})

/**
 * 计划步骤：宿主挂了 `plan` 就用，没挂就自己从 arguments 解析。
 * 两条路都留着，是因为外部执行器（claude / opencode 的 tool_use）那条链路
 * 只带原始参数，宿主不一定来得及逐个工具名去适配。
 */
const plan = computed(() => readPlan(props.toolCall))

/** 问答留档：ask_user 且已经答完才拿得到（还在等回答时面板由宿主摆着） */
const askUser = computed(() => readAskUser(props.toolCall))

const rawLabel = computed(() => props.planConfig?.labels?.raw || '原始参数')

function formatArgs(args: string): string {
  try {
    return JSON.stringify(JSON.parse(args), null, 2)
  } catch {
    return args
  }
}
</script>

<style lang="scss" scoped>
// 计划调用外面那层：清单 + 可展开的原始参数
.acu-plan-wrap {
  margin: var(--acu-space-1) 0;
}

// 提问留档：面板自带 margin，这里收一档 —— 它夹在工具调用区里，不是独立一块
.acu-toolcall-askuser {
  margin: var(--acu-space-1) 0;
}

.acu-plan-raw {
  margin-top: calc(var(--acu-space-1) * -1 + 2px);
  padding-left: var(--acu-space-2-5);
  font-size: var(--acu-font-size-2xs);
  color: var(--acu-text-muted);

  summary {
    cursor: pointer;
    list-style: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 0;
    user-select: none;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      content: '▸';
      transition: transform var(--acu-duration-fast) var(--acu-easing);
    }
  }

  &[open] summary::before {
    transform: rotate(90deg);
  }

  pre {
    margin: var(--acu-space-1) 0 0;
    padding: var(--acu-space-2) var(--acu-space-2-5);
    background: var(--acu-surface);
    border: 1px solid var(--acu-border);
    border-radius: var(--acu-radius-xs);
    font-family: var(--acu-font-mono);
    font-size: var(--acu-font-size-2xs);
    line-height: var(--acu-line-height-tight);
    white-space: pre-wrap;
    word-break: break-all;
    max-height: 240px;
    overflow-y: auto;
    color: var(--acu-text-secondary);
    @include acu-scrollbar(5px);
  }
}

.acu-toolcall {
  border: 1px solid var(--acu-border);
  border-radius: var(--acu-radius-sm);
  overflow: hidden;
  margin: var(--acu-space-1) 0;
  background: var(--acu-surface);
}

.acu-toolcall-header {
  display: flex;
  align-items: center;
  gap: var(--acu-space-2);
  width: 100%;
  padding: var(--acu-space-1-5) var(--acu-space-2-5);
  border: none;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  font-size: var(--acu-font-size-sm);
  color: var(--acu-text-secondary);
  transition: background var(--acu-duration-fast) var(--acu-easing);

  &:hover {
    background: var(--acu-surface-2);
  }
}

.acu-toolcall-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;

  &.is-running { color: var(--acu-primary); }
  &.is-done { color: var(--acu-success); }
  &.is-error { color: var(--acu-error); }
  &.is-background { color: var(--acu-warning); }
  &.is-pending { color: var(--acu-text-muted); }
}

// 后台运行中的脉冲点：持续呼吸，和 running 的转圈区分开
.acu-toolcall-bgdot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
}

.acu-toolcall-bgdot-core {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  animation: acu-bg-pulse 1.6s ease-in-out infinite;
}

@keyframes acu-bg-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.78); }
}

@media (prefers-reduced-motion: reduce) {
  .acu-toolcall-bgdot-core { animation: none; }
}

.acu-toolcall-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--acu-text-muted);
  flex-shrink: 0;
}

.acu-toolcall-name {
  font-weight: 600;
  color: var(--acu-text);
  font-family: var(--acu-font-mono);
  font-size: var(--acu-font-size-xs);
  flex-shrink: 0;
}

.acu-toolcall-args {
  color: var(--acu-text-muted);
  font-family: var(--acu-font-mono);
  font-size: var(--acu-font-size-xs);
  @include acu-ellipsis(1);
  min-width: 0;
}

.acu-toolcall-chevron {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--acu-text-muted);
  transition: transform var(--acu-duration-fast) var(--acu-easing);

  &.expanded {
    transform: rotate(180deg);
  }
}

.acu-toolcall-body {
  border-top: 1px solid var(--acu-border);
  padding: var(--acu-space-2) var(--acu-space-3);
  background: var(--acu-surface-2);
}

.acu-toolcall-section {
  & + & {
    margin-top: var(--acu-space-2);
  }
}

.acu-toolcall-section-label {
  font-size: var(--acu-font-size-2xs);
  color: var(--acu-text-muted);
  margin-bottom: var(--acu-space-1);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.acu-toolcall-pre {
  margin: 0;
  padding: var(--acu-space-2) var(--acu-space-2-5);
  background: var(--acu-surface);
  border-radius: var(--acu-radius-xs);
  font-family: var(--acu-font-mono);
  font-size: var(--acu-font-size-xs);
  line-height: var(--acu-line-height-tight);
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 300px;
  overflow-y: auto;
  color: var(--acu-text);

  &.is-error {
    color: var(--acu-error);
  }
}

// 动画
.acu-toolcall-slide-enter-active,
.acu-toolcall-slide-leave-active {
  // 折叠动画只需要这几个属性；写成 all 会把子元素的任意样式变化也纳入过渡
  transition: max-height var(--acu-duration-fast) var(--acu-easing),
    opacity var(--acu-duration-fast) var(--acu-easing),
    padding-top var(--acu-duration-fast) var(--acu-easing),
    padding-bottom var(--acu-duration-fast) var(--acu-easing);
  overflow: hidden;
}
.acu-toolcall-slide-enter-from,
.acu-toolcall-slide-leave-to {
  max-height: 0;
  opacity: 0;
  padding-top: 0;
  padding-bottom: 0;
}

// 旋转动画
.acu-spin {
  animation: acu-spin 0.8s linear infinite;
}
@keyframes acu-spin {
  to { transform: rotate(360deg); }
}
</style>
