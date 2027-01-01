<template>
  <div class="demo-app" :data-theme="resolvedTheme" :data-acu-color-theme="demoColorTheme">
    <header class="demo-header">
      <div class="demo-brand">
        <ZenMark class="demo-logo" />
        <span class="demo-title">Zen Chat</span>
        <span class="demo-subtitle">组件演示</span>
      </div>
      <div class="demo-actions">
        <button v-if="messages.length" class="demo-btn" title="清空对话" aria-label="清空对话" @click="clearMessages">
          <svg viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg>
        </button>
        <button class="demo-btn" :title="'主题：' + themeLabel" :aria-label="'主题：' + themeLabel" @click="toggleTheme">
          <svg v-if="cfg.theme === 'light'" viewBox="0 0 24 24"><path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z" /></svg>
          <svg v-else-if="cfg.theme === 'dark'" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></svg>
          <svg v-else viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M12 17v3m-4 0h8" /></svg>
        </button>
        <button v-if="showConfig" class="demo-btn" @click="resetConfig">重置配置</button>
        <button
          class="demo-btn demo-settings"
          :class="{ 'demo-btn--on': showConfig }"
          :aria-expanded="showConfig"
          :title="'全部配置（' + TOTAL_FIELDS + ' 项）'"
          @click="showConfig = !showConfig"
        >
          <svg viewBox="0 0 24 24"><path d="M3 7h4m5 0h9M3 17h9m5 0h4" /><circle cx="9.5" cy="7" r="2.5" /><circle cx="14.5" cy="17" r="2.5" /></svg>
          组件配置
        </button>
      </div>
    </header>

    <!--
      全量配置面板：所有对外可配置项都列在这里，按 prop 分组。
      由 SCHEMA 驱动渲染（见 script），加字段只需往 SCHEMA 里补一行，
      面板、计数、重置会一起跟上，不会出现「文档里有、演示里没有」。
    -->
    <section v-if="showConfig" class="demo-config">
      <div class="demo-config-grid">
        <div v-for="g in SCHEMA" :key="g.title" class="demo-config-group">
          <div class="demo-config-group-head">
            <span class="demo-config-group-title">{{ g.title }}</span>
            <code class="demo-config-group-prop">{{ g.prop }}</code>
          </div>
          <p v-if="g.desc" class="demo-config-group-desc">{{ g.desc }}</p>

          <div v-for="f in g.fields" :key="f.key" class="demo-config-row" :data-cfg="f.key">
            <div class="demo-config-top">
              <span class="demo-config-label">{{ f.label }}</span>

              <span class="demo-config-ctrl">
                <input
                  v-if="f.type === 'bool'"
                  v-model="cfg[f.key]"
                  type="checkbox"
                  class="demo-config-check"
                />

                <select v-else-if="f.type === 'enum'" v-model="cfg[f.key]" class="demo-config-select">
                  <option v-for="o in f.options" :key="o.value" :value="o.value">
                    {{ o.label }}
                  </option>
                </select>

                <input
                  v-else-if="f.type === 'number'"
                  v-model.number="cfg[f.key]"
                  type="number"
                  class="demo-config-num"
                  :min="f.min"
                  :max="f.max"
                  :step="f.step ?? 1"
                />

                <span v-else-if="f.type === 'multi'" class="demo-config-multi">
                  <label v-for="o in f.options" :key="o.value" class="demo-config-multi-item">
                    <input
                      type="checkbox"
                      :checked="(cfg[f.key] as string[]).includes(o.value)"
                      @change="toggleMulti(f.key, o.value)"
                    />
                    {{ o.label }}
                  </label>
                </span>

                <template v-else>
                  <input
                    v-model="cfg[f.key]"
                    type="text"
                    class="demo-config-text"
                    :list="f.list ? `cfg-${f.key}` : undefined"
                    :placeholder="f.placeholder"
                  />
                  <datalist v-if="f.list" :id="`cfg-${f.key}`">
                    <option v-for="v in f.list" :key="v" :value="v" />
                  </datalist>
                </template>
              </span>
            </div>

            <div v-if="f.field || f.hint" class="demo-config-sub">
              <code v-if="f.field" class="demo-config-field">{{ f.field }}</code>
              <span v-if="f.hint" class="demo-config-hint">{{ f.hint }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!--
      窄屏分页栏：对话区被挤到放不下时（见 narrowSplit），列表与对话不再并排，
      而是各占一页，由这条页栏负责「现在在哪一页 / 怎么回去」。
      宽屏下整条不渲染，布局和以前完全一样。
    -->
    <div v-if="narrowSplit" class="demo-pagebar">
      <button
        v-if="mobilePane === 'chat'"
        type="button"
        class="demo-pagebar-back"
        @click="mobilePane = 'list'"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        <span>会话列表</span>
      </button>
      <span class="demo-pagebar-title">{{ mobilePane === 'list' ? '会话列表' : activeTitle }}</span>
    </div>

    <!--
      acu-root 不能省：库把盒模型重置（box-sizing: border-box）限定在 .acu-root 子树里，
      是为了不污染宿主。卡片里的列表和常驻输入框都是库组件，少了这一层，
      输入框这种 div 会退回 content-box，宽度 = 100% + padding，横着溢出父容器
      （button / textarea 有浏览器 UA 的 border-box 兜着，所以只有输入框会露馅）。
    -->
    <main
      ref="mainEl"
      class="demo-main acu-root"
      :class="{ 'is-paged': narrowSplit }"
      :data-theme="resolvedTheme"
      :style="{ '--acu-max-width': demoMaxWidth }"
    >
      <!-- 会话列表：宽屏是左侧栏；窄屏分页时与对话区二选一，占满中间区 -->
      <aside
        v-if="showList"
        class="demo-conv"
        :class="{ 'demo-conv--page': narrowSplit, 'is-collapsed': convCollapsed && !narrowSplit }"
      >
        <ConversationList
          :items="convItems"
          :active-id="demoActiveId"
          :compact="cfg.convCompact"
          :collapsible="cfg.convCollapsible && !narrowSplit"
          v-model:collapsed="convCollapsed"
          @select="onConvSelect"
          @new="onConvNew"
          @rename="onConvRename"
          @delete="onConvDelete"
        />
      </aside>

      <!-- 用 v-show 而不是 v-if：切页时对话本身（滚动位置、流式状态）要留着 -->
      <!-- show-input=false：输入框拆到下面常驻，这里只管气泡区 -->
      <ChatContainer
        v-show="showChat"
        :show-input="false"
        :messages="messages"
        :preset-questions="presetQuestions"
        :welcome-title="cfg.welcomeTitle"
        :welcome-description="cfg.welcomeDescription"
        :assistant-name="cfg.assistantName"
        :assistant-avatar="demoAssistantAvatar"
        :user-avatar="demoUserAvatar"
        :show-avatar="cfg.showAvatar"
        :theme="cfg.theme"
        :color-theme="demoColorTheme"
        :question="demoQuestion"
        :question-submitting="questionSubmitting"
        :question-answers="questionAnswers"
        :upload-config="uploadConfig"
        :followup="followup"
        :tool-calls-config="toolCallsConfig"
        :thinking-config="thinkingConfig"
        :actions-config="actionsConfig"
        :message-meta-config="messageMetaConfig"
        :message-rail-config="messageRailConfig"
        :max-width="demoMaxWidth"
        @send="onSend"
        @select="onSelect"
        @retry="onRetry"
        @followup-select="onFollowupSelect"
        @answer="onAnswer"
      />

      <!--
        输入框常驻：对话页、会话列表页都在最下方（VSCode 那种感觉）。
        它被拆到 ChatContainer 外面，所以有两件事得靠外层 .demo-main 兜——
        - 主题：:data-theme（useResolvedTheme 解析，'auto' 才会跟着系统走）
        - 列宽：--acu-max-width；ChatContainer 那份是它自己注入的，这里是给
          拆出来的输入框用的，两处同源，消息列和输入框才会对齐
        好处是全程只有一个实例：列表页 ↔ 对话页来回切，草稿和附件都还在。
      -->
      <div class="demo-composer">
        <!-- 注意 disabled **不再**跟着 busy 走：生成中要能打字排队（这是这个演示的重点）。
             想看禁用态用配置面板的「强制 disabled」。 -->
        <ChatInput
          ref="inputRef"
          :placeholder="inputPlaceholder"
          :color-theme="demoColorTheme"
          :file-space="demoFileSpace"
          :file-spaces="demoFileSpaces"
          @update:file-space="demoFileSpace = $event"
          :disabled="cfg.forceDisabled"
          :generating="busy || cfg.forceGenerating"
          :allow-queue="cfg.queueAllow"
          :queued="queuedMessages"
          :queue-paused="cfg.queuePaused"
          :upload-config="uploadConfig"
          :git-branch="cfg.gitBranch.trim() || undefined"
          :model="cfg.model.trim() || undefined"
          :model-icon="demoModelIcon || undefined"
          :model-options="demoModelOptions"
          :model-value="demoModelValue"
          :model-disabled="cfg.modelDisabled"
          @update:model-value="onModelSelect"
          @send="onSend"
          @stop="onStop"
          @unqueue="onUnqueue"
          @edit-queued="onEditQueued"
          @flush-queued="flushQueued(true)"
        />
      </div>
    </main>

    <!-- 调试浮动按钮（仅调试模式开启时显示） -->
    <button
      v-if="cfg.debug"
      type="button"
      class="demo-debug-fab"
      @click="showDebugModal = true"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" />
      </svg>
      <span>查看数据结构</span>
    </button>

    <!-- 调试模态框 -->
    <div v-if="showDebugModal" class="demo-debug-modal" @click.self="showDebugModal = false">
      <div class="demo-debug-panel">
        <header class="demo-debug-panel-header">
          <div>
            <div class="demo-debug-panel-title">messages 数据结构</div>
            <div class="demo-debug-panel-sub">{{ messages.length }} 条消息 · {{ debugJson.length }} 字符</div>
          </div>
          <div class="demo-debug-panel-actions">
            <button type="button" class="demo-btn" @click="copyDebugJson">复制</button>
            <button type="button" class="demo-btn" @click="showDebugModal = false">关闭</button>
          </div>
        </header>
        <pre class="demo-debug-pre"><code>{{ debugJson }}</code></pre>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ZenMark from '../src/components/ZenMark.vue'
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import {
  ChatContainer,
  ChatInput,
  ConversationList,
  useStreaming,
  useResolvedTheme,
  resetStreamTiming,
  uid,
  AI_AVATAR_PRESETS,
  resolveAvatar,
  type ChatMessage,
  type ChatAttachment,
  type ToolCall,
  type ConversationItem,
  type PresetQuestion,
  type AskUserQuestion,
  type ThemeMode,
  type ColorTheme,
  type SelectedFile,
  type FollowupConfig,
  type ToolCallsConfig,
  type ThinkingConfig,
  type MessageActionsConfig,
  type MessageMetaConfig,
  type MessageMetaItem,
  type MessageRailConfig,
  type UploadConfig,
  type QueuedMessage,
  type TokenUsage,
  type ModelOption
} from '../src'

const messages = ref<ChatMessage[]>([])
const streaming = useStreaming()
const busy = ref(false)
// 常驻输入框：排队消息「编辑」时把正文 / 附件填回来（fillDraft）
const inputRef = ref<InstanceType<typeof ChatInput> | null>(null)

/**
 * ============================================================
 *  排队演示（生成中继续发）
 * ============================================================
 * 真实宿主里这套逻辑在业务层（zen-gitsync 的 useAgentChat）：队列本体、什么时候
 * 出队、暂停与否都由宿主决定；组件库只拿 `queued` 渲染条带、把 `unqueue` /
 * `flush-queued` 抛回来。演示页把这套缩到最小：一个数组 + 一把出队口子。
 */
const demoQueue = ref<Array<{ id: string; text: string; files: SelectedFile[] }>>([])

/** 喂给条带的展示形状（只给渲染要用的字段，队列本体不外给） */
const queuedMessages = computed<QueuedMessage[]>(() =>
  demoQueue.value.map(q => ({
    id: q.id,
    text: q.text,
    attachmentNames: q.files.map(f => f.file.name)
  }))
)

function enqueueChat(text: string, files: SelectedFile[]) {
  demoQueue.value.push({ id: uid('q'), text, files })
}

function onUnqueue(id: string) {
  const i = demoQueue.value.findIndex(q => q.id === id)
  if (i >= 0) demoQueue.value.splice(i, 1)
  if (!demoQueue.value.length) cfg.queuePaused = false
}

/** 编辑排队消息：取出队列项，把正文与附件一起填回输入框（宿主自己管队列） */
function onEditQueued(id: string) {
  const i = demoQueue.value.findIndex(q => q.id === id)
  if (i < 0) return
  const [item] = demoQueue.value.splice(i, 1)
  if (!demoQueue.value.length) cfg.queuePaused = false
  inputRef.value?.fillDraft(item.text, item.files)
}

/**
 * 出队：只在「没在跑 + 没暂停」时动手 —— 自动接棒与「立即发送」共用它
 * （force = 用户点了「立即发送」，连暂停也一并掀掉）。
 */
async function flushQueued(force = false) {
  if (busy.value) return
  if (cfg.queuePaused && !force) return
  if (!demoQueue.value.length) return
  const next = demoQueue.value.shift()!
  cfg.queuePaused = false
  await onSend({ text: next.text, files: next.files })
}

/**
 * ============================================================
 *  全量配置面板
 * ============================================================
 * 下面 SCHEMA 是这个演示页唯一的一份「可配置项清单」：
 * 每一项都对应组件库对外暴露的一个 prop / config 字段。
 *
 * 想加字段：往 SCHEMA 里补一行，再在 cfg 里给个默认值即可，
 * 面板渲染、条目计数、重置逻辑都会自动跟上。
 */

type FieldType = 'bool' | 'enum' | 'number' | 'text' | 'multi'

interface FieldOption {
  value: string
  label: string
}

interface ConfigField {
  /** cfg 上的键名 */
  key: keyof typeof DEFAULTS
  /** 界面显示的中文名 */
  label: string
  /**
   * 对应的 prop 字段名（显示在标签右侧的小代码块）。
   * 省略表示该键名与字段名一致
   */
  field?: string
  type: FieldType
  options?: FieldOption[]
  list?: string[]
  min?: number
  max?: number
  step?: number
  placeholder?: string
  /** 右侧灰色小字：默认值 / 取值说明 */
  hint?: string
}

interface ConfigGroup {
  title: string
  /** 对应的 prop 名 */
  prop: string
  desc?: string
  fields: ConfigField[]
}

/**
 * 服务商图标预设（模型片左侧那颗品牌标）。
 * 与宿主 providerLogo 用同一个 CDN。每项给 light / dark 两版地址：
 * 彩色标两版相同；Kimi 这类单色标必须按主题换（浅色用 light/ 的黑标，
 * 深色用 dark/ 的白标），否则白底或黑底上会看不见。
 */
const PROVIDER_ICON_CDN = 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-png'
interface ProviderIconPreset {
  /** 下拉的 value（存进 cfg.modelIcon） */
  id: string
  label: string
  light: string
  dark: string
}
const colorIcon = (name: string) => `${PROVIDER_ICON_CDN}/dark/${name}-color.png`
// Kimi 直接用组件库内置头像（黑底圆角方块 + 白 K）：lobehub 的彩色标近乎纯白、
// 单色标又没有底色，都不如这颗在深浅背景下清楚，也和聊天气泡头像保持一致。
// 内置头像的 64×64 画布自带 11px 白边（方块只占 42），放进 14px 的模型片后实际只剩
// ~9px，看起来偏小 —— 这里把 viewBox 裁到方块本身，并去掉头像的白底矩形（方块圆角外
// 应透明，否则深色工具条上会多出一块白方塊）；聊天头像仍用未裁剪的原图。
const KIMI_ICON = resolveAvatar('kimi')
  .replace("viewBox='0 0 64 64'", "viewBox='11 11 42 42'")
  .replace("%3Crect width='64' height='64' fill='%23ffffff'/%3E", '')
const PROVIDER_ICON_PRESETS: ProviderIconPreset[] = [
  { id: '', label: '无（通用星标）', light: '', dark: '' },
  { id: 'deepseek', label: 'DeepSeek', light: colorIcon('deepseek'), dark: colorIcon('deepseek') },
  { id: 'stepfun', label: '阶跃星辰 Step', light: colorIcon('stepfun'), dark: colorIcon('stepfun') },
  { id: 'minimax', label: 'MiniMax', light: colorIcon('minimax'), dark: colorIcon('minimax') },
  { id: 'qwen', label: '阿里 Qwen', light: colorIcon('qwen'), dark: colorIcon('qwen') },
  { id: 'zhipu', label: '智谱 GLM', light: colorIcon('zhipu'), dark: colorIcon('zhipu') },
  // Kimi 用内置头像标（自带黑底圆角方块），不随主题变
  {
    id: 'kimi',
    label: 'Moonshot Kimi',
    light: KIMI_ICON,
    dark: KIMI_ICON
  },
  { id: 'claude', label: 'Anthropic Claude', light: colorIcon('claude'), dark: colorIcon('claude') },
  { id: 'gemini', label: 'Google Gemini', light: colorIcon('gemini'), dark: colorIcon('gemini') },
  {
    id: 'agnes',
    label: 'Agnes AI',
    light: 'https://www.agnes-ai.com/images/logo-icon.png',
    dark: 'https://www.agnes-ai.com/images/logo-icon.png'
  },
  {
    id: 'agnes-cn',
    label: 'Agnes AI（国内版）',
    light: 'https://www.agnes-ai.cn/images/biglogo.png',
    dark: 'https://www.agnes-ai.cn/images/biglogo.png'
  }
]
const PROVIDER_ICON_OPTIONS: FieldOption[] = PROVIDER_ICON_PRESETS.map(p => ({ value: p.id, label: p.label }))

/** 内置头像下拉：key 与 AI_AVATAR_PRESETS 对齐，空 = 组件自带人形/机器人图标 */
const AVATAR_PRESET_OPTIONS: FieldOption[] = [
  { value: '', label: '默认（内置图标）' },
  ...AI_AVATAR_PRESETS.map(p => ({ value: p.key, label: p.name }))
]

const SCHEMA: ConfigGroup[] = [
  {
    title: '容器与文案',
    prop: 'ChatContainer',
    desc: '顶层 props：主题、开场白文案、模型名、输入框占位。',
    fields: [
      {
        key: 'theme',
        label: '主题',
        type: 'enum',
        options: [
          { value: 'light', label: '浅色' },
          { value: 'dark', label: '深色' },
          { value: 'auto', label: '跟随系统' }
        ],
        hint: "默认 'light'"
      },
      {
        key: 'colorTheme',
        label: '配色主题',
        type: 'enum',
        options: [
          { value: '', label: '默认（青绿）' },
          { value: 'sky', label: '晴空蓝' },
          { value: 'jade', label: '翡翠绿' },
          { value: 'lavender', label: '薰衣草紫' },
          { value: 'amber', label: '琥珀橙' },
          { value: 'rose', label: '樱花粉' },
          { value: 'mono', label: '极简黑白' }
        ],
        hint: '每套自带浅色/深色令牌与开场白日景/夜景插画'
      },
      { key: 'welcomeTitle', label: '开场白标题', field: 'welcomeTitle', type: 'text', hint: '无消息时展示' },
      {
        key: 'welcomeDescription',
        label: '开场白描述',
        field: 'welcomeDescription',
        type: 'text',
        hint: '无消息时展示'
      },
      { key: 'assistantName', label: '模型名称', field: 'assistantName', type: 'text', hint: "默认 'AI 助手'" },
      {
        key: 'placeholder',
        label: '输入框占位',
        type: 'text',
        placeholder: '留空则用组件默认值'
      },
      {
        key: 'maxWidth',
        label: '内容列最大宽度',
        field: 'maxWidth',
        type: 'text',
        placeholder: '留空走组件默认；100% / 900 / 60ch',
        hint: '一处管开场白 / 消息列表 / 输入框三列，留空 = min(100%, 920px)'
      }
    ]
  },
  {
    title: '头像',
    prop: 'assistantAvatar / userAvatar / showAvatar',
    desc: '内置品牌头像用下拉选（key 会过 resolveAvatar() 变成图片），也可以填任意图片 URL 覆盖；留空用组件自带图标。',
    fields: [
      { key: 'showAvatar', label: '显示头像', field: 'showAvatar', type: 'bool', hint: '默认 true' },
      {
        key: 'assistantAvatarPreset',
        label: '模型头像',
        field: 'assistantAvatar',
        type: 'enum',
        options: AVATAR_PRESET_OPTIONS,
        hint: '内置品牌头像；切换即生效'
      },
      {
        key: 'assistantAvatarCustom',
        label: '模型头像自定义 URL',
        field: 'assistantAvatar',
        type: 'text',
        placeholder: 'https://… 或 data:…',
        hint: '非空时覆盖上面的预设'
      },
      {
        key: 'userAvatarPreset',
        label: '用户头像',
        field: 'userAvatar',
        type: 'enum',
        options: AVATAR_PRESET_OPTIONS,
        hint: '内置品牌头像；留空用内置人形图标'
      },
      {
        key: 'userAvatarCustom',
        label: '用户头像自定义 URL',
        field: 'userAvatar',
        type: 'text',
        placeholder: 'https://… 或 data:…',
        hint: '非空时覆盖上面的预设'
      }
    ]
  },
  {
    title: '附件上传',
    prop: 'uploadConfig',
    fields: [
      { key: 'uploadEnabled', label: '启用上传', field: 'enabled', type: 'bool', hint: '默认 false' },
      { key: 'uploadMultiple', label: '允许多选', field: 'multiple', type: 'bool' },
      {
        key: 'uploadAccept',
        label: '接受类型',
        field: 'accept',
        type: 'text',
        placeholder: "如 image/*",
        hint: '留空不限'
      },
      { key: 'uploadMaxCount', label: '最大文件数', field: 'maxCount', type: 'number', min: 1, max: 20, hint: '留空不限' },
      {
        key: 'uploadMaxSize',
        label: '单文件上限（MB）',
        field: 'maxSize',
        type: 'number',
        min: 0,
        max: 200,
        step: 1,
        hint: '演示按 MB 填，内部换算成字节'
      }
    ]
  },
  {
    title: '思考块',
    prop: 'thinkingConfig',
    desc: '长思考默认加 320px 高度上限、超出内部滚动，流式时自动贴底。',
    fields: [
      { key: 'thinkScrollable', label: '超高时内部滚动', field: 'scrollable', type: 'bool', hint: '默认 true' },
      {
        key: 'thinkMaxHeight',
        label: '正文高度上限（px）',
        field: 'maxHeight',
        type: 'number',
        min: 80,
        max: 800,
        step: 20,
        hint: '默认 320'
      },
      { key: 'thinkFollowStream', label: '流式贴底跟随', field: 'followStream', type: 'bool', hint: '默认 true' },
      {
        key: 'thinkShowDuration',
        label: '标题显示思考耗时',
        field: 'showDuration',
        type: 'bool',
        hint: '默认 true：流式实时跳、完成定格（拿不到耗时就不显示）'
      },
      {
        key: 'thinkScrollbar',
        label: '滚动条时机',
        field: 'scrollbar',
        type: 'enum',
        options: [
          { value: 'hover', label: '悬停淡入' },
          { value: 'always', label: '常显' },
          { value: 'hidden', label: '隐藏（仍可滚）' }
        ],
        hint: "默认 'hover'"
      },
      {
        key: 'thinkExpanded',
        label: '初始展开',
        field: 'defaultExpanded',
        type: 'enum',
        options: [
          { value: 'default', label: '跟随默认（流式展开/完成折叠）' },
          { value: 'true', label: '展开' },
          { value: 'false', label: '折叠' }
        ]
      }
    ]
  },
  {
    title: '时间线分段',
    prop: 'ChatMessage.timeline',
    desc: '关掉「合并为一整轮」后，MessageBubble 按 timeline 逐段渲染（思考 → 工具 → 回答 → 再思考），顺序就是模型真实的工作顺序。',
    fields: [
      {
        key: 'timelineMerge',
        label: '合并为一整轮',
        field: 'timeline',
        type: 'bool',
        hint: '默认 true（合并布局：思考/工具/正文各汇总一处）；关闭后演示流按发生顺序写 timeline'
      }
    ]
  },
  {
    title: '工具调用',
    prop: 'toolCallsConfig',
    desc: '同一条消息里的多个调用默认折叠成一组，只展示最新一个。',
    fields: [
      { key: 'toolGroup', label: '折叠成组', field: 'group', type: 'bool', hint: '默认 true' },
      {
        key: 'toolCollapseThreshold',
        label: '折叠阈值',
        field: 'collapseThreshold',
        type: 'number',
        min: 2,
        max: 10,
        hint: '达到该数量才折叠，默认 2'
      },
      {
        key: 'toolExpanded',
        label: '折叠组默认展开',
        field: 'defaultExpanded',
        type: 'bool',
        hint: '默认 false'
      }
    ]
  },
  {
    title: '消息操作栏',
    prop: 'actionsConfig',
    desc: '气泡下方的复制 / 重新生成。默认悬停该条消息才浮现。',
    fields: [
      { key: 'actionsEnable', label: '显示操作栏', field: 'enable', type: 'bool', hint: '默认 true' },
      { key: 'actionsCopy', label: '显示「复制」', field: 'copy', type: 'bool', hint: '默认 true' },
      { key: 'actionsRetry', label: '显示「重新生成」', field: 'retry', type: 'bool', hint: '默认 true' },
      {
        key: 'actionsRetryOnlyLast',
        label: '重新生成仅最后一条',
        field: 'retryOnlyLast',
        type: 'bool',
        hint: '默认 true'
      },
      {
        key: 'actionsCopiedDuration',
        label: '「已复制」停留（ms）',
        field: 'copiedDuration',
        type: 'number',
        min: 200,
        max: 5000,
        step: 100,
        hint: '默认 1600'
      }
    ]
  },
  {
    title: '运行元信息',
    prop: 'messageMetaConfig',
    desc: '耗时 / 首字延迟 / token 用量。开启后才出现这一行。',
    fields: [
      { key: 'metaEnable', label: '显示元信息行', field: 'enable', type: 'bool', hint: '默认 false' },
      {
        key: 'metaItems',
        label: '展示哪些项',
        field: 'items',
        type: 'multi',
        options: [
          { value: 'duration', label: '耗时' },
          { value: 'firstToken', label: '首字延迟' },
          { value: 'tokens', label: 'token' },
          { value: 'time', label: '时间' }
        ],
        hint: "默认 ['duration','tokens']"
      },
      {
        key: 'metaPosition',
        label: '与操作栏排布',
        field: 'position',
        type: 'enum',
        options: [
          { value: 'inline', label: '同一行' },
          { value: 'below', label: '单独一行' }
        ],
        hint: "默认 'inline'"
      },
      { key: 'metaShowForUser', label: 'user 消息也显示', field: 'showForUser', type: 'bool', hint: '默认 false' },
      {
        key: 'metaVisibility',
        label: '显隐时机',
        field: 'visibility',
        type: 'enum',
        options: [
          { value: 'hover', label: '悬停显示' },
          { value: 'always', label: '常显' }
        ],
        hint: "默认 'hover'（触摸设备退化为常显）"
      }
    ]
  },
  {
    title: '侧边消息条',
    prop: 'messageRailConfig',
    desc: '消息列表左边缘一列短横条，一轮问答一根；悬停浮出「提问 + 回答摘要」，点击跳转。',
    fields: [
      { key: 'railEnable', label: '启用侧边条', field: 'enable', type: 'bool', hint: '默认 false' },
      {
        key: 'railAlign',
        label: '站位',
        field: 'align',
        type: 'enum',
        options: [
          { value: 'edge', label: '贴对话面板左缘' },
          { value: 'gutter', label: '跟着内容列走' }
        ],
        hint: "默认 'edge'"
      },
      {
        key: 'railWidthBy',
        label: '条宽依据',
        field: 'widthBy',
        type: 'enum',
        options: [
          { value: 'length', label: '按本轮长度（对数）' },
          { value: 'even', label: '等宽' }
        ],
        hint: "默认 'length'"
      },
      { key: 'railMinWidth', label: '最短条宽（px）', field: 'minWidth', type: 'number', min: 2, max: 40, hint: '默认 8' },
      { key: 'railMaxWidth', label: '最长条宽（px）', field: 'maxWidth', type: 'number', min: 4, max: 80, hint: '默认 26' },
      { key: 'railBarHeight', label: '条高（px）', field: 'barHeight', type: 'number', min: 1, max: 12, hint: '默认 3' },
      { key: 'railMaxGap', label: '条间距上限（px）', field: 'maxGap', type: 'number', min: 2, max: 40, hint: '默认 10，多时自动压缩' },
      {
        key: 'railMaxHeight',
        label: '条组高度上限（px）',
        field: 'maxHeight',
        type: 'number',
        min: 60,
        max: 800,
        step: 10,
        hint: '默认 320，超出内部滚动'
      },
      {
        key: 'railIdleOpacity',
        label: '静止透明度',
        field: 'idleOpacity',
        type: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        hint: '默认 0.3'
      },
      { key: 'railShowTooltip', label: '悬停显示浮层', field: 'showTooltip', type: 'bool', hint: '默认 true' },
      { key: 'railClickToScroll', label: '点击跳转', field: 'clickToScroll', type: 'bool', hint: '默认 true' }
    ]
  },
  {
    title: '追问建议',
    prop: 'followup',
    desc: '每条回答完成后的「继续追问」卡片，支持静态列表与接口动态生成。',
    fields: [
      {
        key: 'followupMode',
        label: '数据来源',
        type: 'enum',
        options: [
          { value: 'dynamic', label: '动态（provider 异步生成）' },
          { value: 'static', label: '静态（固定列表）' },
          { value: 'off', label: '关闭' }
        ]
      },
      { key: 'followupTitle', label: '区段标题', field: 'title', type: 'text', hint: "默认 '继续追问'" },
      {
        key: 'followupTrigger',
        label: '触发模式',
        field: 'mode',
        type: 'enum',
        options: [
          { value: 'latest', label: '仅最后一条消息' },
          { value: 'after-answer', label: '每条回答后都展示' }
        ],
        hint: "默认 'latest'"
      },
      {
        key: 'followupDuringStreaming',
        label: '流式输出中就展示',
        field: 'showDuringStreaming',
        type: 'bool',
        hint: '默认 false'
      },
      { key: 'followupAutoSend', label: '点击后直接发送', field: 'autoSend', type: 'bool', hint: '默认 true' }
    ]
  },
  {
    title: '提问面板',
    prop: 'question / questionSubmitting / questionLabels',
    desc: '智能体中途向用户提问：单选点选项即提交，多选勾选后点「提交回答」，可选自由输入。',
    fields: [
      { key: 'questionShow', label: '显示提问面板', type: 'bool', hint: '面板出现在消息列表与输入框之间' },
      { key: 'questionText', label: '问题文案', type: 'text', hint: 'question.question' },
      { key: 'questionMultiple', label: '多选', type: 'bool', hint: '默认 false：单选点即提交' },
      { key: 'questionAllowFreeText', label: '允许自由输入', type: 'bool', hint: '默认 true' },
      { key: 'questionKeepAnswer', label: '回答后留档', type: 'bool', hint: 'questionAnswers：面板转只读「已回答」' }
    ]
  },
  {
    title: '会话列表',
    prop: 'ConversationList',
    desc: '独立的会话列表组件：搜索 / 新建 / 行内重命名 / 删除事件 + 生成中徽标、来源角标、紧凑模式、可选折叠（收起后只剩一条收纳条）。左侧 260px 容器即窄面板预览；窗口再窄到放不下对话列时，列表与对话会自动分成两页。',
    fields: [
      { key: 'convShow', label: '显示列表', type: 'bool', hint: '和 ChatContainer 并排' },
      { key: 'convCompact', label: '紧凑模式', field: 'compact', type: 'bool', hint: '窄面板 / 侧栏用' },
      { key: 'convCollapsible', label: '可折叠', type: 'bool', hint: '工具条多一枚收起按钮；收起后列宽收到 40px，只剩收纳条' },
      { key: 'convGenerating', label: '含生成中徽标', type: 'bool', field: 'generatingText', hint: '列表首项' }
    ]
  },
  {
    title: '排队（生成中继续发）',
    prop: 'allowQueue / queued / queuePaused',
    desc: '生成中发送的消息先进队列，等本轮跑完由宿主依次发出 —— 曲线在输入框里的条带就是队列本体。点「停止」或发送失败时队列**暂停**（保留内容，队首出现「立即发送」）。这里发条消息、趁它写着再发两条就能看到全流程。',
    fields: [
      { key: 'queueAllow', label: '生成中可排队', type: 'bool', hint: 'allowQueue=false 则生成中发送被拦下（原行为）' },
      { key: 'queuePaused', label: '暂停态（手动预览）', type: 'bool', hint: '只影响条带提示与队首「立即发送」' }
    ]
  },
  {
    title: '运行状态（演示用）',
    prop: 'disabled / generating',
    desc: '手动把容器切到禁用 / 生成中，方便看按钮与输入框的状态差异。',
    fields: [
      {
        key: 'forceDisabled',
        label: '强制 disabled',
        type: 'bool',
        hint: '禁用输入框与按钮'
      },
      {
        key: 'forceGenerating',
        label: '强制 generating',
        type: 'bool',
        hint: '按钮变「停止」，但输入框仍可打字'
      },
      { key: 'debug', label: '调试模式', type: 'bool', hint: '右下角显示「查看数据结构」' }
    ]
  },
  {
    title: '输入框工具条',
    prop: 'ChatInput · gitBranch / model',
    desc: '底部工具条上的两片纯展示（WorkBuddy 式布局）：git 分支与模型名。留空则不渲染对应那片。',
    fields: [
      {
        key: 'gitBranch',
        label: 'git 分支',
        field: 'gitBranch',
        type: 'text',
        placeholder: '如 main',
        hint: '工具条左侧展示，不传不渲染'
      },
      {
        key: 'model',
        label: '模型名',
        field: 'model',
        type: 'text',
        placeholder: '如 Step-5-Preview',
        hint: '有 modelOptions 时是显示文案覆盖（如「xxx（自动切换）」）；留空显示选中项 label'
      },
      {
        key: 'modelIcon',
        label: '服务商图标',
        field: 'modelIcon',
        type: 'enum',
        options: PROVIDER_ICON_OPTIONS,
        hint: '切换即生效；Kimi 等单色标会按主题自动换黑 / 白版本，选「无」回落通用星标'
      },
      {
        key: 'modelIconCustom',
        label: '自定义图标 URL',
        field: 'modelIcon',
        type: 'text',
        placeholder: 'https://… 或 data:…',
        hint: '非空时覆盖上面的预设，方便贴任意品牌图'
      },
      {
        key: 'modelDisabled',
        label: '禁用模型切换',
        field: 'modelDisabled',
        type: 'bool',
        hint: '对应 ChatInput 的 modelDisabled：只禁止切换，模型仍可见'
      }
    ]
  }
]

/** 面板里的条目总数——显示在顶栏那个按钮上 */
const TOTAL_FIELDS = SCHEMA.reduce((n, g) => n + g.fields.length, 0)

/** 调试用：?modelDisabled=1 时初始打开模型选择器禁用开关 */
const demoModelDisabledFromQuery = new URLSearchParams(location.search).get('modelDisabled') === '1'

/** 内容列宽度可以被 ?maxWidth=900 初始化，进面板后还能改 */
const rawMaxWidth = new URLSearchParams(location.search).get('maxWidth')

const DEFAULTS = {
  // 容器与文案
  theme: 'light' as ThemeMode | 'auto',
  colorTheme: '',
  welcomeTitle: '你好，我是 Zen',
  welcomeDescription: '今天想一起做点什么？',
  assistantName: 'Zen',
  placeholder: '',
  maxWidth: rawMaxWidth ?? '',

  // 头像
  showAvatar: true,
  assistantAvatarPreset: '',
  assistantAvatarCustom: '',
  userAvatarPreset: '',
  userAvatarCustom: '',

  // 附件上传
  uploadEnabled: true,
  uploadMultiple: true,
  uploadAccept: '',
  uploadMaxCount: 6,
  uploadMaxSize: 10,

  // 思考块
  thinkScrollable: true,
  thinkMaxHeight: 320,
  thinkFollowStream: true,
  thinkScrollbar: 'hover' as 'hover' | 'always' | 'hidden',
  thinkExpanded: 'default' as 'default' | 'true' | 'false',
  thinkShowDuration: true,

  // 时间线分段：开 = 合并布局（历史行为），关 = 按发生顺序逐段渲染
  timelineMerge: true,

  // 工具调用
  toolGroup: true,
  toolCollapseThreshold: 2,
  toolExpanded: false,

  // 操作栏
  actionsEnable: true,
  actionsCopy: true,
  actionsRetry: true,
  actionsRetryOnlyLast: true,
  actionsCopiedDuration: 1600,

  // 元信息
  metaEnable: true,
  metaItems: ['duration', 'firstToken', 'tokens'] as MessageMetaItem[],
  metaPosition: 'inline' as 'inline' | 'below',
  metaShowForUser: false,
  metaVisibility: 'hover' as 'always' | 'hover',

  // 侧边条
  railEnable: true,
  railAlign: 'edge' as 'edge' | 'gutter',
  railWidthBy: 'length' as 'length' | 'even',
  railMinWidth: 8,
  railMaxWidth: 26,
  railBarHeight: 3,
  railMaxGap: 10,
  railMaxHeight: 320,
  railIdleOpacity: 0.3,
  railShowTooltip: true,
  railClickToScroll: true,

  // 追问
  followupMode: 'dynamic' as 'dynamic' | 'static' | 'off',
  followupTitle: '继续追问',
  followupTrigger: 'latest' as 'after-answer' | 'latest',
  followupDuringStreaming: false,
  followupAutoSend: true,

  // 提问面板
  questionShow: false,
  questionText: '你想让我接下来做点什么？',
  questionMultiple: false,
  questionAllowFreeText: true,
  // 回答后把答案回传给 questionAnswers，面板原地转只读「已回答」留档
  questionKeepAnswer: true,

  // 会话列表
  convShow: true,
  convCompact: false,
  // 与库的新默认值对齐：收起按钮默认就在工具条右端（宿主仍可用 :collapsible 关掉）
  convCollapsible: true,
  convGenerating: false,

  // 排队（生成中继续发）
  queueAllow: true,
  queuePaused: false,

  // 运行状态
  forceDisabled: false,
  forceGenerating: false,
  debug: false,

  // 输入框工具条（WorkBuddy 式布局的两片展示）
  gitBranch: 'main',
  // 留空：模型选择器存在时 `model` 是「显示文案覆盖」；不填就显示选中 option 的 label
  model: '',
  // 服务商图标：默认不猜品牌（空 = 通用星标）；调试时用上面的预设下拉或自定义 URL
  modelIcon: '',
  modelIconCustom: '',
  // 模型选择器是否禁用（会话锁定时只禁止切换）
  modelDisabled: demoModelDisabledFromQuery
}

const cfg = reactive({ ...DEFAULTS })

/** 面板开关；默认收起，免得一进来就把对话区挤小 */
const showConfig = ref(false)

function resetConfig() {
  Object.assign(cfg, DEFAULTS)
  // 演示数据也清掉：留着一队"上一轮的排队消息"再看重置会莫名其妙
  demoQueue.value = []
}

/** multi 类型：勾选 / 取消勾选数组里的某一项 */
function toggleMulti(key: keyof typeof DEFAULTS, value: string) {
  const arr = cfg[key] as string[]
  const i = arr.indexOf(value)
  if (i >= 0) arr.splice(i, 1)
  else arr.push(value)
}

// —— 时间线分段（演示） —— //
// 关掉「合并为一整轮」后，演示流把增量按发生顺序同时写进 message.timeline ——
// 与宿主的实时分段同一口径（宿主那边由 SSE 事件驱动，这里用最直白的方式演）。
// 组件本身只认 timeline，怎么产生是宿主的事。

function demoTimeline(msg: ChatMessage) {
  return msg.timeline ?? (msg.timeline = [])
}

/** 追加一段思考 / 正文：同类型相邻就拼接，避免切得稀碎 */
function demoAppend(msg: ChatMessage, type: 'reasoning' | 'content', delta: string) {
  streaming.append(msg, { type, delta })
  if (cfg.timelineMerge) return
  const tl = demoTimeline(msg)
  const last = tl[tl.length - 1]
  if (last && last.kind !== 'tools' && last.kind === type) last.text += delta
  else tl.push({ kind: type, text: delta })
}

/** 挂上一组工具调用（替换）。timeline 段引用同一数组，后续 push / 状态更新会自动反映 */
function demoSetToolCalls(msg: ChatMessage, calls: ToolCall[]): asserts msg is ChatMessage & { toolCalls: ToolCall[] } {
  msg.toolCalls = calls
  if (cfg.timelineMerge) return
  // 段里存的必须是 msg.toolCalls 这个（响应式）数组本身：计划演示会继续 push，
  // 存副本的话后续工具在分段视图里就丢了
  demoTimeline(msg).push({ kind: 'tools', toolCalls: msg.toolCalls })
}

/** 追加一组新的工具调用（前后可能夹着新的思考段），只把这一组放进新段 */
function demoAddToolCalls(msg: ChatMessage, calls: ToolCall[]) {
  msg.toolCalls = [...(msg.toolCalls ?? []), ...calls]
  if (cfg.timelineMerge) return
  const tl = demoTimeline(msg)
  const last = tl[tl.length - 1]
  if (last && last.kind === 'tools') last.toolCalls.push(...calls)
  else tl.push({ kind: 'tools', toolCalls: calls })
}

const themeLabel = computed(
  () => ({ light: '浅色', dark: '深色', auto: '跟随系统' })[cfg.theme] ?? cfg.theme
)

/**
 * 解析后的主题。
 *
 * ChatContainer 内部会自己解析 'auto'，但常驻输入框被拆到了组件外，
 * 那一层拿不到它解析的结果，只能自己再来一次——两边都走 useResolvedTheme，
 * 保证「跟随系统」时不会出现消息区深色、输入框浅色。
 */
const resolvedTheme = useResolvedTheme(() => cfg.theme)

/** 配色主题：空串 = 组件库默认青绿主题；其余走 props.colorTheme */
const demoColorTheme = computed<ColorTheme | undefined>(() =>
  (cfg.colorTheme || undefined) as ColorTheme | undefined
)

function toggleTheme() {
  const order: (ThemeMode | 'auto')[] = ['light', 'dark', 'auto']
  cfg.theme = order[(order.indexOf(cfg.theme) + 1) % order.length]
}

async function copyDebugJson() {
  try {
    await navigator.clipboard.writeText(debugJson.value)
  } catch {
    /* 忽略：file:// 等场景下 clipboard 不可用 */
  }
}

/** 演示用的文件空间候选（真实项目里由宿主传自己的项目 / 目录清单） */
const demoFileSpaces = [
  { value: 'D:\\workspace\\github_workspace\\zen-ai-chat-ui', label: 'zen-ai-chat-ui', title: 'D:\\workspace\\github_workspace\\zen-ai-chat-ui' },
  { value: 'D:\\workspace\\github_workspace\\zen-gitsync', label: 'zen-gitsync', title: 'D:\\workspace\\github_workspace\\zen-gitsync' },
  { value: 'D:\\workspace\\gitee_workspace\\flowdash\\blog', label: 'blog', title: 'D:\\workspace\\gitee_workspace\\flowdash\\blog' },
  { value: 'D:\\workspace\\gitee_workspace\\flowdash\\home2026', label: 'home2026', title: 'D:\\workspace\\gitee_workspace\\flowdash\\home2026' },
  { value: 'C:\\Users\\xuze', label: 'xuze', title: 'C:\\Users\\xuze' }
]
const demoFileSpace = ref('')

/**
 * 模型选择器演示：约 10 个假 option，覆盖 status 四档 / latency / provider /
 * badgeIcon / hint（「跟随 CLI 自带模型」那一项）。图标全部用内置头像 data URI，
 * 离线也能渲染，截图验收不依赖外网。
 */
const demoModelOptions: ModelOption[] = [
  {
    value: 'bailian-qwen-max',
    label: '通义千问 Qwen-Max',
    icon: resolveAvatar('claude'),
    badgeIcon: resolveAvatar('deepseek'),
    provider: '阿里百炼',
    status: 'ok',
    statusText: '已连通',
    statusTitle: '最近一次探测成功',
    latency: '120ms'
  },
  {
    value: 'bailian-deepseek-r1',
    label: 'DeepSeek R1（百炼）',
    icon: resolveAvatar('deepseek'),
    provider: '阿里百炼',
    status: 'ok',
    statusText: '已连通',
    latency: '86ms'
  },
  {
    value: 'cli-follow',
    label: '跟随 CLI 自带模型',
    icon: resolveAvatar('cursor'),
    provider: '本机 CLI',
    status: 'idle',
    statusText: '未检测',
    hint: 'claude-sonnet-4-5-20250929',
    hintTitle: 'CLI 配置里当前生效的模型 id',
    title: '跟随 CLI 自带模型'
  },
  {
    value: 'anthropic-sonnet',
    label: 'Claude Sonnet 4.5',
    icon: resolveAvatar('claude'),
    provider: 'Anthropic',
    status: 'probing',
    statusText: '检测中',
    statusTitle: '正在探测连通性'
  },
  {
    value: 'openai-gpt',
    label: 'GPT-5.2',
    icon: resolveAvatar('openai'),
    provider: 'OpenAI',
    status: 'fail',
    statusText: '不可用',
    statusTitle: '401 鉴权失败',
    latency: '—'
  },
  {
    value: 'gemini-pro',
    label: 'Gemini 3 Pro',
    icon: resolveAvatar('gemini'),
    provider: 'Google'
  },
  {
    value: 'kimi-k2',
    label: 'Kimi K2',
    icon: resolveAvatar('kimi'),
    provider: 'Moonshot',
    status: 'ok',
    statusText: '已连通',
    latency: '210ms'
  },
  {
    value: 'zhipu-glm',
    label: 'GLM-5',
    icon: resolveAvatar('zcode'),
    provider: '智谱'
  },
  {
    value: 'mistral-large',
    label: 'Mistral Large',
    icon: resolveAvatar('mistral'),
    provider: 'Mistral',
    status: 'fail',
    statusText: '不可用',
    statusTitle: '网络超时'
  },
  {
    value: 'ollama-local',
    label: 'Ollama · llama3.3 70B（本地推理，超长名字测试截断）',
    icon: resolveAvatar('ollama'),
    provider: '本地 Ollama',
    status: 'ok',
    statusText: '已连通',
    latency: '12ms',
    hint: 'http://127.0.0.1:11434'
  }
]

const demoModelValue = ref('bailian-qwen-max')
/** 宿主侧收到 update:modelValue 后同步状态（方便截图断言「选中即生效」） */
function onModelSelect(value: string) {
  demoModelValue.value = value
}

const presetQuestions: PresetQuestion[] = [
  {
    id: 'q1',
    icon: 'layers',
    label: '认识组件库',
    prompt: '介绍一下组件库的能力',
    fileSpace: { value: demoFileSpaces[0].value, label: demoFileSpaces[0].label, title: demoFileSpaces[0].title }
  },
  { id: 'q2', icon: 'code', label: '接入流式输出', prompt: '如何逐字显示回复？' },
  { id: 'q3', icon: 'file', label: '渲染 Markdown', prompt: '展示代码块、表格和列表' },
  { id: 'q6', icon: 'tools', label: '排查项目报错', prompt: '帮我排查一下项目报错' },
  { id: 'q10', icon: 'plan', label: '制定开发计划', prompt: '列出仓库的开发计划' },
  { id: 'q11', icon: 'edit', label: '查看文件改动', prompt: '改一下这几个文件的样式' },
  { id: 'q4', label: '深色模式怎么用', prompt: '深色模式如何配置？' },
  { id: 'q5', label: '查询北京天气', prompt: '北京今天天气怎么样？' },
  { id: 'q7', label: '超长思考滚动', prompt: '帮我分析一下这段超长思考过程' },
  { id: 'q8', label: '多轮对话（侧边条）', prompt: '一次性铺出多轮对话，用来演示左侧那列消息条' },
  { id: 'q9', label: '向用户提问（ask_user）', prompt: '演示提问面板：单选 / 多选 / 自由输入' },
  { id: 'q12', label: '时间线分段（多段思考/工具）', prompt: '演示时间线分段：多段思考与工具交错' }
]

// —— 提问面板演示 ——
// 真实的智能体场景里，这个对象来自后端 ask_user 事件；提交则是把答案发回后端。
const DEMO_QUESTION_OPTIONS = ['看看本机最近有哪些 Git 项目', '随便聊两句，就测试这个面板', '帮我检查某个项目的代码']
const questionSubmitting = ref(false)
/** 已作答内容：非空时面板转只读「已回答」留档（见 questionKeepAnswer） */
const questionAnswers = ref<string[]>([])

const demoQuestion = computed<AskUserQuestion | null>(() =>
  cfg.questionShow
    ? {
        question: cfg.questionText,
        options: DEMO_QUESTION_OPTIONS,
        multiple: cfg.questionMultiple,
        allowFreeText: cfg.questionAllowFreeText
      }
    : null
)

// 面板重新打开 = 新一轮提问：把上一轮的留档清掉
watch(
  () => cfg.questionShow,
  (show) => {
    if (show) questionAnswers.value = []
  }
)

async function onAnswer(answers: string[]) {
  questionSubmitting.value = true
  // 模拟把答案提交给后端的耗时
  await new Promise((r) => setTimeout(r, 600))
  questionSubmitting.value = false

  if (cfg.questionKeepAnswer) {
    // 留档：面板原地转成只读「已回答」，不用再补一条文本气泡把答案重复一遍
    questionAnswers.value = answers
  } else {
    cfg.questionShow = false
    messages.value.push({
      id: uid('u'),
      role: 'user',
      content: `我的回答：${answers.join(' / ')}`,
      status: 'done',
      createdAt: Date.now()
    })
  }

  const assistant = streaming.createAssistant(uid('a'))
  assistant.status = 'pending'
  messages.value.push(assistant)
  await runMockStream(assistant, answers.join('、'))
}

// —— 会话列表演示 ——
// 真实场景里这份列表来自后端；这里用本地数组演示 select / new / rename / delete 四个事件。
const examples = [
  {
    id: 'c1',
    title: '组件库能力总览',
    meta: '今天',
    question: '我想在 Vue 项目里加一个 AI 助手，怎么开始？',
    answer: [
      '可以先用 `ChatContainer` 搭出聊天页。它把消息列表、输入框和欢迎页组合在一起，适合直接嵌入已有的工作台。',
      '### 最小接入示例',
      '```vue\n<ChatContainer :messages="messages" theme="auto" @send="onSend" />\n```',
      '在 `onSend` 里把用户消息加入列表，再把模型的回复逐段追加到同一条助手消息中。需要管理多段对话时，可以在侧栏加上 **ConversationList**。'
    ].join('\n\n')
  },
  {
    id: 'c2',
    title: '接入流式输出',
    meta: '昨天',
    question: '如何让模型的回复逐字出现，同时显示思考过程？',
    answer: [
      '先创建一条助手消息，再根据分片的类型更新它。每个分片可以是单个字，也可以是一小段文字。',
      '```ts\nconst stream = useStreaming()\nconst reply = stream.createAssistant()\nmessages.value.push(reply)\nstream.append(reply, { type: "reasoning", delta: "整理思路…" })\nstream.append(reply, { type: "content", delta: "你好！" })\nstream.finish(reply)\n```',
      '思考内容会放在可折叠的区域里，正文会在下方持续更新。'
    ].join('\n\n')
  },
  {
    id: 'c3',
    title: '深色模式配色',
    meta: '3 天前',
    question: '怎么让聊天界面跟随系统的深浅色设置？',
    answer: [
      '把 `theme` 设为 `auto` 即可。系统外观变化时，聊天界面会同步切换。',
      '| 配置 | 显示方式 |\n| --- | --- |\n| `light` | 始终使用浅色 |\n| `dark` | 始终使用深色 |\n| `auto` | 跟随系统 |',
      '点击右上角的主题按钮，就能对比两套配色下的正文、气泡和输入框。'
    ].join('\n\n')
  }
]
let convSeq = examples.length
const demoConversations = ref<ConversationItem[]>(
  examples.map(({ id, title, meta }) => ({ id, title, meta }))
)
const demoActiveId = ref<string | null>(null)

/** 演示用的文件空间徽标：前两条会话固定展示，其余未设定（不渲染徽标） */
const demoConvFileSpaces: Record<number, { label: string; title?: string }> = {
  0: { label: 'zen-gitsync', title: 'D:\\workspace\\github_workspace\\zen-gitsync' },
  1: { label: 'blog', title: 'D:\\workspace\\gitee_workspace\\flowdash\\blog' }
}

/** 首项按配置展示"生成中"徽标（generatingText 非空时替代 meta） */
const convItems = computed<ConversationItem[]>(() =>
  demoConversations.value.map((item, index) => ({
    ...item,
    fileSpace: item.fileSpace ?? demoConvFileSpaces[index],
    generatingText: cfg.convGenerating && index === 0 ? '正在生成中...' : undefined
  }))
)

/** 切换会话时换一组演示消息，让"切换"看得见 */
function seedConversation(id: string | null) {
  const example = examples.find(entry => entry.id === id)
  clearMessages()
  if (!example) return

  const createdAt = Date.now()
  messages.value = [
    { id: uid('u'), role: 'user', content: example.question, status: 'done', createdAt },
    { id: uid('a'), role: 'assistant', content: example.answer, status: 'done', createdAt }
  ]
}

function onConvSelect(id: string) {
  demoActiveId.value = id
  seedConversation(id)
  mobilePane.value = 'chat'
}

function onConvNew() {
  convSeq += 1
  const id = `c${convSeq}`
  demoConversations.value.unshift({ id, title: `新会话 ${convSeq}`, meta: '刚刚 · 0 条' })
  demoActiveId.value = id
  clearMessages()
  mobilePane.value = 'chat'
}

function onConvRename(id: string, title: string) {
  const item = demoConversations.value.find((entry) => entry.id === id)
  if (item) item.title = title
}

function onConvDelete(id: string) {
  demoConversations.value = demoConversations.value.filter((entry) => entry.id !== id)
  if (demoActiveId.value === id) {
    demoActiveId.value = demoConversations.value[0]?.id ?? null
    seedConversation(demoActiveId.value)
  }
}

// —— 窄屏分页 ——
// 对话列被挤到放不下时，会话列表与对话不再并排，而是各占一页（列表页 ↔ 对话页）。
// 判断依据是「容器宽度」而不是「视口宽度」：`.demo-main` 一量就知道还剩多少地方给对话，
// 页面 padding 改了多少、浏览器缩放到多少，都不用跟着改阈值。
const NARROW_MIN_CHAT = 560 // 对话列的最小可用宽度，低于它就该分页了
const NARROW_LIST_WIDTH = 260 // .demo-conv 的宽度，和下面 CSS 里的值保持一致

const mainEl = ref<HTMLElement | null>(null)
const mainWidth = ref(0)
/** 分页模式下当前在哪一页 */
const mobilePane = ref<'list' | 'chat'>('chat')
/** 会话列表折叠态（v-model:collapsed；宿主自己把列宽收成 40px） */
const convCollapsed = ref(false)
let mainObserver: ResizeObserver | null = null

onMounted(() => {
  if (!mainEl.value || typeof ResizeObserver === 'undefined') return
  mainObserver = new ResizeObserver((entries) => {
    mainWidth.value = entries[0]?.contentRect.width ?? 0
  })
  mainObserver.observe(mainEl.value)
})

onBeforeUnmount(() => {
  mainObserver?.disconnect()
  mainObserver = null
})

/** 列表占位后对话列不够宽 —— 且确实有列表可切，才分页 */
const narrowSplit = computed(
  () => cfg.convShow && mainWidth.value > 0 && mainWidth.value - NARROW_LIST_WIDTH < NARROW_MIN_CHAT
)
const showChat = computed(() => !narrowSplit.value || mobilePane.value === 'chat')
const showList = computed(() => cfg.convShow && (!narrowSplit.value || mobilePane.value === 'list'))
/** 页栏标题：对话页显示当前会话名 */
const activeTitle = computed(
  () => demoConversations.value.find((entry) => entry.id === demoActiveId.value)?.title || ''
)

// 切到窄屏后保留正在阅读的对话。
watch(narrowSplit, () => {
  mobilePane.value = 'chat'
})

// —— 工具调用展示配置 ——
const toolCallsConfig = computed<ToolCallsConfig>(() => ({
  group: cfg.toolGroup,
  collapseThreshold: cfg.toolCollapseThreshold,
  defaultExpanded: cfg.toolExpanded
}))

// —— 思考块配置 ——
// defaultExpanded 是三态：面板里用 'default' 表示「不传、走组件默认行为」
const thinkingConfig = computed<ThinkingConfig>(() => ({
  scrollable: cfg.thinkScrollable,
  maxHeight: cfg.thinkMaxHeight,
  followStream: cfg.thinkFollowStream,
  scrollbar: cfg.thinkScrollbar,
  defaultExpanded: cfg.thinkExpanded === 'default' ? undefined : cfg.thinkExpanded === 'true',
  showDuration: cfg.thinkShowDuration
}))

// —— 消息元信息：耗时 / 首字延迟 / token ——
const messageMetaConfig = computed<MessageMetaConfig>(() => ({
  enable: cfg.metaEnable,
  items: cfg.metaItems,
  position: cfg.metaPosition,
  showForUser: cfg.metaShowForUser,
  visibility: cfg.metaVisibility
}))

// —— 侧边消息条：一条消息一根短横条 ——
const messageRailConfig = computed<MessageRailConfig>(() => ({
  enable: cfg.railEnable,
  align: cfg.railAlign,
  widthBy: cfg.railWidthBy,
  minWidth: cfg.railMinWidth,
  maxWidth: cfg.railMaxWidth,
  barHeight: cfg.railBarHeight,
  maxGap: cfg.railMaxGap,
  maxHeight: cfg.railMaxHeight,
  idleOpacity: cfg.railIdleOpacity,
  showTooltip: cfg.railShowTooltip,
  clickToScroll: cfg.railClickToScroll
}))

// —— 消息操作栏 ——
const actionsConfig = computed<MessageActionsConfig>(() => ({
  enable: cfg.actionsEnable,
  copy: cfg.actionsCopy,
  retry: cfg.actionsRetry,
  retryOnlyLast: cfg.actionsRetryOnlyLast,
  copiedDuration: cfg.actionsCopiedDuration
}))

// —— 附件上传 ——
// maxSize 面板上按 MB 填，这里换算成字节
const uploadConfig = computed<Partial<UploadConfig>>(() => {
  const c: Partial<UploadConfig> = {
    enabled: cfg.uploadEnabled,
    multiple: cfg.uploadMultiple
  }
  if (cfg.uploadAccept.trim()) c.accept = cfg.uploadAccept.trim()
  if (cfg.uploadMaxCount > 0) c.maxCount = cfg.uploadMaxCount
  if (cfg.uploadMaxSize > 0) c.maxSize = cfg.uploadMaxSize * 1024 * 1024
  return c
})

// —— 内容列宽度 ——
// 留空 = 不传，走组件的默认值（--acu-max-width 令牌：min(100%, 920px)）；
// 纯数字补 px，其余（'60ch' / '100%' 等）原样透传。
// 想对比「铺满」和「截断居中」，在面板里填 100% 即可。
//
// 输出的是拼好的 CSS 字符串：同一个值要喂两处——ChatContainer 的 max-width
// prop（字符串原样用）和常驻输入框那层的 --acu-max-width（见模板），
// 在这里统一拼好，两处才拿得到同一个数，消息列和输入框不会各走各的。
const demoMaxWidth = computed<string | undefined>(() => {
  const raw = String(cfg.maxWidth).trim()
  if (!raw) return undefined
  return /^\d+(\.\d+)?$/.test(raw) ? `${raw}px` : raw
})

/** 传给 ChatInput 的最终服务商图标：自定义 URL 优先，其次预设下拉（按当前主题取黑 / 白版） */
const demoModelIcon = computed(() => {
  const custom = String(cfg.modelIconCustom || '').trim()
  if (custom) return custom
  const preset = PROVIDER_ICON_PRESETS.find(p => p.id === cfg.modelIcon)
  if (!preset) return ''
  return resolvedTheme.value === 'dark' ? preset.dark : preset.light
})

/** 模型头像：自定义 URL 优先，其次内置品牌 key（resolveAvatar 把 key 换成 data URL） */
const demoAssistantAvatar = computed(() => {
  const custom = String(cfg.assistantAvatarCustom || '').trim()
  return custom || resolveAvatar(cfg.assistantAvatarPreset)
})

/** 用户头像：同一套（空串 = 组件自带人形图标） */
const demoUserAvatar = computed(() => {
  const custom = String(cfg.userAvatarCustom || '').trim()
  return custom || resolveAvatar(cfg.userAvatarPreset)
})

// —— 输入框占位：留空回落到组件默认值 ——
const inputPlaceholder = computed(() => {
  if (busy.value) {
    return cfg.queueAllow
      ? '正在生成中…发送会先排队，等本轮跑完自动接上'
      : '正在生成中…右侧按钮可停止'
  }
  return cfg.placeholder.trim() || undefined
})

// —— 调试模式：开启后展示「查看数据结构」按钮 ——
const showDebugModal = ref(false)
const debugJson = computed(() => JSON.stringify(messages.value, null, 2))

/**
 * 演示用：按正文长度反推一个「像真的」token 数，让元信息有数可看。
 *
 * 真实项目请直接用接口返回的 usage —— 各家字段名不同，组件库不做估算：
 * 估算出来的数字看着像真的，但会误导用户，比不显示更糟。
 */
function mockUsage(msg: ChatMessage): TokenUsage {
  const prompt = 26
  // reasoning 在多数厂商的实现里也算进 completion_tokens
  const completionChars = (msg.reasoning?.length ?? 0) + (msg.content?.length ?? 0)
  const completion = Math.max(12, Math.round(completionChars / 2.2))
  return {
    prompt,
    completion,
    total: prompt + completion,
    reasoning: msg.reasoning ? Math.round(msg.reasoning.length / 2.4) : undefined
  }
}

/** 收尾：补上演示用的 token 数再 finish（耗时由 useStreaming 自己算） */
function finishWithUsage(msg: ChatMessage) {
  msg.meta = { ...(msg.meta ?? {}), usage: mockUsage(msg) }
  streaming.finish(msg)
}

/**
 * 演示：动态生成追问建议（按上一轮 assistant 内容关键字匹配返回不同追问）。
 * 真实场景下可调用大模型 / 后端推荐接口。
 */
const dynamicFollowup: FollowupConfig = {
  title: '继续追问',
  mode: 'latest',
  provider: async (_last: ChatMessage, _history: ChatMessage[]) => {
    // 模拟接口耗时
    await new Promise((r) => setTimeout(r, 600))
    return [
      { id: 'f1', label: '能给个完整示例代码吗？', prompt: '给一个最小可运行的完整示例代码' },
      { id: 'f2', label: '讲讲底层实现', prompt: '它在底层是怎么实现的？' },
      { id: 'f3', label: '和其他库对比', prompt: '和同类组件库相比有什么优势？' }
    ]
  }
}

/** 演示：完全静态的追问列表（provider 不传时使用） */
const staticFollowup: PresetQuestion[] = [
  { id: 's1', label: '再来一个', prompt: '能再讲讲其他特性吗？' },
  { id: 's2', label: '怎么自定义主题？', prompt: '怎么自定义主题颜色？' },
  { id: 's3', label: '支持多语言吗？', prompt: '支持多语言吗？' },
  // 用来测试宽度自适应上限：长文字
  { id: 's4', label: '如果我想让它支持语音输入，或者在移动端键盘弹起时让输入框自适应上移，应该怎么接入这套组件库？', prompt: '...' }
] 

// 追问：动态 ↔ 静态 ↔ 关闭，其余字段由面板驱动
const followup = computed<FollowupConfig | PresetQuestion[] | undefined>(() => {
  if (cfg.followupMode === 'off') return undefined
  if (cfg.followupMode === 'static') return staticFollowup
  return {
    ...dynamicFollowup,
    title: cfg.followupTitle.trim() || undefined,
    mode: cfg.followupTrigger,
    showDuringStreaming: cfg.followupDuringStreaming,
    autoSend: cfg.followupAutoSend
  }
})

function clearMessages() {
  if (busy.value) onStop()
  demoQueue.value = []
  messages.value = []
  cfg.questionShow = false
  questionAnswers.value = []
}

function filesToAttachments(files: SelectedFile[]): ChatAttachment[] {
  return files.map((f) => ({
    id: f.id,
    name: f.file.name,
    size: f.file.size,
    type: f.file.type,
    preview: f.preview
  }))
}

// —— 停止生成 ——
// 置位后，正在跑的流式循环会在下一次 sleep 时抛哨兵错误，借此中断。
// 真实项目里这里应该换成 AbortController.abort() 中断 fetch。
const ABORT_SENTINEL = '__aborted__'
let abortRequested = false

function sleep(ms: number) {
  return new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      if (abortRequested) reject(new Error(ABORT_SENTINEL))
      else resolve()
    }, ms)
  })
}

function onStop() {
  abortRequested = true
}

/** 统一收尾：用户主动停止按「完成」处理（保留已经产出的内容），只有真错误才标记失败 */
function settle(msg: ChatMessage, e: unknown) {
  if (e instanceof Error && e.message === ABORT_SENTINEL) {
    msg.reasoningStatus = 'done'
    finishWithUsage(msg)
    const tail = '\n\n*（已停止生成）*'
    msg.content = msg.content ? msg.content + tail : tail.trim()
    // 分段视图里也要看到停止标记（与正文同一个收尾口径）
    if (!cfg.timelineMerge) {
      const tl = demoTimeline(msg)
      tl.push({ kind: 'content', text: tail })
    }
    // 中止 = 队列也停在这儿（内容保留），等用户点「立即发送」再继续 —— 与 zen-gitsync 同一口径：
    // 暂停标记在本轮真的收尾时才置，而不是点下停止的那一瞬间（否则会出现"已暂停"和停止按钮同时在场的一帧）
    if (demoQueue.value.length) cfg.queuePaused = true
  } else {
    streaming.fail(msg, (e as Error).message || '模拟失败')
    if (demoQueue.value.length) cfg.queuePaused = true
  }
}

async function onSend({ text, files }: { text: string; files: SelectedFile[] }) {
  // 生成中：开了排队就把它塞进队列（条带立刻能看到），等本轮跑完自动接上；
  // 没开排队则维持旧行为 —— 直接丢掉
  if (busy.value) {
    if (cfg.queueAllow) enqueueChat(text, files)
    return
  }
  // 直接敲消息 = 不等这个提问了：把面板和留档一起收起，别让旧问题挂在输入框上方
  cfg.questionShow = false
  questionAnswers.value = []
  // 分页模式下可能是在会话列表页敲的（输入框常驻，列表页也能发）：
  // 发完得跳到对话页，否则用户看不到自己刚发出去的消息
  mobilePane.value = 'chat'
  const userMsg: ChatMessage = {
    id: uid('u'),
    role: 'user',
    content: text,
    status: 'done',
    attachments: filesToAttachments(files),
    createdAt: Date.now()
  }
  messages.value.push(userMsg)

  const assistant = streaming.createAssistant(uid('a'))
  assistant.status = 'pending'
  messages.value.push(assistant)
  if (text === '北京今天天气怎么样？') {
    await runToolCallDemo(assistant)
  } else if (text === '帮我排查一下项目报错') {
    await runMultiToolCallDemo(assistant)
  } else if (text === '帮我分析一下这段超长思考过程') {
    await runLongThinkingDemo(assistant)
  } else if (text === '列出仓库的开发计划' || text === '帮我把这个仓库的计划列出来') {
    await runPlanToolDemo(assistant)
  } else if (text === '改一下这几个文件的样式') {
    await runFileChangeDemo(assistant)
  } else if (text === '演示时间线分段：多段思考与工具交错') {
    await runTimelineDemo(assistant)
  } else {
    await runMockStream(assistant, text)
  }

  // 本轮正常跑完 → 自动接队首。被停止（abortRequested）时不接：
  // 队列留在条带里、进入暂停态，等用户点「立即发送」再走
  if (!abortRequested && !cfg.queuePaused) void flushQueued()
}

function onSelect(q: PresetQuestion) {
  if (q.id === 'q8') {
    seedMultiTurnDemo()
    return
  }
  if (q.id === 'q9') {
    // 提问面板演示：直接打开面板（真实场景由后端 ask_user 事件触发）
    cfg.questionShow = true
    return
  }
  onSend({ text: q.prompt, files: [] })
}

/**
 * 演示用：一次性铺出一段多轮对话，好让左侧那列消息条有内容可看。
 * 问答长度刻意长短不一，用来对比「按长度取宽」与「等宽」两种策略。
 */
function seedMultiTurnDemo() {
  const turns: Array<[string, string]> = [
    ['组件库支持哪些能力？', '支持流式输出、思考过程折叠、Markdown 渲染（Shiki 代码高亮）、附件上传、工具调用折叠、浅色/深色双主题。'],
    ['流式怎么接入？', '用 useStreaming() 创建 assistant 消息，逐块 append 即可；组件会自动区分 content 与 reasoning 两个通道。'],
    ['主题怎么配？', '传 theme="light" | "dark" | "auto" 三选一，auto 跟随系统。底层是 CSS 变量，可以深度定制。'],
    ['长思考会不会把气泡撑爆？', '不会。思考正文默认有 320px 高度上限，超出后内部滚动，流式输出时还会自动贴底跟随；你手动往上滚之后跟随暂停，滚回底部自动恢复。'],
    ['附件呢？', '支持点击与拖拽，图片出缩略图、其他文件出卡片，都可以移除；图片还能点击放大预览。'],
    ['这一条是故意写长的提问，用来验证侧边条在「按长度取宽」时，能不能把长提问也画成明显更长的一根，从而让整段对话的节奏一眼可辨。', '收到。这条回答同样偏长，方便和上面的短回答形成对比 —— 你会看到侧边条里长答案的那几根明显更长。']
  ]
  const now = Date.now()
  messages.value = turns.flatMap(([question, answer], i) => [
    { id: `seed-u${i}`, role: 'user' as const, content: question, status: 'done' as const, createdAt: now },
    { id: `seed-a${i}`, role: 'assistant' as const, content: answer, status: 'done' as const, createdAt: now }
  ])
}

function onFollowupSelect(q: PresetQuestion, _source: ChatMessage) {
  // 追问的自动发送由 ChatContainer 的 send 事件兜住（见模板上的 @send）：
  // followup.autoSend 默认 true，点击后组件会 emit send，宿主按普通消息处理。
  // 这里只留一条日志，方便调试点击命中。
  // eslint-disable-next-line no-console
  console.log('[followup clicked]', q)
}

function onRetry(msg: ChatMessage) {
  msg.status = 'streaming'
  msg.content = ''
  msg.reasoning = ''
  msg.reasoningStatus = undefined
  msg.error = undefined
  // 分段视图同样要从零开始：不清掉的话，重试会接在上一轮的段后面
  msg.timeline = undefined
  // 计时状态必须一起清掉，否则新一次生成算出来的耗时是从上一次开始算的
  resetStreamTiming(msg)
  runMockStream(msg, '重新生成')
}

// —— 演示：超长思考过程（验证正文超高后内部滚动） ——
async function runLongThinkingDemo(msg: ChatMessage) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(400)
    msg.status = 'streaming'
    msg.reasoningStatus = 'streaming'
    for (const ch of buildLongReasoning()) {
      demoAppend(msg, 'reasoning', ch)
      await sleep(3)
    }
    msg.reasoningStatus = 'done'
    await sleep(260)

    const content =
      '上面这段思考有三千多字，但**卡片高度被 320px 上限截住了**，正文在内部滚动。\n\n' +
      '- 流式期间会自动贴底跟随\n' +
      '- 你手动往上滚之后跟随暂停，滚回底部又会恢复\n' +
      '- 滚动到边界不会把外层消息列表一起带走\n\n' +
      '如果不想被截断，传 `:thinking-config="{ scrollable: false }"` 即可恢复成全部铺开。'
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(12)
    }
    finishWithUsage(msg)
  } catch (e) {
    settle(msg, e)
  } finally {
    busy.value = false
  }
}

// 故意写长，用来触发思考正文的滚动
function buildLongReasoning(): string {
  return [
    "用户想知道这段思考为什么这么长。先理一下需要交代的点：高度上限、内部滚动、流式跟随、以及怎么关掉。",
    "我应该先给出一段足够长的思考内容，长到超过 320px 的默认上限，否则滚动效果根本看不出来。",
    "写多长合适？按 18px 行高、每行约 60 字符估算，320px 大概能放十来行；要让人一眼看出被截住，最好写到四五十行。",
    "内容本身也得像真的推理过程，不能是纯占位文本，否则看演示的人会以为组件坏了。",
    "那就照着一次真实的排查过程写：先看项目结构，再看依赖版本，然后逐个确认配置文件，最后给结论。",
    "第一步，确认 node 和 npm 版本。这个信息决定了后面能不能用某些新语法，以及依赖的 engines 约束满不满足。",
    "第二步，看 node_modules 是否存在。不存在的话就得先装依赖，那就得多等一会儿，这时最好给个流式提示。",
    "顺带确认一下 lockfile 的格式，pnpm-lock 还是 package-lock，两种包管理器的行为差异会影响后续命令的选择。",
    "第三步，检查 .env 这类本地配置。很多构建脚本会读它，缺了就直接报 file not found，而且报错位置往往很隐蔽。",
    "如果 .env 缺失但没有 .env.example 可以复制，那就得回头问用户要，不能自己瞎编一个，否则跑出来的结果没意义。",
    "第四步，确认 .gitignore 有没有把 .env 排除掉。这个和第三步是两件事：一个是文件在不在，一个是被不被跟踪。",
    "第五步，看构建配置里有没有额外的资源声明，比如 extraResources，这类路径是字面匹配的，文件不存在就会抛错。",
    "第六步，检查代理和镜像设置。在国内的网络环境下，默认 registry 经常超时，但直接换镜像又可能和 lockfile 里的 resolved 地址冲突。",
    "这里有个细节值得留意：lockfile 里记录的是完整的 tarball 地址，所以只改 registry 未必生效，得看包管理器是否严格遵循 lockfile。",
    "第七步，确认构建脚本里有没有预设镜像变量。如果脚本自己设置了镜像地址，那说明作者本来就考虑了网络问题，先按原样跑。",
    "最后，把所有不确定项列出来，按「会直接导致失败」和「只是可能变慢」分两类，先解决前一类。",
    "结论：先装依赖，再补 .env，然后跑一次构建看真实报错。不要在没有任何报错信息的情况下凭猜测改配置。",
    "对了，还得提醒一句：如果构建耗时很长，记得把命令超时时间调大，否则会被中途掐断，看到的日志也是不完整的。",
    "思考到这里应该够长了。接下来把结论整理成正文回答，注意别再重复这一大段推理。"
  ].join('\n\n')
}

// —— mock 流式：先输出 reasoning，再输出 content ——
async function runMockStream(msg: ChatMessage, _userText: string) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(500)
    msg.status = 'streaming'

    const reasoning = buildReasoning()
    msg.reasoningStatus = 'streaming'
    for (const ch of reasoning) {
      demoAppend(msg, 'reasoning', ch)
      await sleep(6 + Math.random() * 14)
    }
    msg.reasoningStatus = 'done'
    await sleep(220)

    const content = buildAnswer()
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(4 + Math.random() * 10)
    }
    finishWithUsage(msg)
  } catch (e) {
    settle(msg, e)
  } finally {
    busy.value = false
  }
}

// —— 演示：工具调用全流程（reasoning → running → done + 结果 → 正文） ——
async function runToolCallDemo(msg: ChatMessage) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(400)
    msg.status = 'streaming'

    // 1) reasoning
    msg.reasoningStatus = 'streaming'
    const reasoning = '用户问的是天气，需要调用 get_weather 工具拉取北京实时数据。'
    for (const ch of reasoning) {
      demoAppend(msg, 'reasoning', ch)
      await sleep(8)
    }
    msg.reasoningStatus = 'done'
    await sleep(200)

    // 2) 推送工具调用（running 状态）。所有后续变更都通过 msg 改，强制走 Vue 的 reactive proxy
    demoSetToolCalls(msg, [
      {
        id: uid('tc'),
        name: 'get_weather',
        argsPreview: 'city=北京, unit=celsius',
        arguments: JSON.stringify({ city: '北京', unit: 'celsius' }, null, 2),
        status: 'running'
      }
    ])
    await sleep(1200)

    // 3) 标记完成 + 回填结果（通过 msg proxy 直接改，避免绕开响应式）
    msg.toolCalls[0].status = 'done'
    msg.toolCalls[0].result = JSON.stringify(
      {
        city: '北京',
        temp: 22,
        unit: 'celsius',
        condition: '晴',
        humidity: 41,
        updated_at: '2026-07-31 14:00'
      },
      null,
      2
    )
    await sleep(300)

    // 4) 基于工具结果生成正文
    const content =
      '已为你查询：**北京** 当前 **晴**，气温 **22°C**，湿度 41%。\n\n' +
      '> 工具返回时间：2026-07-31 14:00'
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(8)
    }
    finishWithUsage(msg)
  } catch (e) {
    settle(msg, e)
  } finally {
    busy.value = false
  }
}

// —— 演示：文件改动（本轮清单挂在回复末尾 + 可折叠 + 右侧抽屉看 diff） ——
async function runFileChangeDemo(msg: ChatMessage) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(300)
    msg.status = 'streaming'

    const calls = [
      {
        name: 'edit_file',
        args: {
          path: 'src/utils/format.ts',
          old_string: 'export function formatClock(ts: number): string {\n  const d = new Date(ts)\n  return d.toLocaleTimeString()\n}',
          new_string:
            'export function formatClock(ts: number): string {\n  const d = new Date(ts)\n  const pad = (n: number) => String(n).padStart(2, \'0\')\n  return `${pad(d.getHours())}:${pad(d.getMinutes())}`\n}'
        }
      },
      {
        name: 'edit_file',
        args: {
          path: 'src/components/FileChangeList/FileChangeList.vue',
          old_string: '      <FileChangeList\n        :changes="changes"\n        :labels="labels"\n      />',
          new_string:
            '      <FileChangeList\n        :changes="changes"\n        :labels="labels"\n        open-mode="drawer"\n      />'
        }
      },
      {
        name: 'write_file',
        args: {
          path: 'src/styles/prose.css',
          content:
            '.acu-diff-row {\n  display: flex;\n  height: 20px;\n  line-height: 20px;\n  font-family: var(--acu-font-mono);\n}\n\n.acu-diff-row.is-add {\n  background: var(--acu-diff-add-bg);\n}\n\n.acu-diff-row.is-del {\n  background: var(--acu-diff-del-bg);\n}'
        }
      }
    ]

    demoSetToolCalls(msg, calls.map((call) => ({
      id: uid('tc'),
      name: call.name,
      argsPreview: (call.args as { path: string }).path,
      arguments: JSON.stringify(call.args),
      status: 'running' as const
    })))

    for (let i = 0; i < msg.toolCalls.length; i += 1) {
      await sleep(320)
      const tc = msg.toolCalls[i]
      tc.status = 'done'
      tc.result = 'ok'
    }

    await sleep(240)
    const content =
      '改完了：**3 个文件**，清单跟在这一轮末尾（标题行可点开/收起），点任意一行从右侧看完整 diff。\n\n' +
      '- `format.ts`：时间格式改成 `HH:mm`，补齐两位数\n' +
      '- `FileChangeList.vue`：默认走抽屉\n' +
      '- `prose.css`：新增 diff 行样式'
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(6)
    }

    finishWithUsage(msg)
  } finally {
    busy.value = false
  }
}

// —— 演示：一条消息里连续出现大量工具调用（验证默认折叠为「只展示最新一个」） ——
async function runMultiToolCallDemo(msg: ChatMessage) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(400)
    msg.status = 'streaming'

    msg.reasoningStatus = 'streaming'
    const reasoning = '项目报错涉及多个文件，先定位 TailwindCSS 版本冲突，再逐一读取相关配置。'
    for (const ch of reasoning) {
      demoAppend(msg, 'reasoning', ch)
      await sleep(6)
    }
    msg.reasoningStatus = 'done'
    await sleep(160)

    const steps: Array<{ name: string; argsPreview: string; result?: string; status?: 'background' }> = [
      { name: 'list_files', argsPreview: 'path=./', result: 'src/  vite.config.ts  package.json  index.html' },
      { name: 'read_file', argsPreview: 'path=package.json', result: '{\n  "dependencies": { "tailwindcss": "^4.0.0" }\n}' },
      // 后台命令：这一轮已经返回，但进程还在跑 —— 卡片保持展开、状态是脉冲点不是绿勾
      { name: 'run_command', argsPreview: '[后台] npm run dev', status: 'background',
        result: '$ npm run dev\n(后台运行 · id bg_1 · pid 4242)\nVITE v5.0.0  ready in 421 ms\n➜  Local:   http://localhost:5544/' },
      { name: 'run_command', argsPreview: 'npx tailwindcss -v', result: 'tailwindcss v4.0.0' },
      { name: 'run_command', argsPreview: 'npm ls tailwindcss', result: '└── tailwindcss@4.0.0' },
      { name: 'read_file', argsPreview: 'path=vite.config.ts', result: 'export default defineConfig({ plugins: [vue()] })' },
      { name: 'grep_search', argsPreview: 'pattern=@tailwind', result: 'src/styles/index.scss:  @tailwind base;' },
      { name: 'read_file', argsPreview: 'path=src/styles/index.scss', result: '@tailwind base;\n@tailwind components;' },
      { name: 'write_file', argsPreview: 'path=src/styles/index.scss', result: 'ok' },
      { name: 'run_command', argsPreview: 'npm run dev', result: 'ready in 421 ms' },
      { name: 'read_file', argsPreview: 'path=src/main.ts', result: 'import "./styles/index.scss"' },
      { name: 'run_command', argsPreview: 'npm run build', result: 'built in 3.20s' },
      { name: 'read_file', argsPreview: 'path=src/components/App.vue', result: '<template>...</template>' }
    ]

    // 1) 先一次性挂上 running 列表（模拟模型一次性下发多个 tool_call）
    demoSetToolCalls(msg, steps.map((s) => ({
      id: uid('tc'),
      name: s.name,
      argsPreview: s.argsPreview,
      arguments: s.argsPreview,
      status: 'running' as const
    })))

    // 2) 逐个完成，模拟真实执行节奏
    for (let i = 0; i < steps.length; i++) {
      await sleep(220)
      const tc = msg.toolCalls[i]
      tc.status = steps[i].status ?? 'done'
      tc.result = steps[i].result
    }

    await sleep(240)
    const content =
      '排查完成：根因是 **TailwindCSS v4** 的 `@tailwind` 指令在 v4 中已废弃，\n\n' +
      '已在 `src/styles/index.scss` 中改为 `@import "tailwindcss";`，构建通过 ✅'
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(8)
    }
    finishWithUsage(msg)
  } catch (e) {
    settle(msg, e)
  } finally {
    busy.value = false
  }
}

// —— 演示：计划工具 update_plan（验证「计划常驻 + 三态勾选 + 折叠态不被折没」） ——
async function runPlanToolDemo(msg: ChatMessage) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(360)
    msg.status = 'streaming'

    msg.reasoningStatus = 'streaming'
    const reasoning = '任务横跨组件库与宿主两处，先把要做的事拆成可核对的步骤，再逐步推进。'
    for (const ch of reasoning) {
      demoAppend(msg, 'reasoning', ch)
      await sleep(6)
    }
    msg.reasoningStatus = 'done'
    await sleep(150)

    // 真实链路里 arguments 就是模型给的原始 JSON，这里保持一致（组件自己会解析）
    const planArgs = (steps: unknown[], explanation: string) =>
      JSON.stringify({ steps, explanation })

    demoSetToolCalls(msg, [
      {
        id: uid('tc'),
        name: 'update_plan',
        argsPreview: '3 步 · 1 进行中',
        arguments: planArgs(
          [
            { content: '读现有 ToolCallGroup 的折叠逻辑', status: 'completed' },
            { content: '抽出 parsePlanArgs 并让计划块常驻', status: 'in_progress' },
            { content: '宿主升级依赖并跑 tsc / build', status: 'pending' }
          ],
          '先让库自己认计划，再让宿主传原始参数。'
        ),
        status: 'done',
        result: '已记录 3 步（1 进行中 / 1 完成 / 1 待办）'
      }
    ] as ToolCall[])

    const others: Array<{ name: string; argsPreview: string; result: string }> = [
      { name: 'read_file', argsPreview: 'path=src/components/ToolCallGroup/ToolCallGroup.vue', result: '// 折叠态只保留最新一个工具调用\n...' },
      { name: 'edit_file', argsPreview: 'path=src/components/ToolCallGroup/ToolCallGroup.vue', result: 'ok（+18 −3）' },
      { name: 'run_command', argsPreview: 'npm run type-check', result: '$ npm run type-check\n(exit 0)\n无类型错误' },
      { name: 'run_command', argsPreview: 'npm run build', result: '$ npm run build\n(exit 0)\ndist/ai-chat-ui.es.js  312.40 kB' }
    ]
    for (const o of others) {
      const tc: ToolCall = {
        id: uid('tc'),
        name: o.name,
        argsPreview: o.argsPreview,
        arguments: o.argsPreview,
        status: 'running'
      }
      msg.toolCalls.push(tc)
      await sleep(240)
      tc.status = 'done'
      tc.result = o.result
    }

    // 收尾再更新一次计划：状态流转要能看出来
    await sleep(200)
    const upd: ToolCall = {
      id: uid('tc'),
      name: 'update_plan',
      argsPreview: '3 步 · 2 完成',
      arguments: planArgs(
        [
          { content: '读现有 ToolCallGroup 的折叠逻辑', status: 'completed' },
          { content: '抽出 parsePlanArgs 并让计划块常驻', status: 'completed' },
          { content: '宿主升级依赖并跑 tsc / build', status: 'in_progress' }
        ],
        '库侧已经好了，现在切宿主。'
      ),
      status: 'done',
      result: '已记录 3 步（2 完成 / 1 进行中）'
    }
    msg.toolCalls.push(upd)
    await sleep(200)

    const content =
      '计划已更新：**3 步全部推进**，其中 2 步完成。\n\n' +
      '注意计划块在工具组**折叠时依然常驻** —— 折叠只藏别的工具调用，不会把当前计划折没。'
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(8)
    }
    finishWithUsage(msg)
  } catch (e) {
    settle(msg, e)
  } finally {
    busy.value = false
  }
}

// —— 演示：时间线分段（多段思考与工具交错） ——
// 合并布局会把所有思考收到顶部、所有工具收在中间；关掉「合并为一整轮」后，
// MessageBubble 按 timeline 逐段渲染：思考 → 工具 → 再思考 → 工具 → 回答。
async function runTimelineDemo(msg: ChatMessage) {
  busy.value = true
  abortRequested = false
  try {
    await sleep(360)
    msg.status = 'streaming'

    // 第一段思考
    msg.reasoningStatus = 'streaming'
    for (const ch of '先确认要查什么：用户要北京天气，需要调用天气工具。') {
      demoAppend(msg, 'reasoning', ch)
      await sleep(6)
    }
    msg.reasoningStatus = 'done'
    await sleep(200)

    // 第一个工具
    const tc1 = reactive<ToolCall>({
      id: uid('tc'),
      name: 'get_weather',
      argsPreview: 'city=北京',
      arguments: JSON.stringify({ city: '北京' }, null, 2),
      status: 'running'
    })
    demoAddToolCalls(msg, [tc1])
    await sleep(700)
    tc1.status = 'done'
    tc1.result = '{"city":"北京","temp":22,"condition":"晴"}'
    await sleep(180)

    // 第二段思考：拿到结果后再想一次（这一段的「位置」只在分段模式里看得出来）
    msg.reasoningStatus = 'streaming'
    for (const ch of '温度拿到了。回答里还差湿度和空气质量，再查一次。') {
      demoAppend(msg, 'reasoning', ch)
      await sleep(6)
    }
    msg.reasoningStatus = 'done'
    await sleep(180)

    // 第二个工具
    const tc2 = reactive<ToolCall>({
      id: uid('tc'),
      name: 'get_air_quality',
      argsPreview: 'city=北京',
      arguments: JSON.stringify({ city: '北京' }, null, 2),
      status: 'running'
    })
    demoAddToolCalls(msg, [tc2])
    await sleep(700)
    tc2.status = 'done'
    tc2.result = '{"aqi":42,"humidity":41}'
    await sleep(180)

    // 正文
    const content =
      '查询完成：**北京** 当前 **晴**，**22°C**，湿度 41%，空气质量优（AQI 42）。\n\n' +
      '这条回答在「合并为一整轮」开 / 关下的布局不同：关掉后，两段思考各自留在它发生的位置。'
    for (const ch of content) {
      demoAppend(msg, 'content', ch)
      await sleep(8)
    }
    finishWithUsage(msg)
  } catch (e) {
    settle(msg, e)
  } finally {
    busy.value = false
  }
}

function buildReasoning(): string {
  return [
    '用户发来了一条消息，我需要清晰展示 ai-chat-ui 的核心能力。',
    '先组织结构：功能概览 → 代码示例 → 能力对照表，',
    '代码块用 Vue SFC 演示接入方式，表格列出关键能力，',
    '引用块强调流式 append 的用法，确保 Markdown 各元素都能渲染到位。'
  ].join('')
}

function buildAnswer(): string {
  return `## 功能概览

**ai-chat-ui** 是一个面向大模型对话场景的 Vue 3 组件库，支持以下能力：

1. 流式输出渲染（逐字呈现 + 光标）
2. 「思考过程」独立折叠块
3. 完整 Markdown 渲染与代码高亮
4. Mermaid 流程图 / 时序图（可切源码）
5. 附件上传与预览

### 代码示例

下面是一个最小接入示例：

\`\`\`vue
<template>
  <ChatContainer
    :messages="messages"
    theme="dark"
    @send="onSend"
  />
<\/template>

<script setup lang="ts">
import { ref } from 'vue'
import { ChatContainer, useStreaming } from 'ai-chat-ui'
import 'ai-chat-ui/style.css'

const messages = ref([])
const streaming = useStreaming()

async function onSend({ text }) {
  messages.value.push({ id: 'u1', role: 'user', content: text, status: 'done' })
  const assistant = streaming.createAssistant()
  messages.value.push(assistant)
  for await (const chunk of callLLM(text)) {
    streaming.append(assistant, chunk)
  }
}
<\/script>
\`\`\`

> 提示：\`useStreaming().append\` 接收 \`{ type: 'content' | 'reasoning', delta }\` 分片，组件会自动区分思考与正文。

### 流程图（Mermaid）

\`\`\`mermaid
flowchart TD
  A[用户提问] --> B{需要调工具?}
  B -- 是 --> C[并行执行工具]
  C --> D[整合结果]
  B -- 否 --> D
  D --> E[流式输出正文]
  E --> F[写入会话历史]
\`\`\`

时序上也说得通：

\`\`\`mermaid
sequenceDiagram
  participant U as 用户
  participant C as ChatContainer
  participant M as 模型
  U->>C: 发送消息
  C->>M: POST /chat (stream)
  M-->>C: delta.reasoning
  M-->>C: delta.content
  C-->>U: 打字机效果渲染
\`\`\`

写坏的图不会白屏，会自己退回源码：
\`\`\`mermaid
flowchart TD
  A[想画个图 --> B[忘了收括号
\`\`\`

### 能力对照

| 能力 | 说明 |
| --- | --- |
| 流式 | 支持 \`content\` / \`reasoning\` 双通道 |
| 主题 | 浅色 / 深色 / 跟随系统 |
| 附件 | 拖拽 + 点击，图片缩略图 |
| Markdown | 标题、列表、表格、引用、代码高亮 |
| 图表 | \`mermaid\` 代码块直接画流程图 / 时序图，渲染失败退回源码 |

行内代码 \`useStreaming\` 与 \`MarkdownRenderer\` 均可独立使用，详见 [示例文档](https://example.com)。

- 支持嵌套列表
  - 二级项
  - 二级项
- 另一项`
}
</script>

<style>
html,
body,
#app {
  height: 100%;
  margin: 0;
}
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
    'Microsoft YaHei', sans-serif;
  background: var(--acu-bg);
}
</style>

<style scoped>
.demo-app {
  display: flex;
  flex-direction: column;
  height: 100%;
  height: 100dvh;
  font-family: var(--acu-font-sans);
  background: var(--acu-bg);
  color: var(--acu-text);
}

.demo-header,
.demo-brand,
.demo-actions,
.demo-btn {
  display: flex;
  align-items: center;
}

.demo-header {
  justify-content: space-between;
  gap: 12px;
  padding: 14px 24px;
  border-bottom: 1px solid var(--acu-border);
}

.demo-brand { gap: 9px; }
.demo-logo { width: 32px; height: 32px; color: var(--acu-primary); }
.demo-title { font-size: 20px; font-weight: 700; letter-spacing: -0.65px; }
.demo-subtitle {
  margin-left: 5px;
  padding-left: 14px;
  border-left: 1px solid var(--acu-border-strong);
  color: var(--acu-text-muted);
  font-size: 13px;
}
.demo-actions { gap: 6px; }
.demo-btn {
  justify-content: center;
  gap: 7px;
  padding: 0 9px;
  height: 34px;
  font: inherit;
  font-size: 13px;
  white-space: nowrap;
  border: 0;
  background: transparent;
  color: var(--acu-text-secondary);
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}
.demo-btn svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.demo-settings { background: var(--acu-surface); padding: 0 12px; }
.demo-btn:hover,
.demo-btn--on { background: var(--acu-primary-soft); color: var(--acu-primary); }
.demo-btn--primary { background: var(--acu-primary); color: var(--acu-primary-contrast); }
.demo-btn--primary:hover { background: var(--acu-primary-hover); }

@media (max-width: 600px) {
  .demo-header { padding: 9px 12px; flex-wrap: wrap; gap: 4px; }
  .demo-brand { gap: 6px; }
  .demo-title { font-size: 17px; }
  .demo-subtitle { display: none; }
  .demo-actions { gap: 2px; }
  .demo-btn { padding: 0 7px; }
}

/* —— 全量配置面板 —— */
.demo-config {
  flex: 0 1 auto;
  max-height: 56vh;
  overflow-y: auto;
  margin-bottom: 12px;
  padding: 4px;
  background: var(--acu-card-bg);
  border: 1px solid var(--acu-border);
  border-radius: 14px;
  box-shadow: 0 2px 12px rgba(24, 24, 27, 0.05);
  overscroll-behavior: contain;
}
.demo-config::-webkit-scrollbar {
  width: 8px;
}
.demo-config::-webkit-scrollbar-thumb {
  background: var(--acu-border-strong);
  border-radius: 4px;
}

.demo-config-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(252px, 1fr));
  gap: 10px;
  padding: 8px;
}

.demo-config-group {
  padding: 10px 12px 6px;
  background: var(--acu-surface);
  border: 1px solid var(--acu-border);
  border-radius: 10px;
}

.demo-config-group-head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-bottom: 2px;
}
/* 标题不许被压缩——否则长 prop 名会把中文标题挤成一列一个字 */
.demo-config-group-title {
  flex: 0 0 auto;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--acu-text);
}
.demo-config-group-prop {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 10.5px;
  color: var(--acu-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.demo-config-group-desc {
  margin: 2px 0 8px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--acu-text-muted);
}

.demo-config-row {
  padding: 4px 0;
}
.demo-config-row + .demo-config-row {
  border-top: 1px dashed var(--acu-border);
}
.demo-config-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.demo-config-label {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  line-height: 1.4;
  color: var(--acu-text-secondary);
}
.demo-config-ctrl {
  flex: 0 0 auto;
  display: flex;
  justify-content: flex-end;
}
/* 第二行：字段名 + 说明。放在独立一行，避免把上面那行的标签挤成一列一个字 */
.demo-config-sub {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
  margin-top: 1px;
}
.demo-config-field {
  font-size: 10px;
  color: var(--acu-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.demo-config-hint {
  font-size: 10px;
  line-height: 1.4;
  color: var(--acu-text-muted);
}

.demo-config-check {
  width: 15px;
  height: 15px;
  accent-color: var(--acu-primary);
  cursor: pointer;
}
.demo-config-select,
.demo-config-text,
.demo-config-num {
  padding: 3px 6px;
  font-size: 11.5px;
  font-family: inherit;
  color: var(--acu-text);
  background: var(--acu-card-bg);
  border: 1px solid var(--acu-border-strong);
  border-radius: 6px;
  outline: none;
}
.demo-config-select,
.demo-config-text {
  width: 122px;
}
.demo-config-num {
  width: 70px;
}
.demo-config-select:focus,
.demo-config-text:focus,
.demo-config-num:focus {
  border-color: var(--acu-primary);
  box-shadow: 0 0 0 2px var(--acu-primary-soft);
}
.demo-config-multi {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px 10px;
  max-width: 200px;
}
.demo-config-multi-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  cursor: pointer;
}
.demo-config-multi-item input {
  width: 13px;
  height: 13px;
  accent-color: var(--acu-primary);
  cursor: pointer;
}

/*
  主区用 grid 划三块：会话列表 / 对话 / 输入框。
  宽屏两列两行 —— 列表整列贯通，右边上是对话、右下是输入框，
  输入框因此只落在对话那一列里，不会伸到列表底下。

  这里同时是中间这张卡片的主题根（:data-theme）：输入框被拆到 ChatContainer
  外面之后，如果只有对话区是深色，卡片底部就会横着一条深色输入框、
  上面却是一片浅色。卡片自己的底色也改用令牌，跟着一起切。
*/
.demo-main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  grid-template-areas:
    'list chat'
    'list composer';
  overflow: hidden;
  background: var(--acu-bg);
}

/*
  分页模式（窄屏）：列表与对话二选一占满中间区，输入框照旧钉在最下方。
  两块都落在 stage 这一格里，靠 showList / showChat 控制谁可见。
*/
.demo-main.is-paged {
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'stage'
    'composer';
}
.demo-main.is-paged .demo-conv,
.demo-main.is-paged > :deep(.acu-chat) {
  grid-area: stage;
}

/*
  常驻输入框：留白和渐变跟 ChatContainer 内置的那条 .acu-chat-footer 对齐，
  拆出来之后视觉上不该有任何差别。
  .demo-main 前缀是为了稳赢 .acu-root 自带的 background（同为单类名，谁后加载谁生效）。
*/
.demo-main .demo-composer {
  grid-area: composer;
  padding: 12px 16px clamp(16px, 4vh, 40px);
  /* 纯色而不再是 `linear-gradient(to top, var(--acu-bg) 70%, transparent)`：
     演示页里这条渐变同样是 no-op（.demo-main 自带同色 acu-root 底），
     而宿主把输入框拆出去单独摆时它会露出宿主面板底色、多一条异色带 —— 与库同口径删掉 */
  background: var(--acu-bg);
}

/* —— 窄屏分页栏（仅分页模式渲染）—— */
.demo-pagebar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  min-width: 0;
}
.demo-pagebar-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 6px 10px 6px 8px;
  font-size: 13px;
  font-family: inherit;
  color: var(--acu-text-secondary);
  background: var(--acu-card-bg);
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.demo-pagebar-back:hover {
  background: var(--acu-primary-soft);
  color: var(--acu-primary);
}
.demo-pagebar-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  color: var(--acu-text);
}

/* 会话列表预览区：260px 宽，顺便预演窄面板下的紧凑表现 */
.demo-conv {
  grid-area: list;
  width: 260px;
  min-width: 0;
  /* 演示页没有全局盒模型重置，这里必须自己声明：content-box 下 width: 100%
     （分页模式）会变成「100% + 左右 padding」，比 .demo-main 宽出 26px，
     被 overflow: hidden 一裁，列表行的右侧圆角就没了、操作按钮贴着边框。
     顺带让宽屏下的 260px 真的等于 NARROW_LIST_WIDTH（否则实际是 286px）。 */
  box-sizing: border-box;
  padding: 20px 14px;
  border-right: 1px solid var(--acu-border);
  background: var(--acu-surface);
  overflow: hidden;
}

/* 分页模式下的列表页：独占整块中间区，不再有分隔线 */
.demo-conv--page {
  width: 100%;
  border-right: none;
}

/* 折叠态：列宽收到收纳条宽度。宿主自己收列宽 —— 库收不动宿主的 grid/flex，
   .acu-conv 只负责把收纳条画满这一列（padding 也要跟着收，否则 40px 里只剩 16px）。 */
.demo-conv.is-collapsed {
  width: 40px;
  padding: 14px 6px;
}

/* 列表出现时让对话容器让出宽度（ChatContainer 根节点是 .acu-chat） */
.demo-main > :deep(.acu-chat) {
  grid-area: chat;
  min-width: 0;
}

/* —— 调试浮动按钮 —— */
.demo-debug-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 50;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  font-size: 13px;
  font-family: inherit;
  color: var(--acu-card-bg);
  background: var(--acu-primary);
  border: none;
  border-radius: 999px;
  box-shadow: var(--acu-shadow);
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.demo-debug-fab:hover {
  transform: translateY(-1px);
  box-shadow: var(--acu-shadow-lg);
}

/* —— 调试模态框 —— */
.demo-debug-modal {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(24, 24, 27, 0.55);
  backdrop-filter: blur(2px);
}
.demo-debug-panel {
  width: min(880px, 92vw);
  max-height: 86vh;
  background: var(--acu-card-bg);
  border-radius: 12px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.demo-debug-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--acu-border);
}
.demo-debug-panel-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--acu-text);
}
.demo-debug-panel-sub {
  font-size: 12px;
  color: var(--acu-text-muted);
  margin-top: 2px;
}
.demo-debug-panel-actions {
  display: flex;
  gap: 8px;
}
.demo-debug-pre {
  flex: 1;
  margin: 0;
  padding: 16px 18px;
  overflow: auto;
  background: var(--acu-surface);
  font-family: 'JetBrains Mono', 'Fira Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  color: var(--acu-text);
  white-space: pre;
}
</style>
