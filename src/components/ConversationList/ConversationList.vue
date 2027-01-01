<template>
  <!--
    会话列表：把"一段段对话"按列表呈现，配合 ChatContainer 就是完整的对话应用骨架。
    - 纯展示组件：数据与状态由消费方持有，交互只抛事件（删除的确认弹窗由消费方做）
    - 内置：搜索过滤、新建按钮、行内重命名（Enter/blur 提交、Esc 取消）、hover 显示操作
    - 条目上的生成中徽标 / 角标 / 次级文案都从 item 字段来，库不做时间格式化与 i18n
    - 可选折叠（collapsible）：收起后只剩一条收纳条，**宽度由宿主给**（列宽压到 36–44px），
      组件只负责把收纳条画满那一列 —— 库不知道宿主是 flex 还是 grid 在排这两列
  -->
  <div
    class="acu-conv"
    :class="{ 'is-compact': compact, 'is-collapsed': isCollapsed }"
    :data-acu-color-theme="colorTheme || undefined"
  >
    <!--
      收纳条：整条都能点，展开回去。
      折叠不是"把宽度压成 0"—— 那样就再没有能点回来的地方了（宿主把列宽留成 36–44px）。
    -->
    <button
      v-if="isCollapsed"
      type="button"
      class="acu-conv-rail"
      :title="label.expand"
      :aria-label="label.expand"
      :aria-expanded="false"
      @click="setCollapsed(false)"
    >
      <svg
        viewBox="0 0 24 24"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <line x1="9" y1="4" x2="9" y2="20" />
        <polyline points="13.5 9.5 16 12 13.5 14.5" />
      </svg>
      <span class="acu-conv-rail-text">{{ label.expand }}</span>
    </button>

    <!--
      折叠时下面这些用 v-show 而不是 v-if：搜索词、滚动位置、正在编辑的那条都还留着，
      展开回来接着用（与"窄屏分页时 ChatContainer 用 v-show"同一条理由）。
    -->
    <div v-show="!isCollapsed" class="acu-conv-toolbar">
      <div class="acu-conv-toolbar-row">
        <button v-if="showNew" type="button" class="acu-conv-new" @click="emit('new')">
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>{{ label.newConversation }}</span>
        </button>

        <!-- 收起按钮：摆在新建按钮这一行的右端（列表自己的工具条里），
             这样展开/收起两枚按钮都长在"被折叠的那一列"上，宿主不用再往头部塞东西 -->
        <button
          v-if="collapsible"
          type="button"
          class="acu-conv-collapse"
          :title="label.collapse"
          :aria-label="label.collapse"
          :aria-expanded="true"
          @click="setCollapsed(true)"
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="9" y1="4" x2="9" y2="20" />
            <polyline points="16 9.5 13.5 12 16 14.5" />
          </svg>
        </button>
      </div>

      <div v-if="showSearch" class="acu-conv-search">
        <svg
          viewBox="0 0 24 24"
          width="13"
          height="13"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.2" y2="16.2" />
        </svg>
        <input
          v-model="query"
          type="search"
          class="acu-conv-search-input"
          :placeholder="label.searchPlaceholder"
          :aria-label="label.searchPlaceholder"
        />
      </div>
    </div>

    <ul v-show="!isCollapsed" ref="listRef" class="acu-conv-list">
      <li
        v-for="item in matched"
        :key="item.id"
        class="acu-conv-item"
        :class="{ 'is-active': item.id === activeId, 'is-editing': editingId === item.id }"
        :data-id="item.id"
      >
        <!-- 行内重命名 -->
        <input
          v-if="editingId === item.id"
          :ref="setRenameInput"
          v-model="draftTitle"
          type="text"
          class="acu-conv-rename"
          :aria-label="label.rename"
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="cancelRename"
          @blur="commitRename"
        />

        <template v-else>
          <button
            type="button"
            class="acu-conv-main"
            :aria-current="item.id === activeId ? 'true' : undefined"
            @click="emit('select', item.id, item)"
            @dblclick="startRename(item.id, item.title)"
          >
            <!-- 自定义图标（item.icon：图片或 emoji/文字）；没传就回落到库内默认的对话气泡 -->
            <span
              v-if="item.icon && (item.icon.src || item.icon.text)"
              class="acu-conv-icon acu-conv-icon--custom"
              :title="item.icon.title"
              aria-hidden="true"
            >
              <img v-if="item.icon.src" :src="item.icon.src" alt="" />
              <template v-else>{{ item.icon.text }}</template>
            </span>
            <svg v-else class="acu-conv-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 3v-3a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z" />
            </svg>
            <span class="acu-conv-title">{{ item.title || label.untitled }}</span>
            <span
              v-if="item.generatingText || item.meta || item.badge || item.fileSpace"
              class="acu-conv-meta"
              :class="{ 'is-generating': !!item.generatingText }"
            >
              <template v-if="item.generatingText">
                <span class="acu-conv-dot" aria-hidden="true"></span>
                <span class="acu-conv-meta-text">{{ item.generatingText }}</span>
              </template>
              <template v-else>
                <span v-if="item.badge" class="acu-conv-badge">{{ item.badge }}</span>
                <span v-if="item.meta" class="acu-conv-meta-text">{{ item.meta }}</span>
              </template>
              <!-- 文件空间徽标：未设定时不渲染；设定了就贴在这一行右端 -->
              <span
                v-if="item.fileSpace"
                class="acu-conv-space"
                :title="item.fileSpace.title || item.fileSpace.label"
              >
                <img v-if="item.fileSpace.icon" :src="item.fileSpace.icon" alt="" />
                <svg v-else viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                </svg>
                <span class="acu-conv-space-label">{{ item.fileSpace.label }}</span>
              </span>
            </span>
          </button>

          <span class="acu-conv-actions">
            <button
              type="button"
              class="acu-conv-action"
              :title="label.rename"
              :aria-label="label.rename"
              @click="startRename(item.id, item.title)"
            >
              <svg
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
              </svg>
            </button>
            <button
              type="button"
              class="acu-conv-action"
              :title="label.delete"
              :aria-label="label.delete"
              @click="emit('delete', item.id, item)"
            >
              <svg
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6M14 11v6" />
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
              </svg>
            </button>

            <!-- 「更多」：三个点钉在 hover 动作区最右端。
                 点开是行内动作菜单（复制会话等，项由 moreActions 给，默认一项「复制会话」）——
                 以后要往里加动作只需要消费方多传一项，不用再动这里。 -->
            <button
              v-if="moreActions.length"
              type="button"
              class="acu-conv-action acu-conv-more"
              :title="label.more"
              :aria-label="label.more"
              aria-haspopup="menu"
              :aria-expanded="moreMenu && moreMenu.id === item.id ? 'true' : 'false'"
              @click.stop="toggleMoreMenu(item.id, item, $event)"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" />
              </svg>
            </button>
          </span>

          <!--
            「更多」菜单：position:fixed，坐标由三点按钮的 rect 现算（见 moreMenuStyle）。
            为什么不用绝对定位贴在按钮下面：列表自己是 overflow-y:auto 的滚动容器，
            绝对定位的下拉会被它裁掉；fixed 又留在 .acu-root 子树里，主题令牌照常命中。
            挂在 li 下（不在 .acu-conv-actions 里）：动作区 hover 才淡入，
            菜单若在里面会被 opacity 一起带成半透明。
          -->
          <div
            v-if="moreMenu && moreMenu.id === item.id"
            ref="menuRef"
            class="acu-conv-menu"
            role="menu"
            :style="moreMenuStyle"
            @click.stop
          >
            <button
              v-for="action in moreActions"
              :key="action.key"
              type="button"
              class="acu-conv-menu-item"
              :class="{ 'is-danger': action.danger }"
              role="menuitem"
              :title="action.title || action.label"
              @click="pickMoreAction(action.key)"
            >
              {{ action.label }}
            </button>
          </div>
        </template>
      </li>
    </ul>

    <p v-if="emptyText && !isCollapsed" class="acu-conv-empty">
      <span>{{ emptyText }}</span>
      <span v-if="showEmptyHint" class="acu-conv-empty-hint">{{ label.emptyHint }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ColorTheme, ConversationItem, ConversationListLabels, ConversationMoreAction } from '@/types'

const props = withDefaults(
  defineProps<{
    /** 会话列表 */
    items: ConversationItem[]
    /** 当前选中的会话 id */
    activeId?: string | null
    /** 加载中（列表为空时展示 loading 文案） */
    loading?: boolean
    /** 是否展示搜索框（组件内按 title / searchText 过滤） */
    showSearch?: boolean
    /** 是否展示新建按钮 */
    showNew?: boolean
    /** 紧凑模式：更小的行高与字号，适合窄面板 */
    compact?: boolean
    /**
     * 是否可折叠：工具条右端多一枚收起按钮，收起后整列只剩一条收纳条。
     * 默认开启（2026-11-01 用户要求「收起按钮默认展示」）——
     * 列宽仍由宿主自己收：库收不动宿主的 grid/flex，只负责把收纳条画满那一列。
     * @default true
     */
    collapsible?: boolean
    /**
     * 折叠态（配合 `v-model:collapsed` 用）。
     * 不传时组件自己记状态（非受控），传了就以宿主的为准（受控）。
     */
    collapsed?: boolean
    /** 文案覆盖（宿主项目要走 i18n 时传自己的翻译） */
    labels?: Partial<ConversationListLabels>
    /**
     * 行内「更多」（三个点）菜单的动作项。
     * 不传 = 只摆内置的一项「复制会话」（key 为 `copy`）；传空数组 = 不摆三点按钮。
     * 点了哪一项由 `more-action` 事件回传（key 原样带回，动作语义由消费方决定）。
     */
    moreActions?: ConversationMoreAction[]
    /**
     * 内置配色主题（六选一：sky / jade / lavender / amber / rose / mono）。
     *
     * 会话列表常和 ChatContainer 并排摆放、不在它的 DOM 里，单独传它即可同步主色；
     * 放在挂了 `data-acu-color-theme` 的容器内时会自动继承。
     */
    colorTheme?: ColorTheme
  }>(),
  {
    activeId: null,
    loading: false,
    showSearch: true,
    showNew: true,
    compact: false,
    collapsible: true,
    // 显式给 undefined：这样"没传"与"传了 false"能分开，
    // 非受控模式才成立（Boolean 类型不写 default 时 Vue 会把缺失值铸成 false）
    collapsed: undefined,
    labels: undefined,
    moreActions: undefined,
    colorTheme: undefined
  }
)

const emit = defineEmits<{
  /** 选中某条会话 */
  (e: 'select', id: string, item: ConversationItem): void
  /** 点击新建 */
  (e: 'new'): void
  /** 提交重命名（仅在新标题非空且与原值不同时触发） */
  (e: 'rename', id: string, title: string): void
  /** 请求删除（确认弹窗由消费方负责） */
  (e: 'delete', id: string, item: ConversationItem): void
  /** 「更多」菜单点了某项（key 即 moreActions 里那一项的 key） */
  (e: 'more-action', key: string, id: string, item: ConversationItem): void
  /** 折叠态变化（收起按钮 / 收纳条都会抛） */
  (e: 'update:collapsed', value: boolean): void
}>()

// —— 折叠（受控 / 非受控两用）——
const innerCollapsed = ref(false)
const isCollapsed = computed(() => props.collapsible && (props.collapsed ?? innerCollapsed.value))

function setCollapsed(next: boolean) {
  if (isCollapsed.value === next) return
  innerCollapsed.value = next
  emit('update:collapsed', next)
}

const DEFAULT_LABELS: ConversationListLabels = {
  newConversation: '新建会话',
  searchPlaceholder: '搜索会话...',
  empty: '暂无会话',
  emptyHint: '点击上方按钮开始对话',
  noResult: '未找到匹配的会话',
  loading: '加载会话中...',
  rename: '重命名',
  delete: '删除',
  untitled: '无标题',
  collapse: '收起会话列表',
  expand: '展开会话列表',
  more: '更多',
  copy: '复制会话'
}

const label = computed<ConversationListLabels>(() => ({ ...DEFAULT_LABELS, ...props.labels }))

/** 「更多」菜单的动作项：没传就用内置的一项「复制会话」，传空数组则不摆三点按钮 */
const moreActions = computed<ConversationMoreAction[]>(
  () => props.moreActions ?? [{ key: 'copy', label: label.value.copy }]
)

// —— 行内「更多」菜单（三个点） ——
interface MoreMenuAnchor {
  top: number
  bottom: number
  right: number
}
const moreMenu = ref<{ id: string; item: ConversationItem; anchor: MoreMenuAnchor } | null>(null)
const menuRef = ref<HTMLElement | null>(null)
/** 菜单实测尺寸（渲染后量一次）；没量到前先用估算值，免得第一帧闪到屏幕外 */
const menuSize = ref({ width: 0, height: 0 })
const MENU_MIN_WIDTH = 176
const MENU_ROW_HEIGHT = 30

const moreMenuStyle = computed<Record<string, string> | undefined>(() => {
  const m = moreMenu.value
  if (!m) return undefined
  const width = menuSize.value.width || MENU_MIN_WIDTH
  const height = menuSize.value.height || moreActions.value.length * MENU_ROW_HEIGHT + 12
  const margin = 8
  // 默认贴按钮下沿向下弹；底下放不下（列表最后几条）就翻到按钮上方
  let top = m.anchor.bottom + 4
  if (top + height > window.innerHeight - margin) top = Math.max(margin, m.anchor.top - height - 4)
  // 右缘对齐按钮右缘，再夹回视口内（窄屏 / 侧栏贴着右边缘时不至于出屏）
  const left = Math.max(margin, Math.min(m.anchor.right - width, window.innerWidth - width - margin))
  return { top: `${top}px`, left: `${left}px`, minWidth: `${MENU_MIN_WIDTH}px` }
})

function toggleMoreMenu(id: string, item: ConversationItem, event: MouseEvent) {
  if (moreMenu.value?.id === id) {
    closeMoreMenu()
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  menuSize.value = { width: MENU_MIN_WIDTH, height: 0 }
  moreMenu.value = {
    id,
    item,
    anchor: { top: rect.top, bottom: rect.bottom, right: rect.right }
  }
  void nextTick(() => {
    const el = menuRef.value
    if (el) menuSize.value = { width: el.offsetWidth, height: el.offsetHeight }
  })
}

function closeMoreMenu() {
  moreMenu.value = null
}

function pickMoreAction(key: string) {
  const m = moreMenu.value
  closeMoreMenu()
  if (m) emit('more-action', key, m.id, m.item)
}

/**
 * 点外面 / Esc / 滚动 / 改窗口大小一律关菜单 ——
 * 菜单是 fixed 定位的，不关会浮在原地，跟条目脱节。
 */
function onMoreMenuOutside(event: PointerEvent) {
  if (!moreMenu.value) return
  const target = event.target as Node | null
  if (!target) return
  if (menuRef.value?.contains(target)) return
  // 三点按钮自己交给 toggleMoreMenu：pointerdown 先关、click 再开，会开不出来
  if ((target as HTMLElement).closest?.('.acu-conv-more')) return
  closeMoreMenu()
}

function onMoreMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') closeMoreMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', onMoreMenuOutside, true)
  document.addEventListener('keydown', onMoreMenuKeydown)
  window.addEventListener('resize', closeMoreMenu)
  window.addEventListener('scroll', closeMoreMenu, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onMoreMenuOutside, true)
  document.removeEventListener('keydown', onMoreMenuKeydown)
  window.removeEventListener('resize', closeMoreMenu)
  window.removeEventListener('scroll', closeMoreMenu, true)
})

// —— 搜索过滤（在组件内做，消费方传全量列表即可） ——
const query = ref('')
const matched = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.items
  return props.items.filter((item) =>
    `${item.title || ''} ${item.searchText || ''}`.toLowerCase().includes(q)
  )
})

// —— 行内重命名 ——
const editingId = ref<string | null>(null)
const draftTitle = ref('')
const renameInput = ref<HTMLInputElement | null>(null)

/** 函数式 ref：编辑输入框在 v-for 内，字符串 ref 会收成数组 */
function setRenameInput(el: unknown) {
  renameInput.value = (el as HTMLInputElement) || null
}

function startRename(id: string, title: string) {
  editingId.value = id
  draftTitle.value = title || ''
  void nextTick(() => {
    renameInput.value?.focus()
    renameInput.value?.select()
  })
}

/** Enter / blur 提交；标题没变或为空则只退出编辑态，不抛事件 */
function commitRename() {
  const id = editingId.value
  if (!id) return
  const title = draftTitle.value.trim()
  editingId.value = null
  const original = props.items.find((item) => item.id === id)?.title || ''
  if (title && title !== original) emit('rename', id, title)
}

function cancelRename() {
  editingId.value = null
}

// —— 当前项变化时滚进视野（同 MessageRail 的做法） ——
const listRef = ref<HTMLElement | null>(null)
watch(
  () => props.activeId,
  async (id) => {
    if (!id) return
    await nextTick()
    listRef.value
      ?.querySelector(`[data-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }
)

const emptyText = computed(() => {
  if (matched.value.length) return ''
  if (!props.items.length) return props.loading ? label.value.loading : label.value.empty
  return label.value.noResult
})

/** 只有"真的没有会话"时才提示去点新建按钮 */
const showEmptyHint = computed(() => !props.items.length && !props.loading)
</script>

<style lang="scss" scoped>
.acu-conv {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-height: 0;
  height: 100%;
  font-size: var(--acu-font-size-sm);
  color: var(--acu-text);
}

.acu-conv-toolbar {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex-shrink: 0;
}

/* 新建 + 收起同一行：收起按钮钉在右端，不跟着新建按钮一起伸缩 */
.acu-conv-toolbar-row {
  display: flex;
  align-items: stretch;
  gap: var(--acu-space-1-5);
}

.acu-conv-new {
  @include acu-btn-base;
  @include acu-focus-ring;
  justify-content: center;
  flex: 1;
  min-width: 0;
  padding: 12px;
  background: var(--acu-primary);
  color: var(--acu-primary-contrast);
  box-shadow: var(--acu-shadow-sm);
  font-weight: 600;

  &:hover:not(:disabled) {
    background: var(--acu-primary-hover);
  }
}

/* 收起按钮：与搜索框同高同宽的方形图标按钮 */
.acu-conv-collapse {
  @include acu-btn-base;
  @include acu-focus-ring;
  flex-shrink: 0;
  width: 36px;
  padding: 0;
  background: transparent;
  color: var(--acu-text-muted);

  &:hover:not(:disabled) {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }
}

/* 收纳条：折叠后整列只剩它，宽度由宿主给（36–44px），这里画满那一列 */
.acu-conv-rail {
  @include acu-btn-base;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: flex-start;
  gap: var(--acu-space-2);
  min-height: 0;
  width: 100%;
  padding: var(--acu-space-2-5) 0;
  border: none;
  background: transparent;
  color: var(--acu-text-muted);

  &:hover:not(:disabled) {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--acu-primary);
  }
}

/* writing-mode 竖排：文字横着放不进 36px。
   overflow:hidden 是给长文案（英文 "Expand list" 一类）兜底 —— 栏太矮时宁可截断，
   也不要把收纳条撑出列外。 */
.acu-conv-rail-text {
  writing-mode: vertical-rl;
  letter-spacing: 1px;
  font-size: var(--acu-font-size-xs);
  color: var(--acu-text-muted);
  user-select: none;
  min-height: 0;
  overflow: hidden;
}

.acu-conv-search {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 3px 12px;
  border: 1px solid transparent;
  border-radius: var(--acu-radius-sm);
  background: var(--acu-surface-2);
  color: var(--acu-text-muted);
  @include acu-focus-ring(1px);

  &:focus-within {
    border-color: var(--acu-primary);
  }
}

.acu-conv-search-input {
  flex: 1;
  min-width: 0;
  padding: var(--acu-space-1-5) 0;
  border: none;
  background: transparent;
  color: var(--acu-text);
  font-family: inherit;
  font-size: var(--acu-font-size-sm);
  outline: none;

  &::placeholder {
    color: var(--acu-text-muted);
  }

  // 去掉 type=search 的原生清除按钮，避免和右侧操作按钮的视觉打架
  &::-webkit-search-cancel-button {
    display: none;
  }
}

.acu-conv-list {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  @include acu-scrollbar;
}

.acu-conv-item {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: var(--acu-radius-sm);

  // 选中态：主色软底 + 左侧 3px 竖条
  &.is-active {
    background: var(--acu-primary-soft);

    .acu-conv-icon { color: var(--acu-primary); }

    .acu-conv-title {
      color: var(--acu-primary);
      font-weight: 600;
    }
  }
}

.acu-conv-item + .acu-conv-item { margin-top: 3px; }

/* 条目图标 20px（2026-12-31 用户要求调大：16px 下品牌标 / 上传的头像太小看不出画的是什么）。
   位置跟着换算：原来 16px 时 left 12 / top 14（中心 22），20px 顶到 top 12 中心不变。 */
.acu-conv-icon {
  position: absolute;
  left: 12px;
  top: 12px;
  color: var(--acu-text-muted);
}

/* 自定义图标：与默认 svg 同一个落点（left 12px / top 14px），16×16 盒子。
   img 铺满并裁成小圆角；emoji/文字居中当图标用。 */
.acu-conv-icon--custom {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  overflow: hidden;
  font-size: 16px;
  line-height: 1;
  user-select: none;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 5px;
  }
}

.acu-conv-main {
  @include acu-btn-base;
  @include acu-focus-ring;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  /* 左内边距 = 图标 left 12 + 图标 20 + 与标题的间隙 12（原来 16px 图标时是 38） */
  padding: 11px 10px 11px 44px;
  line-height: 1.45;
  background: transparent;
  border-color: transparent;
  color: inherit;
  text-align: left;
  font-size: var(--acu-font-size-base);
}

// hover 底色要避开选中行：这个按钮的底是画在 li 的选中底（primary-soft）
// **之上**的，无条件给 hover 上 --acu-surface-hover 会让「选中 + 悬停」的
// 那一行整块翻成中性灰 —— 指针一划过，当前会话的紫色标识就没了，
// 看起来像选中态被取消。选中行继续吃 li 的底色，不叠这一层。
.acu-conv-item:not(.is-active) .acu-conv-main:hover:not(:disabled) {
  background: var(--acu-surface-hover);
}

.acu-conv-title {
  width: 100%;
  @include acu-ellipsis(1);
}

.acu-conv-meta {
  display: flex;
  align-items: center;
  gap: var(--acu-space-1);
  width: 100%;
  min-width: 0;
  font-size: var(--acu-font-size-xs);
  color: var(--acu-text-muted);

  &.is-generating {
    color: var(--acu-primary);
  }
}

.acu-conv-meta-text {
  @include acu-ellipsis(1);
  min-width: 0;
}

.acu-conv-badge {
  flex-shrink: 0;
  padding: 0 var(--acu-space-1);
  background: var(--acu-card-bg);
  border-radius: var(--acu-radius-xs);
  font-size: var(--acu-font-size-2xs);
  line-height: 1.5;
}

/* 文件空间徽标：贴在元信息行右端，弱化底色；名字过长时省略，完整路径在 title */
.acu-conv-space {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  margin-left: auto;
  max-width: 48%;
  padding: 0 5px;
  border-radius: var(--acu-radius-xs);
  background: var(--acu-surface-2);
  color: var(--acu-text-secondary);
  font-size: var(--acu-font-size-2xs);
  line-height: 1.6;

  img {
    flex: none;
    width: 11px;
    height: 11px;
    object-fit: contain;
  }
  svg { flex: none; }
}

.acu-conv-space-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acu-conv-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: var(--acu-radius-full);
  background: currentColor;
  // 循环脉冲用 ease-in-out，不用全局的 --acu-easing（那是给一次性过渡的
  // 「快进慢出」曲线，套在往返关键帧上会抽搐）
  animation: acu-conv-pulse 1.2s ease-in-out infinite;
}

@keyframes acu-conv-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.25; }
}

/*
 * 操作按钮（重命名 / 删除 / 更多）浮在条目右侧，**不参与布局**：
 * 之前是 opacity: 0 隐藏 —— 元素照样占着约 50px 宽，标题一直被压短一截
 * （「看看当前工作区的改动，逐个…」永远显示不全，看着像截断 bug）。
 * 现在常态完全不占位；hover / 聚焦时按钮淡入，同时把正文的右内边距让出来，
 * 免得标题文字压在图标底下。
 * 另一点容易被忽略：绝对定位元素即使在 opacity: 0 时也会吃点击，
 * 未悬停时必须一起关掉 pointer-events，否则条目右半边点不动。
 */
.acu-conv-actions {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: var(--acu-space-0-5);
  padding-right: var(--acu-space-1-5);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--acu-duration-fast) var(--acu-easing);
}

.acu-conv-item:hover .acu-conv-actions,
.acu-conv-item:focus-within .acu-conv-actions {
  opacity: 1;
  pointer-events: auto;
}

.acu-conv-item:hover .acu-conv-main,
.acu-conv-item:focus-within .acu-conv-main {
  /* 三个 13px 图标 + 各自的 padding + 间距 + 右侧留白 ≈ 74px，留 84px 兜住 */
  padding-right: 84px;
}

.acu-conv-action {
  @include acu-btn-base;
  @include acu-focus-ring(1px);
  padding: var(--acu-space-1);
  background: transparent;
  color: var(--acu-text-muted);

  &:hover:not(:disabled) {
    background: var(--acu-surface-2);
    color: var(--acu-text);
  }
}

/* 「更多」菜单：不加单 border，用浮层阴影做层次（与 ChatInput 的模型下拉同一副面孔） */
.acu-conv-menu {
  position: fixed;
  z-index: 2100;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  border-radius: var(--acu-radius-md);
  background: var(--acu-card-bg);
  color: var(--acu-text);
  box-shadow: var(--acu-shadow-lg);
}

.acu-conv-menu-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: var(--acu-radius-sm);
  background: transparent;
  color: var(--acu-text-secondary);
  font-family: inherit;
  font-size: var(--acu-font-size-xs);
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  @include acu-focus-ring(1px);

  &:hover:not(:disabled) {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }

  &.is-danger {
    color: var(--acu-error);

    &:hover:not(:disabled) {
      color: var(--acu-error);
    }
  }
}

.acu-conv-rename {
  flex: 1;
  min-width: 0;
  margin: var(--acu-space-1) var(--acu-space-2-5);
  padding: var(--acu-space-1) var(--acu-space-1-5);
  border: 1px solid var(--acu-primary);
  border-radius: var(--acu-radius-xs);
  background: var(--acu-bg);
  color: var(--acu-text);
  font-family: inherit;
  font-size: var(--acu-font-size-sm);
  outline: none;
}

.acu-conv-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--acu-space-1);
  margin: var(--acu-space-4) 0;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-xs);
  text-align: center;
}

.acu-conv-empty-hint {
  font-size: var(--acu-font-size-2xs);
}

// 紧凑模式：更小的行高与字号，窄面板 / 侧栏里更省空间
.acu-conv.is-compact {
  gap: var(--acu-space-1-5);
  font-size: var(--acu-font-size-xs);

  .acu-conv-icon { display: none; }
  .acu-conv-toolbar { gap: 6px; }
  .acu-conv-search { padding: 0 8px; }
  .acu-conv-item + .acu-conv-item { margin-top: 0; }

  .acu-conv-main {
    gap: 0;
    padding: var(--acu-space-1-5) var(--acu-space-2);
    font-size: var(--acu-font-size-xs);
  }

  .acu-conv-meta {
    font-size: var(--acu-font-size-2xs);
  }

  .acu-conv-new {
    padding: var(--acu-space-1-5) var(--acu-space-2);
    font-size: var(--acu-font-size-xs);
  }

  .acu-conv-collapse {
    width: 28px;
  }
}
</style>