<template>
  <div class="acu-welcome" :data-acu-color-theme="colorTheme || undefined">
    <div class="acu-welcome-inner">
      <div class="acu-welcome-hero">
        <div class="acu-welcome-logo"><ZenMark /></div>
        <h2 class="acu-welcome-title">{{ title }}</h2>
        <p v-if="description" class="acu-welcome-desc">{{ description }}</p>
      </div>

      <!-- 预设问题生成中（如 AI 按最近对话生成建议）：骨架卡片占位，不留空白 -->
      <div v-if="loading && !questions.length" class="acu-welcome-presets" :style="{ maxWidth: innerMaxWidth }">
        <div class="acu-welcome-loading" role="status" aria-live="polite">
          <span class="acu-welcome-loading-text">{{ loadingText }}</span>
          <div class="acu-welcome-grid" aria-hidden="true">
            <div v-for="n in 4" :key="n" class="acu-preset-q is-skeleton">
              <span class="acu-preset-q-icon acu-skeleton-block" />
              <span class="acu-preset-q-body">
                <span class="acu-skeleton-line is-short" />
                <span class="acu-skeleton-line" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div v-if="questions.length" class="acu-welcome-presets" :style="{ maxWidth: innerMaxWidth }">
        <div class="acu-welcome-grid">
          <button
            v-for="q in visibleQuestions"
            :key="q.id"
            type="button"
            class="acu-preset-q"
            :title="q.prompt"
            @click="$emit('select', q)"
          >
            <span class="acu-preset-q-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path :d="icons[q.icon || ''] || icons.chat" />
              </svg>
            </span>
            <span class="acu-preset-q-body">
              <span class="acu-preset-q-label">{{ q.label }}</span>
              <span v-if="q.prompt && q.prompt !== q.label" class="acu-preset-q-prompt">{{ q.prompt }}</span>
              <span v-if="q.fileSpace" class="acu-preset-q-space" :title="q.fileSpace.title || q.fileSpace.label">
                <img v-if="q.fileSpace.icon" :src="q.fileSpace.icon" alt="" />
                <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                </svg>
                <span class="acu-preset-q-space-label">{{ q.fileSpace.label }}</span>
              </span>
            </span>
            <svg class="acu-preset-q-arrow" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M6 18 18 6M6 6h12v12" />
            </svg>
          </button>
        </div>
        <button
          v-if="questions.length > initialCount"
          type="button"
          class="acu-welcome-more"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? '收起' : '更多建议' }}
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ZenMark from '../ZenMark.vue'
import type { ColorTheme, PresetQuestion } from '@/types'

const icons: Record<string, string> = {
  chat: 'M20 12a8.5 8.5 0 0 1-12 7.7L3 21l1.4-5A8.5 8.5 0 1 1 20 12ZM8 10h7m-7 4h4',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8m-8 4h5',
  tools: 'M14 5a5 5 0 0 0-1 5.5L3.8 17.7a2 2 0 0 0 2.8 2.8l7.3-9a5 5 0 0 0 6.6-6.3L17 8.7 14.3 6l3.4-3.4A5 5 0 0 0 14 5Z',
  plan: 'M10 6h11m-11 6h11m-11 6h11M3 6l1.5 1.5L7 4.5M3 12l1.5 1.5L7 10.5M3 18l1.5 1.5L7 16.5',
  edit: 'M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M18 3l3 3-10 10-4 1 1-4zM15 6l3 3'
}

const props = withDefaults(
  defineProps<{
    title?: string
    description?: string
    questions?: PresetQuestion[]
    /**
     * 内容区最大宽度。数字按 px 处理，字符串原样使用（`'900px'` / `'60ch'` / `'100%'`）。
     *
     * 默认 `'var(--acu-max-width)'`——跟消息列表、输入框同一列（默认
     * `min(100%, 920px)`：窄容器跟随容器，宽屏截断居中）。用令牌而不是写死
     * 数值，`ChatContainer` 传进来的 `maxWidth` 会自动生效，三列不会各走各的。
     * @default 'var(--acu-max-width)'
     */
    maxWidth?: string | number
    /**
     * 内置配色主题（六选一：sky / jade / lavender / amber / rose / mono）。
     *
     * 每套主题带自己的日景 / 夜景插画与配色令牌；单独使用 WelcomeScreen
     * （外层已有 `.acu-root[data-theme]`）时传它即可，放在 ChatContainer
     * 里时直接继承容器根节点的主题，无需重复传。
     */
    colorTheme?: ColorTheme
    /** 预设问题是否正在生成（true 且 questions 为空时显示骨架占位） */
    loading?: boolean
    /** 生成中的提示文案 */
    loadingText?: string
  }>(),
  {
    title: '你好，有什么可以帮你？',
    description: '试着问我任何问题，或选择下方的话题开始对话。',
    questions: () => [],
    maxWidth: 'var(--acu-max-width)',
    colorTheme: undefined,
    loading: false,
    loadingText: '正在生成建议…'
  }
)

/** 数字补 px，字符串原样——让 `:max-width="900"` 和 `max-width="900px"` 都成立 */
const innerMaxWidth = computed(() =>
  typeof props.maxWidth === 'number' ? `${props.maxWidth}px` : props.maxWidth
)

const initialCount = 6
const expanded = ref(false)
const visibleQuestions = computed(() =>
  expanded.value ? props.questions : props.questions.slice(0, initialCount)
)

defineEmits<{
  (e: 'select', question: PresetQuestion): void
}>()
</script>

<style lang="scss" scoped>
.acu-welcome {
  container-type: inline-size;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overscroll-behavior: contain;
  @include acu-scrollbar;
}

.acu-welcome-inner {
  flex: none;
  margin-block: auto;
  padding-block: 8px 16px;
  text-align: center;
}

.acu-welcome-hero {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 16px;
  min-height: clamp(210px, min(27cqi, 32vh), 360px);
  background: var(--acu-bg);

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background: var(--acu-welcome-art, url('./landscape.webp')) center / cover no-repeat;
    mix-blend-mode: multiply;
    mask-image: linear-gradient(transparent, black 12%, black 80%, transparent);
  }

  [data-theme='dark'] &::before {
    filter: invert(1) hue-rotate(180deg) saturate(1.3);
    mix-blend-mode: screen;
    opacity: 0.66;
  }
}

// ── 内置配色主题：每套主题自带日景 / 夜景插画 ────────────────
// 默认主题走上面那套「单张 landscape + 深色反色」；启用配色主题后按原图
// 正常混合，只做边缘羽化 + 中心柔光衬底，保证标题可读。
// 两个选择器分别覆盖：属性挂在 WelcomeScreen 自身（独立使用）/ 挂在祖先
// （放在 ChatContainer 里时属性在 .acu-chat 根节点上）。
.acu-welcome[data-acu-color-theme] .acu-welcome-hero::before,
[data-acu-color-theme] .acu-welcome .acu-welcome-hero::before {
  background-size: cover;
  background-position: center 23%;
  filter: var(--acu-welcome-art-filter, none);
  mix-blend-mode: normal;
  opacity: 1;
  mask-image: linear-gradient(transparent, black 13%, black 76%, transparent);
}

.acu-welcome[data-acu-color-theme] .acu-welcome-hero::after,
[data-acu-color-theme] .acu-welcome .acu-welcome-hero::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(ellipse 42% 62% at 50% 64%, var(--acu-bg), transparent);
}

.acu-welcome[data-acu-color-theme] .acu-welcome-desc,
[data-acu-color-theme] .acu-welcome .acu-welcome-desc {
  text-shadow: 0 0 6px var(--acu-bg), 0 0 12px var(--acu-bg);
}

// 极简黑白：预设卡片的彩色图标一并去色
.acu-welcome[data-acu-color-theme='mono'] .acu-preset-q-icon,
[data-acu-color-theme='mono'] .acu-welcome .acu-preset-q-icon {
  filter: grayscale(1);
}

.acu-welcome-logo {
  width: 62px;
  height: 62px;
  color: var(--acu-primary);
  margin-bottom: 14px;

  svg { width: 100%; height: 100%; }
}

.acu-welcome-title {
  margin: 0;
  color: var(--acu-text);
  font-size: clamp(var(--acu-font-size-3xl), 3.2cqi, 36px);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.35;
}

.acu-welcome-desc {
  margin: 10px 0 0;
  font-size: var(--acu-font-size-md);
  color: var(--acu-text-secondary);
  max-width: 34em;
  text-wrap: balance;
}

.acu-welcome-presets {
  width: calc(100% - 32px);
  margin: clamp(16px, 2.5cqi, 32px) auto 0;
}

.acu-welcome-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 256px), 1fr));
  gap: 12px;
}

.acu-preset-q {
  --accent: var(--acu-primary);
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 17px 16px;
  text-align: left;
  border: 0;
  border-radius: var(--acu-radius-md);
  box-shadow: 0 1px 3px rgb(17 56 51 / 7%), 0 4px 18px rgb(17 56 51 / 5%);
  background: color-mix(in srgb, var(--acu-surface) 35%, var(--acu-card-bg));
  cursor: pointer;
  font: inherit;
  transition: background-color var(--acu-duration), box-shadow var(--acu-duration);
  @include acu-focus-ring;

  &:nth-child(6n+2) { --accent: #547ed2; }
  &:nth-child(6n+3) { --accent: #c48332; }
  &:nth-child(6n+4) { --accent: #8b69cb; }
  &:nth-child(6n+5) { --accent: #318da6; }
  &:nth-child(6n+6) { --accent: #ce6d52; }

  &:hover {
    background: color-mix(in srgb, var(--accent) 4%, var(--acu-card-bg));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 38%, var(--acu-border)), var(--acu-shadow);

    .acu-preset-q-arrow {
      color: var(--accent);
      transform: translate(2px, -2px);
    }
  }
}

.acu-preset-q-icon {
  @include acu-flex-center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  color: var(--accent);
  background: color-mix(in srgb, currentColor 11%, transparent);

  svg { width: 20px; height: 20px; }
  [data-theme='dark'] & { color: color-mix(in srgb, var(--accent) 68%, white); }
}

.acu-preset-q-body {
  min-width: 0;
  flex: 1;
  line-height: var(--acu-line-height-tight);
  overflow-wrap: anywhere;
}

.acu-preset-q-label {
  color: var(--acu-text);
  font-size: var(--acu-font-size-md);
  font-weight: 600;
  @include acu-ellipsis(2);
}

.acu-preset-q-prompt {
  margin-top: 4px;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-sm);
  @include acu-ellipsis(2);
}

/* 预设卡片附带的文件空间（AI 生成的建议会带）：小号弱化展示，不抢标题 */
.acu-preset-q-space {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  margin-top: 6px;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-2xs);
  line-height: 1.35;

  img {
    flex: none;
    width: 12px;
    height: 12px;
    object-fit: contain;
  }
  svg { flex: none; }
}

.acu-preset-q-space-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 生成中的骨架卡片（不接收指针事件，避免误点） */
.acu-welcome-loading-text {
  display: block;
  margin-bottom: var(--acu-space-3);
  color: var(--acu-text-secondary);
  font-size: var(--acu-font-size-sm);
}

.acu-preset-q.is-skeleton {
  pointer-events: none;
  cursor: default;
}

.acu-skeleton-block,
.acu-skeleton-line {
  background: var(--acu-surface);
  animation: acu-welcome-pulse 1.5s ease-in-out infinite;
}

.acu-skeleton-line {
  display: block;
  height: 9px;
  border-radius: var(--acu-radius-full);

  &.is-short { width: 46%; margin-bottom: 8px; }
}

@keyframes acu-welcome-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

.acu-preset-q-arrow {
  flex: none;
  color: var(--acu-text-muted);
  transition: transform var(--acu-duration), color var(--acu-duration);
}

.acu-welcome-more {
  @include acu-btn-base;
  @include acu-focus-ring;
  margin-top: 16px;
  padding: 8px 12px;
  background: transparent;
  font-size: var(--acu-font-size-sm);
  color: var(--acu-text-secondary);
  &:hover { background: var(--acu-surface-hover); }
  &[aria-expanded='true'] svg { transform: rotate(180deg); }
}

@media (max-height: 760px) {
  .acu-welcome-hero { padding-block: 16px; min-height: 200px; }
  .acu-preset-q { padding-block: 13px; }
  .acu-welcome-more { margin-top: 10px; }
}

@container (max-width: 640px) {
  .acu-welcome-hero {
    min-height: 184px;
    padding-block: 20px;

    &::before {
      background-size: 100% auto;
      background-position: bottom;
      opacity: 0.5;
    }
  }
  .acu-welcome-inner { padding-block: 0 8px; }
  .acu-welcome-title { font-size: min(24px, var(--acu-font-size-3xl)); }
  .acu-welcome-logo { width: 46px; height: 46px; margin-bottom: 8px; }
  .acu-welcome-desc { font-size: var(--acu-font-size-sm); }
  .acu-welcome-grid { gap: 10px; }
  .acu-preset-q { padding: 12px; gap: 10px; }
  .acu-preset-q-prompt { @include acu-ellipsis(1); }

  // 配色主题的小容器档：保持插画在标题后方、压低存在感（覆盖上面默认档）
  .acu-welcome[data-acu-color-theme] .acu-welcome-hero::before,
  [data-acu-color-theme] .acu-welcome .acu-welcome-hero::before {
    background-size: 100% auto;
    background-position: center;
    opacity: 0.55;
  }
}

@container (min-width: 340px) and (max-width: 555px) {
  .acu-welcome-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .acu-preset-q {
    align-items: flex-start;
    position: relative;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
  }
  .acu-preset-q-arrow { position: absolute; top: 18px; right: 14px; }
  .acu-preset-q-body { max-width: 100%; }
  .acu-preset-q-label { font-size: var(--acu-font-size-base); }
  .acu-preset-q-icon { width: 30px; height: 30px; }
  .acu-preset-q-prompt { font-size: var(--acu-font-size-xs); }

  @media (max-height: 800px) {
    .acu-welcome-hero { min-height: 154px; padding-block: 12px; }
    .acu-preset-q { padding: 10px; gap: 6px; }
    .acu-preset-q-arrow { top: 16px; right: 10px; }
  }
}
</style>
