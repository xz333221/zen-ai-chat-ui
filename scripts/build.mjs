// 组件库构建入口：**先锁死 NODE_ENV=production，再加载 vite**。
//
// 为什么不能直接 `vite build`（2026-09-29 踩的坑）：
//   @vue/compiler-sfc 的 dev / prod 入口是在 require 那一刻按 NODE_ENV 选的
//   （node_modules/@vue/compiler-core/index.js 里那个 if）。而 @vitejs/plugin-vue
//   是在 vite.config.ts 被求值时 import 的 —— 只要当时 NODE_ENV 不是 production，
//   整个库的模板就用 **dev 模式**编译：
//     - 模板注释被保留 → 根节点变成 Fragment（patchFlag DEV_ROOT_FRAGMENT）
//     - 消费方用生产版 Vue 打包时，Vue 不会像 dev 版那样把 DEV_ROOT_FRAGMENT 展开成真实元素，
//       于是打在组件上的 v-show / class / 属性透传全部失效（ToolCallGroup 折叠失效就是这个）
//   npm run build 不会自带 NODE_ENV=production，本机 shell 里 NODE_ENV=development 时必中招。
//
// 所以这里用 node 脚本：先设环境变量，再 dynamic import vite —— import 是执行到才求值，
// 环境变量一定在插件（进而编译器）加载之前就位。
//
// 构建后处理：把 CSS 里内联的 WebP 插画抽成独立文件。
//   Vite 库模式会忽略 assetsInlineLimit，把所有资源都转成 base64 塞进产物
//   （vite:asset 插件里 `if (config.build.lib) return true`）。欢迎页的默认风景 +
//   六套配色 × 日/夜共 13 张插画全内联会让 ai-chat-ui.css 多出约 1.6MB，且一次全量
//   下载。这里把 base64 换回 `./assets/welcome/<name>.webp` 并把原文件拷进 dist：
//   - 消费方（Vite / webpack 等）解析 CSS 相对 url 时自行处理，只按需加载当前主题那一张
//   - 普通 <link> 直接引 CDN 产物也能按相对路径取到
//   产物清单会校验：每张源图都在 CSS 里命中，且 CSS 里不再残留 data:image/webp。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

process.env.NODE_ENV = 'production'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const cssFile = path.join(distDir, 'ai-chat-ui.css')
const outAssetDir = path.join(distDir, 'assets', 'welcome')

/** 会被 Vite 内联进 CSS 的全部插画：默认风景 + 六套配色 × 日/夜 */
const ART_SOURCES = {
  landscape: path.join(rootDir, 'src/components/WelcomeScreen/landscape.webp')
}
for (const id of ['sky', 'jade', 'lavender', 'amber', 'rose', 'mono']) {
  for (const part of ['day', 'night']) {
    ART_SOURCES[`${id}-${part}`] = path.join(rootDir, `src/assets/welcome/${id}-${part}.webp`)
  }
}

const { build } = await import('vite')
await build()

let css = fs.readFileSync(cssFile, 'utf8')
fs.rmSync(outAssetDir, { recursive: true, force: true })
fs.mkdirSync(outAssetDir, { recursive: true })

const missing = []
let extracted = 0
for (const [name, src] of Object.entries(ART_SOURCES)) {
  if (!fs.existsSync(src)) throw new Error(`[build] 缺少插画源文件: ${src}`)
  const needle = `data:image/webp;base64,${fs.readFileSync(src).toString('base64')}`
  if (!css.includes(needle)) {
    missing.push(name)
    continue
  }
  css = css.replaceAll(needle, `./assets/welcome/${name}.webp`)
  fs.copyFileSync(src, path.join(outAssetDir, `${name}.webp`))
  extracted += 1
}

if (missing.length) {
  throw new Error(
    `[build] 以下插画没有在 CSS 里找到内联副本（源文件路径或引用变了？）: ${missing.join(', ')}`
  )
}
if (css.includes('data:image/webp')) {
  throw new Error('[build] CSS 里仍残留内联 WebP（有未登记的插画被引用进了样式）')
}
fs.writeFileSync(cssFile, css, 'utf8')
console.log(`[build] 已将 ${extracted} 张主题插画抽出到 dist/assets/welcome/，CSS 改走相对路径`)
