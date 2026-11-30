/** 05 场景设计与手撕模板 */
export default [
  {
    id: 'agent-streaming-backend',
    category: 'design',
    subCategory: '系统设计',
    title: '设计一个高并发的 Agent 流式对话后端，从接入到可观测性怎么分层？',
    frequency: 'high',
    tags: ['系统设计', '流式对话', 'SSE', 'WebSocket', '架构分层'],
    tldr: 'token 流用 SSE 转发、控制信令走 WebSocket；上下文 Redis 热 + 数据库冷；模型调用经带信号量的连接池与排队；断线靠 Last-Event-ID 续传；按用户与租户限流；全链路 trace id 贯穿。',
    standardAnswer: [
      {
        point: '接入层选型',
        detail:
          '以服务端推送 token 为主的场景选 SSE：它就是普通 HTTP，走 `text/event-stream`，浏览器 `EventSource` 自带断线重连，经网关/HTTP2 无障碍。需要频繁上行交互（打断、语音、多模态）才上 WebSocket。一个务实的组合是下行 SSE、上行普通 POST。',
      },
      {
        point: '会话与上下文',
        detail:
          '分层存：Redis 放当前会话最近 N 轮与滚动摘要，亚毫秒读；MySQL/PostgreSQL 存完整历史、计费与审计；向量库存 RAG 语料。上下文窗口快满时做「滑动窗口 + 摘要压缩」，而不是无限拼历史，否则 token 成本和延迟一起爆炸。',
      },
      {
        point: '模型调用池与排队',
        detail:
          '每个模型一条异步连接池 + 令牌桶，超出的请求进优先级队列而不是直接打上游。请求按租户分桶，避免一个大户挤占全部并发。上游并发是硬约束，池子大小要贴着厂商给的限流配置，不能靠 `gather` 裸发。',
      },
      {
        point: '流式转发与续传',
        detail:
          '每会话维护一个有界事件队列做扇出，并保留一段环形缓冲记录已发事件的序号。客户端带 `Last-Event-ID` 重连时先补发漏掉的片段再追新流；空闲时发 `: ping` 心跳防代理切断；队列有形成背压，慢客户端不会撑爆内存。',
      },
      {
        point: '限流与可观测',
        detail:
          '双维度配额：按用户限次数、按模型限 token/秒，命中 429 转排队或降级。全链路一个 trace id 串起「接入→排队→上游→落库」，指标至少埋 TTFT（首 token 延迟）、TBT（token 间隔）、上游错误率、队列积压深度，并把这些作为告警项。',
      },
    ],
    deepDive: [
      {
        heading: '接入层：SSE 还是 WebSocket',
        paragraphs: ['选型看「是否需要高频上行」和「基础设施能不能干净地跑 Upgrade」，而不是看哪个更先进：'],
        table: {
          columns: ['维度', 'SSE', 'WebSocket'],
          rows: [
            ['方向', '服务端单向推送', '双向全双工'],
            ['协议', '普通 HTTP，`text/event-stream`', '需要 Upgrade 握手，独立协议'],
            ['断线续传', '原生 `Last-Event-ID` 自动补发', '要自己实现序号与重连逻辑'],
            ['基础设施', '网关/HTTP2 无障碍', '代理要透传 Upgrade 并处理心跳'],
            ['典型场景', 'token 流式输出为主', '语音、打断、实时协同'],
          ],
        },
      },
      {
        heading: '上下文存储的热冷分层',
        paragraphs: ['把「正在对话的」和「归档检索的」分开，成本和延迟都能压住：'],
        table: {
          columns: ['存储', '角色', '放什么', '延迟/成本'],
          rows: [
            ['Redis', '热数据', '最近 N 轮 + 滚动摘要', '亚毫秒，内存贵'],
            ['MySQL/PG', '持久化', '完整历史、计费、审计', '毫秒级，可久存'],
            ['向量库', '检索材料', '文件切片、RAG 召回语料', '便宜，按需召回'],
            ['进程内 LRU', '临时缓冲', 'token 合并、去抖', '最快，重启即失'],
          ],
        },
      },
      {
        heading: '分层结构与关键取舍',
        paragraphs: [
          '自上而下分五层：**网关/鉴权 → 接入（SSE）→ 编排（排队+池）→ 上游模型 → 存储/可观测**。编排层是核心：它把「用户的突发」和「上游的稳定并发」解耦，让限流、降级、重试集中在一处，而不是散落在每个 handler。',
          '多实例下 SSE 连接是有状态的，要么用会话粘滞（sticky）把同一 `conv` 固定到一个节点，要么把事件缓冲外置（Redis Stream / NATS），任意节点都能续传——后者更抗节点重启，但要多一次网络跳。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'FastAPI SSE：扇出队列 + Last-Event-ID 续传 + 心跳',
      code: `import asyncio
import json
from collections import defaultdict

from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse

# 会话 -> 每个在线连接的订阅队列，模型 token 经队列扇出到各连接
_subs: dict[str, list["asyncio.Queue"]] = defaultdict(list)
# 会话 -> 已发事件环形缓冲，断线按 Last-Event-ID 补发
_replay: dict[str, list[tuple[int, str]]] = defaultdict(list)


async def stream(request: Request, conv: str):
    last = int(request.headers.get("Last-Event-ID", 0))
    q: asyncio.Queue = asyncio.Queue(maxsize=256)  # 有界 -> 慢客户端产生背压
    _subs[conv].append(q)
    try:
        for eid, data in _replay[conv]:            # 1. 先补发断线期间漏掉的事件
            if eid > last:
                yield f"id: {eid}\\ndata: {data}\\n\\n"
        while True:
            if await request.is_disconnected():    # 2. 客户端断开立即退出，防连接泄漏
                return
            try:
                evt = await asyncio.wait_for(q.get(), timeout=15)
            except asyncio.TimeoutError:
                yield ": ping\\n\\n"                 # 3. 心跳，防代理按空闲超时切断
                continue
            eid, payload = evt
            _replay[conv].append(evt)
            if len(_replay[conv]) > 512:           # 4. 缓冲有界，内存不无限增长
                _replay[conv].pop(0)
            yield f"id: {eid}\\ndata: {json.dumps(payload, ensure_ascii=False)}\\n\\n"
    finally:
        _subs[conv].remove(q)


app = FastAPI()


@app.get("/chat/stream/{conv}")
async def chat(conv: str, request: Request):
    return StreamingResponse(
        stream(request, conv),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache"},
    )`,
    },
    followUps: [
      {
        question: '十万并发长连接，单节点撑不住怎么办？',
        answer:
          '瓶颈是连接数与内存而非 CPU。横向扩容接入层（每节点几万连接，调 `ulimit`/epoll），把会话与事件缓冲外置到 Redis Stream 或 NATS，让任意节点都能续传；网关层做连接数与速率限流，避免单租户打满。',
      },
      {
        question: '上游模型慢，会不会把事件循环卡住？',
        answer:
          '只要调用是 `await httpx` 这种真异步就不会——等待时线程已让出。会卡的是同步 SDK 或重 CPU 后处理，那种要 `asyncio.to_thread` 丢线程池或拆独立进程，且给每次上游调用设超时，否则一个慢响应会占住一个排队名额。',
      },
      {
        question: 'SSE 和 WebSocket 能不能都用，按场景切？',
        answer:
          '能，且推荐。默认 SSE 覆盖纯文本流式（成本最低、续传免费）；只在确实需要高频上行（实时打断、语音、协同）的会话升级到 WebSocket。用同一套事件模型和 `Last-Event-ID` 语义，前端切换时续传逻辑不变。',
      },
    ],
  },

  {
    id: 'llm-ratelimit-degrade-idempotency',
    category: 'design',
    subCategory: '系统设计',
    title: 'LLM 调用链怎么做限流、降级和幂等，避免重复扣费和雪崩？',
    frequency: 'high',
    tags: ['限流', '降级', '幂等', '指数退避', '令牌桶'],
    tldr: '限流用令牌桶兼顾速率与突发、按用户和模型双维度配额；上游 429/超时用指数退避加 jitter 重试；带幂等键保证重试不重复扣费；扛不住时逐级降级到小模型或语义缓存。',
    standardAnswer: [
      {
        point: '限流算法',
        detail:
          '固定窗口会在窗口切换瞬间放行两倍流量，不适合调用上游。优先令牌桶：平均速率稳定又能容忍受控突发；要平滑保护脆弱下游时用漏桶。配额落在 Redis 上以支持多实例共享计数。',
      },
      {
        point: '多维度配额',
        detail:
          '至少两个维度：**按用户**（每租户每分钟请求数 + 每日 token 上限，做公平与计费）和**按模型**（全局贴着厂商给的 RPM/TPM，防止把上游额度打穿）。任一维度超限就排队或返回 429，而不是硬打上游。',
      },
      {
        point: '退避重试',
        detail:
          '只对可恢复错误（429、超时、5xx）重试，用指数退避 `base * 2^n` 并封顶，再叠加 jitter（随机抖动）打散并发请求同时醒来造成的「惊群」峰值。设最大次数，超了就转降级，绝不无限重试。',
      },
      {
        point: '幂等键',
        detail:
          '重试或用户重复点击会让同一请求打多次上游，产生重复扣费。给每次调用一个客户端生成的 `Idempotency-Key`，服务端把「键→结果」短暂存起来，命中就直接返回旧结果、不再计费。键要落在事务边界内写回，避免写成功但结果丢失。',
      },
      {
        point: '降级策略',
        detail:
          '按代价逐级退：大模型超时/不可用 → 切小模型或备用厂商；配额耗尽 → 命中语义缓存返回相似旧答；全链路故障 → 返回排队或兜底话术。每级都记录降级原因，健康检查通过后自动切回。',
      },
    ],
    deepDive: [
      {
        heading: '四种限流算法对比',
        paragraphs: ['选算法就是选「对突发和边界的容忍度」：'],
        table: {
          columns: ['算法', '突发容忍', '边界突跳', '复杂度', '典型场景'],
          rows: [
            ['固定窗口', '中', '切换瞬间可 2 倍', '低', '粗粒度计数'],
            ['滑动窗口', '较好', '基本无', '中', '按分钟限次'],
            ['令牌桶', '允许受控突发', '无', '中', 'LLM 上游限速'],
            ['漏桶', '平滑强制恒速', '无', '中', '保护脆弱下游'],
          ],
        },
      },
      {
        heading: '退避重试与惊群',
        paragraphs: [
          '没有 jitter 的指数退避会让同一时刻被拒的成千上万请求**在相同时间点集体重试**，把上游再次打崩（retry storm）。加 jitter 后重试在窗口内均匀铺开。封顶时间（如 8s）防止等待无限膨胀，重试预算（如最多占正常流量 10%）防止重试本身成为主要负载。',
        ],
      },
      {
        heading: '降级链路',
        paragraphs: ['降级是有序退让，不是随便兜底，每一级都对应明确的触发条件和代价：'],
        table: {
          columns: ['触发条件', '降级动作', '代价', '恢复方式'],
          rows: [
            ['上游 429', '指数退避 + jitter 重试', '延迟上升', '令牌恢复'],
            ['大模型超时/不可用', '切小模型或备用厂商', '质量下降', '健康检查探活'],
            ['配额耗尽', '命中语义缓存返回旧答', '新鲜度下降', '配额窗口重置'],
            ['全链路故障', '返回排队 / 兜底话术', '体验受损', '上游恢复'],
          ],
        },
      },
      {
        heading: '幂等为什么防重复扣费',
        paragraphs: [
          '扣费和上游调用不是原子操作：上游成功但本地扣费写回前进程崩溃，客户端重试 → 再次扣费。解法是「先以 `Idempotency-Key` 占位记录，调用成功后置为完成，重试时见占位即等待/返回，见完成即直接返回」，把「键→结果」的写入放进数据库事务，保证要么一次都不算、要么只算一次。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '令牌桶限流 + 指数退避 jitter + 幂等 + 降级',
      code: `import asyncio
import random
import time
import uuid


class TokenBucket:
    # 令牌桶：平均速率稳定又允许短时突发，不会像固定窗口在边界翻倍放行
    def __init__(self, rate: float, capacity: float):
        self.rate = rate
        self.capacity = capacity
        self.tokens = capacity
        self.updated = time.monotonic()

    def take(self, n: float = 1.0) -> bool:
        now = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (now - self.updated) * self.rate)
        self.updated = now
        if self.tokens >= n:
            self.tokens -= n
            return True
        return False


# 幂等表：同一 idempotency-key 只产生一次结果，重试命中直接返回旧值
_idempotent: dict[str, str] = {}


async def call_llm(key: str, bucket: TokenBucket,
                   model: str = "gpt-large", times: int = 4) -> str:
    if key in _idempotent:            # 重复请求 -> 直接返回，绝不重复扣费
        return _idempotent[key]
    for attempt in range(times):
        while not bucket.take():      # 限流：等令牌，而不是无限重试打爆上游
            await asyncio.sleep(0.05)
        try:
            if attempt < 2:           # 模拟前两次上游超时
                raise TimeoutError("upstream timeout")
            result = f"reply::{model}"
        except TimeoutError:
            if attempt == times - 1:  # 次数用尽 -> 兜底话术而不是继续打
                return f"fallback::{model}"
            if attempt == 1:          # 连续超时 -> 降级到小模型
                model = "gpt-mini"
            delay = min(8.0, 0.5 * (2 ** attempt))
            delay *= random.uniform(0.5, 1.0)  # jitter：打散并发重试的惊群
            await asyncio.sleep(delay)
    _idempotent[key] = result         # 成功后写回幂等表
    return result


if __name__ == "__main__":
    async def main():
        bucket = TokenBucket(rate=50, capacity=50)
        k = str(uuid.uuid4())
        r1 = await call_llm(k, bucket)
        r2 = await call_llm(k, bucket)        # 同键 -> 命中幂等表，不再调用
        assert r1 == r2 == "reply::gpt-mini"
        print("idempotent hit:", r1 == r2, "| result:", r1)
    asyncio.run(main())`,
    },
    followUps: [
      {
        question: '令牌桶和漏桶到底选哪个？',
        answer:
          '要让上游「平均稳、峰值能扛」选令牌桶——桶里攒的令牌允许突发，契合对话流量的峰谷。要「严格恒定速率保护一个脆弱下游」选漏桶——它强制匀速流出。LLM 上游既有限流又有突发容忍，令牌桶更常用。',
      },
      {
        question: '幂等键存在哪，TTL 多久？',
        answer:
          '存 Redis，TTL 覆盖「客户端可能的重试窗口 + 时钟偏差」，通常几分钟到几十分钟；扣费类要同时落一张幂等记录表（数据库事务内），Redis 只作加速。键由客户端生成并随请求重试保持不变，服务端不能每次重新生成。',
      },
      {
        question: '多个实例各自一个令牌桶，限流不就失效了？',
        answer:
          '会超发，单进程桶只在本地有效。多实例要么把桶搬到 Redis（Lua 脚本保证原子），要么用网关层做集中限流，要么按实例数把全局配额均分（每实例 capacity = total/N），各有取舍：Redis 准确但有网络跳，均分简单但弹性扩缩容时要重算。',
      },
    ],
  },

  {
    id: 'enterprise-rag-indexing',
    category: 'design',
    subCategory: '系统设计',
    title: '企业内部知识库的 RAG，索引与更新链路怎么设计，权限隔离和文档增删不改脏向量库？',
    frequency: 'high',
    tags: ['RAG', '多租户', '索引设计', '向量库', '系统设计'],
    tldr: '真身在对象存储+元数据库，向量库是可重建的派生存储；租户隔离默认元数据预过滤、合规租户物理分库；更新靠版本号幂等、删除先软删 tombstone；脏了或换模型走蓝绿别名重建；golden set + 零命中率 + 按租户成本监控上线。',
    standardAnswer: [
      {
        point: '整体链路',
        detail:
          '主链路五段：采集、解析切片、embedding、双写向量库与元数据库、检索服务。先摆正位置：真相源永远是对象存储加元数据库，向量库是派生缓存，任何时候都能从源头重建——后面更新、删除、重建的设计全部建立在这个前提上。',
      },
      {
        point: '多租户与权限隔离',
        detail:
          '权限分两层：租户硬隔离与租户内文档级 ACL。默认元数据过滤：向量 payload 存 `tenant_id` 与 `acl`，检索时用布尔条件 pre-filter；合规要求硬的租户升级为物理分库。权限不能烧进向量本体，否则改一次权限就要全量重灌。',
      },
      {
        point: '增量更新与删除',
        detail:
          '更新带单调版本号 `rev`：新版本到达覆盖同 id 切片，晚到的旧版本一律丢弃，重试与乱序消息天然幂等。删除走两段式：先软删（tombstone）让检索层立刻过滤，低峰再物理清除。不用「先删后写」，那个窗口期就是脏数据与漏召回的来源。',
      },
      {
        point: '重建策略',
        detail:
          '两种情况必须重建：tombstone 比例持续上升，或更换 embedding/切片模型（新旧向量不兼容）。走蓝绿：新 collection 全量灌入、golden set 验证达标后原子切别名，旧库保留 7 天随时回滚；切换期间增量事件双写两边，避免丢写。',
      },
      {
        point: '质量与成本监控',
        detail:
          '质量两条线：离线在 golden set 评 Recall@k 与 nDCG，线上盯零命中率、top-1 置信度、采纳率。成本按租户核算：embedding 调用量、向量存储规模、检索 P95。零命中率突涨多半是链路脏了，先查版本切换时间与 tombstone 比例。',
      },
    ],
    deepDive: [
      {
        heading: '元数据过滤 vs 物理分库',
        paragraphs: ['隔离粒度一旦定了，更新与运维方案都跟着定：过滤省成本但共享故障域，分库隔离强但每租户一套开销：'],
        table: {
          columns: ['维度', '元数据过滤（单库）', '租户 namespace/collection', '物理分库（每租户独立集群）'],
          rows: [
            ['隔离强度', '依赖过滤条件正确，配错可能越权', '检索入口天然隔离', '最强，故障与越权都不跨租户'],
            ['运维成本', '最低，一套集群统一扩缩', '中，collection 数量随租户涨', '高，每租户一套管道与监控'],
            ['跨租户检索', '天然支持（全局搜索场景）', '要跨 collection 扇出聚合', '基本不可行'],
            ['权限变更代价', '只改 ACL 表，秒级生效', '同左', '同左'],
            ['噪声影响面', '大租户流量会挤占共享资源', '可按 collection 限额', '完全隔离'],
            ['适用场景', '默认选择，覆盖大多数公司', '头部大租户、SLA 分级', '金融/医疗等强合规租户'],
          ],
        },
      },
      {
        heading: '更新一致性：版本号、tombstone、别名',
        paragraphs: [
          '向量库不脏的关键是把「文档变更」变成单调版本事件流：解析与切片全部完成后才发布 `doc_id + rev`，消费端只接受 `rev >=` 当前版本的写入——消息重试、乱序、重复消费全部幂等，不需要分布式锁，也不需要「先删旧再写新」。',
          '删除与更新走同一条事件流：`doc_deleted` 只打 tombstone 标记，检索层立即过滤，管理后台仍可见；物理删除与索引段合并交给向量库的 compaction 或夜间批任务。删除比例（tombstone 数 / 总 chunk 数）本身就是一个运维指标，超阈值就触发蓝绿重建。',
        ],
      },
      {
        heading: '监控分层：质量、链路、成本',
        paragraphs: ['上线后不能靠人工抽查，指标分四层，每项异常都对应明确的排查动作而不是干看大盘：'],
        table: {
          columns: ['层', '指标', '异常信号', '排查动作'],
          rows: [
            ['离线评测', 'golden set 上的 Recall@k / nDCG', '重建或换模型后掉分', '对比切片参数、模型版本，必要时回滚别名'],
            ['线上代理', '零命中率、top-1 置信度、采纳率', '零命中率突涨', '查新文档摄取失败与版本切换记录'],
            ['链路健康', '摄取 lag、tombstone 比例、collection 大小', 'tombstone 比例 > 20%', '触发 compaction 或蓝绿重建'],
            ['成本', '每租户 embedding 量、存储、检索 P95', '某租户 token 量翻倍', '查询改写缓存、限制 rerank 候选数'],
          ],
        },
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'RAG 索引骨架：版本号幂等 upsert + 软删过滤 + 租户/ACL 预过滤 + 蓝绿切换',
      code: `from dataclasses import dataclass


@dataclass
class Chunk:
    chunk_id: str
    doc_id: str
    rev: int                # 文档版本号：每次变更递增，晚到的旧版本一律丢弃
    tenant: str
    acl: frozenset[str]     # 可读组：检索时 join 最新权限，不烧进向量本体
    deleted: bool = False   # 软删标记（tombstone）：检索层立刻过滤


class RAGIndex:
    # 向量库定位是派生存储：真相源在对象存储+元数据库；collection 别名充当蓝绿开关

    def __init__(self) -> None:
        self._cols: dict[str, dict[str, Chunk]] = {"blue": {}}
        self.serving = "blue"            # 当前对外服务的 collection，切换=一次赋值

    def upsert(self, chunks: list[Chunk]) -> None:
        col = self._cols[self.serving]
        for c in chunks:                 # 乱序/重复消费幂等：只接受 rev >= 当前版本
            old = col.get(c.chunk_id)
            if old is None or c.rev >= old.rev:
                col[c.chunk_id] = c

    def soft_delete(self, doc_id: str) -> int:
        n = 0                            # 先打 tombstone 挡住检索，物理删除交给后台 compaction
        for c in self._cols[self.serving].values():
            if c.doc_id == doc_id and not c.deleted:
                c.deleted = True
                n += 1
        return n

    def search(self, tenant: str, groups: frozenset[str], k: int = 10) -> list[Chunk]:
        # 预过滤：租户 + ACL + tombstone，越权与已删内容不进入后处理
        return [c for c in self._cols[self.serving].values()
                if not c.deleted and c.tenant == tenant and (c.acl & groups)][:k]

    def swap_in(self, name: str, chunks: list[Chunk]) -> None:
        # 蓝绿重建：新 collection 灌全量 -> golden set 验证 -> 切别名 -> 旧库保留回滚
        self._cols[name] = {c.chunk_id: c for c in chunks}
        self.serving = name


if __name__ == "__main__":
    idx = RAGIndex()
    staff = frozenset({"staff"})
    idx.upsert([Chunk("a1", "doc-a", 1, "t1", staff),
                Chunk("b1", "doc-b", 1, "t2", staff)])
    idx.upsert([Chunk("a1", "doc-a", 2, "t1", staff)])   # 增量更新：新版本覆盖
    idx.upsert([Chunk("a1", "doc-a", 1, "t1", staff)])   # 晚到的旧版本 -> 丢弃
    assert idx._cols["blue"]["a1"].rev == 2
    assert [c.chunk_id for c in idx.search("t1", staff)] == ["a1"]  # 租户隔离
    assert idx.search("t1", frozenset()) == []           # ACL 不命中 -> 空结果
    idx.soft_delete("doc-a")
    assert idx.search("t1", staff) == []                 # 软删后检索立即不可见
    idx.swap_in("green", [Chunk("c1", "doc-c", 1, "t1", frozenset({"hr"}))])
    assert idx.serving == "green" and len(idx._cols["blue"]) == 2  # 旧库保留可回滚
    print("OK: 版本丢弃 / 租户+ACL 预过滤 / 软删 tombstone / 蓝绿切换")`,
    },
    followUps: [
      {
        question: '数据量涨 100 倍，几千万 chunk 变几十亿怎么办？',
        answer:
          '三条线一起动：存储索引上 HNSW 加量化（SQ8/PQ）或换 DiskANN 磁盘图，按租户分片、跨片扇出再归并；检索上把租户/ACL 过滤下推到向量引擎做 pre-filter，否则 ef 取回的 top-k 被后置过滤砍掉，召回直接崩；运维上全量重建贵了两个数量级，改成分片各自蓝绿、以增量为主定期 compaction。',
      },
      {
        question: '权限改了，多久生效？怎么保证？',
        answer:
          '诀窍是把权限判定挪出向量库：ACL 存元数据库，检索时 join；热路径加秒级 TTL 缓存并用变更事件（pub/sub）主动失效，生效时间就是一个缓存周期的 SLA，约 30 秒，要求「立刻收回」就把 TTL 压到亚秒或给身份 token 带版本号。若当初把权限写死进 payload，改权限变成全库批量更新——这正是要避免的设计错误。',
      },
      {
        question: '想换 embedding 模型，旧向量还能用吗？',
        answer:
          '不能混用：不同模型的向量维度与语义空间都不同，混检等于随机排序。只能整库重建——全量重灌 green collection，用同一 golden set 对比新旧分数，达标才切别名，期间增量事件双写两边，切完保留旧库 7 天回滚。这也是为什么链路必须一开始就按「真相源在外、向量库派生」来设计。',
      },
    ],
  },

  {
    id: 'lru-cache',
    category: 'design',
    subCategory: '手撕模板',
    title: '手写一个 O(1) 的 LRU 缓存，OrderedDict 版和哈希表 + 双向链表版怎么写？',
    frequency: 'high',
    tags: ['LRU', 'OrderedDict', '双向链表', '哈希表'],
    tldr: 'get/put 都要 O(1) 就得「哈希表定位 + 双向链表维护访问顺序」；`OrderedDict` 已内置这俩，`move_to_end` 就是命中提权，淘汰取 `popitem(last=False)`，多线程要整体加锁。',
    standardAnswer: [
      {
        point: '目标复杂度',
        detail: 'LRU 要求 `get` 和 `put` 都是 O(1)：既要按 key 秒定位，又要把最近用的移到队首、淘汰队尾，单靠一种结构做不到。',
      },
      {
        point: 'OrderedDict 版',
        detail: '命中就 `move_to_end(key)` 把它标成最近使用；写入后若超容量 `popitem(last=False)` 淘汰最久未用。代码最短，工程里首选。',
      },
      {
        point: '手写双向链表版',
        detail: '一个 `dict` 存 key→节点，一个双向链表存顺序，头是最新、尾是最旧。用 head/tail 两个哨兵节点省去空指针边界判断，get/put 各做「摘除 + 插到头部」。',
      },
      {
        point: 'move_to_end 为什么是 O(1)',
        detail: '`OrderedDict` 底层就是「dict + 双向链表」，`move_to_end` 只做「从链表摘下一个已定位节点、再挂到一端」的几次指针赋值，不遍历，所以常数时间。',
      },
      {
        point: '线程安全',
        detail: 'get 会改链表、put 会同时改 dict 和链表，都是复合操作，共享时必须用一把 `threading.Lock` 把整个 get/put 包住；只锁 dict 不锁链表会读到中间态。读多写少可上分段锁或 `RwLock` 思路降低争用。',
      },
    ],
    deepDive: [
      {
        heading: '为什么必须两种结构配合',
        paragraphs: ['单一结构总有一步退化到 O(n)，组合才凑出全 O(1)：'],
        table: {
          columns: ['结构', 'get', 'put/淘汰', '能维护访问序吗', '说明'],
          rows: [
            ['普通 dict', 'O(1)', 'O(1)', '否', '不记录谁最近被用'],
            ['list', 'O(n)', 'O(1)', '是', '查找要线性扫描'],
            ['OrderedDict', 'O(1)', 'O(1)', '是', 'dict+链表，内置提权'],
            ['dict + 双向链表', 'O(1)', 'O(1)', '是', '手写标准解，完全可控'],
          ],
        },
      },
      {
        heading: '双向链表的两个哨兵',
        paragraphs: [
          '`head`、`tail` 是哑节点，真实数据夹在中间。插入/删除任意节点只需改前后四个指针，无需判断「是不是头节点/尾节点」这类边界，代码不易写错。淘汰永远是 `tail.prev`，插入永远是 `head.next` 侧。',
        ],
      },
      {
        heading: 'OrderedDict 的隐藏成本',
        paragraphs: [
          '`OrderedDict` 为了维持顺序比 `dict` 多一层链表节点，单条内存更大、写入略慢一点点；但它把「顺序」语义做对了。面试手写通常要双向链表版，是因为面试官想看你能否实现 `move_to_end` 等价物，而不是会不会调库。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'LRU 三版：OrderedDict / 双向链表 / 线程安全',
      code: `import threading
from collections import OrderedDict


class LRUDict:
    # OrderedDict 版：move_to_end 与 popitem 都是 O(1)
    def __init__(self, capacity: int):
        self.cap = capacity
        self.data: "OrderedDict[str, int]" = OrderedDict()

    def get(self, key: str) -> int:
        if key not in self.data:
            return -1
        self.data.move_to_end(key)            # 命中即提为最近使用
        return self.data[key]

    def put(self, key: str, value: int) -> None:
        if key in self.data:
            self.data.move_to_end(key)
        self.data[key] = value
        if len(self.data) > self.cap:
            self.data.popitem(last=False)     # 淘汰最久未用


class Node:
    __slots__ = ("key", "val", "prev", "next")  # 省内存，也避免拼错属性

    def __init__(self, key: str = "", val: int = 0):
        self.key, self.val, self.prev, self.next = key, val, None, None


class LRULinked:
    # 哈希表定位 + 双向链表维护顺序，get/put 均 O(1)
    def __init__(self, capacity: int):
        self.cap = capacity
        self.map: "dict[str, Node]" = {}
        self.head, self.tail = Node(), Node()   # 哨兵，免去边界判断
        self.head.next, self.tail.prev = self.tail, self.head

    def _unlink(self, node: Node) -> None:
        node.prev.next, node.next.prev = node.next, node.prev

    def _push_front(self, node: Node) -> None:
        node.prev, node.next = self.head, self.head.next
        self.head.next.prev = node
        self.head.next = node

    def get(self, key: str) -> int:
        node = self.map.get(key)
        if node is None:
            return -1
        self._unlink(node)
        self._push_front(node)                  # 访问过就移到最新端
        return node.val

    def put(self, key: str, value: int) -> None:
        if key in self.map:
            node = self.map[key]
            node.val = value
            self._unlink(node)
            self._push_front(node)
            return
        node = Node(key, value)
        self.map[key] = node
        self._push_front(node)
        if len(self.map) > self.cap:
            lru = self.tail.prev                # 最旧在尾端
            self._unlink(lru)
            del self.map[lru.key]


class LRUSafe(LRUDict):
    # get/put 含多步改动，多线程共享必须整体加锁
    def __init__(self, capacity: int):
        super().__init__(capacity)
        self._lock = threading.Lock()

    def get(self, key):
        with self._lock:
            return super().get(key)

    def put(self, key, value):
        with self._lock:
            super().put(key, value)


if __name__ == "__main__":
    for cache in (LRUDict(2), LRULinked(2), LRUSafe(2)):
        cache.put("a", 1)
        cache.put("b", 2)
        assert cache.get("a") == 1     # a 变成最近使用
        cache.put("c", 3)             # 容量 2，应淘汰 b
        assert cache.get("b") == -1
        assert cache.get("c") == 3
    print("LRU all ok")`,
    },
    followUps: [
      {
        question: '如果要加过期时间（TTL）怎么做？',
        answer:
          '存值时带上 `expire_at`，`get` 命中先比较当前时间，过期就当 miss 并删除；再配一个惰性 + 定期清理（小顶堆按过期时间，或每 N 次写扫一批），避免过期 key 占着容量。Redis 就是这么做的「惰性删除 + 定期删除」双策略。',
      },
      {
        question: 'LRU 有什么问题，LFU 怎么解？',
        answer:
          'LRU 怕「偶发的一次批量扫描」把真正的热点挤出去（缓存污染）。LFU 按访问频率淘汰，更抗这种抖动，但要解决「老热点赖着不走」——用带时间衰减的计数（每过一段把频次减半）。真要做工程隔离，还可以上 LRU-K 或 W-TinyLFU（Caffeine 用的）。',
      },
      {
        question: '为什么不用 `functools.lru_cache`？',
        answer:
          '它是函数级 memoization，按参数元组做 key，容量 `maxsize` 用近似 LRU，且不可定制淘汰策略、不便做分布式。当纯函数缓存它最省事；但面试官要的是数据结构本身，而且真实缓存需要 TTL、命中率统计、多实例共享，这些都得上 Redis。',
      },
    ],
  },

  {
    id: 'producer-consumer-queue',
    category: 'design',
    subCategory: '手撕模板',
    title: '用 asyncio 实现一个带 worker 池的生产者-消费者队列，怎么优雅退出又不吞异常？',
    frequency: 'medium',
    tags: ['asyncio', '生产者消费者', '队列', 'worker池', '背压'],
    tldr: '`asyncio.Queue(maxsize=N)` 就是有界队列，生产者 put 满即挂起天然形成背压；worker 池循环 get，用哨兵或 `TaskGroup` 取消做优雅退出，异常收集不吞；别用裸 Thread，线程数不可控还没背压。',
    standardAnswer: [
      {
        point: '基本结构',
        detail: '一个 `asyncio.Queue` 连接生产者与固定数量的 worker 协程。生产者 `await q.put(item)`，worker `while True: item = await q.get()`，处理完调 `q.task_done()`。',
      },
      {
        point: '背压',
        detail: '给队列设 `maxsize`，队列满时 `put` 自动挂起生产者，而不是无限堆内存。这就是背压：下游慢会反压上游变慢。无界队列等于放弃背压，生产快过消费迟早 OOM。',
      },
      {
        point: '优雅退出',
        detail: '两种写法：一是消费完 `q.join()` 后给每个 worker 投一个 `None` 哨兵，worker 见哨兵 `return`；二是用 `asyncio.TaskGroup`（3.11+），跑完取消剩余任务。关键是让每个 worker 都能被叫醒退出，不会卡在 `get()` 上。',
      },
      {
        point: '异常不吞',
        detail: 'worker 体里 `try/except` 捕获单条异常、记录或计数，放 `finally` 里 `task_done()`，绝不能让一个坏任务悄悄杀死 worker——否则池子越用越小，队列最终堆积。要么把异常收集上报，要么明确策略（跳过/重试）。',
      },
      {
        point: '为什么不用裸 Thread',
        detail: '每来一个任务起一个 `Thread`：线程数不可控（每个栈 MB 级）、没有背压、线程间共享数据要锁、`Thread` 不能被强制取消。worker 池用固定协程消费有界队列，并发数可控、切换便宜、退出可编排。',
      },
    ],
    deepDive: [
      {
        heading: '裸线程 vs 队列 + worker 池',
        paragraphs: ['把「任务数」和「执行资源数」解耦，是队列池的核心价值：'],
        table: {
          columns: ['维度', '裸 Thread', 'Queue + worker 池'],
          rows: [
            ['并发上限', '来任务就起线程，无界', '固定 worker 数，可控'],
            ['内存', '每线程栈 MB 级', '任务对象入队，KB 级'],
            ['背压', '无，生产快就堆内存', '有界队列天然限流'],
            ['异常处理', '散落在各线程，难聚合', '集中收集，worker 不静默死'],
            ['取消/退出', 'Thread 不能强杀', '哨兵或 cancel，可控'],
          ],
        },
      },
      {
        heading: '两种优雅退出的取舍',
        paragraphs: [''],
        table: {
          columns: ['方案', '怎么做', '优点', '注意'],
          rows: [
            ['哨兵 None', '收尾时按 worker 数投 None', '简单、顺序退出', 'None 要和业务值区分'],
            ['TaskGroup 取消', '跑完 `tg.cancel` 剩余', '语义清晰、3.11+ 推荐', '任务要能响应 CancelledError'],
            ['q.join() 等待', '生产者处 join 再投哨兵', '保证全部处理完', 'join 依赖每次 task_done'],
          ],
        },
      },
      {
        heading: 'task_done 与 join 的配对',
        paragraphs: [
          '队列内部有一个「未完成任务计数」：`put` 加一，`task_done` 减一，`join` 在计数归零前阻塞。漏掉一次 `task_done` 会让 `join` 永久挂起；多调一次会抛 `ValueError`。所以 `task_done()` 要放进 `finally`，保证每条 get 出去的任务都被登记完成。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'asyncio.Queue + worker 池：背压、优雅退出、异常收集',
      code: `import asyncio


async def produce(q: "asyncio.Queue", n: int) -> None:
    for i in range(n):
        await q.put(i)          # 队列满 -> 自动挂起，形成背压
    await q.join()              # 等所有真实任务被消费完再退出


async def worker(q: "asyncio.Queue", results: list, errors: list) -> None:
    while True:
        item = await q.get()
        try:
            if item is None:    # 哨兵 -> 优雅退出，不再取任务
                return
            await asyncio.sleep(0.01)
            if item % 10 == 0:  # 故意制造一条坏数据
                raise ValueError(f"bad item {item}")
            results.append(item * item)
        except Exception as exc:
            errors.append(exc)  # 记录但不吞：坏任务不能悄悄杀死 worker
        finally:
            q.task_done()       # 与每次 get 配对，否则 join 永久挂起


async def run(n: int, workers: int) -> None:
    q: asyncio.Queue = asyncio.Queue(maxsize=workers * 2)  # 有界队列 = 背压
    results, errors = [], []
    pool = [asyncio.create_task(worker(q, results, errors)) for _ in range(workers)]
    await asyncio.gather(produce(q, n))   # produce 内 join，会等全部消费
    for _ in pool:                         # 收尾：给每个 worker 投一个哨兵
        await q.put(None)
    await asyncio.gather(*pool)
    print(f"done={len(results)} errors={len(errors)}")
    assert len(results) + len(errors) == n


if __name__ == "__main__":
    asyncio.run(run(100, 8))`,
    },
    followUps: [
      {
        question: 'worker 里如果 await 的任务抛异常，整个池会崩吗？',
        answer:
          '取决于有没有捕获。裸抛会让该 worker 协程结束、池子少一个成员，队列迟早堆积。正确做法是在 worker 循环内 `try/except` 单条处理并计数，或干脆用 `TaskGroup` 让一条异常触发整组取消——但要的是「有意识地取消」，不是「静默死掉」。',
      },
      {
        question: '生产比消费快很多，除了有界队列还能怎么兜底？',
        answer:
          '有界队列只是「挡住」，生产者会卡住。更进一步：按队列水位做丢弃/采样（如超阈值丢最低优先级任务）、动态加 worker（但要设上限防资源耗尽）、或把队列换成外部 Kafka/Redis Stream 把突发卸到磁盘，消费者按能力拉取。核心是给「过载」一个明确策略。',
      },
      {
        question: 'CPU 密集的任务放这个池里合适吗？',
        answer:
          '不合适。worker 是协程，受 GIL 限制，CPU 密集会阻塞事件循环，队列再漂亮也不并行。CPU 任务应交给 `ProcessPoolExecutor` 或多进程 worker 消费同一个外部队列，协程池只适合 IO 密集的 fan-out。',
      },
    ],
  },

  {
    id: 'binary-search-and-quicksort',
    category: 'design',
    subCategory: '手撕模板',
    title: '二分查找的两种边界写法怎么选？快速排序怎么避免最坏情况？',
    frequency: 'high',
    tags: ['二分查找', '快速排序', '边界处理', 'bisect'],
    tldr: '二分记住两套不自相矛盾的范式——闭区间 `left<=right` 配 `mid±1`、左闭右开 `left<right` 配 `right=mid`，收缩必动边界否则死循环；精确查找用 `bisect`，手写快排靠随机 pivot + 三路划分避开有序退化。',
    standardAnswer: [
      {
        point: '范式一（闭区间）',
        detail: '`[left, right]` 两端都能取，循环条件 `left <= right`，初始 `right = len-1`，命中后 `left = mid+1` 或 `right = mid-1`。适合「精确查找存不存在」，最容易想清楚「区间为空时 left>right」。',
      },
      {
        point: '范式二（左闭右开）',
        detail: '`[left, right)` 取不到右端，循环条件 `left < right`，初始 `right = len`，收缩是 `< target` 时 `left = mid+1`、否则 `right = mid`。适合找 lower/upper bound，返回的 `left` 就是插入位置。',
      },
      {
        point: '防死循环',
        detail: '死循环只有一种成因：某一轮区间没缩小。规则是「写 `left = mid` 就危险，必须 `mid+1`；写 `right = mid` 要确认用的是左闭右开」。`mid = (left + right) // 2` 在 Python 里无溢出，不必像 Java 那样 `(left+right)>>>1`。',
      },
      {
        point: 'bisect 何时够用',
        detail: '`bisect_left/bisect_right` 直接给出插入位置，找「第一个 >= x」「最后一个 <= x」「等于区间」用它最稳、不易写错，且是 C 实现更快。只有需要自定义比较键或边搜索边计算（如二分答案）时才手写循环。',
      },
      {
        point: '快排的两个坑',
        detail: '固定取首/尾元素做 pivot，遇到近乎有序数组退化到 O(n^2)，用随机 pivot（或与中间值取 median-of-three）期望 O(n log n)。大量重复元素会让分区极度不平衡，三路划分把「等于 pivot」单独归中，重复值一轮全部到位，退化到全相等也是 O(n log n)。',
      },
    ],
    deepDive: [
      {
        heading: '两种二分范式对照',
        paragraphs: ['两者都正确，关键是全程不要混用——条件、初值、收缩必须来自同一套：'],
        table: {
          columns: ['维度', '闭区间 [l, r]', '左闭右开 [l, r)'],
          rows: [
            ['循环条件', 'left <= right', 'left < right'],
            ['初始 right', 'len(arr) - 1', 'len(arr)'],
            ['收缩写法', 'left=mid+1 / right=mid-1', 'left=mid+1 / right=mid'],
            ['空区间判定', 'left > right', 'left == right'],
            ['最适合', '精确查找是否存在', 'lower/upper bound、插入位置'],
          ],
        },
      },
      {
        heading: '快排的复杂度与退化',
        paragraphs: [''],
        table: {
          columns: ['pivot 策略', '期望复杂度', '最坏复杂度', '针对的问题'],
          rows: [
            ['固定首/尾元素', 'O(n log n)', 'O(n^2)', '有序/逆序输入直接崩'],
            ['随机 pivot', 'O(n log n)', 'O(n^2) 概率极低', '打散有序数据'],
            ['三路划分 + 随机', 'O(n log n)', '全相等仍 O(n log n)', '大量重复元素'],
          ],
        },
      },
      {
        heading: '原地分区 vs 简洁版',
        paragraphs: [
          '面试白板可以写「`less + equal + greater` 拼接」的三路简洁版，逻辑清晰、天然处理重复；但它每次建子数组，额外空间 O(n log n)。要 O(1) 额外空间就上原地 Lomuto/Hoare 分区，并注意 Python 列表原地交换。先讲清正确版本，再补一句「生产中我用 `list.sort()`（Timsort，O(n) 最好）」能加分。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '二分两种范式 + bisect + 三路随机快排',
      code: `import random
from bisect import bisect_left


def binary_search(arr: list, target) -> int:
    # 范式一：闭区间 [left, right]，条件 left <= right
    left, right = 0, len(arr) - 1
    while left <= right:
        mid = (left + right) // 2          # Python 整数无溢出
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            left = mid + 1                 # 必须 +1，否则区间不缩 -> 死循环
        else:
            right = mid - 1
    return -1


def lower_bound(arr: list, target) -> int:
    # 范式二：左闭右开 [left, right)，找第一个 >= target 的下标
    left, right = 0, len(arr)
    while left < right:
        mid = (left + right) // 2
        if arr[mid] < target:
            left = mid + 1
        else:
            right = mid                    # 右开时收成 mid，不能 mid-1
    return left


def quicksort(arr: list) -> list:
    if len(arr) <= 1:
        return arr
    pivot = arr[random.randrange(len(arr))]      # 随机 pivot 避开有序退化 O(n^2)
    less = [x for x in arr if x < pivot]
    equal = [x for x in arr if x == pivot]        # 三路：所有等于 pivot 一起归位
    greater = [x for x in arr if x > pivot]
    return quicksort(less) + equal + quicksort(greater)


if __name__ == "__main__":
    data = sorted([5, 3, 9, 3, 1, 7, 3])   # [1,3,3,3,5,7,9]
    assert binary_search(data, 9) == 6
    assert binary_search(data, 4) == -1
    assert lower_bound(data, 3) == 1
    assert bisect_left(data, 3) == lower_bound(data, 3)  # 标准库等价
    assert quicksort([5, 3, 9, 3, 1, 7, 3]) == data
    print("search & sort ok")`,
    },
    followUps: [
      {
        question: '为什么 `left = mid` 会死循环？',
        answer:
          '当区间只剩两个元素且 `mid` 向下取整时 `mid == left`，若收缩写成 `left = mid`，区间 `[left, right]` 一步都没缩小，下一轮还是同样的 left/right，永远出不来。所以更新 left 的那条分支必须 `mid + 1`。',
      },
      {
        question: '快排最坏 O(n^2) 什么时候真的会发生，怎么兜底？',
        answer:
          '固定取端点 + 输入近乎有序或全相等时最坏。随机 pivot 把最坏变成概率事件；生产更稳的做法是「递归到小规模切插入排序 + 栈深超限转堆排序」，也就是 introsort，Python 内置 `sort()` 则直接用 Timsort 避开这些问题。',
      },
      {
        question: '要找「最后一个等于 target」怎么用二分？',
        answer:
          '用 `bisect_right(data, target) - 1`，再判断该位置是否真等于 target。它和找下界对称：`bisect_left` 是第一个 >=，`bisect_right` 是第一个 >。手写就用左闭右开范式求 upper bound 再减一。',
      },
    ],
  },

  {
    id: 'retry-decorator',
    category: 'design',
    subCategory: '手撕模板',
    title: '手写一个带指数退避和 jitter 的重试装饰器，同步异步都要，为什么不能无脑重试？',
    frequency: 'high',
    tags: ['装饰器', '重试', '指数退避', '幂等'],
    tldr: '只重试白名单异常、设最大次数、指数退避加 jitter 防惊群、`functools.wraps` 保元信息、同步异步各一份；非幂等操作（扣款、发消息）不能无脑重试，否则重复副作用，重试必须配幂等键。',
    standardAnswer: [
      {
        point: '核心参数',
        detail: '必须显式约束：可重试的异常类型、最大次数 `times`、退避基数 `base`、上限 `cap`、是否加 jitter。缺一个都可能失控——比如不设次数就成了死循环，不设 cap 等待时间指数膨胀。',
      },
      {
        point: '异常白名单',
        detail: '只捕获会恢复的错误（`ConnectionError`、`TimeoutError`、特定 HTTP 5xx/429）。`ValueError`、鉴权 401 这种重试也没用的必须立刻抛，否则把明确的失败拖成超时，还掩盖了真 bug。',
      },
      {
        point: 'functools.wraps',
        detail: '内层 wrapper 不加 `@functools.wraps(fn)` 会丢掉被装饰函数的 `__name__`、`__doc__` 和签名，日志、文档、序列化、依赖签名的框架全被打乱。这是装饰器的强制项。',
      },
      {
        point: '同步异步两份',
        detail: '同步用 `time.sleep`，异步用 `await asyncio.sleep`，绝不能异步里调 `time.sleep`（会卡住整个事件循环）。用 `asyncio.iscoroutinefunction` 判断分支，或干脆写两个装饰器，让退避逻辑复用同一个计算函数。',
      },
      {
        point: '为什么不能无脑重试',
        detail: '重试的前提是幂等。扣款、下单、发消息这类操作若上游已生效但响应丢失，盲目重试会重复扣费/重复发送。这类要么带幂等键让服务端去重，要么只重试读操作，写操作交给人工/对账。',
      },
    ],
    deepDive: [
      {
        heading: '退避策略对比',
        paragraphs: ['重试间隔的选择直接影响会不会二次压垮上游：'],
        table: {
          columns: ['策略', '等待公式', '抗惊群', '适用'],
          rows: [
            ['固定间隔', 'base', '无', '本地小工具轮询'],
            ['线性', 'base * n', '弱', '低频、上游能扛'],
            ['指数无 jitter', 'base * 2^n', '差：并发同时醒来', '单实例调用'],
            ['指数 + jitter', 'base * 2^n * rand', '强：打散峰值', '多实例打同一上游'],
          ],
        },
      },
      {
        heading: '幂等与重试的冲突',
        paragraphs: [
          '一次「请求成功但响应超时丢失」的失败，客户端无法区分「没执行」和「执行了没回」。对非幂等操作重试 = 赌它没执行，赌错就重复副作用。所以「写操作要不要重试」的答案永远是：先有幂等键再谈重试；没有幂等就只重试只读调用。',
        ],
      },
      {
        heading: '退避逻辑的复用',
        paragraphs: [
          '同步和异步两份代码只差「怎么睡」，退避时间计算完全相同，应抽成一个 `_delay(attempt)` 纯函数共用，避免两份各自演进出不一致的上限或 jitter 行为。这也是把「装饰器逻辑」和「等待逻辑」分开的好处。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '重试装饰器：同步 + 异步，指数退避 + jitter',
      code: `import asyncio
import functools
import random
import time


def retry(times: int = 3, base: float = 0.5, cap: float = 8.0,
          exceptions: tuple = (Exception,), jitter: bool = True):
    def _delay(attempt: int) -> float:
        d = min(cap, base * (2 ** attempt))     # 指数退避，封顶防无限膨胀
        return d * random.uniform(0.5, 1.0) if jitter else d  # 打散惊群

    def decorator(fn):
        if asyncio.iscoroutinefunction(fn):
            @functools.wraps(fn)                # 保留 __name__ / __doc__
            async def async_wrapper(*a, **k):
                for attempt in range(times):
                    try:
                        return await fn(*a, **k)
                    except exceptions:
                        if attempt == times - 1:
                            raise               # 次数用尽抛原异常，不吞
                        await asyncio.sleep(_delay(attempt))  # 异步用 await sleep
                return None
            return async_wrapper

        @functools.wraps(fn)
        def sync_wrapper(*a, **k):
            for attempt in range(times):
                try:
                    return fn(*a, **k)
                except exceptions:
                    if attempt == times - 1:
                        raise
                    time.sleep(_delay(attempt)) # 同步用阻塞 sleep
            return None
        return sync_wrapper
    return decorator


calls = {"n": 0}


@retry(times=4, base=0.02, exceptions=(ConnectionError,))
def flaky() -> str:
    calls["n"] += 1
    if calls["n"] < 3:
        raise ConnectionError("upstream reset")
    return "ok"


async def demo() -> None:
    @retry(times=3, base=0.01, exceptions=(TimeoutError,))
    async def fetch() -> int:
        await asyncio.sleep(0.01)
        return 200
    assert await fetch() == 200                 # 异步版一次成功
    assert flaky() == "ok"                       # 同步版重试两次后成功
    assert calls["n"] == 3
    print("retry ok, total attempts =", calls["n"])


if __name__ == "__main__":
    asyncio.run(demo())`,
    },
    followUps: [
      {
        question: '重试和超时怎么配合，谁在外层？',
        answer:
          '超时在内、重试在外：每次调用设一个比总预算小的超时，重试装饰器包在外面，单次卡住先被超时打断，再按退避重试。若把超时放外层，一次重试还没跑完就被整体超时砍掉。还要给「重试总次数 × 单次超时」设总预算上限，防止叠加成分钟级挂起。',
      },
      {
        question: 'jitter 用 full jitter 还是 equal jitter？',
        answer:
          'AWS 推荐 full jitter：`sleep = rand(0, base*2^n)`，把重试均匀撒满整个窗口，打散峰值最彻底，代价是最短可能几乎立即重试。equal jitter 是「一半固定 + 一半随机」，更保守。示例里用的 `d*uniform(0.5,1)` 是 decorrelated 思路，够用且实现简单。',
      },
      {
        question: '为什么不用 tenacity / backoff 现成库？',
        answer:
          '生产当然用现成的（tenacity 支持 stop/wait/retry 组合、异步、异常过滤），别自己维护。面试手写是为了考察你是否理解退避、jitter、异常白名单和幂等关系；答完补一句「项目里我会直接用 tenacity，自己写只在校准行为或面试场景」反而显得有工程判断。',
      },
    ],
  },
]
