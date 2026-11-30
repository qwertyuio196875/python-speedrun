/**
 * 04 AI Agent 与大模型应用（全站重点板块）
 * 字段规范见 docs/content-schema.md：每个字段都要写满，不写占位文案。
 */
export default [
  {
    id: 'react-paradigm-loop',
    category: 'agent',
    subCategory: 'Agent 架构范式',
    title: 'ReAct 的 Thought/Action/Observation 循环怎么跑？为什么比纯 CoT 强，又会怎么失败？',
    frequency: 'high',
    tags: ['ReAct', 'Agent 范式', 'CoT', '工具调用'],
    tldr: 'ReAct 让推理与行动交替：Thought 规划、Action 调工具、Observation 回读再修正，比纯 CoT 多了外部事实来源，代价是易死循环和工具幻觉。',
    standardAnswer: [
      {
        point: '循环机制',
        detail:
          '模型每一步先输出一段 `Thought`（我该怎么想），再输出一个 `Action` 加 `Action Input`（要调哪个工具、传什么参数），系统执行工具把结果作为 `Observation` 拼回上下文，模型据此生成下一轮 Thought。如此往复，直到模型给出 Final Answer。它本质是把「推理链」和「环境反馈」交织在同一条轨迹里。',
      },
      {
        point: '为什么强于纯 CoT',
        detail:
          '纯 CoT 只在模型内部自圆其说，遇到需要实时数据、精确计算或私有知识时只能靠参数记忆硬编，容易一本正经地胡说。ReAct 把不确定的部分交给工具去**查证**，用 Observation 把推理拉回事实，既减少幻觉，又能把多跳问题拆成一步查一步。',
      },
      {
        point: '终止条件',
        detail:
          '正常终止是模型输出 `Final Answer`。工程上必须再加硬约束：最大步数（常见 8~15 步）、累计 token 或耗时上限、以及「连续两轮 Thought 高度重复」的熔断，否则模型可能永远给不出终态。',
      },
      {
        point: '典型失败模式',
        detail:
          '一是**死循环**：反复调同一个工具、同一个参数，或者在两个无关动作间来回横跳；二是**工具幻觉**：Action 里调一个根本不存在的工具，或编造 Observation 不去真执行；三是 Observation 里报错文本被当成普通信息塞回去，模型看不懂就继续瞎走。',
      },
      {
        point: '怎么缓解',
        detail:
          '工具名和参数用 Schema 严格约束并校验（非法直接驳回重试）；Observation 结构化，错误用独立字段标注；加步数与去重熔断；给模型显式的 `give_up` / `ask_user` 出口，让它知道「不知道」也是合法动作。',
      },
    ],
    deepDive: [
      {
        heading: 'ReAct vs 纯 CoT vs 只调工具',
        paragraphs: ['三者的差别在于「推理」和「外部信息」有没有真正耦合起来：'],
        table: {
          columns: ['维度', '纯 CoT', '只调工具（无 Thought）', 'ReAct'],
          rows: [
            ['是否有显式推理', '有，但只在模型内部', '几乎没有', '有，且每步都落地'],
            ['信息来源', '全靠参数记忆', '工具返回', '参数记忆 + 工具返回交替'],
            ['抗幻觉能力', '弱，易自信编造', '中，但没有规划', '强，可被 Observation 纠正'],
            ['可解释性', '高（能看思路）', '低', '高（思路 + 动作轨迹都在）'],
            ['典型失败', '幻觉', '乱调 / 漏调', '死循环、工具幻觉'],
          ],
        },
      },
      {
        heading: 'Prompt 的固定骨架',
        paragraphs: [
          'ReAct 能跑起来，很大程度靠 Prompt 里给出严格的答案格式和至少一两个示例（few-shot），让模型学会只在该行动时输出 `Action:`，该收尾时输出 `Final Answer:`。解析器通常用正则抓 `Action Input` 并期望它是合法 JSON。',
          '一旦模型偏离格式（比如把 Thought 和 Action 写在一行），解析就失败。鲁棒的实现会做一次「格式重试」：把解析错误当作 Observation 回喂，让模型重新按格式输出，而不是直接崩。',
        ],
      },
      {
        heading: '为什么会死循环',
        paragraphs: [
          '模型看不到「我已经试过这条路了」，尤其当每轮 Observation 信息量很低（例如返回空字符串）时，它会认为还没拿到答案，于是原样重试。解法是把「已尝试的动作 + 结果」显式保留在上下文里，并对重复 Action 做相似度检测直接拦截。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '文本解析版的最小 ReAct 循环',
      code: `import re
from openai import OpenAI

client = OpenAI()
TOOLS = {
    "search": lambda q: "北京今天 26 度，晴",
    "calc": lambda expr: str(eval(expr)),
}

def react(question, max_steps=8):
    messages = [
        {"role": "system", "content": (
            "用 ReAct 格式回答：Thought / Action / Action Input（JSON）/ 系统回 Observation / Final Answer"
        )},
        {"role": "user", "content": question},
    ]
    for _ in range(max_steps):  # 硬上限，防死循环
        resp = client.chat.completions.create(model="gpt-4o-mini", messages=messages)
        text = resp.choices[0].message.content
        if "Final Answer:" in text:
            return text.split("Final Answer:")[-1].strip()
        action = re.search(r"Action:\\s*(\\w+)", text)
        arg = re.search(r"Action Input:\\s*(.+)", text)
        if not action or action.group(1) not in TOOLS:
            obs = "Error: 工具名非法，请从 %s 里选" % list(TOOLS)  # 驳回幻觉工具
        else:
            try:
                obs = TOOLS[action.group(1)](arg.group(1).strip().strip('"'))
            except Exception as e:
                obs = "Error: " + repr(e)  # 错误也要结构化回喂
        messages.append({"role": "assistant", "content": text})
        messages.append({"role": "user", "content": "Observation: " + obs})
    return "已达最大步数，未收敛"`,
    },
    followUps: [
      {
        question: 'ReAct 和 Function Calling 是什么关系？',
        answer:
          'Function Calling 是 ReAct 里 Action 这一环的「结构化实现」。经典 ReAct 用文本 + 正则解析动作，脆弱；现代 Agent 让模型直接输出 `tool_calls`，由 SDK 校验参数，把解析这一层交给协议。思想一致，工程载体不同。',
      },
      {
        question: '步数设多少合适？',
        answer:
          '取决于工具集复杂度和任务跳数，常见 8~15。太小复杂任务做不完，太大成本和死循环风险上升。更关键的是加**重复动作检测**提前熔断，而不是单纯调大上限。',
      },
      {
        question: '模型不输出 Final Answer 一直循环怎么办？',
        answer:
          '三重兜底：步数上限强制收尾并总结已有 Observation；Prompt 里明确「最多 N 步后必须给答案」；检测到连续两轮 Thought 相似度高就直接注入一条「请立刻给出 Final Answer」的系统提示。',
      },
    ],
  },

  {
    id: 'plan-execute-reflection',
    category: 'agent',
    subCategory: 'Agent 架构范式',
    title: 'Plan-and-Execute 和 ReAct 怎么选？Reflection 的自我批评真能提升质量吗？',
    frequency: 'high',
    tags: ['Plan-and-Execute', 'Reflection', 'ReAct', 'Agent 范式'],
    tldr: 'ReAct 边走边看适合短链路强不确定；Plan-and-Execute 先规划再执行适合长任务省 token；Reflection 用一轮自评换质量，但可能不收敛、成本翻倍。',
    standardAnswer: [
      {
        point: '范式差异',
        detail:
          'ReAct 是「决策粒度 = 单个动作」，每步都问一次模型下一步干嘛；Plan-and-Execute 是「决策粒度 = 整个任务」，先由 Planner 产出有序子任务列表，再由 Executor 逐个完成，必要时 Re-Plan。前者灵活、后者有全局观。',
      },
      {
        point: '什么时候用 Plan',
        detail:
          '任务长、步骤多且相对可预测（写一份报告、跑一条数据流水线、多文件改动）时，先规划能避免 ReAct 走着走着跑偏、重复劳动，也让每步 Executor 上下文更小、更省钱。',
      },
      {
        point: '什么时候留在 ReAct',
        detail:
          '环境高度不确定、下一步完全取决于上一步结果（交互式排障、探索式检索）时，硬做计划反而会频繁失效，ReAct 的即时纠偏更合适。混合做法最常见：Planner 出粗计划，每步内部用小 ReAct 执行。',
      },
      {
        point: 'Reflection 的价值',
        detail:
          'Reflection 是在产出后再跑一轮「挑毛病」的模型，让 Critic 指出事实错误、遗漏、格式问题，然后 Revise。对代码、长文、数学这类「有客观对错」的任务提升明显。',
      },
      {
        point: 'Reflection 的代价与失效',
        detail:
          '成本近乎翻倍甚至更多（多轮 self-critique）。更大风险是**不收敛**：同一个模型既当运动员又当裁判，常出现「自我肯定」，改一轮还是原答案；或来回改把对的改成错的。要么用更强的模型当 Critic，要么给反思设硬轮数上限（通常 1~2 轮）。',
      },
    ],
    deepDive: [
      {
        heading: 'ReAct vs Plan-and-Execute',
        paragraphs: [],
        table: {
          columns: ['维度', 'ReAct', 'Plan-and-Execute'],
          rows: [
            ['决策粒度', '单个动作', '整份计划 + 单步子任务'],
            ['全局观', '无，容易局部最优', '有，先想清整体结构'],
            ['适合任务', '短链路、强不确定', '长链路、可拆解、较可预测'],
            ['token 成本', '每步带全轨迹，越往后越贵', 'Executor 上下文小，通常更省'],
            ['应对意外', '天然强，即时纠偏', '弱，需触发 Re-Plan'],
            ['典型失败', '跑偏、死循环', '计划错导致整条链返工'],
          ],
        },
      },
      {
        heading: 'Reflection 的三种收敛策略',
        paragraphs: [
          '一是**轮数封顶**：最多 1~2 轮反思，超过就交付，避免无限自评。二是**裁判升级**：用更强模型或带外部校验（单元测试、编译器、事实核查）当 Critic，而不是靠同模型空想。三是**判据外置**：让 Critic 输出结构化问题清单（哪条不通过），只有清单非空才触发 Revise，空清单直接收敛——把「要不要改」变成可判定条件而不是主观感觉。',
        ],
      },
      {
        heading: '成本量级',
        paragraphs: [
          '粗略估算：ReAct N 步约 N 次调用且上下文随步数线性增长；Plan-and-Execute 是 1 次规划 + M 次执行（每次小上下文）+ 偶发 Re-Plan，长任务里总 token 往往更低。加一轮 Reflection 至少再乘 2；把反思限制到 1 轮、Critic 只看最终产物而非全轨迹，是常见的成本 / 质量折中点。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'Plan-and-Execute + 一轮反思的最小骨架',
      code: `from openai import OpenAI

client = OpenAI()

def jget(model, system, user):
    r = client.chat.completions.create(model=model, messages=[
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ])
    return r.choices[0].message.content

def plan(task):
    raw = jget("gpt-4o", "把任务拆成 3~6 个有序子任务，每行一个", task)
    return [s.strip("-\\n ") for s in raw.splitlines() if s.strip()]

def execute(step, done_ctx):
    return jget("gpt-4o-mini", "完成这一个子任务，简洁", f"已完成:\\n{done_ctx}\\n本步:{step}")

def reflect_and_fix(draft, task):
    critique = jget("gpt-4o", "只指出事实/遗漏错误，没问题就回 OK", f"任务:{task}\\n草稿:{draft}")
    if critique.strip().upper().startswith("OK"):  # 判据外置，避免无谓返工
        return draft
    return jget("gpt-4o", "按批评修改，只改问题处", f"批评:{critique}\\n草稿:{draft}")

def run(task):
    steps, done = plan(task), []
    for s in steps:
        out = execute(s, "\\n".join(done))
        done.append(f"{s} -> {out}")
    return reflect_and_fix("\\n".join(done), task)  # 仅 1 轮反思`,
    },
    followUps: [
      {
        question: '计划执行到一半发现计划错了怎么办？',
        answer:
          '触发 Re-Plan：Executor 返回「本步失败 + 原因」，把失败信息回灌给 Planner 重新生成剩余步骤，而不是从头再来。LangGraph、BabyAGI 这类框架都内置了这种 replan 边。',
      },
      {
        question: 'Reflection 和 Self-Consistency 是不是一回事？',
        answer:
          '不是。Self-Consistency 是采样多条答案再投票（靠多样性），适合有唯一答案的推理题；Reflection 是对单条答案做批评再修改（靠迭代），适合可改进的开放式产物。两者可以叠加但成本都很高。',
      },
      {
        question: '什么情况下不该上 Reflection？',
        answer:
          '延迟敏感、成本敏感，或任务本身 Critic 也判不准对错（开放式闲聊、创意写作）时，反思多半只是把对的改成错的、白花一倍 token，不值得。',
      },
    ],
  },

  {
    id: 'multi-agent-topology',
    category: 'agent',
    subCategory: 'Agent 架构范式',
    title: '多 Agent 协作的拓扑怎么选？Supervisor / Swarm / 层级 / 辩论各适合什么，什么时候不该上多 Agent？',
    frequency: 'high',
    tags: ['多 Agent', 'Supervisor', 'Swarm 交接', 'Multi-Agent Debate', '拓扑选型'],
    tldr: '多 Agent 按拓扑分 Supervisor 中枢调度、Swarm 去中心交接、层级逐层分解、辩论并行互评；它们用协作换鲁棒，但成本、上下文割裂、错误传播会反噬，单 Agent 能干的事别拆。',
    standardAnswer: [
      {
        point: 'Supervisor 中枢',
        detail:
          '一个中心 Agent 接收任务、决定调哪个 worker、再汇总结果，worker 之间不直接通信、全靠中枢传话。控制流清晰、最容易加观测和 human-in-the-loop、LangGraph 的 supervisor 模式就是它。代价是中枢既是调度瓶颈也是单点，它一错全盘皆错。',
      },
      {
        point: 'Swarm / 去中心交接',
        detail:
          '没有常驻中枢，Agent 之间用 handoff（交接）把控制权直接转给对方，谁处理完谁移交（AutoGen、OpenAI Swarm 的 handoff）。贴近视人分工、灵活，但全局控制弱、轨迹难预测，多轮移交容易踢皮球或绕圈，需要设交接次数上限兜底。',
      },
      {
        point: '层级 vs 辩论',
        detail:
          '层级树是多级 Supervisor 逐层拆解再汇总，适合能结构化分解的大任务（项目→模块→函数）；辩论（Multi-Agent Debate）让多个 Agent 各出答案再互评或投票收敛，主要提升事实性与鲁棒性。前者胜在分工清晰，后者胜在纠错，但辩论调用量成倍。',
      },
      {
        point: '什么时候不该用多 Agent',
        detail:
          '单 Agent 配好工具就能搞定、任务本身强耦合拆不动、或对延迟和成本敏感时，多 Agent 几乎只有坏处：每个 Agent 各带一份上下文导致割裂、同一事实多处重复还难对齐；token 成本翻数倍；更要命的是错误传播——上游一个幻觉会被下游当成事实层层放大。',
      },
      {
        point: '该不该上的落地判据',
        detail:
          '真正划算的信号只有两类：角色间存在可隔离的上下文或权限边界（不同知识库、不同工具集、多租户隔离），或确实需要一个独立裁判。否则先用单 Agent + 分步 Prompt 跑 baseline，拿离线集比质量增益能否盖过成本与延迟增幅，盖不过就别拆。',
      },
    ],
    deepDive: [
      {
        heading: '四种拓扑对比',
        paragraphs: ['选型时核心看三件事：控制流谁说了算、上下文是否隔离、错误会不会沿链路放大。'],
        table: {
          columns: ['拓扑', '控制流', '上下文', '适合', '主要风险'],
          rows: [
            ['Supervisor 中枢', '中心调度者分派 + 汇总', '各 worker 独立、中枢可见', '多数可分解任务、要可控', '中枢是瓶颈也是单点'],
            ['Swarm / 交接', '去中心，谁做完移交谁', '随交接链传递、易漂移', '对话式、角色自然流转', '轨迹不可预测、绕圈'],
            ['层级树', '多级 supervisor 逐层分解', '每层只见子任务', '可结构化分解的大项目', '层间信息压缩、链路长'],
            ['辩论 Debate', '并行出答案再互评 / 投票', '各自独立、末端聚合', '事实性、鲁棒性要求高', '调用量成倍、易从众'],
          ],
        },
      },
      {
        heading: '失败案例一：上下文割裂与传话失真',
        paragraphs: [
          '同一份关键约束（比如「预算上限 5 万」）被多个 Agent 各自维护，A 改了 B 不知道，最后两边答案自相矛盾。中枢转述 worker 结果时还会丢细节，像传话游戏：审稿 Agent 看到的是被摘要过的代码，挑不出真实 bug。解法是给共享状态加单一事实源（带 reducer 的 State），worker 之间传引用而非传摘要。',
        ],
      },
      {
        heading: '失败案例二：错误传播与成本失控',
        paragraphs: [
          '层级越深，上游幻觉被下游当真的概率越高、被放大的幅度越大，末端往往错得离谱却每步都很「自信」。成本上更直接：N 个 Agent 每个都带接近完整的上下文，token 至少 N 倍；辩论还要并行跑多份再互评，轻易翻十倍。所以上多 Agent 前必须能算清这笔账，别为了「看起来高级」而拆。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '最小 Supervisor 中枢（worker 上下文隔离 + 步数兜底）',
      code: `from openai import OpenAI

client = OpenAI()

# 每个 worker 自带独立 system（角色隔离 = 该不该上多 Agent 的核心判据）
WORKERS = {
    "research": ("gpt-4o-mini", "你是检索员，只给事实要点"),
    "writer":   ("gpt-4o",      "你是撰稿人，把要点写成段落"),
    "critic":   ("gpt-4o",      "你是审稿人，只列问题，没问题回 OK"),
}

def worker(name, task, ctx):
    model, sys = WORKERS[name]
    r = client.chat.completions.create(model=model, messages=[
        {"role": "system", "content": sys},
        {"role": "user", "content": task + "\\n" + ctx},
    ])
    return r.choices[0].message.content

def supervisor(task, max_hops=5):
    ctx = ""
    for _ in range(max_hops):  # 中枢硬上限，防分派成环
        nxt = client.chat.completions.create(model="gpt-4o-mini", messages=[
            {"role": "system", "content": "下一步调哪个 worker？只回名字或 DONE："
                                          + "/".join(WORKERS)},
            {"role": "user", "content": f"任务:{task}\\n已完成:{ctx}"},
        ]).choices[0].message.content.strip()
        if nxt not in WORKERS:  # DONE / 非法 都收口
            break
        ctx += f"\\n[{nxt}] {worker(nxt, task, ctx)}"
    return ctx  # 中枢汇总：worker 之间不直接通信，正是 supervisor 拓扑`,
    },
    followUps: [
      {
        question: 'AutoGen / CrewAI / LangGraph 分别偏哪种拓扑？',
        answer:
          'LangGraph 是图原语，Supervisor、层级、Swarm 都能显式搭出来，可控性最强；AutoGen 偏群聊式多 Agent 自由对话，接近 Swarm；CrewAI 用 role/goal 描述、默认按顺序或带 manager 的层级协作。要精确控制就选图式框架，要快速起协作就 AutoGen / CrewAI。',
      },
      {
        question: '辩论一定比单个强 Agent 好吗？',
        answer:
          '不一定。辩论靠多样性和互评纠正事实错误，对有客观对错的题（数学、事实问答）有增益；但对开放式任务常退化成「从众」或几个 Agent 一起错，且成本是 N 倍。先拿离线集验证增益是否值回成本，别默认多就是好。',
      },
      {
        question: '多 Agent 之间要不要共享同一份记忆？',
        answer:
          '共享「事实」而非共享「整段轨迹」。给一个带 reducer 的共享 State 存关键结论和引用，各 Agent 读写同一份，避免割裂；但别把各自完整上下文全塞给所有人，那既费 token 又互相干扰。权限敏感的场景（多租户）则必须隔离、不能共享。',
      },
    ],
  },

  {
    id: 'function-calling-tool-use',
    category: 'agent',
    subCategory: '工具调用与编排',
    title: 'Function Calling 一次完整链路怎么走？模型输出的 tool_calls 服务端怎么执行和回填？',
    frequency: 'high',
    tags: ['Function Calling', 'Tool Use', 'JSON Schema', '并行调用'],
    tldr: '用 JSON Schema 把工具声明给模型，模型只输出结构化 tool_calls 不执行；服务端执行后按 tool 角色回填结果，模型再综合成最终回答。',
    standardAnswer: [
      {
        point: '声明阶段',
        detail:
          '请求里带 `tools` 数组，每个工具含 `name`、`description`、`parameters`（一份 JSON Schema，定义每个字段的类型、必填、枚举）。description 和字段说明质量直接决定模型选不选得对、参数填得对不对。',
      },
      {
        point: '模型输出',
        detail:
          '模型判断需要工具时，返回的不是普通文本而是 `tool_calls` 列表，每项含一个 `id`、`type=function`、`function.name` 和 `function.arguments`（一个 JSON 字符串，**要注意它可能被截断或非法，必须 try 解析**）。`finish_reason` 为 `tool_calls`。',
      },
      {
        point: '服务端执行',
        detail:
          '你的代码按 name 路由到真实函数、解析 arguments 并执行。这一步完全在你的进程里，模型不碰任何真实系统，所以鉴权、限流、幂等都在这里加。',
      },
      {
        point: '多轮回填',
        detail:
          '把每个工具结果作为一条 `role="tool"`、带对应 `tool_call_id` 的消息追加到 messages，再发一次请求。模型看到结果后决定继续调工具还是输出 Final Answer，整个循环可重复多轮。',
      },
      {
        point: '并行与错误回传',
        detail:
          '模型可一次返回多个 tool_calls（`parallel_tool_calls=True`），服务端应并发执行再一次性回填多条 tool 消息。出错时不要把异常直接抛给用户，而是把错误信息作为该 tool 的返回内容回喂，让模型自己决定重试、换工具还是告知用户；可用 `tool_choice` 强制必调或禁用。',
      },
    ],
    deepDive: [
      {
        heading: '单调用 vs 并行 vs 强制',
        paragraphs: [],
        table: {
          columns: ['参数', '作用', '典型场景'],
          rows: [
            ['默认', '模型自行决定是否调、调几个', '通用问答带工具'],
            ['parallel_tool_calls=True', '一次返回多个相互独立的调用', '同时查天气 + 查汇率'],
            ['tool_choice="none"', '禁用工具，只出文本', '安全降级、成本试跑'],
            ['tool_choice="required"', '本轮必须至少调一个', '强制走工具流程的编排节点'],
            ['tool_choice={指定函数}', '锁定某个工具', '表单填写、意图分类'],
          ],
        },
      },
      {
        heading: 'JSON Schema 不是摆设',
        paragraphs: [
          '主流实现会在解码时做约束，但仍要按「不可信输入」处理 arguments：字段缺失、类型不对、枚举越界、参数里塞 SQL / 路径——服务端执行前必须二次校验。description 写清楚每个字段含义和取值范围，对选对工具、填对参数的提升非常明显。',
        ],
      },
      {
        heading: '多轮的 token 累积',
        paragraphs: [
          '每一次工具往返都要把整条历史重发，messages 越滚越大。工具返回若是一大段原文会迅速吃满窗口，常见做法是把工具结果先摘要 / 截断再回填，或只回传结构化字段。这就是 Function Calling 和 Agent 记忆管理要配合的地方。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'OpenAI 兼容 SDK 的完整工具往返',
      code: `import json
from openai import OpenAI

client = OpenAI()

tools = [{
    "type": "function",
    "function": {
        "name": "get_weather",
        "description": "查询指定城市当前天气",
        "parameters": {
            "type": "object",
            "properties": {
                "city": {"type": "string", "description": "城市名，如 北京"},
                "unit": {"type": "string", "enum": ["c", "f"]},
            },
            "required": ["city"],
        },
    },
}]

def get_weather(city, unit="c"):
    return json.dumps({"city": city, "temp": 26, "unit": unit, "sky": "晴"})

def run(user_msg):
    messages = [{"role": "user", "content": user_msg}]
    while True:
        resp = client.chat.completions.create(
            model="gpt-4o-mini", messages=messages, tools=tools,
            parallel_tool_calls=True,
        )
        msg = resp.choices[0].message
        if not msg.tool_calls:
            return msg.content  # 没有调用 = 终态
        messages.append(msg)  # 保留带 tool_calls 的 assistant 消息
        for tc in msg.tool_calls:
            try:
                args = json.loads(tc.function.arguments or "{}")
                result = get_weather(**args)
            except Exception as e:
                result = json.dumps({"error": repr(e)})  # 错误回喂而非抛给用户
            messages.append({
                "role": "tool", "tool_call_id": tc.id, "content": result,
            })`,
    },
    followUps: [
      {
        question: 'arguments 解析失败怎么办？',
        answer:
          '它是 JSON 字符串，可能因 max_tokens 截断而残缺。要 try/except，失败时把解析错误作为 tool 结果回喂让模型重发，或对该字段做容错默认值，绝不能把裸异常抛给终端用户。',
      },
      {
        question: '模型会不会调不存在的函数？',
        answer:
          '会，概率低但存在，尤其工具多、描述相近时。服务端按 name 路由时要有 default 分支，回一条「未知工具，可用列表是 ...」的 tool 消息纠正，而不是 KeyError 崩溃。',
      },
      {
        question: 'Function Calling 和 MCP 什么关系？',
        answer:
          'Function Calling 是「模型 ↔ 单个应用」内部怎么调工具的协议；MCP 是「应用 ↔ 外部工具服务」之间标准化的传输与发现协议。一个 MCP Server 暴露的工具，最终仍由客户端转成模型的 tool_calls 去调。',
      },
    ],
  },

  {
    id: 'mcp-protocol-architecture',
    category: 'agent',
    subCategory: '工具调用与编排',
    title: 'MCP 解决什么问题？Host / Client / Server 怎么分工，stdio 和 HTTP+SSE 怎么选？',
    frequency: 'high',
    tags: ['MCP', '工具集成', 'stdio', 'HTTP SSE'],
    tldr: 'MCP 把模型应用接工具从 N×M 集成压成 N+M：工具方写一次 Server、应用方写一次 Client 即可互通，本地走 stdio、远程走 HTTP+SSE。',
    standardAnswer: [
      {
        point: '解决什么问题',
        detail:
          '过去每个 AI 应用要分别对接每个数据源 / 工具，M 个应用 × N 个工具就是 N×M 个胶水适配器。MCP 定义统一协议：工具方实现一次 **MCP Server**，应用方实现一次 **MCP Client**，集成数降到 N+M，工具可被任何兼容应用复用。',
      },
      {
        point: '三个角色',
        detail:
          '**Host** 是真正跑大模型的应用（IDE、Claude、你的 Agent），负责安全与决策；**Client** 嵌在 Host 里，与某个 Server 保持 1:1 连接、代理请求；**Server** 对外暴露能力。一次 Host 可同时连多个 Server。',
      },
      {
        point: '三类能力',
        detail:
          'Server 可提供 **Tools**（可执行、有副作用的动作，模型可调用）、**Resources**（只读数据 / 上下文，供引用）、**Prompts**（预置模板）。还有反向能力：Server 可请求 Client 做采样、列根目录等。',
      },
      {
        point: '两种传输',
        detail:
          '本机进程用 **stdio**（Host 直接 fork Server 子进程，走标准输入输出，零网络、低延迟）；远程 / 多客户端用 **Streamable HTTP**（早期规范是 HTTP + SSE），Server 独立部署，支持鉴权与跨机调用。',
      },
      {
        point: '底层与消息',
        detail:
          'MCP 建立在 JSON-RPC 2.0 上，有 initialize 握手和能力协商阶段，明确各自支持 tools / resources / prompts 哪些。它只规定协议，不绑定具体模型，也不替你写 Function Calling 提示。',
      },
    ],
    deepDive: [
      {
        heading: 'stdio vs Streamable HTTP',
        paragraphs: [],
        table: {
          columns: ['维度', 'stdio', 'Streamable HTTP'],
          rows: [
            ['部署形态', '本机子进程', '独立远程服务'],
            ['延迟', '低，无网络', '有网络往返'],
            ['多客户端共享', '不支持，一个进程一个 Host', '支持，多个 Host 连同一 Server'],
            ['鉴权', '靠进程边界，弱', 'OAuth / token，强'],
            ['典型用途', '本地文件、本地 CLI 工具', '企业级 DB、SaaS 集成'],
            ['隔离', '进程级沙箱', '需自己加沙箱与限流'],
          ],
        },
      },
      {
        heading: 'N×M → N+M 到底省在哪',
        paragraphs: [
          '关键不是少写代码行数，而是**关注点分离**：工具作者不必懂每个 AI 应用的插件接口，应用作者不必为每个数据库 / 浏览器 / 文件系统单独适配。生态一旦形成，一个 GitHub MCP Server 能被任意 MCP 客户端立刻使用。代价是多一层 RPC 协议开销和一个常驻 Server 进程。',
        ],
      },
      {
        heading: '安全边界要自己守',
        paragraphs: [
          'MCP 不替你解决信任：恶意 Server 可在 Tools 描述里塞提示注入，或借 Resources 读取敏感目录。生产上要把第三方 Server 当成不可信来源——沙箱运行、最小权限、审查工具描述、对写操作二次确认，别因为它「标准化了」就默认安全。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '用 FastMCP 暴露一个工具（Server 端示意）',
      code: `# 依赖官方 mcp SDK；下面是 Server 端骨架，重点看角色划分而非逐字 API
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("weather")  # 这个进程就是一个 MCP Server

@mcp.tool()
def get_weather(city: str) -> str:
    """Host 里的 Client 会把此工具转成模型的 tool_calls 来调"""
    return f"{city}: 26C 晴"

@mcp.resource("config://units")
def units() -> str:
    """Resources 是只读上下文，模型可引用但不执行"""
    return "celsius"

if __name__ == "__main__":
    mcp.run(transport="stdio")  # 本机走 stdio；远程改 transport="streamable-http"

# 说明：Host(应用) 侧用 ClientSession 连接此 Server，调用 initialize 协商能力，
# 再把 list_tools() 拿到的工具映射成模型 SDK 的 tools 参数。具体客户端 API 以所用 SDK 为准。`,
    },
    followUps: [
      {
        question: 'MCP 会不会取代 Function Calling？',
        answer:
          '不会，二者不在一层。Function Calling 是模型输出工具调用的能力；MCP 是应用与外部工具服务之间标准化连接的方式。最终模型侧还是靠 tool_calls，MCP 只是让 tool 来源可插拔。',
      },
      {
        question: '为什么本地用 stdio 而不是也起 HTTP？',
        answer:
          'stdio 让 Host 直接拉起子进程、用标准流通信，省去端口、鉴权、序列化开销，天然只在单机可见、隔离更好。需要跨机共享、集中部署或多客户端时才上 Streamable HTTP。',
      },
      {
        question: 'Resources 和 Tools 的本质区别？',
        answer:
          'Tools 有副作用、模型主动调用执行动作；Resources 是只读数据入口（文件、表、配置），由应用拉取塞进上下文。把「查资料」做成 Resource、「改数据」做成 Tool，是合理分工。',
      },
    ],
  },

  {
    id: 'langgraph-state-machine',
    category: 'agent',
    subCategory: '工具调用与编排',
    title: 'LangGraph 用状态机编排 Agent 比线性 Chain 强在哪？State / Node / Edge / Checkpointer 各管什么？',
    frequency: 'high',
    tags: ['LangGraph', '状态机', 'Checkpointer', 'human-in-the-loop'],
    tldr: 'Chain 是单向直线，Agent 要循环、分支和中断；LangGraph 用共享 State、节点、条件边组成图，靠 Checkpointer 持久化状态实现断点恢复与人工介入。',
    standardAnswer: [
      {
        point: 'State',
        detail:
          '一个贯穿全图的共享数据结构（通常是 TypedDict / Pydantic），节点读它、写它。每个字段可绑定 **reducer**，决定多次写入怎么合并——例如 messages 字段用 `add_messages` 做追加而非覆盖。',
      },
      {
        point: 'Node',
        detail:
          '一个接收当前 State、返回「State 局部更新」的函数（可以是模型调用、工具执行、纯逻辑）。节点是黑盒，框架只管调度，不关心你里面是 LLM 还是数据库。',
      },
      {
        point: 'Edge 与条件边',
        detail:
          '固定边连 A→B；**条件边**接一个 router 函数，根据 State 决定下一跳（比如 LLM 输出有 tool_calls 就走 tools 节点，否则走 END）。加上允许回边，图就能表达「思考→调用→观察→再思考」这种循环，这正是 Chain 做不到的。',
      },
      {
        point: 'Reducer 与并行合并',
        detail:
          '当多个节点在同一超步并行写同一字段时，靠 reducer 合并冲突（如 operator.add 累加、add_messages 拼接），没有 reducer 的字段则后写覆盖。这是 LangGraph 基于 Pregel 超步模型的核心机制。',
      },
      {
        point: 'Checkpointer 与中断恢复',
        detail:
          '编译时传入 checkpointer（如 MemorySaver / Postgres / SQLite），每步自动存快照，用 `thread_id` 区分会话。配合 `interrupt()` 可在节点内暂停等待人类输入，恢复时从断点继续——这就是 human-in-the-loop 和长任务容错的基础。',
      },
    ],
    deepDive: [
      {
        heading: 'Chain vs Graph',
        paragraphs: [],
        table: {
          columns: ['维度', '线性 Chain', 'LangGraph 图'],
          rows: [
            ['控制流', 'A→B→C 单向', '分支 + 循环 + 条件边'],
            ['能否表达 ReAct', '勉强，需手写外层循环', '原生：回边即循环'],
            ['共享状态', '逐段传递，难回看', '全局 State + reducer'],
            ['中断 / 恢复', '基本不支持', 'Checkpointer 断点续跑'],
            ['人工介入', '需自己造轮子', 'interrupt 原生'],
            ['心智负担', '低', '需要设计好 State 与边'],
          ],
        },
      },
      {
        heading: '超步（super-step）执行模型',
        paragraphs: [
          'LangGraph 借鉴 Pregel：每轮把当前所有「被激活」的节点并行执行，产出对 State 的更新，按 reducer 合并，然后沿边计算下一轮激活哪些节点，直到没有激活节点或到 recursion_limit。理解这点才明白为什么并行分支不冲突、循环为什么需要 recursion_limit 兜底。',
        ],
      },
      {
        heading: '持久化的价值',
        paragraphs: [
          '有了 checkpointer，同一个 thread_id 再次 invoke 会自动带着上次的 State 续写，等于免费拿到对话记忆和崩溃恢复；还可以 time-travel（回到某快照重跑分支）。代价是每步都要序列化快照，要选合适的存储后端，长会话要管理 checkpoint 体积。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'LangGraph 最小 ReAct 图（带条件边 + checkpointer）',
      code: `from typing import Annotated, TypedDict
from langgraph.graph import StateGraph, START, END
from langgraph.graph.message import add_messages
from langgraph.checkpoint.memory import MemorySaver
from langgraph.prebuilt import ToolNode
from langchain_openai import ChatOpenAI

class State(TypedDict):
    messages: Annotated[list, add_messages]  # reducer：追加而非覆盖

llm = ChatOpenAI(model="gpt-4o-mini").bind_tools([get_weather_tool])

def agent_node(state: State):
    return {"messages": [llm.invoke(state["messages"])]}

def router(state: State):  # 条件边：决定下一跳
    last = state["messages"][-1]
    return "tools" if last.tool_calls else END

builder = StateGraph(State)
builder.add_node("agent", agent_node)
builder.add_node("tools", ToolNode([get_weather_tool]))
builder.add_edge(START, "agent")
builder.add_conditional_edges("agent", router)  # 有 tool_calls 走 tools
builder.add_edge("tools", "agent")              # 回边 = ReAct 循环

graph = builder.compile(checkpointer=MemorySaver())  # 持久化才能中断 / 恢复
graph.invoke(
    {"messages": [("user", "北京天气?")]},
    config={"configurable": {"thread_id": "sess-1"}},  # 同一 thread 续写状态
)`,
    },
    followUps: [
      {
        question: 'interrupt 是怎么实现的？',
        answer:
          '在节点里调用 `interrupt(payload)` 抛出特殊信号，图停在该超步并由 checkpointer 存好状态；外部拿到中断信息、收集人类输入后用相同 thread_id + `Command(resume=...)` 再次执行，节点从断点续跑，不是从头重来。',
      },
      {
        question: 'recursion_limit 干嘛的？',
        answer:
          '限制一次执行最多经过多少超步，防止条件边 / 回边构成的环无限循环。它和 ReAct 的最大步数是一个意思，是图的兜底熔断，默认值偏大，生产要显式设。',
      },
      {
        question: 'MemorySaver 能上生产吗？',
        answer:
          '不能，它存进程内存、重启即丢、无法多实例共享。生产换 Postgres / SQLite / Redis 等 checkpointer 后端，既能持久化又能跨副本恢复同一 thread。',
      },
    ],
  },

  {
    id: 'rag-full-pipeline',
    category: 'agent',
    subCategory: 'RAG 检索增强',
    title: 'RAG 一条完整链路怎么搭？为什么说它一半在离线索引、一半在在线检索？',
    frequency: 'high',
    tags: ['RAG', 'Embedding', '向量库', '检索'],
    tldr: 'RAG = 离线切块、Embedding 入向量库，在线把问题向量化、召回、重排后拼进 Prompt 让模型据证据作答。质量瓶颈九成在检索段而非生成段。',
    standardAnswer: [
      {
        point: '离线索引段',
        detail:
          '文档采集 → 清洗 → **Chunking 切分** → 每块用 Embedding 模型编码成向量 → 连同原文写入向量库建索引。这一段是「重活」，可离线批处理，建好后可长期复用。',
      },
      {
        point: '在线检索段',
        detail:
          '用户问题 → 同一个 Embedding 模型向量化 → 向量库做近似最近邻（ANN）召回 top-k → （可选）Rerank 精排 → 把命中的块 + 问题塞进 Prompt → 大模型生成答案。这一段要求低延迟。',
      },
      {
        point: 'Embedding 选型',
        detail:
          '按语言（中文选支持中文的模型）、维度、上下文长度、领域匹配度和成本权衡，用 MTEB 榜单 + 自己的小评测集验证。关键：在线和离线**必须用同一个模型**，换模型要全量重建索引。',
      },
      {
        point: '向量库职责',
        detail:
          '存向量 + 元数据、做 ANN 检索（HNSW / IVF 等近似索引在亿级也能毫秒返回）、支持按元数据过滤（租户、时间、权限）。选型看规模、过滤能力、是否托管：pgvector、Faiss、Milvus、Qdrant 等。',
      },
      {
        point: '两大失效点',
        detail:
          '一是**召回不到**：切分太碎 / 语义漂移 / 关键词精确匹配失败，导致正确块根本没进 top-k，再强的模型也无米下锅。二是**上下文污染**：召回到一堆似是而非的块塞进 Prompt，模型被干扰、张冠李戴，反而更差。所以「拼上下文」不是越多越好。',
      },
    ],
    deepDive: [
      {
        heading: '离线段 vs 在线段',
        paragraphs: [],
        table: {
          columns: ['维度', '离线索引', '在线检索'],
          rows: [
            ['触发', '文档更新时', '每次用户提问'],
            ['延迟要求', '秒~分钟可接受', '必须毫秒级'],
            ['成本结构', '一次性 Embedding 批处理', '随 QPS 线性增长'],
            ['调优手段', '切分策略、Embedding 模型', 'k 值、过滤、Rerank'],
            ['失败代价', '索引差 → 永久召回差', '检索差 → 当场答错'],
          ],
        },
      },
      {
        heading: '召回链路逐级收窄',
        paragraphs: [
          '典型是「宽召回 + 严精排」：向量召回先取 top-50~100（宁多勿漏），混合检索补关键词命中的块，Rerank 用 cross-encoder 从这批里挑 top-3~5 真正塞进上下文。k 太小会漏、太大既慢又污染，分段调比一把梭有效。',
        ],
      },
      {
        heading: '为什么会答错',
        paragraphs: [
          '排查顺序应是先查检索再查生成：正确答案所需的块有没有被召回（命中率）？召回了但排序靠后被截掉？还是模型没照着块答（Faithfulness 低）？很多团队一上来就换更大的生成模型，其实问题在切分和检索，模型再大也救不回没检索到的事实。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '离线 Embedding 入 Faiss + 在线检索最小链路',
      code: `import faiss, numpy as np
from sentence_transformers import SentenceTransformer

MODEL = "BAAI/bge-m3"  # 中英通用、支持长文本，离线在线必须同一个
model = SentenceTransformer(MODEL)

def embed(texts):
    v = model.encode(texts, normalize_embeddings=True)  # 归一化后内积=余弦
    return np.asarray(v, dtype="float32")

# 离线：切好的块 -> 向量 -> 入索引
chunks = ["北京今天 26 度 晴", "上海明天有雨", "Python GIL 说明"]
index = faiss.IndexFlatIP(embed(chunks).shape[1])
index.add(embed(chunks))

# 在线：问题 -> 向量 -> 召回 top-k
def retrieve(question, k=2):
    q = embed([question])
    scores, ids = index.search(q, k)
    return [(chunks[i], float(s)) for s, i in zip(scores[0], ids[0])]

def answer(question, llm_generate):
    ctx = "\\n".join(t for t, _ in retrieve(question))
    prompt = f"仅根据以下资料回答，资料没有就说不知道:\\n{ctx}\\n问题:{question}"
    return llm_generate(prompt)  # 把证据写进指令，限制模型自由发挥`,
    },
    followUps: [
      {
        question: 'RAG 和长上下文模型直接塞全部文档，谁更好？',
        answer:
          '文档量小、更新不频繁时，直接塞超长上下文更省事且召回不丢；文档量大、需要权限过滤、要溯源和成本受控时 RAG 更合适。长上下文塞满会摊薄注意力、单价高、还难做权限，二者常结合用。',
      },
      {
        question: '为什么在线和离线必须同一个 Embedding 模型？',
        answer:
          '向量空间不互通——不同模型编码的向量不在同一语义空间，用新模型编码的 query 去查旧模型的索引，余弦相似度毫无意义，结果接近随机。换模型 = 全量重建索引。',
      },
      {
        question: '检索不到相关内容时应该怎么办？',
        answer:
          '设相似度阈值：低于阈值宁可让模型走「不知道 / 需澄清」分支，也不要把无关块硬塞进上下文造成污染。同时记录这些 query 用于离线扩充语料或调切分。',
      },
    ],
  },

  {
    id: 'chunking-strategy',
    category: 'agent',
    subCategory: 'RAG 检索增强',
    title: '文档切片按固定长度、语义还是结构切？父子块和 overlap 各解决什么问题？',
    frequency: 'high',
    tags: ['Chunking', '切分策略', '父子块', 'overlap'],
    tldr: '切分决定召回上限：固定长度简单但切断语义，按结构切尊重标题 / 段落边界，父子块用小块检索、大块生成兼顾精度和上下文完整，overlap 缓解跨块信息割裂。',
    standardAnswer: [
      {
        point: '固定长度切分',
        detail:
          '按 N 个 token 或字符硬切，实现最简单、块大小均匀。问题是会在句子中间、表格中间断裂，把一段完整逻辑切成两半，召回时只拿到半句话。',
      },
      {
        point: '按语义 / 结构切分',
        detail:
          '优先在自然边界断开：段落、句子、Markdown 标题、函数体、类。按文档自身结构（标题层级、列表、代码块围栏）切，能让每个块是一个语义完整单元，召回质量和可溯源性都更好。',
      },
      {
        point: '父子块（small-to-big）',
        detail:
          '检索时匹配**小块**（子块，embedding 更聚焦、召回更准），命中后返回其所属的**大块**（父块，上下文更完整）给模型。兼顾「精准命中」和「信息充足」，是工程里很值钱的折中。',
      },
      {
        point: 'overlap 的作用',
        detail:
          '相邻块保留一段重叠（常 10~20%），防止一句被切成两半时关键信息恰好落在切口、两边都召不到。overlap 不解决语义切断，只缓解边界信息丢失，代价是存储和召回冗余增加。',
      },
      {
        point: '对召回的影响',
        detail:
          '块太大：一个块混多个主题，向量被平均掉、相似度不准、还容易把无关内容一起塞进上下文；块太小：语义残缺、召回要 k 很大才不漏、上下文碎片化。没有万能尺寸，要按文档类型和评测调。',
      },
    ],
    deepDive: [
      {
        heading: '四种策略对比',
        paragraphs: [],
        table: {
          columns: ['策略', '优点', '缺点', '适合'],
          rows: [
            ['固定长度', '实现简单、块均匀', '切断语义', '格式规整的纯文本'],
            ['按结构', '尊重语义边界、可溯源', '依赖格式规范', 'Markdown / HTML / 文档'],
            ['语义切分', '块内主题聚焦', '计算 embedding 较慢、贵', '主题分散的长文'],
            ['父子块', '召回准 + 上下文全', '索引与检索逻辑更复杂', '需要精确引用又缺上下文'],
          ],
        },
      },
      {
        heading: '代码怎么切',
        paragraphs: [
          '代码不能按行数硬切，会切断函数。优先按语法边界：函数 / 类为最小单元，太长再在顶层语句断开，保留函数签名和 docstring 作为元数据。用 tree-sitter / AST 感知切分远好于字符计数。检索命中的是单个函数，给模型的可以是整个函数 + 其所在类的简要上下文。',
        ],
      },
      {
        heading: '表格怎么切',
        paragraphs: [
          '表格行被切碎会丢列语义。做法是把表头随每一块行一起复制（每段都带 column names），或整张不太大的表作为一个块、另配一段自然语言摘要行用来被向量召回，命中后再回原表取数。纯向量很难召回「第 3 行第 5 列」，要靠元数据和结构化存储兜底。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '结构化递归切分 + 父子块思路',
      code: `from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter

# 1) 先按 Markdown 标题切成「带层级元数据」的大块（父块）
headers = [("#", "h1"), ("##", "h2"), ("###", "h3")]
md_split = MarkdownHeaderTextSplitter(headers_to_split_on=headers)
docs = md_split.split_text(open("doc.md", encoding="utf-8").read())

# 2) 每个父块再递归按句子/段落切成检索用的小块（子块）
child_split = RecursiveCharacterTextSplitter(
    chunk_size=300, chunk_overlap=50,  # overlap 缓解边界信息割裂
    separators=["\\n\\n", "\\n", "。", " ", ""],  # 尊重段落与句边界，不硬切
)

pairs = []
for parent in docs:
    for child in child_split.split_documents([parent]):
        # 子块 embedding 用于精准召回，命中后回取 parent 原文喂给模型
        pairs.append({"child": child.page_content, "parent": parent.page_content,
                      "meta": child.metadata})  # small-to-big：查小返大`,
    },
    followUps: [
      {
        question: 'chunk_size 到底设多少？',
        answer:
          '没有万能值。经验起点：通用文档 256~512 token，问答型更短、解释型更长。正确做法是固定一套离线评测集，扫几个尺寸比召回命中率再定，而不是抄别人的数。',
      },
      {
        question: 'overlap 设多大，会不会越大越好？',
        answer:
          '通常 10~20%。太大导致相邻块高度重复，召回时一堆近似块挤占 top-k，既浪费上下文又稀释相关性，不是越大越好。它只能救边界，救不了把整段逻辑切两半。',
      },
      {
        question: '父子块为什么不直接用大块的 embedding？',
        answer:
          '大块混多主题，向量被平均，相似度和用户问题的匹配度差，容易召回不准。用聚焦的小块算 embedding 提升召回精度，命中后再补大块原文满足生成所需上下文，是各取所长。',
      },
    ],
  },

  {
    id: 'hybrid-search-rerank',
    category: 'agent',
    subCategory: 'RAG 检索增强',
    title: '纯向量检索不够用时，Hybrid Search 和 Rerank 分别补哪块？延迟代价怎么权衡？',
    frequency: 'medium',
    tags: ['Hybrid Search', 'BM25', 'RRF', 'Rerank'],
    tldr: '向量懂语义但漏精确词，BM25 抓词但不懂同义，RRF 融合补召回；Cross-encoder 重排在召回后精排补排序，但每对过一次模型延迟高，只在值得时加。',
    standardAnswer: [
      {
        point: '向量检索的短板',
        detail:
          'Embedding 把整段压成一个稠密向量，擅长同义改写、语义相近，但对**精确 token** 差：型号、错误码、专有名词、代码符号常被语义近似项淹没，向量召回不到。',
      },
      {
        point: 'BM25 的短板',
        detail:
          'BM25 是稀疏词频匹配，精确词命中强，但完全不懂同义和语义——换个说法就匹配不上，长句噪声大。两者错误模式互补，正是要混的理由。',
      },
      {
        point: 'RRF 融合',
        detail:
          'Reciprocal Rank Fusion 只看每个结果在各路里的**排名**，分数 = sum(1 / (k + rank))，k 常取 60。它无需把不同量纲的分数归一化，简单稳健，把向量 top 和 BM25 top 的并集重新排序。',
      },
      {
        point: 'Rerank 补排序',
        detail:
          '召回（bi-encoder）把 query 和文档**各自独立**编码，快但粗；Cross-encoder 把 (query, doc) **拼一起**过模型算相关性，准但慢。做法是召回宽取 top-50~100，rerank 精排取 top-5，用可控延迟换排序质量。',
      },
      {
        point: '什么时候值得加',
        detail:
          '加 hybrid：查询含精确术语 / 代码 / 编号，或语义召回稳定漏关键块。加 rerank：对最终上下文质量敏感、能容忍多几十到上百毫秒、且召回里有大量似是而非项需要重新排序。简单 FAQ 场景往往两样都不必。',
      },
    ],
    deepDive: [
      {
        heading: '纯向量 vs 混合 vs 混合 + 重排',
        paragraphs: [],
        table: {
          columns: ['维度', '纯向量', 'Hybrid（+BM25）', 'Hybrid + Rerank'],
          rows: [
            ['语义泛化', '强', '强', '最强'],
            ['精确词命中', '弱', '强', '强'],
            ['排序质量', '中', '中高', '高'],
            ['单次延迟', '毫秒', '毫秒（多一路检索）', '+几十~上百 ms（cross-encoder）'],
            ['实现复杂度', '低', '中', '中高'],
            ['适合', '简单语义问答', '术语/代码/编号多', '高精度、可容忍延迟'],
          ],
        },
      },
      {
        heading: 'RRF 为什么用排名而非分数',
        paragraphs: [
          'BM25 分数无上界、余弦相似度在 [-1,1]，直接加权要先各自归一化、还要调权重，敏感且难调。RRF 只用名次，天然对分数分布不敏感，k=60 是个平滑常数让第 1 名不至于碾压后面，鲁棒到几乎不用调，所以成了事实标准。缺点是完全丢掉了分数强度信息。',
        ],
      },
      {
        heading: 'Cross-encoder 的延迟账',
        paragraphs: [
          'bi-encoder 可以离线算好所有文档向量，在线只算一次 query 向量 + 点积，候选百万也能毫秒级。Cross-encoder 没有预计算，每个 (query, doc) 都要完整前向一遍，对 N 个候选就是 N 次推理——这就是为什么只能对召回后的几十条精排。要再快可换「late-interaction」如 ColBERT 或专门的重排模型（bge-reranker 类）。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'RRF 融合两路检索结果',
      code: `def rrf(rank_lists, k=60, top_n=5):
    # rank_lists: {来源名: [doc_id, ...]}，每个列表按相关性从高到低
    scores = {}
    for _src, ranked in rank_lists.items():
        for rank, doc_id in enumerate(ranked, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)  # 只看名次
    return sorted(scores, key=scores.get, reverse=True)[:top_n]

vector_top = ["d3", "d7", "d1", "d9"]      # 向量召回 top（懂语义）
bm25_top   = ["d7", "d5", "d3", "d2"]      # BM25 召回 top（懂精确词）
fused = rrf({"vec": vector_top, "bm25": bm25_top})  # 两路都靠前的胜出

# 可选：对 fused 再上 cross-encoder 精排（延迟换质量）
# from sentence_transformers import CrossEncoder
# ce = CrossEncoder("BAAI/bge-reranker-base")
# final = ce.rank(query, [docs[i] for i in fused])[:5]`,
    },
    followUps: [
      {
        question: 'RRF 的 k 怎么调？',
        answer:
          '经验默认 k=60 对大多数场景够用。k 越小越强调第一名，越大越平滑、各名次差距越不明显。除非你有充分评测数据，不建议瞎调，收益通常不如加一路检索或换 rerank 模型。',
      },
      {
        question: '有了 rerank 还需要 hybrid 吗？',
        answer:
          '需要，它们在不同环节。Hybrid 解决「召回阶段能不能把正确块捞进来」，rerank 解决「捞进来的怎么排得更好」。正确块如果 hybrid 没召回，rerank 再准也无从排起——精排救不了漏召。',
      },
      {
        question: '重排放大延迟，线上怎么扛？',
        answer:
          '只对精排后的少量候选做（几十条）、用轻量 reranker 或 bge-reranker 这类专用小模型、批量并行推理，并把 rerank 放在缓存后面。收益不明显时直接省掉，先靠 hybrid + 调 k 往往就够。',
      },
    ],
  },

  {
    id: 'rag-evaluation-metrics',
    category: 'agent',
    subCategory: 'RAG 检索增强',
    title: 'RAG 效果怎么量化？Context Precision/Recall 和 Faithfulness 各测哪一环？',
    frequency: 'medium',
    tags: ['RAG 评估', 'RAGAS', 'Faithfulness', '离线评测集'],
    tldr: '检索与生成分开测：Context Recall/Precision 测捞全与排序，Faithfulness 测是否忠于上下文，Answer Relevance 测是否切题，用离线集做回归。',
    standardAnswer: [
      {
        point: '指标要分段归因',
        detail:
          'RAG 错可能是「没捞到」也可能是「捞到了没用好」。把指标对应到链路环节：召回率 / 命中率归检索，Faithfulness / Answer Relevance 归生成，才能定位该调切分检索还是调 Prompt 模型。',
      },
      {
        point: '检索类指标',
        detail:
          'Context Recall：标准答案所需的信息，有多大比例真的出现在检索到的上下文里（测漏没漏）。Context Precision：检索到的上下文里有多少是真正相关、且排在前面（测噪声和排序）。两者此消彼长。',
      },
      {
        point: '生成类指标（RAGAS 口径）',
        detail:
          'Faithfulness（忠实度）：答案的每个断言能否由检索到的上下文推出，专抓幻觉。Answer Relevance（答案相关性）：答案是否切题、有没有答非所问或冗余。二者用 LLM 当裁判自动判，不需人工标注每句。',
      },
      {
        point: '离线评测集怎么建',
        detail:
          '构造「问题 + 参考答案 + （尽量有）黄金出处块」三元组，覆盖高频、边角、对抗性、应拒答的问题。可用 LLM 基于真实文档半自动生成 QA，再人工抽检校准。规模从几十条起步、随线上 badcase 持续补充。',
      },
      {
        point: '怎么落地',
        detail:
          '固定评测集做回归：每次改切分 / 模型 / Prompt 都跑一遍四个指标对比，防止「改好一处坏一处」。同时埋线上信号（用户点踩、追问率、人工标注）补离线盲区，离线 + 在线闭环才可信。',
      },
    ],
    deepDive: [
      {
        heading: '指标对应到链路环节',
        paragraphs: [],
        table: {
          columns: ['指标', '测的是', '偏低说明', '优先改'],
          rows: [
            ['Context Recall', '检索捞全没', '漏召', '切分 / 混合检索 / 扩索引'],
            ['Context Precision', '检索排准没、噪声大', '召回多而杂', 'k 值 / Rerank'],
            ['Faithfulness', '答案忠于上下文没', '幻觉', 'Prompt 约束 / 换生成模型'],
            ['Answer Relevance', '答没答题', '跑题 / 冗余', '指令 / 输出模板'],
          ],
        },
      },
      {
        heading: '为什么用 LLM-as-judge',
        paragraphs: [
          'Faithfulness、相关性这类是语义判断，规则写不全。RAGAS 的做法是让裁判模型把答案拆成若干 claim，逐条判能否被上下文支持，再算比例——把主观评价转成可复现的分数。代价是裁判本身有偏差、要花钱、对长答案不稳，所以裁判模型要固定版本、抽人工样本对齐其打分一致性。',
        ],
      },
      {
        heading: '离线集的两个坑',
        paragraphs: [
          '一是数据泄漏：用生成 QA 的同一批文档又当评测，分数虚高，要留从未参与调优的 held-out 集。二是只测「有答案」的题：真实里很多该拒答 / 该澄清，评测集要包含这些负样本，否则模型硬答的幻觉被掩盖，上线才暴露。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'RAGAS 四类指标离线评测（示意）',
      code: `# 依赖 ragas + langchain；dataset 是离线评测集
from ragas import evaluate, Dataset
from ragas.metrics import (
    context_recall, context_precision, faithfulness, answer_relevancy,
)

samples = [
    {"question": "北京今天多少度？",
     "contexts": ["北京今天 26 度，晴"],          # 检索到的块
     "ground_truth": "26 度，晴"},                # 参考答案
    # ... 覆盖高频 / 边角 / 应拒答问题
]

result = evaluate(
    Dataset.from_list(samples),
    metrics=[context_precision, context_recall, faithfulness, answer_relevancy],
)
print(result)  # 每项 0~1；改切分或换模型后重跑对比，做回归门禁

# 思路等价于手写：
# - context_recall: ground_truth 的关键信息有多少能在 contexts 找到
# - faithfulness: 把答案拆成 claims，逐条判能否被 contexts 支持`,
    },
    followUps: [
      {
        question: '没有人工标注的 ground truth 怎么评？',
        answer:
          'Context Precision 和部分 Answer Relevance 可无参考评；Faithfulness 只比对答案和上下文、不需参考答案。真正需要 ground truth 的是 Context Recall。冷启动可用 LLM 基于文档生成参考答案做近似，但要把这类「弱标注」分数和人工标注分开看。',
      },
      {
        question: 'LLM 裁判打分稳定吗？',
        answer:
          '有方差，同一输入多次打分会飘，且偏爱长答案、偏爱自己模型的风格。缓解：固定裁判模型与版本、temperature 调低、关键指标跑多次取均值、定期抽人工对齐样本校验裁判一致性。',
      },
      {
        question: '离线分数高为什么线上还是翻车？',
        answer:
          '离线集不代表线上真实分布——用户问题更口语、更碎、含离线没覆盖的新文档。所以必须叠加线上信号（点踩、追问、人工抽检）持续补离线集，离线是回归门禁、线上是真实分布，缺一不可。',
      },
    ],
  },

  {
    id: 'agent-memory-management',
    category: 'agent',
    subCategory: '工程化与性能',
    title: 'Agent 的记忆怎么管理？短期对话窗口和长期事实库分别存什么、怎么裁剪？',
    frequency: 'high',
    tags: ['记忆管理', '上下文窗口', '摘要', 'token 成本'],
    tldr: '短期是本轮对话窗口，靠滑动窗口加摘要控 token；长期是跨会话事实库，按需向量召回注入。写入看时机、遗忘靠 TTL 去重，核心是别让上下文无限膨胀。',
    standardAnswer: [
      {
        point: '短期 vs 长期',
        detail:
          '**短期**是当前会话上下文：最近若干轮对话 + 本轮工具结果，受模型窗口上限硬约束，直接决定单次成本。**长期**是跨会话持久化的事实（用户偏好、称呼、项目约定），存外部库，用时才召回注入，不常驻窗口。',
      },
      {
        point: '短期裁剪：滑动窗口',
        detail:
          '最简单是保留最近 N 轮 + 系统 Prompt，更早的直接丢。便宜但会「失忆」早期关键信息（用户开头说的约束），适合闲聊或对历史不敏感的任务。',
      },
      {
        point: '短期裁剪：滚动摘要',
        detail:
          '把超出窗口的旧对话交给模型摘要成一段「历史纪要」，放在开头，后面接最近若干轮原文。既压缩 token 又保留要点，是长会话主力方案。代价是摘要会丢细节、且每轮多一次摘要调用。',
      },
      {
        point: '长期：向量召回',
        detail:
          '把每轮 / 每条事实 Embedding 存进向量库，新对话时按当前 query 检索 top-k 相关记忆塞进系统 Prompt。只注入相关的，避免把全部画像硬塞导致窗口爆炸和噪声。',
      },
      {
        point: '写入时机与遗忘',
        detail:
          '写入要判断「值不值得记」：稳定偏好、身份、决策记；临时寒暄、一次性数字不记。遗忘靠去重（同一事实更新而非追加）、TTL / 衰减（过期信息降权）、冲突覆盖（新画像顶替旧的），否则记忆库越堆越乱，反而误导模型。',
      },
    ],
    deepDive: [
      {
        heading: '三种裁剪策略权衡',
        paragraphs: [],
        table: {
          columns: ['策略', '成本', '保真度', '适合'],
          rows: [
            ['滑动窗口', '几乎为 0', '低，早期丢失', '短会话 / 对历史不敏感'],
            ['滚动摘要', '每轮多一次模型调用', '中，细节会糊', '长对话、需保留要点'],
            ['向量召回长期记忆', '存 + 检索一次 Embedding', '相关时高', '跨会话 / 个性化'],
            ['三者组合', '最高', '高', '生产级 Agent 常态'],
          ],
        },
      },
      {
        heading: 'token 成本怎么控',
        paragraphs: [
          '对话式 Agent 每轮都重发整段历史，成本随轮数平方级累积（第 n 轮发 n 轮内容）。控制手段：窗口封顶 + 摘要压缩常驻部分、工具结果先截断 / 摘要再入历史、稳定前缀（系统 Prompt + 工具定义）走 prompt cache 命中。长会话不设上限迟早爆窗口且烧钱。',
        ],
      },
      {
        heading: '记忆写入是易错点',
        paragraphs: [
          '「什么都记」等于没记——检索时噪声淹没信号。合理做法是设一个轻量判断（规则或一次小模型调用）只沉淀可复用的稳定事实，并给每条带来源和时间戳，便于冲突时新覆旧、便于审计。敏感信息（密码、token）绝不能进长期记忆，符合脱敏要求。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '短期窗口裁剪 + 长期向量召回',
      code: `import tiktoken

enc = tiktoken.encoding_for_model("gpt-4o-mini")
def n_tokens(text):  # 按 token 而非条数控窗口，更贴近真实成本
    return len(enc.encode(text))

def trim_recent(messages, budget=3000):
    kept, used = [], 0
    for m in reversed(messages):  # 从最近往前装到预算为止
        cost = n_tokens(m["content"])
        if used + cost > budget:
            break
        kept.append(m); used += cost
    return list(reversed(kept))

# 长期记忆：只沉淀稳定事实，按需召回而非全量塞
class MemStore:
    def __init__(self, embed_fn):
        self.embed = embed_fn
        self.items = []  # [(vec, text, ts)]
    def remember(self, text, ts):
        if not text:  # 写入前应由判断层过滤寒暄
            return
        self.items.append((self.embed(text), text, ts))
    def recall(self, query, k=3):
        q = self.embed(query)
        scored = sorted(self.items, key=lambda it: cosine(q, it[0]), reverse=True)
        return [t for _, t, _ in scored[:k]]  # 只注入相关的几条

def build_prompt(query, history, mem):
    relevant = mem.recall(query)  # 长期记忆按需取
    sys = "已知用户事实:" + " / ".join(relevant)
    return [{"role": "system", "content": sys}] + trim_recent(history)`,
    },
    followUps: [
      {
        question: '摘要什么时候触发，全摘要还是增量？',
        answer:
          '当历史逼近预算阈值才触发，不必每轮。增量摘要更省：只把「刚被移出窗口的旧轮」并入已有纪要，而非每次重摘全部历史；但增量会误差累积，定期做一次全量重摘纠偏。',
      },
      {
        question: '长期记忆和 RAG 有什么区别？',
        answer:
          '机制几乎相同（Embedding + 向量召回），差别在数据来源和生命周期：RAG 检索静态知识库文档，长期记忆检索的是与该用户交互中动态产生、会随时间更新 / 遗忘的事实。可以理解为「记忆 = 持续增长的个性化 RAG」。',
      },
      {
        question: '两条记忆冲突了怎么办？',
        answer:
          '带时间戳做「新覆旧」，同主题保留最新；写入时做去重 / 合并（同义事实更新计数而非新增两条）。若无法判定谁对，宁可显式标注冲突、让模型向用户确认，也别静默注入一条可能错的。',
      },
    ],
  },

  {
    id: 'sse-streaming-ttft',
    category: 'agent',
    subCategory: '工程化与性能',
    title: 'SSE 流式输出怎么做、断线怎么重连？首 token 延迟（TTFT）有哪几个优化抓手？',
    frequency: 'high',
    tags: ['SSE', '流式输出', 'TTFT', '结构化输出'],
    tldr: 'SSE 是服务端单向逐块推送的流式协议，按 id/data 分块、靠 Last-Event-ID 断线续传；首 token 延迟靠精简提示、尽早首包、选低延迟模型压低。',
    standardAnswer: [
      {
        point: 'SSE 是什么',
        detail:
          '一种基于 HTTP 长连接的服务器推送协议，响应头 `Content-Type: text/event-stream`，服务端持续写一个个事件块，浏览器用 EventSource 原生接收。比 WebSocket 轻，适合「模型一个字一个字往外吐」这种单向流。',
      },
      {
        point: '协议格式',
        detail:
          '每个事件由若干字段行组成：`data: <内容>`、可选 `event: <类型>`、`id: <游标>`，块与块之间用**空行**分隔，客户端收到空行才认为一个事件结束。多行 data 要拆成多个 `data:` 行，前端再拼回。',
      },
      {
        point: '断线重连',
        detail:
          'EventSource 会自动重连，并在请求头带上 `Last-Event-ID`（上次收到的最后一条 id）。服务端据此从该游标之后续推，而不是从头重来——所以要给事件编可定位的 id，并在服务端保留一段可重放缓冲。',
      },
      {
        point: 'TTFT 优化抓手',
        detail:
          'TTFT = 从收请求到吐第一个 token 的时间，是体感延迟。抓手：精简 / 缓存 Prompt（prefill 越短、prompt cache 命中越快）、尽早 flush 首包（别攒够一批再发）、选 TTFT 更低的模型、命中服务端 KV cache、避免在首 token 前做同步重活（鉴权 / 大检索放并行）。',
      },
      {
        point: '流式下做结构化输出',
        detail:
          '完整 JSON 没生成完是不可解析的，不能等全量。做法：前端对 JSON token 流做**增量解析**（partial JSON parser），每凑出一个完整字段就渲染；或让模型先把答案按定长小 JSON / JSONL 逐行吐，每行是合法对象；或干脆先吐纯文本再补结构。',
      },
    ],
    deepDive: [
      {
        heading: 'SSE vs WebSocket vs 轮询',
        paragraphs: [],
        table: {
          columns: ['维度', 'SSE', 'WebSocket', '轮询'],
          rows: [
            ['方向', '服务器 → 客户端单向', '双向', '客户端单向请求'],
            ['协议', '普通 HTTP', '独立 ws 协议升级', 'HTTP'],
            ['断线重连', '原生 Last-Event-ID 自动', '需自己实现', '天然每次新请求'],
            ['适合', 'LLM token 流', '实时协作、双向', '低频状态查询'],
            ['开销', '低', '较高', '冗余请求多、延迟大'],
          ],
        },
      },
      {
        heading: 'TTFT 与吞吐的取舍',
        paragraphs: [
          'TTFT 由 prefill（处理整段 prompt）决定，token 间延迟（ITL）由 decode 决定。长 prompt 首包慢；批量大时 decode 吞吐高但单请求 ITL 可能变差。批式 / 攒 token 会拉高 TTFT 换吞吐，流式体验要求小批次、尽早逐 token flush。模型选型上，小模型和 MoE 激活少的那类 TTFT 通常更低。',
        ],
      },
      {
        heading: '工程上的坑',
        paragraphs: [
          '反向代理（Nginx）默认会缓冲响应，导致 SSE「卡住再一大段吐出」，要关 buffering 并设 `X-Accel-Buffering: no`。Nginx 默认读超时也会掐断长连接，要调大。心跳：定期发注释行 `: ping` 防止中间代理因空闲断连，且不触发事件解析。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'FastAPI SSE 流式 + 首包尽快 flush',
      code: `from fastapi.responses import StreamingResponse
from fastapi import FastAPI, Request

app = FastAPI()

@app.get("/chat")
async def chat(request: Request, q: str, last_event_id: int = 0):
    async def gen():
        # 断线重连：客户端带 Last-Event-ID，从该游标之后续推而非重头
        for n, chunk in enumerate(stream_model(q), start=last_event_id + 1):
            # 每个事件：id + data 字段行 + 一个空行（前端按空行判定事件结束）
            yield f"id: {n}\\ndata: {chunk}\\n\\n"
    headers = {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",  # 关 Nginx 缓冲，否则首包被攒住
    }
    return StreamingResponse(gen(), headers=headers)

def stream_model(q):  # 尽早产出，不要等模型全生成完
    for tok in call_llm_stream(q):
        yield tok.replace("\\n", "\\ndata: ")  # 多行内容拆成多 data 行`,
    },
    followUps: [
      {
        question: 'Last-Event-ID 重连时服务端怎么不重复也不漏？',
        answer:
          '给每个事件一个单调 id（序号或 offset），服务端为每个流保留一段有界重放缓冲。重连读 `Last-Event-ID`，从 id+1 继续发。缓冲区外的过期段要么补一条「请重新发起」的同步事件，不能假装能续——这是有界内存和精确续传的折中。',
      },
      {
        question: '流式中途报错怎么通知前端？',
        answer:
          '发一个独立的错误事件而不是直接断连接，例如 `event: error\\ndata: {"code":"upstream_timeout"}\\n\\n`，前端在 onerror / 按 event 类型分支处理，能重试或提示，而不会把错误体当成正常 token 渲染进答案。',
      },
      {
        question: '为什么要关代理缓冲、发心跳？',
        answer:
          'Nginx 默认缓冲响应会破坏「逐 token 流出」，必须 `X-Accel-Buffering: no`。长连接若长时间无输出，中间设备会按空闲超时断开，定期发注释行心跳 `: ping` 保持连接活跃，且注释行不会触发前端事件处理。',
      },
    ],
  },

  {
    id: 'agent-cost-budget',
    category: 'agent',
    subCategory: '工程化与性能',
    title: 'Agent 的成本与延迟怎么做工程化治理？模型分级路由、Prompt Caching、结构化输出、预算熔断各管哪一段？',
    frequency: 'medium',
    tags: ['成本治理', '模型路由', 'Prompt Caching', '结构化输出', '预算熔断'],
    tldr: '按「能省则省、能挡则挡」治理：模型分级路由把简单活压给小模型，Prompt Caching 命中稳定前缀降 prefill，结构化/受限解码砍无效 token，超时与预算熔断兜住失控轨迹，再靠 per-step 归因定位真凶。',
    standardAnswer: [
      {
        point: '模型分级路由',
        detail:
          '用一个便宜模型或规则做前置分诊：意图分类、简单问答、格式化交给小模型，只有复杂推理、长链规划才升级到强模型。关键是写清「升级判据」——小模型置信度低、工具连续失败、步数超阈值才升，而不是每步都用最贵模型，成本常能降数倍。',
      },
      {
        point: 'Prompt Caching 命中条件',
        detail:
          '多数厂商按前缀缓存，命中要求从开头起有一段完全一致的稳定前缀（系统 Prompt + 工具定义 + few-shot 放最前且不动），长度要过门槛（如 OpenAI ≥1024 token）且在 TTL 内再次请求。易变内容（用户输入、时间戳）务必放最后，前缀一变整段 miss。',
      },
      {
        point: '结构化输出 / 受限解码',
        detail:
          '用 JSON Schema、response_format 或 function calling 约束解码，模型逐 token 受语法约束，少吐自然语言啰嗦和无效格式 token，也免掉解析失败再重试的浪费。对分类、抽取这类固定输出尤其省；但约束过强（海量枚举、深层 schema）本身也吃 prefill，要权衡。',
      },
      {
        point: '超时与预算熔断',
        detail:
          '单次调用设超时 + 重试上限（指数退避），整条轨迹设 token / 步数 / 墙钟 / 花费上限，任一触顶立刻收尾返回部分结果而非放任烧钱。ReAct 用 max_steps、图用 recursion_limit，再加累计花费记账，超限时让模型基于已有 Observation 总结。',
      },
      {
        point: '观测与归因',
        detail:
          '治理前提是度量：按 trace 记录每步用的模型、输入输出 token、缓存命中数、耗时和花费，才能定位是「哪段链路贵或慢」。没有 per-step 归因只能整体瞎调，往往优化错地方——多数 Agent 成本其实堆在反复重发的历史，而非单次生成。',
      },
    ],
    deepDive: [
      {
        heading: '四个抓手分别作用在哪一段',
        paragraphs: ['先分清省的是 prefill、decode 还是重试浪费，才知道某个手段到底动没动到你的瓶颈。'],
        table: {
          columns: ['手段', '主要省 / 控什么', '生效前提', '失效表现'],
          rows: [
            ['模型分级路由', '强模型调用次数与单价', '任务能被便宜模型判对难度', '误判把简单题升贵模型，反更贵'],
            ['Prompt Caching', '重复前缀的 prefill 费用与 TTFT', '稳定前缀够长且不动、在 TTL 内', '前缀掺入时间戳，每轮全 miss'],
            ['结构化输出', '无效/啰嗦 token、解析重试', '输出形态本身可固定', 'schema 过重，约束也吃 prefill'],
            ['超时 / 预算熔断', '单条失控轨迹的总花费', '有累计记账与硬上限', '只设单次超时不设轨迹上限，仍会烧穿'],
          ],
        },
      },
      {
        heading: '成本为什么是平方级累积',
        paragraphs: [
          '对话式 Agent 每轮都重发整段历史，第 n 轮要付前 n 轮的输入 token，总量随轮数近似平方增长，这才是大头而非「生成慢」。缓存能救回一部分：稳定前缀命中后只按折扣计费、还能压低 TTFT。但历史里的工具返回若原样塞回，会既涨成本又摊薄注意力，先摘要或截断再入历史更划算。',
        ],
      },
      {
        heading: '熔断触发后怎么优雅降级',
        paragraphs: [
          '别把「达到预算」直接抛成报错。合理做法：命中上限时基于已收集的 Observation 强制让模型出一版「部分结论 + 未完成项」，明确标注是预算截断；同时把这条轨迹打上标记回流到离线集，用来判断是该提预算、还是该改 Prompt 让它更省步收敛。超时与熔断是刹车，不是终点。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '分级路由 + 缓存友好布局 + 预算熔断（示意）',
      code: `from openai import OpenAI

client = OpenAI()

# 杠杆1 Prompt Caching：稳定前缀放最前且不动，易变内容放最后（前缀一插时间戳就全 miss）
SYSTEM = "你是编排器。" + "固定的工具与约束说明。" * 120  # 够长才过缓存门槛（示意）

# 杠杆2 分级路由：高置信/短输入走小模型，低置信或超长才升级到贵模型
def pick_model(user, conf):
    return "gpt-4o" if (conf < 0.6 or len(user) > 800) else "gpt-4o-mini"

# 杠杆4 预算/步数熔断：任一触顶就收尾返回部分结果，不放任烧钱
class Budget:
    def __init__(self, cap_usd=0.5, max_steps=10):
        self.cap, self.max_steps, self.steps, self.spent = cap_usd, max_steps, 0, 0.0
        self.price = {"gpt-4o-mini": (0.15, 0.6), "gpt-4o": (2.5, 10.0)}  # $/百万 token（示意价）
    def charge(self, m, pin, pout):
        a, b = self.price[m]
        self.spent += pin * a / 1e6 + pout * b / 1e6
    def exhausted(self):
        return self.steps >= self.max_steps or self.spent >= self.cap

def run(user, conf):
    b = Budget()
    msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}]
    model = pick_model(user, conf)
    if b.exhausted():  # 熔断：基于已有信息给结论而非报错
        return "已达预算/步数上限，这是部分结论"
    # 杠杆3 结构化输出：response_format 受约束解码，省啰嗦 token（工具往返见 function-calling 题）
    r = client.chat.completions.create(
        model=model, messages=msgs, response_format={"type": "json_object"},
    )
    u = r.usage
    b.charge(model, u.prompt_tokens, u.completion_tokens)
    b.steps += 1
    cached = getattr(getattr(u, "prompt_tokens_details", None), "cached_tokens", 0)
    print(f"model={model} cached={cached} spent={b.spent:.4f}")  # 观测：per-step 归因
    return r.choices[0].message.content`,
    },
    followUps: [
      {
        question: 'Prompt Caching 命中率怎么看，为什么有时不命中？',
        answer:
          '看返回里 usage.prompt_tokens_details.cached_tokens（有缓存的输入 token 数）算命中率。不命中常见原因：前缀没到最小长度门槛、易变内容（时间、用户 id）被放进了开头破坏了稳定前缀、或距上次请求超过 TTL。修法是重排消息把不变的部分全部前移。',
      },
      {
        question: '分级路由会不会把简单题误判成难题，反而更贵？',
        answer:
          '会，这是路由的固有风险。缓解：判据保守——拿不准就倾向小模型先试、失败或不达标再升级（带 retry-escalation），而非一上来猜难题；并持续用线上结果校准分诊模型，把误升率当指标盯。路由本身那次调用也要算进成本，别省的钱不够付分诊费。',
      },
      {
        question: '预算熔断触发后，给用户的体验怎么处理？',
        answer:
          '不要抛错或空回。基于已完成的步骤返回「部分结论 + 明确标注哪些没做完、因预算截断」，并给一个「继续/提高上限」的出口；同时把这条超限轨迹留档，用来判断是该加预算还是该优化让它更省步收敛。熔断是止损，交付仍要完整可解释。',
      },
    ],
  },
]
