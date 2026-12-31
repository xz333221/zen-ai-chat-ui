<template>
  <!--
    阶段摘要块：长程任务执行过程中，模型主动汇报的阶段性进展。
    - 放在工具调用下方、正式回答上方：任务还在跑时它就在气泡最底部，最新进展不用往上翻。
    - 最新一条永远直接展示；更早的摘要收进「此前 N 条摘要」折叠行，点击可展开回看。
    - 平铺淡底、无卡片描边，视觉上弱于正式回答。
  -->
  <div v-if="items.length" class="acu-summary-block">
    <div class="acu-summary-header">
      <span class="acu-summary-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 6h16" />
          <path d="M4 12h10" />
          <path d="M4 18h7" />
          <path d="m16 16 2 2 4-4" />
        </svg>
      </span>
      <span class="acu-summary-title">{{ titleText }}</span>
      <span v-if="items.length > 1" class="acu-summary-count">{{ items.length }}</span>
    </div>

    <div class="acu-summary-body">
      <button
        v-if="earlierCount > 0"
        type="button"
        class="acu-summary-earlier-btn"
        :aria-expanded="showEarlier"
        :title="earlierBtnTitle"
        @click="showEarlier = !showEarlier"
      >
        <svg
          class="acu-summary-chevron"
          :class="{ 'is-open': showEarlier }"
          viewBox="0 0 24 24"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
        <span>{{ earlierText }}</span>
      </button>

      <div v-show="showEarlier && earlierCount > 0" class="acu-summary-earlier-list">
        <div v-for="(item, idx) in earlierItems" :key="idx" class="acu-summary-item is-earlier">
          <MarkdownRenderer :source="item.text" :streaming="false" />
        </div>
      </div>

      <div v-if="latestItem" class="acu-summary-item is-latest">
        <MarkdownRenderer :source="latestItem.text" :streaming="false" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SummaryConfig, SummaryItem } from '@/types'
import MarkdownRenderer from '@/components/MarkdownRenderer/MarkdownRenderer.vue'

const props = withDefaults(
  defineProps<{
    /** 阶段摘要列表（按产生顺序排列，最后一条为最新） */
    items?: SummaryItem[]
    /** 展示配置（标题与折叠文案） */
    config?: SummaryConfig
  }>(),
  {
    items: () => [],
    config: undefined
  }
)

const showEarlier = ref(false)

const titleText = computed(() => props.config?.labels?.title ?? '阶段摘要')
const earlierCount = computed(() => Math.max(0, props.items.length - 1))
const earlierText = computed(() => {
  const n = earlierCount.value
  const fn = props.config?.labels?.formatEarlier
  return fn ? fn(n) : `此前 ${n} 条摘要`
})
const earlierBtnTitle = computed(() => {
  const labels = props.config?.labels
  return showEarlier.value ? (labels?.collapse ?? '收起此前摘要') : (labels?.expand ?? '展开此前摘要')
})
const earlierItems = computed(() => props.items.slice(0, -1))
const latestItem = computed(() => props.items[props.items.length - 1])
</script>

<style lang="scss" scoped>
.acu-summary-block {
  margin-bottom: var(--acu-space-2);
  border-radius: var(--acu-radius-sm);
  background: var(--acu-primary-soft);
  color: var(--acu-text);
  overflow: hidden;

  &:last-child {
    margin-bottom: 0;
  }
}

.acu-summary-header {
  display: flex;
  align-items: center;
  gap: var(--acu-space-2);
  padding: var(--acu-space-2) var(--acu-space-3) 0;
  color: var(--acu-text-secondary);
  font-size: var(--acu-font-size-sm);
}

.acu-summary-icon {
  display: inline-flex;
  color: var(--acu-primary);
  flex-shrink: 0;
}

.acu-summary-title {
  font-weight: 500;
  letter-spacing: 0.01em;
}

.acu-summary-count {
  font-size: var(--acu-font-size-xs);
  color: var(--acu-text-muted);
  font-variant-numeric: tabular-nums;
}

.acu-summary-body {
  padding: var(--acu-space-1) var(--acu-space-3) var(--acu-space-3) 34px;
}

.acu-summary-earlier-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0 0 var(--acu-space-1);
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-xs);
  font-family: inherit;
  cursor: pointer;

  &:hover {
    color: var(--acu-text-secondary);
  }
}

.acu-summary-chevron {
  transition: transform var(--acu-duration) var(--acu-easing);

  &.is-open {
    transform: rotate(180deg);
  }
}

.acu-summary-earlier-list .acu-summary-item + .acu-summary-item {
  margin-top: var(--acu-space-2);
}

.acu-summary-item {
  font-size: var(--acu-font-size-sm);
  line-height: var(--acu-line-height-relaxed);

  &.is-earlier {
    margin-bottom: var(--acu-space-2);
    color: var(--acu-text-muted);
  }

  &.is-latest {
    color: var(--acu-text-secondary);
  }

  :deep(.acu-md) {
    font-size: inherit;
    color: inherit;
  }

  :deep(.acu-md p) {
    margin-bottom: var(--acu-space-2);
  }

  :deep(.acu-md > :last-child) {
    margin-bottom: 0;
  }
}
</style>
