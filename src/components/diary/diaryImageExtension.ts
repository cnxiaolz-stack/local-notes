// 日记编辑器的图片扩展：
// 1. 粘贴拦截：剪贴板含图片文件时，存库并在光标处插入 qingji-img:// 引用
// 2. 内联渲染：用 Decoration.replace 把正文中的图片引用替换为 <img> Widget
//    （图片数据经 loadImageUrl 异步加载，模块级缓存避免重复读库）
import { Decoration, WidgetType, type DecorationSet } from '@codemirror/view'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { RangeSetBuilder } from '@codemirror/state'
import {
  IMAGE_REF_REGEX_GLOBAL,
  insertImageFiles,
  loadImageUrl,
  pickImageFiles
} from '@/utils/diaryImages'

/** 图片 Widget：占位骨架 → 图片就绪；加载失败显示“图片丢失” */
class DiaryImageWidget extends WidgetType {
  constructor(readonly id: string) {
    super()
  }

  override eq(other: DiaryImageWidget): boolean {
    return other.id === this.id
  }

  override toDOM(): HTMLElement {
    const wrap = document.createElement('span')
    wrap.className = 'qingji-diary-image is-loading'

    const ph = document.createElement('span')
    ph.className = 'qingji-diary-image-ph'
    ph.textContent = '图片加载中…'

    const img = document.createElement('img')
    img.className = 'qingji-diary-img'
    img.alt = '日记图片'
    img.draggable = false

    wrap.append(ph, img)
    void loadImageUrl(this.id)
      .then((url) => {
        img.src = url
        const ready = (): void => {
          ph.remove()
          img.classList.add('is-ready')
          wrap.classList.remove('is-loading')
        }
        if (img.complete && img.naturalWidth > 0) {
          ready()
        } else {
          img.addEventListener('load', ready, { once: true })
        }
      })
      .catch(() => {
        ph.textContent = '[图片丢失]'
        img.remove()
        wrap.classList.remove('is-loading')
        wrap.classList.add('is-broken')
      })
    return wrap
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** 扫描可视范围内的图片引用，生成替换装饰 */
function buildImageDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const re = new RegExp(IMAGE_REF_REGEX_GLOBAL.source, 'g')
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to)
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const start = from + m.index
      builder.add(
        start,
        start + m[0].length,
        Decoration.replace({
          widget: new DiaryImageWidget(m[1]),
          // 引用文本仍可被选中/删除（光标能进入替换区两侧）
          atomic: false
        })
      )
    }
  }
  return builder.finish()
}

/** 图片引用内联渲染插件 */
export const diaryImageRender = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildImageDecorations(view)
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildImageDecorations(update.view)
      }
    }
  },
  { decorations: (v) => v.decorations }
)

/** 粘贴拦截：剪贴板里有图片文件时接管，异步存库插入引用 */
export const diaryImagePaste = EditorView.domEventHandlers({
  paste(event: ClipboardEvent, view: EditorView): boolean {
    const files = pickImageFiles(event.clipboardData?.files)
    if (files.length === 0) return false
    event.preventDefault()
    void insertImageFiles(view, files)
    return true
  }
})
