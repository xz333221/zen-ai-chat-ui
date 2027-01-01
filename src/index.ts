// ============================================================
// ai-chat-ui · 统一导出入口
// 消费方：import { ChatContainer, useStreaming } from 'ai-chat-ui'
//         import 'ai-chat-ui/style.css'
// ============================================================
import './styles/index.scss'

// 组件
export { default as ChatContainer } from './components/ChatContainer/ChatContainer.vue'
export { default as MessageList } from './components/MessageList/MessageList.vue'
export { default as MessageBubble } from './components/MessageBubble/MessageBubble.vue'
export { default as ThinkingBlock } from './components/ThinkingBlock/ThinkingBlock.vue'
export { default as SummaryBlock } from './components/SummaryBlock/SummaryBlock.vue'
export { default as ToolCallBlock } from './components/ToolCallBlock/ToolCallBlock.vue'
export { default as ToolCallGroup } from './components/ToolCallGroup/ToolCallGroup.vue'
export { default as PlanBlock } from './components/PlanBlock/PlanBlock.vue'
export { default as FileChangeList } from './components/FileChangeList/FileChangeList.vue'
export { default as FileChangeDrawer } from './components/FileChangeDrawer/FileChangeDrawer.vue'
export { default as FileChangeDiff } from './components/FileChangeDiff/FileChangeDiff.vue'
export { default as MessageActions } from './components/MessageActions/MessageActions.vue'
export { default as WelcomeScreen } from './components/WelcomeScreen/WelcomeScreen.vue'
export { default as ChatInput } from './components/ChatInput/ChatInput.vue'
export { default as MarkdownRenderer } from './components/MarkdownRenderer/MarkdownRenderer.vue'
export { default as FollowupSuggestions } from './components/FollowupSuggestions/FollowupSuggestions.vue'
export { default as MessageMeta } from './components/MessageMeta/MessageMeta.vue'
export { default as ImagePreview } from './components/ImagePreview/ImagePreview.vue'
export { default as MermaidPreview } from './components/MermaidPreview/MermaidPreview.vue'
export { default as MessageRail } from './components/MessageRail/MessageRail.vue'
export { default as AskUserPanel } from './components/AskUserPanel/AskUserPanel.vue'
export { default as ConversationList } from './components/ConversationList/ConversationList.vue'
export { default as BackgroundTasks } from './components/BackgroundTasks/BackgroundTasks.vue'

// composables
export {
  useMarkdown,
  isShikiReady,
  ensureHighlighter,
  extractThinkSegments
} from './composables/useMarkdown'
export { useStreaming, resetStreamTiming } from './composables/useStreaming'
export { useResolvedTheme } from './composables/useResolvedTheme'
// 图表（```mermaid）：渲染管线是懒加载的，这里只导出配置与手动补渲染的口子
export {
  setMermaidConfig,
  isMermaidEnabled,
  isMermaidReady,
  renderMermaid,
  renderMermaidBlocks,
  mermaidLabels,
  mermaidTypeLabel,
  isMermaidLang,
  resolveMermaidTheme,
  observeMermaidTheme,
  toggleMermaidSource,
  mermaidPreviewSvg,
  MermaidZoomDefaults,
  MERMAID_LANGS,
  MERMAID_SELECTOR,
  MERMAID_TYPE_NAMES
} from './composables/useMermaid'

// 工具
export { formatFileSize, isImageType, uid, formatDuration, formatTokens, formatClock } from './utils/format'

// 终端输出（ANSI）：命令类工具的结果是终端字节流，宿主想自己渲染也能用这套解析
export { ansiToSegments, ansiSegmentStyle, hasAnsiCodes } from './utils/ansi'
export type { AnsiSegment } from './utils/ansi'

// 计划（plan）解析：宿主拿原始工具参数就能得到规范步骤
export {
  isPlanTool,
  parsePlanArgs,
  parsePlanNote,
  readPlan,
  planProgress,
  MAX_PLAN_STEPS
} from './utils/plan'
export type { ParsedPlan } from './utils/plan'

// 提问（ask_user）解析：宿主拿原始工具参数与结果就能得到问答留档
export {
  isAskUserTool,
  parseAskUserArgs,
  parseAskUserAnswers,
  readAskUser
} from './utils/askUser'
export type { AskUserRecord } from './utils/askUser'

// 文件改动解析：宿主拿工具调用就能得到「改了哪些文件、几增几删、diff」
export {
  isFileChangeTool,
  readFileChange,
  collectFileChanges,
  countLines
} from './utils/fileChange'
export type { ParsedFileChange } from './utils/fileChange'

// diff 解析：把 FileChange.patch 拆成「带行号的行」，宿主想自己画 diff 时用
export {
  parseUnifiedDiff,
  isCodeRow,
  diffLanguage,
  splitFilePath,
  escapeHtml
} from './utils/diff'
export type { DiffRow, DiffRowType } from './utils/diff'
// diff 高亮：与 Markdown 代码块共用同一个 shiki 单例，返回「每行一段 HTML」
export { highlightDiff } from './composables/useDiffHighlight'

// 内置 AI 品牌头像（由 scripts/build-avatars.mjs 生成）
export {
  AI_AVATARS,
  AI_AVATAR_PRESETS,
  resolveAvatar,
  avatarClaude,
  avatarCodex,
  avatarKimi,
  avatarOpencode,
  avatarZcode,
  avatarOpenai,
  avatarGemini,
  avatarMistral,
  avatarCopilot,
  avatarCursor,
  avatarPerplexity,
  avatarOllama,
  avatarHuggingface
} from './avatars'

// 类型
export type {
  MessageRole,
  MessageStatus,
  ReasoningStatus,
  ChatAttachment,
  ChatMessage,
  MessageTimelineSegment,
  ToolCall,
  ToolCallStatus,
  FileChange,
  FileChangeKind,
  FileChangeLabels,
  FileChangeOpenMode,
  FileChangePosition,
  ToolCallsConfig,
  PlanStep,
  PlanStepStatus,
  PlanConfig,
  PlanLabels,
  ThinkingConfig,
  SummaryItem,
  SummaryLabels,
  SummaryConfig,
  MessageActionsConfig,
  TokenUsage,
  MessageStats,
  MessageMetaExtra,
  MessageMetaItem,
  MessageMetaConfig,
  PreviewImage,
  MessageRailConfig,
  PresetQuestion,
  FileSpaceOption,
  FileSpaceLabels,
  ModelOption,
  ModelLabels,
  AskUserQuestion,
  AskUserLabels,
  ConversationItem,
  ConversationItemIcon,
  ConversationListLabels,
  ConversationMoreAction,
  FollowupInput,
  FollowupConfig,
  StreamChunkType,
  StreamChunk,
  ThemeMode,
  ColorTheme,
  MermaidBlockConfig,
  MermaidLabels,
  MermaidThemeVariables,
  MermaidState,
  UploadConfig,
  ContextUsage,
  QueuedMessage,
  QueueLabels,
  BackgroundTasksLabels,
  SelectedFile
} from './types'

export type { AiAvatarKey, AiAvatarPreset } from './avatars'

// 组件 Vue 插件安装（可选：app.use(AiChatUi)）
import type { App } from 'vue'
import ChatContainer from './components/ChatContainer/ChatContainer.vue'

const install = (app: App): void => {
  app.component('ChatContainer', ChatContainer)
  // 插件用户可选用 app.use(AiChatUi) 全局注册主组件
}

export default { install }
