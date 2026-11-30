# Python 后端 · AI Agent 面试八股库

面向 **Python 后端开发 + AI Agent 开发**求职者的知识速查与面试背诵库。排版与内容深度对标 [JavaGuide](https://javaguide.cn/)：一题一个知识单元，既能写代码时速查，也能面试前闭卷背。

## 有什么

- **49 道核心题**，五个板块：Python 核心与底层原理（9）、后端框架与工程化（10）、数据库与缓存（10）、AI Agent 与大模型应用（13）、场景设计与手撕模板（7）。高频必背 37 道。
- **每题结构化**：一句话结论 → 面试标准话术（5 个采分点）→ 底层原理与对比表格 → 可运行代码 → 3 个连环追问及破局思路。
- **双模式**：速查模式全展开；背诵模式隐藏答案，`Space` 展开后按「未掌握 / 模糊 / 已掌握」打卡。
- **学习状态**：左侧导航按分类显示题数与掌握进度，可过滤全部 / 待复习 / 已掌握；进度存 localStorage，刷新不丢。
- **其他**：`Ctrl+K` 全局搜索（标题、标签、正文）、深色主题、窄屏抽屉式导航、代码块行号与一键复制。

## 快速开始

```bash
npm install
npm run dev        # 开发服务器，默认 http://127.0.0.1:5273
npm run build      # 构建到 dist/
npm run preview    # 本地预览构建产物（wrangler dev）
npm run validate   # 题库结构与题量自检
```

Windows 下也可以双击根目录的 `启动学习.bat`：会自动装依赖、起服务并打开浏览器，同时在终端打印手机访问二维码（需与电脑同一 Wi-Fi）。

## 目录

```
src/
  App.vue               三栏骨架 + 搜索弹窗 + Toast
  router/index.js       / 首页、/q/:id 题目页
  views/                HomeView、QuestionView
  components/           TopBar、SideTree、SearchModal、TldrCard、AnswerBlock、DeepDive、FollowUpList、MarkButtons、CodeBlock、RichText…
  data/bank/            题库：core / backend / infra / agent / design + 聚合层 index.js
  stores/review.js      掌握状态、模式、主题、过滤（Pinia + localStorage）
  styles/app.css        全局样式与主题变量
docs/
  content-schema.md     题库字段规范与写作要求
scripts/
  validate-content.mjs  内容自检
```

## 加题

在对应板块文件里 `export default [...]` 追加一个对象，字段见 [`docs/content-schema.md`](docs/content-schema.md)，然后：

```bash
npm run validate
npm run build
```

`validate` 会拦住缺字段、重复 `id`、采分点不足 5 条、缺对比表格之外的常见问题。

## 部署

项目带 Cloudflare Workers 配置（`wrangler` + `@cloudflare/vite-plugin`）：

```bash
npm run deploy
```