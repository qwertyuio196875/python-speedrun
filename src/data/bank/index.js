/**
 * 题库聚合层：分类元信息 + 全部题目。
 * 内容文件按板块拆分（core/backend/infra/agent/design.js），每个文件默认导出题目数组。
 */
import core from './core.js'
import backend from './backend.js'
import infra from './infra.js'
import agent from './agent.js'
import design from './design.js'

/** 考察频率的展示文案 */
export const FREQUENCY = {
  high: { label: '高频必背', short: '高频' },
  medium: { label: '常见', short: '常见' },
  low: { label: '进阶加分', short: '进阶' },
}

/** 掌握状态 */
export const STATUS = {
  new: { label: '待复习', tone: 'muted' },
  fuzzy: { label: '模糊', tone: 'warning' },
  known: { label: '已掌握', tone: 'success' },
}

export const CATEGORIES = [
  { id: 'core', no: '01', title: 'Python 核心与底层原理', icon: 'type', blurb: 'GIL、协程、GC、对象模型' },
  { id: 'backend', no: '02', title: '后端框架与工程化', icon: 'package', blurb: 'FastAPI、部署、包管理' },
  { id: 'infra', no: '03', title: '数据库与缓存', icon: 'layers', blurb: 'MySQL、Redis、ORM' },
  { id: 'agent', no: '04', title: 'AI Agent 与大模型应用', icon: 'puzzle', blurb: 'ReAct、MCP、LangGraph、RAG' },
  { id: 'design', no: '05', title: '场景设计与手撕模板', icon: 'terminal', blurb: '系统设计、算法模板' },
]

export const QUESTIONS = [...core, ...backend, ...infra, ...agent, ...design]

export const questionById = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]))

/** 每个分类下按子类聚合，供左侧导航树渲染 */
export const NAV_TREE = CATEGORIES.map((cat) => {
  const items = QUESTIONS.filter((q) => q.category === cat.id)
  const subs = []
  for (const q of items) {
    let sub = subs.find((s) => s.title === q.subCategory)
    if (!sub) {
      sub = { title: q.subCategory, items: [] }
      subs.push(sub)
    }
    sub.items.push(q)
  }
  return { ...cat, total: items.length, subCategories: subs }
})

/** 上一题 / 下一题：跨分类连续浏览 */
export function neighbors(id) {
  const i = QUESTIONS.findIndex((q) => q.id === id)
  if (i < 0) return { prev: null, next: null, index: -1, total: QUESTIONS.length }
  return { prev: QUESTIONS[i - 1] || null, next: QUESTIONS[i + 1] || null, index: i, total: QUESTIONS.length }
}

/** 题库全局编号：Q01、Q02…跨分类连续 */
export const QUESTION_NO = Object.fromEntries(QUESTIONS.map((q, i) => [q.id, `Q${String(i + 1).padStart(2, '0')}`]))

if (import.meta.env?.DEV) {
  const dup = QUESTIONS.length - new Set(QUESTIONS.map((q) => q.id)).size
  if (dup) console.warn(`[bank] 存在 ${dup} 个重复的题目 id`)
}