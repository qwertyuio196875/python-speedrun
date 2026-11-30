/**
 * 复习状态：掌握情况、双模式、主题、导航折叠，全部落 localStorage。
 * 数据结构变了就升版本号，旧数据自动丢弃。
 */
import { defineStore } from 'pinia'
import { QUESTIONS, CATEGORIES, NAV_TREE } from '../data/bank/index.js'

const STORAGE_KEY = 'py-bank-v1'

function emptyState() {
  return {
    status: {}, // { [questionId]: 'fuzzy' | 'known' }，缺省即「待复习」
    seen: {}, // { [questionId]: 最后一次打卡时间戳 }
    mode: 'read', // read = 速查模式，recite = 背诵模式
    filter: 'all', // all | todo | known
    theme: 'light',
    navCollapsed: false,
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyState()
    return { ...emptyState(), ...JSON.parse(raw) }
  } catch {
    return emptyState()
  }
}

export const useReviewStore = defineStore('review', {
  state: () => load(),

  getters: {
    totalCount: () => QUESTIONS.length,
    knownCount: (state) => Object.values(state.status).filter((s) => s === 'known').length,
    fuzzyCount: (state) => Object.values(state.status).filter((s) => s === 'fuzzy').length,
    todoCount() {
      return this.totalCount - this.knownCount
    },
    percent() {
      return this.totalCount ? Math.round((this.knownCount / this.totalCount) * 100) : 0
    },
    statusOf: (state) => (id) => state.status[id] || 'new',
    /** 每个分类的掌握进度，供左侧导航渲染 */
    categoryStats: (state) =>
      Object.fromEntries(
        NAV_TREE.map((cat) => {
          const known = cat.subCategories
            .flatMap((s) => s.items)
            .filter((q) => state.status[q.id] === 'known').length
          return [cat.id, { total: cat.total, known, percent: cat.total ? Math.round((known / cat.total) * 100) : 0 }]
        }),
      ),
    /** 当前过滤条件下，某分类是否仍然可见 */
    visibleCategories: (state) => {
      const hit = (q) => {
        if (state.filter === 'known') return state.status[q.id] === 'known'
        if (state.filter === 'todo') return state.status[q.id] !== 'known'
        return true
      }
      return NAV_TREE.map((cat) => ({
        ...cat,
        subCategories: cat.subCategories
          .map((sub) => ({ ...sub, items: sub.items.filter(hit) }))
          .filter((sub) => sub.items.length > 0),
      })).filter((cat) => cat.subCategories.length > 0)
    },
    /** 背诵模式下的下一题：优先没掌握、且没被答对的 */
    nextTodo: (state) => (id) => {
      const i = QUESTIONS.findIndex((q) => q.id === id)
      const rest = [...QUESTIONS.slice(i + 1), ...QUESTIONS.slice(0, Math.max(i, 0))]
      return rest.find((q) => state.status[q.id] !== 'known') || null
    },
    /** 按标签/标题/正文全文检索，返回带命中片段的题目 */
    search: (state) => (keyword) => {
      const kw = keyword.trim().toLowerCase()
      if (!kw) return []
      return QUESTIONS.filter((q) => {
        const hay = [
          q.title,
          q.tldr,
          q.subCategory,
          ...q.tags,
          ...q.standardAnswer.map((p) => p.point + p.detail),
          ...q.followUps.map((f) => f.question),
        ]
          .join(' ')
          .toLowerCase()
        return hay.includes(kw)
      }).slice(0, 12)
    },
    categoryTitle: () => (id) => CATEGORIES.find((c) => c.id === id)?.title || id,
  },

  actions: {
    mark(id, status) {
      this.status[id] = status
      this.seen[id] = Date.now()
    },
    unmark(id) {
      delete this.status[id]
      delete this.seen[id]
    },
    resetAll() {
      this.status = {}
      this.seen = {}
    },
    setMode(mode) {
      this.mode = mode
    },
    toggleMode() {
      this.mode = this.mode === 'read' ? 'recite' : 'read'
    },
    setFilter(filter) {
      this.filter = filter
    },
    setTheme(theme) {
      this.theme = theme
    },
    setNavCollapsed(v) {
      this.navCollapsed = v
    },
  },

  persist: false,
})

/** 状态变化后写盘：放在 main.js 里订阅一次，避免每个 action 手动调 */
export function persistReview(store) {
  store.$subscribe(
    (_mutation, state) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      } catch {
        /* 隐私模式下写不进去，忽略 */
      }
    },
    { detached: true },
  )
}