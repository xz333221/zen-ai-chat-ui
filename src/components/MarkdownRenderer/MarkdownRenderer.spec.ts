import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MarkdownRenderer from './MarkdownRenderer.vue'

// MarkdownRenderer 的渲染走 requestAnimationFrame（flushRender），
// 测试里轮询等 DOM 落地，避免依赖固定 sleep。
async function waitFor(check: () => boolean, timeout = 2000): Promise<void> {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error('waitFor timeout')
    await new Promise((r) => setTimeout(r, 10))
    await nextTick()
  }
}

const wrappers: VueWrapper[] = []
function mountMd(source: string): VueWrapper {
  const wrapper = mount(MarkdownRenderer, {
    props: { source },
    attachTo: document.body
  })
  wrappers.push(wrapper)
  return wrapper
}

afterEach(() => {
  while (wrappers.length) {
    const w = wrappers.pop()!
    w.unmount()
  }
  document.body.innerHTML = ''
})

const previewEl = () => document.body.querySelector<HTMLElement>('.acu-image-preview')
const previewImg = () => document.body.querySelector<HTMLImageElement>('.acu-image-preview-img')

describe('MarkdownRenderer · 正文图片点击预览', () => {
  it('点图片打开 ImagePreview，images/index 正确', async () => {
    const wrapper = mountMd(
      '![第一张](https://example.com/a.png)\n\n正文\n\n![第二张](https://example.com/b.png)\n\n![第三张](https://example.com/c.png)'
    )
    await waitFor(() => wrapper.findAll('img.acu-md-img').length === 3)

    const imgs = wrapper.findAll('img.acu-md-img')
    await imgs[1].trigger('click')
    await nextTick()

    expect(previewEl()).toBeTruthy()
    expect(previewImg()?.getAttribute('src')).toBe('https://example.com/b.png')
    expect(previewImg()?.getAttribute('alt')).toBe('第二张')
    expect(document.body.querySelector('.acu-ip-counter')?.textContent).toContain('2 / 3')
  })

  it('多图时点下一张/上一张切换', async () => {
    const wrapper = mountMd(
      '![A](https://example.com/a.png)\n\n![B](https://example.com/b.png)'
    )
    await waitFor(() => wrapper.findAll('img.acu-md-img').length === 2)

    await wrapper.findAll('img.acu-md-img')[0].trigger('click')
    await nextTick()
    expect(previewImg()?.getAttribute('src')).toBe('https://example.com/a.png')

    document.body.querySelector<HTMLElement>('.acu-ip-btn.is-next')!.click()
    await nextTick()
    expect(previewImg()?.getAttribute('src')).toBe('https://example.com/b.png')
    expect(document.body.querySelector('.acu-ip-counter')?.textContent).toContain('2 / 2')

    document.body.querySelector<HTMLElement>('.acu-ip-btn.is-prev')!.click()
    await nextTick()
    expect(previewImg()?.getAttribute('src')).toBe('https://example.com/a.png')
  })

  it('Esc 关闭预览', async () => {
    const wrapper = mountMd('![A](https://example.com/a.png)')
    await waitFor(() => wrapper.findAll('img.acu-md-img').length === 1)

    await wrapper.find('img.acu-md-img').trigger('click')
    await nextTick()
    expect(previewEl()).toBeTruthy()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(previewEl()).toBeNull()
  })

  it('点遮罩关闭预览', async () => {
    const wrapper = mountMd('![A](https://example.com/a.png)')
    await waitFor(() => wrapper.findAll('img.acu-md-img').length === 1)

    await wrapper.find('img.acu-md-img').trigger('click')
    await nextTick()
    expect(previewEl()).toBeTruthy()

    previewEl()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(previewEl()).toBeNull()
  })

  it('图片包在链接里时先预览并阻止跳转', async () => {
    const wrapper = mountMd('[![图](https://example.com/a.png)](https://example.com/page)')
    await waitFor(() => wrapper.findAll('img.acu-md-img').length === 1)

    const img = wrapper.find('img.acu-md-img').element
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
    img.dispatchEvent(ev)
    await nextTick()

    expect(ev.defaultPrevented).toBe(true)
    expect(previewEl()).toBeTruthy()
    expect(previewImg()?.getAttribute('src')).toBe('https://example.com/a.png')
  })

  it('同一个 markdown 容器内多图：切换内容互不串', async () => {
    const wrapper = mountMd('![A](https://example.com/a.png)\n\n![B](https://example.com/b.png)')
    await waitFor(() => wrapper.findAll('img.acu-md-img').length === 2)

    await wrapper.findAll('img.acu-md-img')[1].trigger('click')
    await nextTick()
    expect(previewImg()?.getAttribute('src')).toBe('https://example.com/b.png')
    expect(document.body.querySelector('.acu-ip-counter')?.textContent).toContain('2 / 2')
  })
})

describe('MarkdownRenderer · 既有分支回归', () => {
  it('代码复制按钮仍可点击并复制', async () => {
    let copied = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (t: string) => Promise.resolve((copied = t)) },
      configurable: true
    })
    const wrapper = mountMd('```ts\nconst a = 1\n```')
    await waitFor(() => wrapper.find('.acu-code-copy').exists())

    await wrapper.find('.acu-code-copy').trigger('click')
    await new Promise((r) => setTimeout(r, 10))
    expect(copied).toBe('const a = 1\n')
  })

  it('mermaid 源码切换按钮仍可点击', async () => {
    const wrapper = mountMd('```mermaid\ngraph TD\nA-->B\n```')
    await waitFor(() => wrapper.find('.acu-mermaid-toggle').exists())

    const block = wrapper.find('.acu-mermaid')
    expect(block.attributes('data-view')).toBe('chart')
    await wrapper.find('.acu-mermaid-toggle').trigger('click')
    await nextTick()
    expect(block.attributes('data-view')).toBe('source')
  })

  it('mermaid 画布点开查看器仍可用', async () => {
    const wrapper = mountMd('```mermaid\ngraph TD\nA-->B\n```')
    await waitFor(() => wrapper.find('.acu-mermaid-canvas').exists())

    const block = wrapper.find('.acu-mermaid')
    ;(block.element as HTMLElement).dataset.state = 'done'
    const canvas = wrapper.find('.acu-mermaid-canvas').element
    canvas.innerHTML = '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
    await wrapper.find('.acu-mermaid-canvas').trigger('click')
    await nextTick()
    expect(document.body.querySelector('.acu-mz')).toBeTruthy()
    expect(previewEl()).toBeNull()
  })
})
