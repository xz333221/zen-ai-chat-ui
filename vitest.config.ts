import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

// 单元测试配置：与 vite.config.ts 保持同一套 @ 别名与 SCSS 全局 mixin 注入
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: (source: string, fp: string) => {
          const normalized = fp.replace(/\\/g, '/')
          if (normalized.endsWith('styles/tokens.scss')) return source
          const tokensPath = resolve(__dirname, 'src/styles/tokens.scss').replace(/\\/g, '/')
          return `@use "${tokensPath}" as *;\n${source}`
        }
      }
    }
  },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.spec.ts']
  }
})
