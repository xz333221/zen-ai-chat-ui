<template>
  <!--
    输入框：自适应高度 textarea + 底部工具条（附件 / git 分支 / 模型 / 发送）+ 预览 + 发送。
    - Enter 发送，Shift+Enter 换行；中文输入法 composing 期间不触发
    - 附件：图片生成缩略图，其他显示文件卡片，可移除
    - 拖拽文件进入高亮
    - 排队（`allowQueue` + `queued`）：生成中也能发送，消息进宿主手里的队列，
      条带展示、可移除、可在暂停时手动接续 —— 见 types/index.ts 的 QueuedMessage
    - git 分支 / 模型（`gitBranch` / `model`）：宿主算好传进来，库只负责在工具条上展示
  -->
  <div
    ref="wrapRef"
    class="acu-input-wrap"
    :class="{ 'is-dragging': isDragging, 'is-disabled': disabled, 'is-generating': generating }"
    :data-acu-color-theme="colorTheme || undefined"
    @dragenter="onDragEnter"
    @dragover.prevent
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <!-- 拖拽提示遮罩 -->
    <div v-if="isDragging" class="acu-input-drop-hint">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
      </svg>
      <span>松开以添加文件</span>
    </div>

    <!--
      排队条带：生成中发送的消息先落在这里，等本轮结束由宿主依次发出。
      它排在附件行**上方**（与附件同属"还没发出去的东西"，先队列后附件），
      整个条带由宿主通过 `queued` 传进来 —— 库不持有队列，只渲染。
    -->
    <div v-if="queued.length" class="acu-input-queue">
      <div class="acu-input-queue-head">
        <span class="acu-input-queue-title">{{ queueText.title }}</span>
        <span class="acu-input-queue-count">{{ queued.length }}</span>
        <span class="acu-input-queue-hint">{{ queuePaused ? queueText.pausedHint : queueText.hint }}</span>
      </div>
      <div v-for="(item, i) in queued" :key="item.id" class="acu-input-queue-item">
        <span class="acu-input-queue-index">{{ i + 1 }}</span>
        <span class="acu-input-queue-text" :title="item.text">{{ item.text }}</span>
        <span
          v-if="item.attachmentNames && item.attachmentNames.length"
          class="acu-input-queue-atts"
          :title="item.attachmentNames.join('、')"
        >
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
          <span class="acu-input-queue-att-name">{{ item.attachmentNames.join('、') }}</span>
        </span>
        <!-- 手动接续：只在「暂停」态给队首 —— 自动接棒时它瞬间就会被发出去，
             摆出来只会闪一下；暂停（流被中止 / 发送失败）才是它真正的用武之地 -->
        <button
          v-if="i === 0 && queuePaused"
          type="button"
          class="acu-input-queue-btn"
          @click="emit('flush-queued')"
        >{{ queueText.flush }}</button>
        <!--
          编辑：把这条从队列里取回来、填进输入框（宿主持有队列本体，
          这里只把 id 抛出去；怎么取、怎么填由宿主决定）。
          生成中也允许编辑 —— 这正是"排队时发现打错字"的场景。
        -->
        <button
          type="button"
          class="acu-input-queue-edit"
          :title="queueText.edit"
          :aria-label="queueText.edit"
          @click="emit('edit-queued', item.id)"
        >
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
          </svg>
        </button>
        <button
          type="button"
          class="acu-input-queue-remove"
          :title="queueText.remove"
          :aria-label="queueText.remove"
          @click="emit('unqueue', item.id)"
        >
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>

    <!-- 附件预览 -->
    <div v-if="pendingFiles.length" class="acu-input-attachments">
      <div v-for="f in pendingFiles" :key="f.id" class="acu-input-att">
        <!-- 图片可点开看大图；用 role+tabindex 而不是 <button>，
             免得为了重置按钮默认样式把这里已有的尺寸/圆角规则全改一遍 -->
        <div
          v-if="f.preview"
          class="acu-input-att-thumb"
          role="button"
          tabindex="0"
          :aria-label="`预览 ${f.file.name}`"
          :title="`点击预览 ${f.file.name}`"
          @click="openPreview(f)"
          @keydown.enter.prevent="openPreview(f)"
          @keydown.space.prevent="openPreview(f)"
        >
          <img :src="f.preview" :alt="f.file.name" />
        </div>
        <div v-else class="acu-input-att-file">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
          </svg>
          <span class="acu-input-att-name" :title="f.file.name">{{ f.file.name }}</span>
        </div>
        <button type="button" class="acu-input-att-remove" aria-label="移除" @click="removeFile(f.id)">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>

        <!-- 图片预览灯箱（点缩略图打开） -->
    <ImagePreview
      v-model:visible="previewVisible"
      v-model:index="previewIndex"
      :images="previewImages"
    />

    <!--
      文字区：只剩 textarea 一行。附件 / git 分支 / 模型 / 发送都搬到下面的工具条 ——
      WorkBuddy 式布局：上面是干净的输入区，下面一行常驻操作，文字长高时按钮不会被顶走。
    -->
    <div class="acu-input-row">
      <textarea
        ref="textareaRef"
        v-model="draft"
        class="acu-input-textarea"
        :placeholder="placeholder"
        :rows="1"
        :disabled="disabled"
        @keydown="onKeydown"
        @input="autoResize"
        @compositionstart="onCompositionStart"
        @compositionend="onCompositionEnd"
        @paste="onPaste"
      ></textarea>
    </div>

    <!--
      工具条：底部常驻操作行（WorkBuddy 同款布局）。
      左组：附件（+）、文件空间（可选）、git 分支；右组：上下文占用圆环、模型、发送 / 停止。
      git 分支与模型是**纯展示片**（宿主算好传进来，库不碰 git、也不认模型列表），
      所以是 span 不是 button —— 不给它们假装能点的 hover 与光标。
    -->
    <div class="acu-input-toolbar">
      <button
        v-if="uploadEnabled"
        type="button"
        class="acu-input-icon-btn"
        :disabled="disabled"
        aria-label="添加附件"
        @click="triggerFileInput"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
        </svg>
      </button>
      <input
        ref="fileInputRef"
        type="file"
        class="acu-input-file"
        :accept="uploadConfig.accept"
        :multiple="uploadConfig.multiple"
        @change="onFileChange"
      />

      <!--
        文件空间选择器：展示当前会话绑定的空间，点开可选项目或「不设定空间」。
        只有宿主传了 `fileSpaces`（即使为空数组）才渲染 —— 老消费方不传时输入框
        外观与行为保持原样。选中值通过 update:fileSpace 抛回，空串 = 不设定。
      -->
      <div v-if="showFileSpace" ref="spaceWrapRef" class="acu-input-space" @click.stop>
        <button
          ref="spaceBtnRef"
          type="button"
          class="acu-input-chip is-space"
          :class="{ 'is-unset': !fileSpace, 'is-open': spaceOpen }"
          :disabled="disabled"
          aria-haspopup="listbox"
          :aria-expanded="spaceOpen"
          :aria-label="`${spaceText.title}：${spaceDisplay}`"
          :title="spaceTitle"
          @click="toggleSpaceMenu"
          @keydown.esc.stop="closeSpaceMenu(true)"
        >
          <span class="acu-input-chip-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
          </span>
          <span class="acu-input-chip-label">{{ spaceDisplay }}</span>
          <svg class="acu-input-chip-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        <div
          v-if="spaceOpen"
          class="acu-space-menu"
          role="listbox"
          :aria-label="spaceText.title"
          @click.stop
          @keydown.esc.stop="closeSpaceMenu(true)"
        >
          <div v-if="showSpaceSearch" class="acu-space-search">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.2" y2="16.2" />
            </svg>
            <input
              ref="spaceSearchRef"
              v-model="spaceQuery"
              type="text"
              :placeholder="spaceText.search"
              :aria-label="spaceText.search"
            />
          </div>
          <div class="acu-space-list">
            <button
              type="button"
              role="option"
              class="acu-space-item"
              :class="{ 'is-selected': !fileSpace }"
              :aria-selected="!fileSpace"
              @click="pickFileSpace('')"
            >
              <span class="acu-space-item-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <line x1="9" y1="13.5" x2="15" y2="13.5" />
                </svg>
              </span>
              <span class="acu-space-item-body">
                <span class="acu-space-item-label">{{ spaceText.unset }}</span>
                <span class="acu-space-item-hint">{{ spaceText.unsetHint }}</span>
              </span>
              <svg v-if="!fileSpace" class="acu-space-check" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>
            <button
              v-for="opt in filteredSpaces"
              :key="opt.value"
              type="button"
              role="option"
              class="acu-space-item"
              :class="{ 'is-selected': opt.value === fileSpace }"
              :aria-selected="opt.value === fileSpace"
              :title="opt.title || opt.label"
              @click="pickFileSpace(opt.value)"
            >
              <span class="acu-space-item-icon" aria-hidden="true">
                <img v-if="opt.icon" :src="opt.icon" alt="" />
                <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                </svg>
              </span>
              <span class="acu-space-item-body">
                <span class="acu-space-item-label">{{ opt.label }}</span>
                <span v-if="opt.title && opt.title !== opt.label" class="acu-space-item-hint">{{ opt.title }}</span>
              </span>
              <svg v-if="opt.value === fileSpace" class="acu-space-check" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>
            <p v-if="!filteredSpaces.length" class="acu-space-empty">{{ spaceText.empty }}</p>
          </div>
        </div>
      </div>

      <span v-if="gitBranch" class="acu-input-chip is-git" :title="gitBranch">
        <span class="acu-input-chip-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="6" y1="3" x2="6" y2="15" />
            <circle cx="18" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
        </span>
        <span class="acu-input-chip-label">{{ gitBranch }}</span>
      </span>

      <div class="acu-input-toolbar-spacer" />

      <!--
        上下文占用：发送按钮左侧的圆环，深色弧长表示占比；**hover 圆环**才出气泡。
        形态参考 WorkBuddy（2026-10-07 量得：直径约 50px、浅灰底 rgb(242,242,242)、
        弧色偏蓝灰、气泡浮在上方且尖角正指圆环）。
        为什么圆环常显、气泡 hover 才出：圆环是"随时可查的状态"，气泡是"要读的数字"，
        两者混在一起会让输入框上方长期挂一块深色。
        tabindex="0" 让键盘用户能聚焦并读到数字（纯 hover 键盘不可达）；
        焦点描边用 :has(:focus-visible) 单独给，鼠标点击不会留下永久描边。
      -->
      <div
        v-if="usageView"
        class="acu-input-usage"
        :class="`is-${usageView.level}`"
        role="img"
        :aria-label="usageView.summary"
        tabindex="0"
      >
        <span class="acu-input-usage-text" role="tooltip">{{ usageView.summary }}</span>
        <svg class="acu-input-usage-ring" viewBox="0 0 36 36" aria-hidden="true">
          <circle class="acu-input-usage-track" cx="18" cy="18" r="15" />
          <circle
            class="acu-input-usage-arc"
            cx="18" cy="18" r="15"
            :stroke-dasharray="usageView.dashArray"
          />
        </svg>
      </div>

      <!--
        模型选择器：宿主传了非空的 `modelOptions` 才渲染，点开可从候选里切换模型。
        未传 / 空数组时退回下面的只读展示片（老外观与行为不变）。
      -->
      <div v-if="showModelPicker" ref="modelWrapRef" class="acu-input-model" @click.stop>
        <button
          ref="modelBtnRef"
          type="button"
          class="acu-input-chip is-model-select"
          :class="{ 'is-open': modelOpen }"
          :disabled="modelDisabled"
          aria-haspopup="listbox"
          :aria-expanded="modelOpen"
          :aria-label="`${modelText.title}：${modelChipLabel}`"
          :title="modelTriggerTitle"
          @click="toggleModelMenu"
          @keydown.esc.stop="closeModelMenu(true)"
        >
          <span class="acu-input-chip-icon acu-model-trigger-icon" aria-hidden="true">
            <img v-if="modelChipIcon" class="acu-input-chip-img" :src="modelChipIcon" alt="" />
            <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
            </svg>
            <img v-if="selectedModel?.badgeIcon" class="acu-model-badge" :src="selectedModel.badgeIcon" alt="" />
          </span>
          <span class="acu-input-chip-label">{{ modelChipLabel }}</span>
          <svg class="acu-input-chip-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        <div
          v-if="modelOpen"
          class="acu-model-menu"
          role="listbox"
          :aria-label="modelText.title"
          @click.stop
          @keydown="onModelListKeydown"
        >
          <div v-if="showModelSearch" class="acu-space-search acu-model-search">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.2" y2="16.2" />
            </svg>
            <input
              ref="modelSearchRef"
              v-model="modelQuery"
              type="text"
              :placeholder="modelText.search"
              :aria-label="modelText.search"
              @keydown="onModelSearchKeydown"
            />
          </div>
          <div ref="modelListRef" class="acu-model-list">
            <button
              v-for="opt in filteredModels"
              :key="opt.value"
              type="button"
              role="option"
              class="acu-model-item"
              :class="{ 'is-selected': opt.value === modelValue }"
              :aria-selected="opt.value === modelValue"
              :title="opt.title || opt.label"
              @click="pickModel(opt.value)"
            >
              <span class="acu-model-item-icon" aria-hidden="true">
                <img v-if="opt.icon" :src="opt.icon" alt="" />
                <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
                </svg>
                <img v-if="opt.badgeIcon" class="acu-model-badge" :src="opt.badgeIcon" alt="" />
              </span>
              <span class="acu-model-item-body">
                <span class="acu-model-item-label">{{ opt.label }}</span>
                <span v-if="opt.hint" class="acu-model-item-hint" :title="opt.hintTitle || opt.hint">{{ opt.hint }}</span>
              </span>
              <span
                v-if="opt.status || opt.statusText || opt.latency"
                class="acu-model-item-status"
                :title="opt.statusTitle"
              >
                <span class="acu-model-status-dot" :class="`is-${opt.status || 'idle'}`" aria-hidden="true" />
                <span v-if="opt.statusText || opt.latency" class="acu-model-status-text">{{ opt.statusText }}<template v-if="opt.latency">{{ opt.statusText ? ' · ' : '' }}{{ opt.latency }}</template></span>
              </span>
              <span v-if="opt.provider" class="acu-model-item-provider" :title="opt.provider">{{ opt.provider }}</span>
              <svg v-if="opt.value === modelValue" class="acu-space-check acu-model-item-check" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>
            <p v-if="!filteredModels.length" class="acu-model-empty">{{ modelText.empty }}</p>
          </div>
        </div>
      </div>

      <span v-else-if="model" class="acu-input-chip is-model" :title="model">
        <span class="acu-input-chip-icon" aria-hidden="true">
          <!-- 宿主传了服务商图标就用它（彩色品牌标），没传维持原来的通用星标 -->
          <img v-if="modelIcon" class="acu-input-chip-img" :src="modelIcon" alt="" />
          <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
          </svg>
        </span>
        <span class="acu-input-chip-label">{{ model }}</span>
      </span>

      <!--
        右侧按钮组。
        - 空闲：一颗「发送」
        - 生成中：停止按钮固定在**最右**（位置与空闲时一致，随时能停）；
          开了 `allowQueue` 的宿主会多一颗「加入队列」（箭头图标，草稿为空时置灰）——
          它和停止是两件事：一个是"排队下一条"，一个是"打断这一条"。
      -->
      <button
        v-if="!generating || allowQueue"
        type="button"
        class="acu-input-send"
        :disabled="!canSend || disabled"
        :aria-label="generating ? queueText.send : '发送'"
        :title="generating ? queueText.send : '发送'"
        @click="onSend"
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <line x1="12" y1="19" x2="12" y2="5" /><polyline points="5 12 12 5 19 12" />
        </svg>
      </button>

      <button
        v-if="generating"
        type="button"
        class="acu-input-send is-stop"
        aria-label="停止生成"
        title="停止生成"
        @click="emit('stop')"
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="6" y="6" width="12" height="12" rx="2.5" />
        </svg>
      </button>
    </div>

    <!--
      生成中的边框流光：虚线沿圆角矩形路径匀速走。
      用 SVG 而不是 conic-gradient —— conic 是角速度均匀，宽输入框上扫过长边
      线速度快、扫过短边又很慢，会给人一种「忽快忽慢」的感觉（用户 2026-12-07 反馈）。

      多条同心虚线叠成一条：长度递增、透明度递减，合成后就是「亮头 → 透明尾巴」
      的一条渐变光，不再是一亮一暗两条线（见脚本里的 RING_SEGMENTS）。
    -->
    <svg class="acu-input-ring" aria-hidden="true">
      <g class="acu-input-ring__trail">
        <rect
          v-for="(seg, i) in RING_SEGMENTS"
          :key="i"
          width="100%"
          height="100%"
          rx="20"
          ry="20"
          pathLength="1000"
          :stroke-dasharray="`${seg.dash} ${1000 - seg.dash}`"
          :style="{ animationDelay: `${seg.delay}s` }"
          :opacity="seg.opacity"
        />
      </g>
    </svg>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import type { SelectedFile, UploadConfig, ContextUsage, QueuedMessage, QueueLabels, ColorTheme, FileSpaceOption, FileSpaceLabels, ModelOption, ModelLabels } from '@/types'
import { uid, isImageType } from '@/utils/format'
import ImagePreview from '@/components/ImagePreview/ImagePreview.vue'

const props = withDefaults(
  defineProps<{
    placeholder?: string
    disabled?: boolean
    /**
     * 内置配色主题（六选一：sky / jade / lavender / amber / rose / mono）。
     *
     * 单独使用输入框（拆出 ChatContainer 的 VSCode 式摆法）时传它，
     * 输入框会带上对应主题的浅色 / 深色令牌；放在 ChatContainer 内部时
     * 已从容器根节点继承，无需重复传。
     * 不传时使用组件库默认主题（或继承外层 data-acu-color-theme）。
     */
    colorTheme?: ColorTheme
    /**
     * 是否正在生成。
     * 为 true 时右侧按钮由「发送」变为「停止」，点击抛出 stop 事件。
     * 和 disabled 相互独立：想同时禁用输入框就两个都传。
     */
    generating?: boolean
    /**
     * 生成中是否允许发送（先排队）。
     *
     * 为 true 时生成中 Enter / 发送按钮**照常抛 `send`**，由宿主决定排不排队
     * （库不知道流什么时候结束，也就无从替宿主排队）；为 false 时维持原行为：
     * 生成中发送被拦下，Enter 不会误发。
     *
     * 注意与 `disabled` 是两个开关：想"生成中仍能打字并排队"就 **不要**传
     * `disabled=generating`，只传 `generating` + `allowQueue`。
     * @default false
     */
    allowQueue?: boolean
    /**
     * 排队中的消息（宿主持有）。非空时在附件行上方渲染排队条带：
     * 标题 + 计数 + 提示，每条一行（序号 / 正文 / 附件名 / 移除），
     * `queuePaused` 时队首额外给一颗「立即发送」。
     * @default []
     */
    queued?: QueuedMessage[]
    /**
     * 队列是否处于暂停态（流被中止 / 上一条发送失败，等用户手动接续）。
     * 只影响条带的提示文案与「立即发送」按钮 —— 库不参与调度。
     * @default false
     */
    queuePaused?: boolean
    /** 排队条带文案覆盖（宿主项目要走 i18n 时传自己的翻译） */
    queueLabels?: Partial<QueueLabels>
    uploadConfig?: Partial<UploadConfig>
    maxLength?: number
    /**
     * 当前 git 分支名（展示用，如 `'master'` / `'feature/x'`）。
     *
     * 不传（或空串）则工具条上不渲染这一片。库不自己读 git —— 分支在宿主手里
     * （当前项目切到哪、是不是 detached），组件库猜一个出来只会显示错的信息。
     * @default ''
     */
    gitBranch?: string
    /**
     * 当前模型名（展示用，如 `'Step-5-Preview'`）。
     *
     * 同 `gitBranch`：宿主算好传进来，库只排版。不传则不渲染。
     * @default ''
     */
    model?: string
    /**
     * 模型服务商图标（URL / data URI，展示用）。
     *
     * 传了就用它替换模型片左侧那颗通用星标；不传维持原样。
     * 彩色品牌标由宿主按模型的接口地址解析（库不认识服务商清单）。
     * @default ''
     */
    modelIcon?: string
    /**
     * 上下文占用指示。不传则整条不渲染（且不占位，见模板里的 v-if）。
     *
     * 形状与语义见 `types/index.ts` 的 `ContextUsage` —— 一句话：**宿主算好
     * `{ ratio, current, total }` 传进来，库只负责排版与配色**。库不替你算
     * 占用率，因为那取决于业务口径（字符还是 token？两条预算取大者？provider
     * 报的真实用量还是本地估算？），写死一个口径等于逼每个宿主绕开它。
     */
    contextUsage?: ContextUsage | null
    /**
     * 当前会话选定的文件空间值（通常为目录路径）。
     * 空串 = 不设定（默认）—— 由 Agent 自己在需要时查找工作目录。
     * 只有宿主同时传 `fileSpaces` 时工具条才显示文件空间选择器。
     * @default ''
     */
    fileSpace?: string
    /**
     * 可选文件空间列表。传入（即使为空数组）才渲染工具条左端的选择器；
     * 不传时整个选择器不出现，保持老用法外观不变。
     */
    fileSpaces?: FileSpaceOption[]
    /** 文件空间选择器文案覆盖（宿主走 i18n 时传） */
    fileSpaceLabels?: Partial<FileSpaceLabels>
    /**
     * 可选模型列表。**传入且长度 > 0** 才渲染模型选择器（下拉切换）；
     * 未传或空数组时退回只读模型片（`model` / `modelIcon` 原逻辑不变）。
     * @default undefined
     */
    modelOptions?: ModelOption[]
    /**
     * 当前选中的模型 `value`，支持 `v-model:modelValue`。
     * @default ''
     */
    modelValue?: string
    /**
     * 只禁止切换模型（会话锁定时模型仍要能看到）。
     * @default false
     */
    modelDisabled?: boolean
    /** 模型选择器文案覆盖 */
    modelLabels?: Partial<ModelLabels>
  }>(),
  {
    placeholder: '输入消息，Enter 发送，Shift+Enter 换行',
    disabled: false,
    colorTheme: undefined,
    generating: false,
    allowQueue: false,
    queued: () => [],
    queuePaused: false,
    queueLabels: () => ({}),
    uploadConfig: () => ({}),
    maxLength: 4000,
    contextUsage: null,
    gitBranch: '',
    model: '',
    modelIcon: '',
    fileSpace: '',
    fileSpaces: undefined,
    fileSpaceLabels: () => ({}),
    modelOptions: undefined,
    modelValue: '',
    modelDisabled: false,
    modelLabels: () => ({})
  }
)

const emit = defineEmits<{
  (e: 'send', payload: { text: string; files: SelectedFile[] }): void
  (e: 'stop'): void
  /** 从队列里移除一条（id 原样回传） */
  (e: 'unqueue', id: string): void
  /**
   * 编辑一条排队消息（id 原样回传）。
   * 宿主应从队列取出该条，把正文 / 附件填回输入框（见 fillDraft）。
   */
  (e: 'edit-queued', id: string): void
  /** 暂停态下手动接续：请宿主立刻发队首那条 */
  (e: 'flush-queued'): void
  /** 文件空间选择变化（空串 = 不设定空间） */
  (e: 'update:fileSpace', value: string): void
  /** 模型选择变化（option.value 原样回传） */
  (e: 'update:modelValue', value: string): void
}>()

// —— 文件空间选择器 —— //
const wrapRef = ref<HTMLElement | null>(null)
const spaceWrapRef = ref<HTMLElement | null>(null)
const spaceBtnRef = ref<HTMLButtonElement | null>(null)
const spaceSearchRef = ref<HTMLInputElement | null>(null)
const spaceOpen = ref(false)
const spaceQuery = ref('')

const showFileSpace = computed(() => props.fileSpaces !== undefined)
const spaceText = computed(() => {
  const l = props.fileSpaceLabels || {}
  return {
    title: l.title ?? '文件空间',
    unset: l.unset ?? '不设定空间',
    unsetHint: l.unsetHint ?? '由 Agent 自行查找',
    search: l.search ?? '搜索文件空间...',
    empty: l.empty ?? '暂无文件空间'
  }
})
const selectedSpace = computed(() => (props.fileSpaces || []).find(o => o.value === props.fileSpace))
const spaceDisplay = computed(() => {
  if (selectedSpace.value) return selectedSpace.value.label
  if (props.fileSpace) {
    const parts = props.fileSpace.split(/[\\/]/).filter(Boolean)
    return parts[parts.length - 1] || props.fileSpace
  }
  return spaceText.value.unset
})
const spaceTitle = computed(() => {
  const t = spaceText.value.title
  if (selectedSpace.value) return `${t}：${selectedSpace.value.title || selectedSpace.value.label}`
  if (props.fileSpace) return `${t}：${props.fileSpace}`
  return `${t}：${spaceText.value.unset}`
})
const showSpaceSearch = computed(() => (props.fileSpaces?.length || 0) > 8)
const filteredSpaces = computed(() => {
  const list = props.fileSpaces || []
  const q = spaceQuery.value.trim().toLowerCase()
  if (!q) return list
  return list.filter(o =>
    o.label.toLowerCase().includes(q)
    || (o.title || '').toLowerCase().includes(q)
    || o.value.toLowerCase().includes(q)
  )
})

function toggleSpaceMenu() {
  if (props.disabled) return
  spaceOpen.value = !spaceOpen.value
  if (spaceOpen.value) spaceQuery.value = ''
}

function closeSpaceMenu(refocus = false) {
  if (!spaceOpen.value) return
  spaceOpen.value = false
  spaceQuery.value = ''
  if (refocus) nextTick(() => spaceBtnRef.value?.focus())
}

function pickFileSpace(value: string) {
  emit('update:fileSpace', value)
  closeSpaceMenu(true)
}

function onSpaceOutside(event: PointerEvent) {
  if (!spaceOpen.value) return
  const target = event.target as Node | null
  if (spaceWrapRef.value && target && !spaceWrapRef.value.contains(target)) closeSpaceMenu()
}

watch(spaceOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) document.addEventListener('pointerdown', onSpaceOutside, true)
  else document.removeEventListener('pointerdown', onSpaceOutside, true)
  if (open) nextTick(() => { if (showSpaceSearch.value) spaceSearchRef.value?.focus() })
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('pointerdown', onSpaceOutside, true)
})

// —— 模型选择器 —— //
const modelWrapRef = ref<HTMLElement | null>(null)
const modelBtnRef = ref<HTMLButtonElement | null>(null)
const modelSearchRef = ref<HTMLInputElement | null>(null)
const modelListRef = ref<HTMLElement | null>(null)
const modelOpen = ref(false)
const modelQuery = ref('')

const showModelPicker = computed(() => (props.modelOptions?.length || 0) > 0)
const modelText = computed(() => {
  const l = props.modelLabels || {}
  return {
    title: l.title ?? '选择模型',
    search: l.search ?? '搜索模型...',
    empty: l.empty ?? '暂无可用模型'
  }
})
const selectedModel = computed<ModelOption | undefined>(() =>
  (props.modelOptions || []).find(o => o.value === props.modelValue)
)
// props.model 非空时作为「显示文案覆盖」优先（如自动切换后显示「xxx（自动切换）」）
const modelChipLabel = computed(() => {
  if (props.model) return props.model
  return selectedModel.value?.label || modelText.value.title
})
const modelChipIcon = computed(() => props.modelIcon || selectedModel.value?.icon || '')
const modelTriggerTitle = computed(() => {
  const opt = selectedModel.value
  const extra = opt && (opt.title || opt.hint) ? `（${[opt.title, opt.hint].filter(Boolean).join(' · ')}）` : ''
  return `${modelChipLabel.value}${extra}`
})
const showModelSearch = computed(() => (props.modelOptions?.length || 0) > 8)
const filteredModels = computed(() => {
  const list = props.modelOptions || []
  const q = modelQuery.value.trim().toLowerCase()
  if (!q) return list
  return list.filter(o =>
    o.label.toLowerCase().includes(q)
    || o.value.toLowerCase().includes(q)
    || (o.provider || '').toLowerCase().includes(q)
  )
})

function toggleModelMenu() {
  if (props.modelDisabled) return
  modelOpen.value = !modelOpen.value
  if (!modelOpen.value) modelQuery.value = ''
}

function closeModelMenu(refocus = false) {
  if (!modelOpen.value) return
  modelOpen.value = false
  modelQuery.value = ''
  if (refocus) nextTick(() => modelBtnRef.value?.focus())
}

function pickModel(value: string) {
  emit('update:modelValue', value)
  closeModelMenu(true)
}

function onModelOutside(event: PointerEvent) {
  if (!modelOpen.value) return
  const target = event.target as Node | null
  if (modelWrapRef.value && target && !modelWrapRef.value.contains(target)) closeModelMenu()
}

function moveModelFocus(dir: 1 | -1) {
  const items = Array.from(modelListRef.value?.querySelectorAll<HTMLButtonElement>('.acu-model-item') || [])
  if (!items.length) return
  const idx = items.indexOf(document.activeElement as HTMLButtonElement)
  const next = idx < 0 ? (dir === 1 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, idx + dir))
  items[next]?.focus()
}

function focusModelEdge(edge: 'first' | 'last') {
  const items = Array.from(modelListRef.value?.querySelectorAll<HTMLButtonElement>('.acu-model-item') || [])
  if (!items.length) return
  items[edge === 'first' ? 0 : items.length - 1]?.focus()
}

function focusModelCurrent() {
  const list = modelListRef.value
  if (!list) return
  const current = list.querySelector<HTMLButtonElement>('.acu-model-item.is-selected')
  const first = list.querySelector<HTMLButtonElement>('.acu-model-item')
  ;(current || first)?.focus()
}

function onModelListKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    moveModelFocus(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    moveModelFocus(-1)
  } else if (e.key === 'Home') {
    e.preventDefault()
    focusModelEdge('first')
  } else if (e.key === 'End') {
    e.preventDefault()
    focusModelEdge('last')
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeModelMenu(true)
  }
}

function onModelSearchKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeModelMenu(true)
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    e.stopPropagation()
    moveModelFocus(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    e.stopPropagation()
    moveModelFocus(-1)
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    e.stopPropagation()
    focusModelEdge(e.key === 'Home' ? 'first' : 'last')
  }
  // 其余按键（含输入）不冒泡，避免干扰外层列表的 keydown
  e.stopPropagation()
}

watch(modelOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) document.addEventListener('pointerdown', onModelOutside, true)
  else document.removeEventListener('pointerdown', onModelOutside, true)
  if (open) {
    nextTick(() => {
      if (showModelSearch.value) modelSearchRef.value?.focus()
      else focusModelCurrent()
    })
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('pointerdown', onModelOutside, true)
})

const draft = ref('')
const pendingFiles = ref<SelectedFile[]>([])
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const isDragging = ref(false)
const isComposing = ref(false)
let dragCounter = 0

// 浏览器支持 CSS field-sizing 时，textarea 高度交给 CSS 随内容自增，
// 不再走 JS 量 scrollHeight —— 后者每敲一个字都强制一次同步重排，
// 长对话（DOM 里堆着大量高亮 span / 图表）下这次重排很贵，表现为输入卡顿。
const supportsFieldSizing =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('field-sizing', 'content')

// —— 图片预览 —— //
const previewVisible = ref(false)
const previewIndex = ref(0)
/** 待发送附件里的图片，顺序与缩略图一致，支持左右切换 */
const previewImages = computed(() =>
  pendingFiles.value
    .filter((f) => !!f.preview)
    .map((f) => ({ src: f.preview as string, name: f.file.name }))
)

function openPreview(f: SelectedFile) {
  const idx = previewImages.value.findIndex((i) => i.src === f.preview)
  if (idx < 0) return
  previewIndex.value = idx
  previewVisible.value = true
}

const uploadConfig = computed<UploadConfig>(() => ({
  enabled: true,
  multiple: true,
  accept: '',
  maxCount: 10,
  maxSize: 20 * 1024 * 1024,
  ...props.uploadConfig
}))

// —— 上下文占用指示 —— //
/**
 * 数字按 unit 决定要不要除 1000。
 *
 * 为什么要库做这个而不是让宿主拼好字符串：`255.9K` / `1000.0K` 这种写法
 * 每个宿主都得自己写一遍除法与小数位，某处少个 0 就会显示成 `1000K`。
 * 传 `{ current: 255900, total: 1000000, unit: 'K' }` 由这里统一处理。
 */
function formatUsageValue(v: number): string {
  if (!Number.isFinite(v)) return '—'
  const isK = /^K/i.test(props.contextUsage?.unit || '')
  const n = isK ? v / 1000 : v
  // K 档保留一位小数（255.9K），其余取整 —— 整数后面拖一堆小数是噪声
  return isK ? n.toFixed(1) : String(Math.round(n))
}

const usageView = computed(() => {
  const u = props.contextUsage
  if (!u) return null
  const ratio = Number.isFinite(u.ratio) ? u.ratio : 0
  const unit = u.unit || ''
  // 百分比**不夹取**：ratio 传 1.2 就显示 120%，超了要看得见 ——
  // 悄悄夹到 100% 会把宿主的计算 bug 藏起来
  const percent = ratio * 100
  const level = u.level || (ratio >= 1 ? 'full' : ratio >= 0.8 ? 'warn' : 'normal')
  const summary =
    `${percent.toFixed(1)}% · ${formatUsageValue(u.current)}${unit}` +
    ` / ${formatUsageValue(u.total)}${unit}` +
    (u.suffix ? ` ${u.suffix}` : '')
  // 圆环周长（viewBox 36、r=15）→ 弧长。**用 stroke-dasharray 而不是 conic-gradient**：
  // SVG 描边天生就是圆弧，conic 要靠 mask 挖中心、还得算两段渐变角度。
  const circumference = 2 * Math.PI * 15
  // 夹到 [0,1] 再算弧：ratio > 1 时画满整圈（周长），文字仍显示真实百分比
  const clamped = Math.min(Math.max(ratio, 0), 1)
  return {
    level,
    summary,
    detail: u.detail || summary,
    dashArray: `${(circumference * clamped).toFixed(2)} ${circumference.toFixed(2)}`
  }
})

const uploadEnabled = computed(() => uploadConfig.value.enabled)

// 排队条带文案：宿主传了的用宿主的，没传的用这套中文默认值
const queueText = computed(() => ({
  title: props.queueLabels.title || '排队中',
  hint: props.queueLabels.hint || '等本轮跑完依次发送',
  pausedHint: props.queueLabels.pausedHint || '已暂停，点「立即发送」继续',
  send: props.queueLabels.send || '加入队列',
  flush: props.queueLabels.flush || '立即发送',
  edit: props.queueLabels.edit || '编辑',
  remove: props.queueLabels.remove || '移出队列'
}))

const canSend = computed(
  () => draft.value.trim().length > 0 || pendingFiles.value.length > 0
)

// —— 文本输入 ——
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !isComposing.value && !e.isComposing) {
    e.preventDefault()
    onSend()
  }
}
function onCompositionStart() {
  isComposing.value = true
}
function onCompositionEnd() {
  isComposing.value = false
}

function autoResize() {
  // field-sizing 由 CSS 驱动高度，这里不碰 inline height、也不读 scrollHeight，
  // 从而彻底去掉每键一次的强制重排（长对话输入卡顿的根因）。
  if (supportsFieldSizing) return
  const el = textareaRef.value
  if (!el) return
  // 先把高度松开，量出来的 scrollHeight 才是内容真实高度。
  // 然后**只读一次** scrollHeight —— 写 style 会让布局失效，再读一次就是第二次
  // 强制回流，而这个函数是挂在 @input 上的，打字时每敲一个字都要付一遍。
  el.style.height = 'auto'
  const content = el.scrollHeight
  const max = 200
  el.style.height = Math.min(content, max) + 'px'
  const overflowY = content > max ? 'auto' : 'hidden'
  if (el.style.overflowY !== overflowY) el.style.overflowY = overflowY
}

// —— 发送 ——
function onSend() {
  // 生成中默认不发（Enter 走到这里会被拦下）。
  // 但宿主开了 allowQueue 时放行 —— 那一下不算"发送"，是"排队"：
  // 由宿主在 send 事件里决定把它塞进队列，库不碰队列本体。
  if (props.generating && !props.allowQueue) return
  if (!canSend.value || props.disabled) return
  const text = draft.value.trim()
  if (!text && pendingFiles.value.length === 0) return
  emit('send', { text, files: [...pendingFiles.value] })
  draft.value = ''
  pendingFiles.value = []
  nextTick(() => {
    autoResize()
    textareaRef.value?.focus()
  })
}

// —— 附件 ——
function triggerFileInput() {
  fileInputRef.value?.click()
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files) addFiles(Array.from(input.files))
  input.value = '' // 允许重复选择同一文件
}

function addFiles(files: File[]) {
  const cfg = uploadConfig.value
  for (const file of files) {
    if (cfg.maxCount && pendingFiles.value.length >= cfg.maxCount) break
    if (cfg.maxSize && file.size > cfg.maxSize) continue
    const item: SelectedFile = { file, id: uid('file') }
    if (isImageType(file.type)) {
      item.preview = URL.createObjectURL(file)
    }
    pendingFiles.value.push(item)
  }
}

function removeFile(id: string) {
  const idx = pendingFiles.value.findIndex((f) => f.id === id)
  if (idx >= 0) {
    const f = pendingFiles.value[idx]
    if (f.preview) URL.revokeObjectURL(f.preview)
    pendingFiles.value.splice(idx, 1)
  }
}

// —— 粘贴 ——
function onPaste(e: ClipboardEvent) {
  if (props.disabled || !uploadEnabled.value) return
  const items = e.clipboardData?.items
  if (!items || items.length === 0) return
  const files: File[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (item.kind === 'file') {
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }
  if (files.length === 0) return
  e.preventDefault()
  addFiles(files)
}

// —— 拖拽 ——
function onDragEnter(e: DragEvent) {
  if (props.disabled || !uploadEnabled.value) return
  if (!e.dataTransfer?.types.includes('Files')) return
  dragCounter++
  isDragging.value = true
}
function onDragLeave() {
  dragCounter = Math.max(0, dragCounter - 1)
  if (dragCounter === 0) isDragging.value = false
}
function onDrop(e: DragEvent) {
  dragCounter = 0
  isDragging.value = false
  if (props.disabled || !uploadEnabled.value) return
  const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : []
  if (files.length) addFiles(files)
}

/** 生成中流光绕一圈的时长（秒） */
const RING_SECONDS = 5.5

/**
 * 生成中流光的「彗尾」分层。
 *
 * 同一段路径上叠 8 条虚线：第 i 条比前一条长一截、透明度是 1/i。
 * 合成后每一截的不透明度正好线性衰减（1 → 7/8 → … → 1/8 → 0），
 * 视觉上是一条亮头到透明的渐变光，而不是两条分明的光线。
 *
 * delay 是负的：把这条虚线按自身的长度往后挪（路径总长归一为 1000），
 * 让 8 条线的「前端」对齐 —— 亮的头在前、淡的尾在后。负延迟不会导致
 * 启动前几秒错位（动画直接从周期中间开始）。
 */
const RING_SEGMENTS = [
  { dash: 18, opacity: 1 },
  { dash: 35, opacity: 1 / 2 },
  { dash: 53, opacity: 1 / 3 },
  { dash: 70, opacity: 1 / 4 },
  { dash: 88, opacity: 1 / 5 },
  { dash: 105, opacity: 1 / 6 },
  { dash: 123, opacity: 1 / 7 },
  { dash: 140, opacity: 1 / 8 }
].map((seg) => ({
  ...seg,
  delay: -(RING_SECONDS * (1 - seg.dash / 1000))
}))

onMounted(() => autoResize())

defineExpose({
  focus: () => textareaRef.value?.focus(),
  clear: () => {
    draft.value = ''
    pendingFiles.value = []
    nextTick(autoResize)
  },
  /**
   * 把一条内容填回输入框（排队消息「编辑」用：宿主从队列取出后调它）。
   *
   * 不清空已有草稿 —— 框里已经有字时另起一段接在后面，附件按 id 去重后追加。
   * 这样「正在打下一句、顺手点开排队里的旧消息改一下」不会把刚打的字弄丢。
   */
  fillDraft: (text: string, files: SelectedFile[] = []) => {
    const nextText = String(text || '')
    if (nextText) {
      draft.value = draft.value ? `${draft.value}\n\n${nextText}` : nextText
    }
    if (files.length > 0) {
      const existing = new Set(pendingFiles.value.map(f => f.id))
      pendingFiles.value = [...pendingFiles.value, ...files.filter(f => !existing.has(f.id))]
    }
    nextTick(() => {
      autoResize()
      textareaRef.value?.focus()
    })
  },
  /**
   * 读当前草稿（正文 + 待发附件）。
   *
   * 草稿是**会话级**的：宿主切换会话时用它把这条会话正在打的字收起来，
   * 切回来再 setDraft 还原 —— 否则输入框是共用的一个实例，A 会话打的字会跟着
   * 跑到 B 会话的输入框里。
   */
  getDraft: (): { text: string; files: SelectedFile[] } => ({
    text: draft.value,
    files: [...pendingFiles.value]
  }),
  /**
   * 用给定内容**整体替换**输入框（与 fillDraft 的「追加」相对）。
   * 传空即清空 —— 切到没有草稿的会话时用。
   */
  setDraft: (text: string, files: SelectedFile[] = []) => {
    draft.value = String(text || '')
    pendingFiles.value = [...files]
    nextTick(autoResize)
  }
})
</script>

<style lang="scss" scoped>
// ============================================================
// 生成中的输入框流光（VS Code 风格）
//
// 为什么不再用博客里的 conic-gradient：conic 是「角速度」均匀，在宽输入框上，
// 高光扫过上下长边时线速度很快、扫过左右短边时又很慢，看起来忽快忽慢。
// 这里改用 SVG 描边虚线：stroke-dashoffset 沿圆角矩形路径前进，路径长度均匀，
// 每一段的速度完全一致。
//
// 彗尾由多条同路径、同线宽的虚线叠成：长度一个比一个长、透明度按 1/n 递减。
// 叠在「亮头」后面的每一层都只多露一截，合成出来的不透明度是线性递减的 ——
// 视觉上就是一条从亮到透明的渐变光，而不是两条分明的线。
//
// 每条虚线用**负 animation-delay** 整体往后挪，让它们的末端对齐：
// 短而亮的头在前、长而淡的尾拖在后，同时整体沿路径正向（顺时针）移动。
// 不把 var()/calc() 写进 keyframes —— Chrome 对 SVG stroke-dashoffset 的
// 变量关键帧插值不稳定，会表现为「停在起点不动」（2026-12-07 用户实测）。
// ============================================================
@keyframes acu-input-ring-run {
  from {
    stroke-dashoffset: 0;
  }
  to {
    stroke-dashoffset: -1000;
  }
}

.acu-input-wrap {
  position: relative;
  max-width: var(--acu-max-width);
  width: 100%;
  margin: 0 auto;
  background: var(--acu-card-bg);
  border: 1px solid var(--acu-card-border);
  border-radius: var(--acu-radius-xl);
  padding: var(--acu-space-3);
  container-type: inline-size;
  --composer-shadow: 0 3px 8px rgb(12 47 43 / 4%), 0 10px 32px rgb(12 47 43 / 8%);
  box-shadow: var(--composer-shadow);
  transition: border-color var(--acu-duration), box-shadow var(--acu-duration),
    background-color var(--acu-duration);
  --acu-input-ring-base: color-mix(in srgb, var(--acu-primary) 35%, var(--acu-border));
  --acu-input-comet: var(--acu-primary);
  --acu-input-comet-glow: color-mix(in srgb, var(--acu-primary) 55%, transparent);
  --acu-input-focus-soft: var(--acu-primary-soft);

  &:focus-within {
    border-color: var(--acu-primary);
    box-shadow: 0 0 0 3px var(--acu-primary-soft), var(--composer-shadow);
  }

  &.is-dragging {
    border-color: var(--acu-primary);
    background: var(--acu-primary-soft);
    box-shadow: 0 0 0 3px var(--acu-primary-soft);
  }

  // 生成中：底边染成暗蓝，SVG 虚线流光由下面的 .acu-input-ring 负责
  &.is-generating {
    border-color: var(--acu-input-ring-base);
  }

  // 生成中仍要保持键盘聚焦可见：把主色 focus 环换成同色系的蓝
  &.is-generating:focus-within {
    border-color: var(--acu-input-ring-base);
    box-shadow: 0 0 0 3px var(--acu-input-focus-soft), var(--acu-shadow-sm);
  }

  &.is-disabled {
    opacity: 0.6;
    pointer-events: none;

    // disabled + generating 是文档里支持的组合（锁住输入框、按钮变停止）：
    // 停止按钮必须还能点，否则生成中就永远停不下来。
    .acu-input-send.is-stop {
      pointer-events: auto;
    }
  }
}

// —— 生成中的流光：SVG 描边虚线沿圆角矩形匀速走 ——
.acu-input-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.35s var(--acu-easing);
  z-index: 1;

  rect {
    fill: none;
    stroke: var(--acu-input-comet);
    stroke-width: 1.2;
    stroke-linecap: round;
    stroke-dashoffset: 0;
    // CSS 优先；老浏览器回落到模板里的 rx/ry 属性
    rx: var(--acu-radius-xl);
    ry: var(--acu-radius-xl);
  }
}

// 只给整条光一层很浅的投影：有一点贴边的柔光，但不会再出现第二条模糊光线
.acu-input-ring__trail {
  filter: drop-shadow(0 0 2.5px var(--acu-input-comet-glow));
}

.acu-input-wrap.is-generating .acu-input-ring {
  opacity: 1;
}

.acu-input-wrap.is-generating .acu-input-ring rect {
  // 具体时长与每条线的相位（负延迟）见脚本里的 RING_SECONDS / RING_SEGMENTS
  animation: acu-input-ring-run 5.5s linear infinite;
}

.acu-input-drop-hint {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--acu-space-2);
  color: var(--acu-primary);
  font-size: var(--acu-font-size-sm);
  font-weight: 500;
  pointer-events: none;
  z-index: 1;
}

/*
  排队条带：生成中发送的消息在这儿等本轮结束由宿主依次发出。
  与 .acu-input-attachments 同族（都是"还没发出去的东西"），但多一层浅盒子 ——
  它是个有状态、可操作的小列表（标题 / 计数 / 移除 / 暂停时的手动接续），
  不是一排缩略图，裸着摆会和附件行糊在一起。

  配色默认中性面（surface-2）。宿主想换成自己的语义色（比如"待处理"档），
  覆盖 --acu-queue-edge / --acu-queue-surface / --acu-queue-ink / --acu-queue-wash
  四个变量即可，不必去动这里的 class。
*/
.acu-input-queue {
  display: flex;
  flex-direction: column;
  gap: var(--acu-space-1);
  margin: var(--acu-space-2) var(--acu-space-2) 0;
  padding: var(--acu-space-2) var(--acu-space-3);
  border: 1px solid var(--acu-queue-edge, var(--acu-border));
  border-radius: var(--acu-radius-sm);
  background: var(--acu-queue-surface, var(--acu-surface-2));
}

.acu-input-queue-head {
  display: flex;
  align-items: center;
  gap: var(--acu-space-2);
  font-size: var(--acu-font-size-xs);
  color: var(--acu-queue-ink, var(--acu-text-secondary));
}
.acu-input-queue-title { font-weight: 600; }
.acu-input-queue-count {
  min-width: 18px;
  padding: 0 5px;
  border-radius: var(--acu-radius-full);
  background: var(--acu-queue-wash, var(--acu-surface-hover));
  font-weight: 600;
  text-align: center;
}
.acu-input-queue-hint {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acu-text-muted);
}

.acu-input-queue-item {
  display: flex;
  align-items: center;
  gap: var(--acu-space-2);
  font-size: var(--acu-font-size-sm);
  color: var(--acu-text);
}
.acu-input-queue-index {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  border-radius: var(--acu-radius-full);
  background: var(--acu-queue-wash, var(--acu-surface-hover));
  color: var(--acu-queue-ink, var(--acu-text-secondary));
  font-size: var(--acu-font-size-xs);
  line-height: 16px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.acu-input-queue-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.acu-input-queue-atts {
  flex-shrink: 0;
  max-width: 34%;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-xs);
}
.acu-input-queue-att-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 暂停态的「立即发送」：文案按钮，不是图标 —— 它要说清"点了我就会把它发出去" */
.acu-input-queue-btn {
  flex-shrink: 0;
  padding: 2px 8px;
  border: 1px solid var(--acu-queue-edge, var(--acu-border));
  border-radius: var(--acu-radius-sm);
  background: transparent;
  color: var(--acu-queue-ink, var(--acu-text-secondary));
  font-size: var(--acu-font-size-xs);
  font-family: inherit;
  cursor: pointer;
  transition: background-color var(--acu-duration-fast) var(--acu-easing),
    border-color var(--acu-duration-fast) var(--acu-easing);
  @include acu-focus-ring;
  &:hover {
    background: var(--acu-queue-wash, var(--acu-surface-hover));
  }
}
.acu-input-queue-edit,
.acu-input-queue-remove {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: var(--acu-radius-full);
  background: transparent;
  color: var(--acu-text-muted);
  cursor: pointer;
  transition: background-color var(--acu-duration-fast) var(--acu-easing),
    color var(--acu-duration-fast) var(--acu-easing);
  @include acu-focus-ring;
  &:hover {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }
}

.acu-input-attachments {
  display: flex;
  flex-wrap: wrap;
  gap: var(--acu-space-2);
  padding: var(--acu-space-2) var(--acu-space-2) 0;
}

/*
  上下文占用：输入框底部的一条状态行。
  左窄右宽的两段式 —— 进度条 + 百分比/用量文字。同一条线既给"比例"也给"绝对量"，
  因为两者回答的是不同问题：比例回答"还剩多少"，绝对量回答"现在到底带了多少"。
  只给其中一个都会让人不放心：只有百分比，100% 是 400 字符还是 400k 字符看不出来；
  只有绝对量，剩多少空间要自己算。
*/
/*
  上下文占用：**发送按钮左侧的圆环**，深色弧长 = 占比；hover（或键盘聚焦）时上方浮气泡。
  形态按 WorkBuddy 实测还原（2026-10-07 从截图量得）：
    · 圆环显示直径 26px（viewBox 36，缩放渲染），浅灰底 rgb(242,242,242)
    · 弧色偏蓝灰，从**正上方 12 点顺时针**填充 —— 与 convic 图标类指示器同一起点
    · 气泡 221×28、圆角 ≈8px、底色 rgb(68,70,98)，尖角高 4px 底宽 6px 正指圆环

  为什么圆环常显、气泡 hover 才出：圆环是"随时可查的状态灯"，气泡是"要读的精确数字"。
  两者都常显会在输入框上方长期挂一块深色，喧宾夺主且挡住对话。
  键盘可达性：圆环给 tabindex="0"，`:focus-within` 让 Tab 聚焦时也能看到气泡
  （纯 hover 的话键盘用户永远读不到这个数字）。
  ⚠️ 焦点环用 `:has(:focus-visible)` 单独给 —— **不要**写成
  `.acu-input-usage:focus-within { box-shadow }`：那样鼠标点一下圆环、
  焦点留在上面，描边就永久留住了（实测踩过，`InstanceSwitcher` 就因此把
  hover 态写成了永久高亮）。`:focus-visible` 只在键盘操作时匹配，鼠标点击不触发。
*/
.acu-input-usage {
  position: relative;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: default;
  border-radius: 50%;
  /* 键盘聚焦时才给一圈描边，鼠标 hover 不给 —— 否则每次移上去输入框里多一个框 */
  outline: none;
}
.acu-input-usage:has(.acu-input-usage-ring:focus-visible) {
  box-shadow: 0 0 0 2px var(--acu-bg), 0 0 0 4px var(--acu-primary);
}

/*
  显示尺寸 26px，**viewBox 仍是 36** —— 两者解耦，所以 dashArray 的周长计算
  （基于 viewBox 里的 r=15）完全不用动。改小只是缩放渲染，不影响弧长比例。
  26px 与相邻 34px 的附件按钮差一档：圆环是状态灯，不需要和主按钮同权重，
  太大反而会让人以为那里能点。
*/
.acu-input-usage-ring {
  width: 26px;
  height: 26px;
  transform: rotate(-90deg);   /* 让 stroke 从 12 点开始顺时针走 */
}

.acu-input-usage-track {
  fill: none;
  stroke: var(--acu-surface-hover, #f1f2f6);
  stroke-width: 3;
}

.acu-input-usage-arc {
  fill: none;
  stroke: var(--acu-text-muted);   /* 深蓝灰，与参考图一致 */
  stroke-width: 3;
  stroke-linecap: round;
  transition: stroke-dasharray 240ms var(--acu-easing, ease);
}

/*
  气泡：浮在圆环正上方，尖角正指圆环圆心。
  opacity/visibility 过渡而不是 display:none —— 元素一直在，
  hover 才显形；`pointer-events: none` 保证不挡鼠标。
*/
.acu-input-usage-text {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 14px;
  border-radius: 8px;
  background: #444262;
  color: #fff;
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;   /* 占比每轮变，比例字体会让气泡抖 */
  opacity: 0;
  visibility: hidden;
  transition: opacity 140ms var(--acu-easing, ease);
  pointer-events: none;
}

/* 尖角：4px 高、6px 底宽，与气泡同色 */
.acu-input-usage-text::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  margin-left: -3px;
  border: 4px solid transparent;
  border-top-color: #444262;
  border-bottom: 0;
}

.acu-input-usage:hover .acu-input-usage-text,
.acu-input-usage:focus-within .acu-input-usage-text {
  opacity: 1;
  visibility: visible;
}

/*
  三档只改**弧与文字**的颜色，底色恒定 —— 圆环是固定的状态锚点，
  变底色会让它在输入框里"闪"一下，反而更难读当前状态。
*/
.acu-input-usage.is-warn .acu-input-usage-arc { stroke: var(--acu-warning); }
.acu-input-usage.is-warn .acu-input-usage-text { color: var(--acu-warning); }
.acu-input-usage.is-full .acu-input-usage-arc { stroke: #e5484d; }
.acu-input-usage.is-full .acu-input-usage-text { color: #ffb3b3; }

.acu-input-att {
  position: relative;
  display: inline-flex;
}

.acu-input-att-thumb {
  width: 56px;
  height: 56px;
  border-radius: var(--acu-radius-sm);
  overflow: hidden;
  border: 1px solid var(--acu-border);
  cursor: zoom-in;
  @include acu-focus-ring(1px);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.acu-input-att-file {
  display: inline-flex;
  align-items: center;
  gap: var(--acu-space-2);
  padding: var(--acu-space-2) var(--acu-space-3);
  background: var(--acu-bg);
  border: 1px solid var(--acu-border);
  border-radius: var(--acu-radius-sm);
  color: var(--acu-text-secondary);
  max-width: 180px;
}

.acu-input-att-name {
  font-size: var(--acu-font-size-xs);
  @include acu-ellipsis(1);
}

.acu-input-att-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--acu-radius-full);
  background: var(--acu-text);
  color: var(--acu-bg);
  cursor: pointer;
  box-shadow: var(--acu-shadow-sm);
  transition: transform var(--acu-duration-fast) var(--acu-easing);
  &:hover {
    transform: scale(1.12);
  }
  &:active {
    transform: scale(1.02);
  }
}

.acu-input-icon-btn {
  flex-shrink: 0;
  // 34px 圆形：与发送按钮同为全圆，工具条里两颗圆一左一右收尾，
  // 中间夹方角元素会形成两套圆角语言
  // 一眼看着「没对齐」。全圆是能和任意容器圆角和平共处的那一档。
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: var(--acu-surface);
  color: var(--acu-text-secondary);
  border-radius: var(--acu-radius-full);
  cursor: pointer;
  transition: background-color var(--acu-duration-fast) var(--acu-easing),
    color var(--acu-duration-fast) var(--acu-easing);
  @include acu-focus-ring;
  &:hover:not(:disabled) {
    background: var(--acu-surface-2);
    color: var(--acu-text);
  }
  &:active:not(:disabled) {
    background: var(--acu-surface-hover);
  }
}

.acu-input-file {
  display: none;
}

/* 文字区：现在只有 textarea，按钮们都搬去了工具条 */
.acu-input-row {
  display: flex;
  align-items: flex-end;
  gap: var(--acu-space-2);
}

.acu-input-toolbar {
  display: flex;
  align-items: center;
  gap: var(--acu-space-2);
  margin-top: var(--acu-space-3);
  padding: 0 var(--acu-space-0-5);
}

.acu-input-toolbar-spacer {
  flex: 1;
  min-width: 0;
}

/*
  展示片（git 分支 / 模型）：纯排版，不是按钮 ——
  没有 hover 变色、没有 pointer 光标，免得宿主没接点击时「看着能点、点了没反应」。
  超长分支名 / 模型名走 ellipsis，完整内容在 title 里。
*/
.acu-input-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--acu-space-1-5);
  min-width: 0;
  max-width: 46%;
  height: 24px;
  padding: 0 var(--acu-space-2);
  border-radius: var(--acu-radius-full);
  color: var(--acu-text-secondary);
  font-size: var(--acu-font-size-xs);
  line-height: 1;
  white-space: nowrap;
  user-select: none;
}

/*
  收缩优先级：**分支片不缩、模型片缩**。
  两者都参与收缩时，窄面板下按基准宽度比例分 —— 模型名（长）分到一大截、
  分支名（本来就短）被压到只剩一两个字（实测 287px 面板里 "main" 被压成 "n"）。
  分支名短且信息量高（这是"我在哪个分支上聊"），让它保住自然宽度；
  挤不下的部分由模型名自己 ellipsis —— 它不设 max-width，能占多少占多少
  （宽面板里完整显示，窄面板里自动让位），全文仍在 title 里兜底。
*/
.acu-input-chip.is-git {
  flex-shrink: 0;
}
.acu-input-chip.is-model {
  .acu-input-chip-icon { color: var(--acu-primary); }
  font-weight: 500;
  flex-shrink: 1;
  max-width: none;
}

/* ── 文件空间选择器 ──────────────────────────────────────── */
.acu-input-space {
  position: relative;
  display: inline-flex;
  min-width: 0;
  flex-shrink: 1;
}

.acu-input-chip.is-space {
  appearance: none;
  border: none;
  font-family: inherit;
  cursor: pointer;
  max-width: 190px;
  padding: 0 var(--acu-space-1-5);
  transition: background-color var(--acu-duration-fast) var(--acu-easing),
    color var(--acu-duration-fast) var(--acu-easing);
  @include acu-focus-ring(1px);

  &:hover:not(:disabled),
  &.is-open {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }
  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
  &.is-unset {
    color: var(--acu-text-muted);
  }
  .acu-input-chip-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
}

.acu-input-chip-chevron {
  flex-shrink: 0;
  margin-left: -2px;
  transition: transform var(--acu-duration-fast) var(--acu-easing);
  .is-open & { transform: rotate(180deg); }
}

.acu-space-menu {
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  z-index: 40;
  width: min(280px, calc(100vw - 32px));
  padding: 6px;
  border: 1px solid var(--acu-card-border);
  border-radius: var(--acu-radius-md);
  background: var(--acu-card-bg);
  color: var(--acu-text);
  box-shadow: var(--acu-shadow-lg);
}

/* ── 模型选择器 ──────────────────────────────────────────────
   宽度是这次的重点：绝不写 width: 100%，也不要求宿主给固定宽度。
   外层 inline-flex + 按钮 flex: 0 1 auto + min-width: 0，宽度全部由
   内容（图标 + 文案 + chevron）自然撑开；宽面板里完整显示（上限
   ~320px），窄面板里按钮自己收缩、文案 ellipsis，绝不只剩箭头。
   ──────────────────────────────────────────────────────────── */
.acu-input-model {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
  flex: 0 1 auto;
  max-width: min(100%, 320px);
}

.acu-input-chip.is-model-select {
  appearance: none;
  border: none;
  background: transparent;
  font-family: inherit;
  font-weight: 500;
  width: auto;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  height: 24px;
  padding: 0 8px;
  gap: var(--acu-space-1-5);
  border-radius: var(--acu-radius-full);
  cursor: pointer;
  @include acu-focus-ring(1px);
  transition: background-color var(--acu-duration-fast) var(--acu-easing),
    color var(--acu-duration-fast) var(--acu-easing);

  &:hover:not(:disabled),
  &.is-open {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }
  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
    background: transparent;
  }

  .acu-input-chip-icon { color: var(--acu-text-muted); }

  .acu-input-chip-label {
    min-width: 0;
    flex: 0 1 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* 触发按钮里的图标盒（可能带右下角家族角标） */
.acu-model-trigger-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

/* 图标右下角的小家族角标：小圆底、略外扩，别盖主图标主体 */
.acu-model-badge {
  position: absolute;
  right: -4px;
  bottom: -4px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  object-fit: contain;
  background: var(--acu-card-bg);
  box-shadow: 0 0 0 1.5px var(--acu-card-bg);
  pointer-events: none;
}

/* 下拉菜单：向上弹、右对齐触发器右缘；不加单 border，用浮层阴影做层次 */
.acu-model-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  z-index: 40;
  width: min(380px, calc(100vw - 32px));
  padding: 6px;
  border-radius: var(--acu-radius-md);
  background: var(--acu-card-bg);
  color: var(--acu-text);
  box-shadow: var(--acu-shadow-lg);
}

.acu-model-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(340px, 60vh);
  overflow-y: auto;
  @include acu-scrollbar(5px);
}

.acu-model-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 7px 8px;
  border: none;
  border-radius: var(--acu-radius-sm);
  background: transparent;
  color: var(--acu-text-secondary);
  font-family: inherit;
  font-size: var(--acu-font-size-xs);
  text-align: left;
  cursor: pointer;
  @include acu-focus-ring(1px);

  &:hover {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }
  &.is-selected {
    background: var(--acu-primary-soft);
    color: var(--acu-text);
  }
}

.acu-model-item-icon {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: var(--acu-radius-xs);
  color: var(--acu-text-muted);

  img:not(.acu-model-badge) {
    display: block;
    width: 18px;
    height: 18px;
    object-fit: contain;
  }
  .acu-model-badge {
    width: 11px;
    height: 11px;
    right: -3px;
    bottom: -3px;
    box-shadow: 0 0 0 1.5px var(--acu-card-bg);
  }
  .acu-model-item.is-selected & .acu-model-badge {
    background: var(--acu-primary-soft);
    box-shadow: 0 0 0 1.5px var(--acu-primary-soft);
  }
}

.acu-model-item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.acu-model-item-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acu-text);
  font-size: var(--acu-font-size-xs);
  line-height: 1.35;
}

.acu-model-item-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-2xs);
  line-height: 1.3;
}

.acu-model-item-status {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--acu-text-muted);
  white-space: nowrap;
}

.acu-model-status-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--acu-text-muted);
  &.is-ok { background: var(--acu-success, #16a34a); }
  &.is-fail { background: #e5484d; }
  &.is-probing { background: var(--acu-warning, #d97706); }
  &.is-idle { background: var(--acu-text-muted); }
}

.acu-model-item-provider {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acu-text-muted);
  font-size: 11px;
}

.acu-model-item-check {
  flex-shrink: 0;
  color: var(--acu-primary);
}

.acu-model-empty {
  margin: 8px 6px;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-xs);
  text-align: center;
}

.acu-space-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  margin-bottom: 4px;
  border-radius: var(--acu-radius-sm);
  background: var(--acu-surface);
  color: var(--acu-text-muted);

  input {
    flex: 1;
    min-width: 0;
    padding: 3px 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--acu-text);
    font-family: inherit;
    font-size: var(--acu-font-size-xs);
    &::placeholder { color: var(--acu-text-muted); }
  }
}

.acu-space-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 260px;
  overflow-y: auto;
  @include acu-scrollbar(5px);
}

.acu-space-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 7px 8px;
  border: none;
  border-radius: var(--acu-radius-sm);
  background: transparent;
  color: var(--acu-text-secondary);
  font-family: inherit;
  font-size: var(--acu-font-size-xs);
  text-align: left;
  cursor: pointer;
  @include acu-focus-ring(1px);

  &:hover {
    background: var(--acu-surface-hover);
    color: var(--acu-text);
  }
  &.is-selected {
    background: var(--acu-primary-soft);
    color: var(--acu-text);
  }
}

.acu-space-item-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: var(--acu-radius-xs);
  overflow: hidden;
  color: var(--acu-text-muted);
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
}

.acu-space-item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.acu-space-item-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acu-text);
  font-size: var(--acu-font-size-xs);
  line-height: 1.35;
}

.acu-space-item-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-2xs);
  line-height: 1.3;
}

.acu-space-check {
  flex-shrink: 0;
  color: var(--acu-primary);
}

.acu-space-empty {
  margin: 8px 6px;
  color: var(--acu-text-muted);
  font-size: var(--acu-font-size-xs);
  text-align: center;
}

.acu-input-chip-icon {
  flex-shrink: 0;
  display: inline-flex;
  color: var(--acu-text-muted);
}

/* 服务商品牌标：比通用星标略大（16 vs 14）—— 品牌图自带留白，小尺寸下更显得缩
   （Kimi 这类圆角方块尤其明显）。object-fit: contain 保证不同比例的 PNG 不裁切。 */
.acu-input-chip-img {
  width: 16px;
  height: 16px;
  object-fit: contain;
  display: block;
  border-radius: 3px;
}

.acu-input-chip-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acu-input-textarea {
  flex: 1;
  min-width: 0;
  min-height: 34px;
  max-height: 200px;
  // 现代浏览器：高度随内容自增，无需 JS 量 scrollHeight（见 autoResize）。
  // 宽度仍由 .acu-input-row 的 flex:1 决定，field-sizing 只影响块向（高度）。
  // 老浏览器忽略这条未知属性，回落到 JS autoResize。
  field-sizing: content;
  overflow-y: auto;
  padding: 6px 8px;
  border: none;
  background: transparent;
  resize: none;
  font-family: inherit;
  font-size: var(--acu-font-size-md);
  line-height: var(--acu-line-height-tight);
  color: var(--acu-text);
  outline: none;
  @include acu-scrollbar(4px);

  &::placeholder {
    color: var(--acu-text-muted);
  }
  &:disabled {
    cursor: not-allowed;
  }
}

.acu-input-send {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: var(--acu-primary);
  color: var(--acu-primary-contrast);
  // 与左侧图标按钮同为全圆，输入框右下角因此只有一个「圆」的收尾
  border-radius: var(--acu-radius-full);
  cursor: pointer;
  transition: background-color var(--acu-duration-fast) var(--acu-easing),
    color var(--acu-duration-fast) var(--acu-easing),
    transform var(--acu-duration-fast) var(--acu-easing);
  @include acu-focus-ring;
  &:hover:not(:disabled) {
    background: var(--acu-primary-hover);
  }
  &:active:not(:disabled) {
    background: var(--acu-primary-active);
    transform: scale(0.94);
  }
  &:disabled {
    background: color-mix(in srgb, var(--acu-primary) 46%, var(--acu-surface-2));
    color: var(--acu-primary-contrast);
    cursor: not-allowed;
  }

  // 生成中：柔和的危险色，和实心主色的「发送」形成对比，
  // 又不至于像纯红实心那样抢眼（它只是个中止动作，不是提交）
  &.is-stop {
    background: var(--acu-error-soft);
    color: var(--acu-error);

    &:hover:not(:disabled) {
      background: var(--acu-error-soft-hover);
    }
    &:active:not(:disabled) {
      background: var(--acu-error-soft-hover);
    }
  }
}

@container (max-width: 420px) {
  .acu-input-toolbar { gap: 4px; margin-top: 6px; }
  .acu-input-chip { padding: 0 3px; gap: 4px; }
  .acu-input-chip.is-git { max-width: 30%; }
  .acu-input-chip.is-model { overflow: hidden; }
  .acu-input-chip.is-space { max-width: 128px; }
  .acu-input-model { max-width: 100%; }
  .acu-input-chip.is-model-select { max-width: min(220px, 100%); }
}
</style>
