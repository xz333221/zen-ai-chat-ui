<template>
  <!--
    终端输出的着色文本。

    只吐 <span> 文本节点，不带任何外壳元素 —— 调用方放在自己的 <pre> 里
    （工具结果的排版、滚动、字号全归 <pre> 管），这样同一个组件也能塞进
    别的容器而不带进多余的盒模型。

    没有转义序列时走快路径，直接一个文本节点：绝大多数工具结果不是命令输出，
    没必要为了统一而给每一条都跑一遍解析。
  -->
  <template v-for="(part, i) in parts" :key="i">
    <span v-if="part.style" :style="part.style">{{ part.text }}</span>
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ansiToSegments, ansiSegmentStyle, hasAnsiCodes } from '@/utils/ansi'

const props = defineProps<{
  /** 原始文本（可能含 ANSI 转义序列） */
  text: string
}>()

type Part = { text: string; style?: Record<string, string | number> }

const parts = computed<Part[]>(() => {
  const text = props.text ?? ''
  if (!hasAnsiCodes(text)) return [{ text }]
  return ansiToSegments(text).map((seg) => ({ text: seg.text, style: ansiSegmentStyle(seg) }))
})
</script>
