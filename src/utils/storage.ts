// 统一存储抽象接口 + 环境检测 + 适配器单例选择
import type { BackupData, Diary, DiaryImage, Note, Task } from '@/types'
import { SQLiteStorage } from '@/utils/sqliteStorage'
import { IndexedDbStorage } from '@/utils/indexedDbStorage'
import { isTauriEnv } from '@/utils/env'

/**
 * 统一存储适配器接口：每个实体提供 CRUD，外加备份/恢复与初始化。
 * 桌面端（Tauri）使用 SQLite 实现，PWA 端使用 IndexedDB 实现。
 */
export interface StorageAdapter {
  // ---- Tasks ----
  getTasksByDate(date: string): Promise<Task[]>
  getAllTasks(): Promise<Task[]>
  /** 分页查询任务（按 created_at DESC），用于全部任务列表滚动加载 */
  getTasksPage(limit: number, offset: number): Promise<Task[]>
  createTask(task: Omit<Task, 'id' | 'created_at' | 'updated_at'>): Promise<Task>
  updateTask(id: string, patch: Partial<Task>): Promise<Task>
  deleteTask(id: string): Promise<void>
  /** 查询有任务的日期集合（YYYY-MM-DD） */
  getTaskDates(): Promise<string[]>

  // ---- Notes ----
  getAllNotes(): Promise<Note[]>
  createNote(note: Omit<Note, 'id' | 'created_at' | 'updated_at'>): Promise<Note>
  updateNote(id: string, patch: Partial<Note>): Promise<Note>
  deleteNote(id: string): Promise<void>

  // ---- Diaries ----
  getDiary(date: string): Promise<Diary | null>
  getAllDiaries(): Promise<Diary[]>
  /** 分页查询日记（按 date DESC），用于列表滚动加载 */
  getDiariesPage(limit: number, offset: number): Promise<Diary[]>
  upsertDiary(diary: Omit<Diary, 'created_at' | 'updated_at'> & { date: string }): Promise<Diary>
  deleteDiary(date: string): Promise<void>

  // ---- 日记图片（正文存 qingji-img:// 引用，二进制以 data URL 存本表） ----
  /** 保存图片，返回生成的 id */
  saveDiaryImage(dataUrl: string): Promise<string>
  getDiaryImage(id: string): Promise<DiaryImage | null>
  /** 全部图片 id（孤儿清理用，轻量查询） */
  getAllDiaryImageIds(): Promise<string[]>
  /** 全部图片（备份导出用） */
  getAllDiaryImages(): Promise<DiaryImage[]>
  deleteDiaryImage(id: string): Promise<void>

  // ---- 备份/恢复 ----
  getAllData(): Promise<BackupData>
  replaceAllData(data: BackupData): Promise<void>

  // ---- 初始化 ----
  init(): Promise<void>
}

let storageInstance: StorageAdapter | null = null

/**
 * 获取存储适配器单例。
 * - Tauri 环境 -> SQLiteStorage
 * - 其它（浏览器/PWA）-> IndexedDbStorage
 */
export function getStorage(): StorageAdapter {
  if (storageInstance) return storageInstance
  storageInstance = isTauriEnv()
    ? new SQLiteStorage()
    : new IndexedDbStorage()
  return storageInstance
}
