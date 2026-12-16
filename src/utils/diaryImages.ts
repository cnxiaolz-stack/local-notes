// 日记图片引用工具：
// 正文以短引用 `![图片](qingji-img://<id>)` 表示一张粘贴的图片，
// 图片数据（data URL）独立存 storage 的 diary_images 表。
// 这里集中放：引用正则 / 正文分段 / 带缓存的图片加载 / 粘贴插入 / 孤儿清理。
import type { EditorView } from '@codemirror/view'
import { getStorage } from '@/utils/storage'

/** 图片引用语法（匹配单处，捕获组 1 为图片 id） */
export const IMAGE_REF_REGEX = /!\[[^\]]*\]\(qingji-img:\/\/([^)\s]+)\)/

/** 图片引用语法（全局匹配版；matchAll/replace 用） */
export const IMAGE_REF_REGEX_GLOBAL = new RegExp(IMAGE_REF_REGEX.source, 'g')

/** 粘贴插入时使用的 alt 文本 */
const IMAGE_ALT = '图片'

/** 可安全在 <img> 中渲染的 MIME 类型（拒绝未知/超大等异常粘贴内容） */
const ACCEPTED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp'
])

/** 单张图片大小上限（data URL 化之前的原始 File 体积） */
const MAX_IMAGE_BYTES = 15 * 1024 * 1024

/** 去掉正文中的图片引用（字数统计、列表预览用） */
export function stripImageRefs(text: string): string {
  return text.replace(IMAGE_REF_REGEX_GLOBAL, '')
}

/** 正文分段：文本片段与图片引用交替 */
export type DiaryContentSegment =
  | { type: 'text'; text: string }
  | { type: 'image'; id: string }

/** 把正文切成 文本 / 图片 交替的分段（浏览视图图文混排渲染用） */
export function parseImageSegments(text: string): DiaryContentSegment[] {
  const segments: DiaryContentSegment[] = []
  let last = 0
  for (const m of text.matchAll(IMAGE_REF_REGEX_GLOBAL)) {
    const start = m.index
    if (start > last) {
      segments.push({ type: 'text', text: text.slice(last, start) })
    }
    segments.push({ type: 'image', id: m[1] })
    last = start + m[0].length
  }
  if (last < text.length) {
    segments.push({ type: 'text', text: text.slice(last) })
  }
  return segments
}

// ---------- 带缓存的图片加载（编辑器 Widget / 浏览视图共用） ----------

const imageUrlCache = new Map<string, Promise<string>>()

/** 加载图片 data URL（模块级缓存；读取失败会把失败结果从缓存移除以便重试） */
export function loadImageUrl(id: string): Promise<string> {
  let p = imageUrlCache.get(id)
  if (!p) {
    p = getStorage()
      .getDiaryImage(id)
      .then((rec) => {
        if (!rec) throw new Error(`图片不存在：${id}`)
        return rec.data
      })
    imageUrlCache.set(id, p)
    p.catch(() => imageUrlCache.delete(id))
  }
  return p
}

// ---------- 粘贴插入 ----------

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

/** 从剪贴板 File 列表里筛出可粘贴的图片 */
export function pickImageFiles(files: FileList | null | undefined): File[] {
  return Array.from(files ?? []).filter(
    (f) => ACCEPTED_IMAGE_TYPES.has(f.type) && f.size <= MAX_IMAGE_BYTES
  )
}

/**
 * 依次把图片存库并在光标处插入引用。
 * 逐张处理：多图粘贴时按顺序追加在光标处。
 */
export async function insertImageFiles(
  view: EditorView,
  files: File[]
): Promise<void> {
  for (const file of files) {
    try {
      const dataUrl = await readFileAsDataUrl(file)
      const id = await getStorage().saveDiaryImage(dataUrl)
      view.dispatch(
        view.state.replaceSelection(`![${IMAGE_ALT}](qingji-img://${id})`)
      )
    } catch (err) {
      console.error('[qingji] 图片插入失败：', err)
    }
  }
}

// ---------- 孤儿清理 ----------

/**
 * 清理未被任何日记正文引用的图片（删除日记/删掉引用后遗留）。
 * 应用启动时调用一次，返回清理数量。
 */
export async function cleanupOrphanImages(): Promise<number> {
  const storage = getStorage()
  const [ids, diaries] = await Promise.all([
    storage.getAllDiaryImageIds(),
    storage.getAllDiaries()
  ])
  const referenced = new Set<string>()
  for (const d of diaries) {
    for (const m of d.content.matchAll(IMAGE_REF_REGEX_GLOBAL)) {
      referenced.add(m[1])
    }
  }
  const orphans = ids.filter((id) => !referenced.has(id))
  for (const id of orphans) {
    await storage.deleteDiaryImage(id)
  }
  if (orphans.length > 0) {
    console.log(`[qingji] 已清理 ${orphans.length} 张未引用的日记图片`)
  }
  return orphans.length
}
