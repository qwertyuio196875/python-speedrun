/**
 * 题库自检：字段完整性、结构约束、分类题量底线。
 * 运行：npm run validate（npm run check 会先跑它再 vite build）
 */
import { QUESTIONS, CATEGORIES } from '../src/data/bank/index.js'

const errors = []
const warnings = []

const REQUIRED = [
  'id', 'category', 'subCategory', 'title', 'frequency', 'tags',
  'tldr', 'standardAnswer', 'deepDive', 'codeExample', 'followUps',
]
const FREQ = ['high', 'medium', 'low']
const CAT_IDS = CATEGORIES.map((c) => c.id)

const seen = new Set()
const perCategory = {}
const perSub = {}

for (const q of QUESTIONS) {
  const where = `${q.id || '(缺 id)'} ${q.title || ''}`

  for (const field of REQUIRED) {
    if (q[field] === undefined || q[field] === null) errors.push(`${where}: 缺少字段 ${field}`)
  }
  if (!/^[a-z0-9-]+$/.test(q.id || '')) errors.push(`${where}: id 只能用小写字母/数字/连字符`)
  if (seen.has(q.id)) errors.push(`${where}: id 重复`)
  seen.add(q.id)

  if (!CAT_IDS.includes(q.category)) errors.push(`${where}: category 不在 CATEGORIES 里`)
  if (!FREQ.includes(q.frequency)) errors.push(`${where}: frequency 只能是 high/medium/low`)

  if (!Array.isArray(q.tags) || q.tags.length === 0) errors.push(`${where}: tags 至少一个`)
  if (typeof q.tldr !== 'string' || q.tldr.length < 20) errors.push(`${where}: tldr 太短，写不出结论`)

  if (!Array.isArray(q.standardAnswer) || q.standardAnswer.length < 5) {
    errors.push(`${where}: standardAnswer 至少 5 个采分点`)
  } else {
    q.standardAnswer.forEach((p, i) => {
      if (!p.point || !p.detail) errors.push(`${where}: standardAnswer[${i}] 缺 point/detail`)
    })
  }

  if (!Array.isArray(q.deepDive) || q.deepDive.length < 3) {
    errors.push(`${where}: deepDive 至少 3 块`)
  } else {
    q.deepDive.forEach((d, i) => {
      if (!d.heading || !Array.isArray(d.paragraphs)) errors.push(`${where}: deepDive[${i}] 缺 heading/paragraphs`)
      if (d.table && (!Array.isArray(d.table.columns) || !Array.isArray(d.table.rows))) {
        errors.push(`${where}: deepDive[${i}].table 需要 columns/rows`)
      }
    })
  }

  if (!q.codeExample?.lang || !q.codeExample?.code) errors.push(`${where}: codeExample 需要 lang/code`)

  if (!Array.isArray(q.followUps) || q.followUps.length < 3) {
    errors.push(`${where}: followUps 至少 3 条`)
  } else {
    q.followUps.forEach((f, i) => {
      if (!f.question || !f.answer) errors.push(`${where}: followUps[${i}] 缺 question/answer`)
    })
  }

  perCategory[q.category] = (perCategory[q.category] || 0) + 1
  const subKey = `${q.category}/${q.subCategory}`
  perSub[subKey] = (perSub[subKey] || 0) + 1
  if (!q.deepDive?.some((d) => d.table)) warnings.push(`${where}: 没有对比表格`)
}

for (const cat of CATEGORIES) {
  if ((perCategory[cat.id] || 0) < 3) errors.push(`分类 ${cat.id} 题量不足 3`)
}
for (const [key, n] of Object.entries(perSub)) {
  if (n < 3) warnings.push(`子类 ${key} 只有 ${n} 题`)
}

console.log(`题目 ${QUESTIONS.length} 道：` + CATEGORIES.map((c) => `${c.id} ${perCategory[c.id] || 0}`).join(' / '))
if (warnings.length) console.log('提示：\n- ' + warnings.join('\n- '))
if (errors.length) {
  console.error(`错误 ${errors.length} 条：\n- ` + errors.join('\n- '))
  process.exit(1)
}
console.log('校验通过')