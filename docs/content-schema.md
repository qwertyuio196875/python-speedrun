# 题库内容规范（src/data/bank/）

本项目的定位是 **Python 后端开发 + AI Agent 开发求职者的面试八股库**：一道题就是一个可背诵、可速查、可打卡的知识单元。深度对标 JavaGuide——每个字段都要有实际信息量，不写空话。

## 文件与分类

| 文件 | 分类 id | 覆盖内容 |
| --- | --- | --- |
| `core.js` | `core` | Python 核心与底层原理：GIL、asyncio、GC、对象模型、装饰器 |
| `backend.js` | `backend` | FastAPI / Django、部署、包管理、工程化 |
| `infra.js` | `infra` | MySQL 索引与事务、Redis、SQLAlchemy |
| `agent.js` | `agent` | Agent 范式、Function Calling、MCP、LangGraph、RAG、流式与记忆 |
| `design.js` | `design` | 场景设计题 + 手撕模板 |

每个文件 `export default [ ... ]`，`index.js` 负责聚合，并给每道题分配全局编号（Q01、Q02…）。

当前题量：`core 9 / backend 10 / infra 10 / agent 13 / design 7`，共 49 道；每个子类 3~4 道。<br>
实际子类名：core「并发与异步 / 内存与对象模型 / 函数与迭代器」、backend「FastAPI 核心机制 / 框架选型 / 部署与工程化」、infra「MySQL / ORM 与查询优化 / Redis」、agent「Agent 架构范式 / 工具调用与编排 / RAG 检索增强 / 工程化与性能」、design「系统设计 / 手撕模板」。

## 字段定义

```js
{
  id: 'gil-and-concurrency',        // 全局唯一，kebab-case，按「主题」命名，不要带序号
  category: 'core',                 // 必须是上表的分类 id
  subCategory: '并发与异步',          // 左侧导航的第二级，同分类内复用固定写法，不要一人一个名字
  title: 'Python 有 GIL，多线程还有意义吗？',  // 面试官会怎么问，就怎么写，一句话
  frequency: 'high',                // high 高频必背 | medium 常见 | low 进阶加分
  tags: ['GIL', '多线程', '并发模型'], // 3~5 个技术标签，用于搜索
  tldr: '一句话核心结论…',            // 30 秒电梯演讲版，40~80 字，说完就能下场
  standardAnswer: [                 // 面试标准话术：5 个采分点（校验要求 ≥5）
    { point: '小标题（4~8 字）', detail: '完整的一段话，可以直接背出来。' },
  ],
  deepDive: [                       // 底层原理 / 源码级剖析：3~4 块，至少一块带 table
    {
      heading: '小节标题',
      paragraphs: ['段落，可以放 `行内代码` 和 **加粗**。'],
      table: {                      // 可选：对比类知识必须用表格
        columns: ['维度', '方案 A', '方案 B'],
        rows: [['切换成本', '微秒级', '纳秒级']],
      },
    },
  ],
  codeExample: {                    // 可选但强烈建议：能跑或能直接抄进项目的代码
    lang: 'python',
    title: '代码块标题',
    code: `...`,
  },
  followUps: [                      // 3 个连环追问 + 破局思路
    { question: '面试官会追问什么？', answer: '怎么答才能翻盘。' },
  ],
}
```

### 硬性要求

1. **`tldr` 必须是结论**，不能是「本文介绍了…」。一句话答完题，后面才展开。
2. **`standardAnswer` 的 `point` 是采分点**，面试官按点给分：定义、机制、影响、选型、坑。`detail` 写成一整段可背诵的话，不写词组。
3. **`deepDive` 承担「防止被追问卡住」**：要有机制、数字（阈值、默认值、版本）、取舍。凡是「A vs B」必须落成 `table`。
4. **`codeExample` 用 Python 3.11+ 真实语法**，不编造 API；示例要能独立看懂，注释只写「为什么」。
5. **`followUps` 每题的答案必须给判断标准或结论**，不能是「视情况而定」。
6. 中文标点用全角，行内代码用 `` ` ``，加粗用 `**`（渲染层只支持这两种行内语法，不要写 Markdown 标题或列表）。
7. 不写「本章」「接下来我们」，不写推销式语气；像一个懂行的同事在给你讲。
8. `id`、`title` 不重复；同一 `subCategory` 下 3~5 题。

## 前端消费方式

- `QUESTIONS`：全部题目，顺序即编号顺序；左侧导航与搜索都基于它。
- `NAV_TREE`：分类 → 子类 → 题目的树，`total` 为该分类题数。
- `questionById` / `QUESTION_NO`：按 id 取题、取全局编号。
- `neighbors(id)`：上一题 / 下一题（跨分类连续）。
- 掌握状态由 `src/stores/review.js` 维护：`new` / `fuzzy` / `known`，写 localStorage。

## 校验

```bash
npm run validate   # 跑 scripts/validate-content.mjs：字段、结构、题量底线
npm run check      # validate + vite build
```

`scripts/validate-content.mjs` 会检查：必填字段、`id` 命名与重复、`category`/`frequency` 取值、`standardAnswer ≥ 5`、`deepDive ≥ 3`、`followUps ≥ 3`、`codeExample` 完整、每个分类 ≥ 3 题；子类不足 3 题或某题没有对比表格只提示不报错。