/**
 * 02 后端框架与工程化
 * 字段规范见 docs/content-schema.md：每个字段都要写满，不写占位文案。
 */
export default [
  {
    id: 'fastapi-vs-flask-asgi',
    category: 'backend',
    subCategory: 'FastAPI 核心机制',
    title: 'FastAPI 为什么比 Flask 快？ASGI 和 WSGI 的本质区别是什么？',
    frequency: 'high',
    tags: ['ASGI', 'WSGI', 'Starlette', 'Pydantic', '并发模型'],
    tldr: 'Flask 站在 WSGI 上：一个请求占一个线程，等 IO 就是干等；FastAPI 走 ASGI 协程模型，加上 Starlette 更薄的适配层和 Pydantic v2 的 Rust 校验，单 worker 就能挂住大量并发 IO。',
    standardAnswer: [
      {
        point: '协议模型',
        detail:
          'WSGI 是同步规范：服务器调用 `app(environ, start_response)`，函数返回可迭代 body，一个线程从进请求到出响应只能干这一件事，等数据库、等下游 HTTP 时线程闲置。ASGI 是异步规范：`await app(scope, receive, send)`，请求是消息、响应也是消息，IO 等待时协程挂起，事件循环转去处理别的连接。',
      },
      {
        point: '并发来源',
        detail:
          'Flask 的并发靠堆线程/进程：gunicorn 同步 worker 下，单机并发上限约等于 worker 数 × 线程数，每个线程约 8MB 栈。FastAPI 一个 uvicorn worker 就是一个事件循环，几千个在途请求只是几千个协程，内存和切换成本低一个量级。',
      },
      {
        point: '路由与适配层',
        detail:
          'Werkzeug 要在 WSGI 的 `environ` 字典上做大量兼容转换再分发，链路层数多；Starlette 的路由直接消费 ASGI 的 `scope`，没有 environ 适配这一层。差距大头在并发模型，但路由与请求抽象更薄也是 FastAPI 压测占优的原因之一。',
      },
      {
        point: '校验与序列化',
        detail:
          '请求体解析是 API 服务的固定开销。Pydantic v2 的校验和序列化在 Rust（pydantic-core）里完成，官方基准比 v1 快 5~50 倍；Flask 时代普遍手写 `json.loads` 加裸字典，没有校验层，一旦自己写校验又是纯 Python 循环。',
      },
      {
        point: '结论边界',
        detail:
          'FastAPI 的快是协议、并发、路由、校验四个层面的叠加，但前提是你的代码真的在 await 异步 IO。全同步驱动的 FastAPI 只是换了个更现代的写法，性能不会比调优过的 Flask 拉开数量级。',
      },
    ],
    deepDive: [
      {
        heading: 'WSGI 与 ASGI 协议对比',
        paragraphs: ['两者都是「Web 服务器与 Python 应用之间的接口规范」，区别在一次调用的生命周期：'],
        table: {
          columns: ['维度', 'WSGI', 'ASGI 3.0'],
          rows: [
            ['调用签名', 'app(environ, start_response)，同步函数', 'await app(scope, receive, send)，协程'],
            ['并发模型', '一请求一线程/进程，IO 等待占住线程', '一请求一协程，单线程事件循环轮转'],
            ['连接形态', '请求-响应后即结束', '支持 WebSocket、SSE 等长连接与双向流'],
            ['背压', '无，body 迭代器直接写', '由 receive/send 消息协议控制读写'],
            ['代表服务器', 'gunicorn 同步 worker、uWSGI', 'uvicorn、granian、hypercorn'],
          ],
        },
      },
      {
        heading: '一个请求在 FastAPI 里的完整链路',
        paragraphs: [
          'uvicorn 解析 TCP 连接得到 `scope` → Starlette 路由匹配到 APIRoute → 解析依赖树并执行依赖 → Pydantic 校验路径/查询/请求体参数 → 调用端点（`async def` 直接 await，`def` 丢线程池）→ `response_model` 序列化 → 通过 `send` 消息流式写回。',
          '同样写同步代码，Flask 从第一步起就占着线程；FastAPI 至少前几步和端点调度是事件循环驱动的，等待不占线程——这是两者压测差距的结构性原因。',
        ],
      },
      {
        heading: '快也是有条件的',
        paragraphs: [
          '压测数字要会解读：`hello world` 级接口上 FastAPI 对 Flask 的差距远小于宣传，因为瓶颈根本不在校验和路由；一旦接口有数据库或下游调用，异步的复利才显现——等待时间被其他请求复用。',
          '反过来，如果下游只有同步 SDK，FastAPI 需要同步驱动时也只能退回线程池模型，此时它的优势只剩开发体验（类型提示、自动文档、数据校验）。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '手写两个最小 app，看清协议差异',
      code: `# WSGI：同步调用，lookup 期间这个线程什么都干不了
def wsgi_app(environ, start_response):
    user = lookup_user(environ["QUERY_STRING"])  # 阻塞在这里干等
    body = user.encode()
    start_response("200 OK", [("Content-Type", "text/plain")])
    return [body]

# ASGI：等待 IO 时协程挂起，事件循环去服务其他连接
async def asgi_app(scope, receive, send):
    user = await lookup_user_async(scope["query_string"])  # 挂起不占线程
    await send({"type": "http.response.start",
                "status": 200,
                "headers": [(b"content-type", b"text/plain")]})
    await send({"type": "http.response.body", "body": user.encode()})`,
    },
    followUps: [
      {
        question: 'FastAPI 的异步是不是 Flask 加 gevent 的翻版？',
        answer:
          '不是。gevent 用 monkey-patch 把标准库偷偷换成协程，第三方 C 扩展不认识它就会出诡异 bug，且调试栈完全变形；ASGI 是协议级规范，uvicorn、httpx、asyncpg 整个链路显式协作，没有隐藏替换。',
      },
      {
        question: '那 Flask 项目还有救吗，要不要为了性能迁 FastAPI？',
        answer:
          '看瓶颈。QPS 不高、同步生态够用的内部系统继续 Flask，用 gthread worker 加连接池调优就行；只有当并发连接多、IO 等待重（聚合下游、长连接）时才值得迁，迁移成本主要在同步驱动要换成异步驱动，不是换个框架声明。',
      },
      {
        question: '自动文档算不算 FastAPI 的护城河？',
        answer:
          '算工程价值但不算性能价值。OpenAPI schema 由 Pydantic 模型直接导出，Flask + marshmallow 也能配 flask-smorest，只是维护成本更高。FastAPI 真正的护城河是「类型即校验即文档」这一条链路的顺滑。',
      },
    ],
  },

  {
    id: 'pydantic-v2-validation',
    category: 'backend',
    subCategory: 'FastAPI 核心机制',
    title: 'Pydantic v2 的校验机制是怎样的，为什么比 v1 快那么多？BaseModel 和 dataclass 怎么选？',
    frequency: 'high',
    tags: ['Pydantic', '数据校验', 'dataclass', '序列化'],
    tldr: 'Pydantic v2 把校验和序列化核心用 Rust 重写（pydantic-core），schema 编译一次、每次校验复用，官方基准快 5~50 倍；BaseModel 带转换、校验和 JSON Schema，给边界用，dataclass 只做轻量载体，给内部对象用。',
    standardAnswer: [
      {
        point: '校验机制',
        detail:
          '定义模型类时，Pydantic 收集字段类型和约束，编译成一份 core schema（内存结构，校验逻辑在 Rust 里）。之后每次 `validate_python` 都是解释这份 schema 逐字段执行，不再遍历 Python 钩子；字段校验器、模型校验器作为回调嵌入流程的固定位置。',
      },
      {
        point: '为什么比 v1 快',
        detail:
          'v1 的校验主体是 Python：每个字段走类型判断、`validator` 装饰器链、dict 中间层。v2 把这些放进 Rust（通过 PyO3 绑定），`model_dump_json` 直接从模型对象序列化到 JSON bytes，省掉 v1「模型转 dict 再转 JSON」的两步；官方基准校验约 5~20 倍，序列化最高 40 倍上下，模型越复杂差距越大。',
      },
      {
        point: 'BaseModel 对比 dataclass',
        detail:
          'dataclass 只在类定义时生成 `__init__`、`__eq__`，类型注解纯粹是注释，不做转换也不校验，赋什么存什么。BaseModel 会在边界处转换类型（字符串 `"123"` 变 int）、执行约束和自定义校验、导出 JSON Schema——FastAPI 的请求校验和 OpenAPI 文档都建立在这上面。',
      },
      {
        point: 'model_config',
        detail:
          'v2 把 v1 的嵌套 `class Config` 换成 `model_config = ConfigDict(...)` 字典：`from_attributes=True` 允许从 ORM 对象读取，`populate_by_name=True` 兼容字段别名，`str_strip_whitespace`、`arbitrary_types_allowed` 等都在这里。配置集中在一个可打印的字典里，也方便继承覆盖。',
      },
      {
        point: 'Annotated 约束',
        detail:
          'v2 推荐把约束写进类型：`Annotated[int, Field(ge=0, le=100)]`、`Annotated[str, StringConstraints(pattern=...)]`，自定义校验用 `AfterValidator`/`PlainValidator` 挂上去。约束和类型同处一地，复用、导出 schema、IDE 补全都比散落的 `validator` 装饰器好。',
      },
    ],
    deepDive: [
      {
        heading: 'BaseModel vs dataclass vs TypedDict',
        paragraphs: ['三者都「带类型」，但类型在哪一步起作用完全不同：'],
        table: {
          columns: ['维度', 'BaseModel', 'dataclass', 'TypedDict'],
          rows: [
            ['运行时校验', '有，类型转换加约束', '无，注解只是元数据', '无，运行时就是普通 dict'],
            ['类型检查时机', '实例化时', '从不（仅 IDE/mypy 静态看）', '从不'],
            ['序列化', 'model_dump / model_dump_json', '要手写或 asdict（递归慢）', '本来就是 dict'],
            ['JSON Schema', '内建 model_json_schema', '无', '无'],
            ['单次构造成本', '最高（有校验）', '最低', '最低'],
            ['适用位置', 'API 边界、配置、消息体', '内部领域对象、值对象', '透传的松散结构'],
          ],
        },
      },
      {
        heading: '校验与序列化的两条流水线',
        paragraphs: [
          '输入方向：原始数据 → core schema 逐字段校验（Python 校验器在这里以回调被调用）→ 干净的模型实例。输出方向：`model_dump()` 得到 Python dict（datetime 等仍是对象），`model_dump_json()` 由 Rust 直接吐 JSON bytes，跳过中间 dict——落库、写 HTTP 响应优先用后者。',
          'FastAPI 的 `response_model` 是一次「再校验加再序列化」：服务层返回的对象会被 dump 一遍再按响应模型校验。大列表接口上这是最常见的隐藏热点，结构已由服务层保证时可以直接去掉 `response_model` 或返回构造好的 `Response`。',
        ],
      },
      {
        heading: '性能开关与常见坑',
        paragraphs: [
          '`validate_assignment` 默认 False——属性赋值绕过校验，这是 v2 比 v1 默认快的重要原因之一；要「任何时候对象都合法」就打开它，代价是每次赋值走一遍字段校验。',
          '批量数据别循环单条 `Model(**row)`，用 `TypeAdapter(list[Model]).validate_python(rows)`，Rust 侧一次进一次出；`model_json_schema()` 结果要缓存，每次请求现生成开销很大。金额用 `Decimal` 配 `max_digits`/`decimal_places`，float 存钱在 v2 里照样踩精度坑。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'v2 主流写法：Annotated 约束 + ConfigDict + TypeAdapter',
      code: `from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    BaseModel, ConfigDict, Field, TypeAdapter,
    field_validator, model_validator,
)

class OrderItem(BaseModel):
    sku: Annotated[str, Field(min_length=1)]
    price: Decimal
    qty: Annotated[int, Field(ge=1)]  # 约束贴着类型走，schema 导出自动带上

class OrderCreate(BaseModel):
    # v2 用 ConfigDict，替代 v1 的嵌套 class Config
    model_config = ConfigDict(str_strip_whitespace=True, validate_assignment=True)

    user_id: int
    amount: Decimal
    items: list[OrderItem]
    created_at: datetime | None = None

    @field_validator("user_id")
    @classmethod
    def positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("user_id 必须为正")
        return v

    @model_validator(mode="after")
    def amount_matches_items(self) -> "OrderCreate":
        total = sum(i.price * i.qty for i in self.items)
        if total != self.amount:
            raise ValueError("金额与明细不一致")
        return self

# 批量入口直接走 TypeAdapter：Rust 侧从 bytes 到模型，不经过中间 dict
adapter = TypeAdapter(list[OrderCreate])
orders = adapter.validate_json(raw_payload_bytes)`,
    },
    followUps: [
      {
        question: 'response_model 拖慢接口怎么办？',
        answer:
          '先量化：response_model 是「按响应模型再校验一遍再序列化」，对已经是 dict/ORM 大对象的列表接口开销明显。解法：服务层保证结构后直接返回 Pydantic 实例并省掉 response_model，或用 `model_dump_json()` 自己构造 `Response(media_type="application/json")`。',
      },
      {
        question: 'v1 代码能直接跑在 v2 上吗？',
        answer:
          '大部分能，v2 保留了兼容层：`.dict()`/`.json()` 仍可用（有告警），`class Config` 继续生效。但新代码要按 v2 走：`model_dump`/`model_dump_json`、`ConfigDict`、`field_validator`，兼容层是给你迁移窗口的，不是长期方案。',
      },
      {
        question: '什么时候用 dataclass 就够了？',
        answer:
          '纯内部流转、不接外部输入、不需要导出 schema 的领域对象——dataclass 构造成本更低。原则是「边界模型化，内部数据化」：API、消息消费、配置加载用 BaseModel，Service 之间传值用 dataclass，两者互转一次成本可忽略。',
      },
    ],
  },

  {
    id: 'fastapi-dependends',
    category: 'backend',
    subCategory: 'FastAPI 核心机制',
    title: 'Depends 的依赖注入是怎么实现的？同一请求内怎么复用？yield 依赖什么时候清理？',
    frequency: 'high',
    tags: ['Depends', '依赖注入', 'yield', '生命周期'],
    tldr: 'FastAPI 在启动时把每个端点的依赖解析成调用树，请求进来按拓扑序执行；默认以依赖函数对象为 key 在请求内缓存只跑一次；yield 依赖的收尾在响应发完、后台任务执行前运行，异常路径也会执行。',
    standardAnswer: [
      {
        point: '调用链',
        detail:
          '声明 `Depends(fn)` 后，FastAPI 会递归读取 fn 的函数签名，把它自己的参数（查询参数、子依赖）一并解析，构造出 `Dependant` 树。请求到来时按树自底向上求解：先跑子依赖，结果作为参数喂给父依赖，最后注入端点。同步依赖会被丢进线程池执行，异步依赖直接在事件循环里 await。',
      },
      {
        point: '请求内缓存',
        detail:
          '缓存 key 是依赖的可调用对象本身（连子依赖链一起算）。同一请求里多处声明 `Depends(get_current_user)`——端点参数、路由级 `dependencies=[...]`——只执行一次，第二个声明直接取缓存。想关掉就在某处写 `Depends(fn, use_cache=False)`，它会每次调用都重新执行。',
      },
      {
        point: 'yield 的清理时机',
        detail:
          'yield 前的代码在端点执行前跑，yield 的值被注入，之后的收尾代码由 AsyncExitStack 在「响应已发送给客户端之后、BackgroundTasks 执行之前」统一运行。端点抛异常时收尾同样执行，且可以用 try/except 捕获异常（比如回滚），但收尾里不能再用 session 发 HTTP 异常。',
      },
      {
        point: '分层实践',
        detail:
          '数据库会话：`get_db` 用 yield 建会话、finally 关闭；鉴权：`get_current_user` 依赖 OAuth2 scheme 加 `get_db`；角色控制：`require_role("admin")` 依赖 `get_current_user`。三层串成一棵树，每层各自可覆盖、可单测。',
      },
      {
        point: '测试与坑',
        detail:
          '测试替换用 `app.dependency_overrides[get_current_user] = fake_user`，注入点即接缝。坑在缓存 key 是函数对象：请求中途 new 出来的闭包工厂依赖（每次 `Depends(make_filter())` 现场调用）绕过缓存，同一个函数会执行多次。',
      },
    ],
    deepDive: [
      {
        heading: '依赖树怎么被解析和执行',
        paragraphs: [
          '签名解析发生在注册路由时，不是每次请求：每个端点生成一张 `Dependant` 树，请求期只是按树执行并把结果塞进 `values` 字典。因此依赖里不要做「每次请求重新反射」这类事，FastAPI 已经把反射成本付在启动期了。',
          '一个请求内的求解顺序是后序遍历：叶子依赖先完成，同层按声明顺序串行执行——依赖之间没有自动并行，真要并发聚合多个下游，应在服务层自己 `asyncio.gather`。',
        ],
      },
      {
        heading: '四段生命周期的分工',
        paragraphs: ['清理逻辑放错层是最常见的事故来源，按这张表对号入座：'],
        table: {
          columns: ['机制', '初始化时机', '清理时机', '典型用途'],
          rows: [
            ['lifespan', '应用启动、接收第一个请求前', '进程退出前', '连接池预热、全局客户端、后台协程'],
            ['middleware', '每个请求进入路由前', '响应写出后逐层返回', 'trace_id、CORS、耗时统计'],
            ['yield 依赖', '端点执行前（请求内按需）', '响应发送后、后台任务前', '数据库会话、事务、单请求资源'],
            ['BackgroundTasks', '端点返回后调度', '任务自身执行完', '响应已交付的后续动作（需新开会话）'],
          ],
        },
      },
      {
        heading: '缓存细节与安全边界',
        paragraphs: [
          '缓存是「请求内」作用域，不存在跨请求共享返回值——不要把「缓存命中」理解成全局缓存，`get_current_user` 每个请求仍会查一次库（或一次 Redis）。',
          '`use_cache=False` 的典型用途是审计类依赖（每处声明都要落一条日志）；反过来，鉴权依赖绝不能再加一层「全局 dict 缓存用户」来提速，那等于把 token 吊销延迟做进了应用层，应把缓存放到 Redis 层并设 TTL。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '会话与鉴权分层：三个依赖串成一棵树',
      code: `from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

app = FastAPI()
bearer = OAuth2PasswordBearer(tokenUrl="login")

def get_db():
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()  # 端点抛异常时连接归还池前必须回滚，防脏事务
        raise
    finally:
        db.close()

def get_current_user(
    token: Annotated[str, Depends(bearer)],
    db: Annotated[Session, Depends(get_db)],
):
    user = decode_and_load(token, db)
    if user is None:
        raise HTTPException(401, "登录已过期")
    return user

def require_role(role: str):
    # 工厂在模块加载期调用一次，返回的 checker 是稳定对象，请求内缓存才生效
    def checker(user: Annotated[User, Depends(get_current_user)]) -> User:
        if role not in user.roles:
            raise HTTPException(403, "权限不足")
        return user
    return checker

admin_required = require_role("admin")  # 别在端点里现场调工厂：每次都是新对象，绕过缓存

@app.get("/orders")
def list_orders(
    user: Annotated[User, Depends(admin_required)],
    db: Annotated[Session, Depends(get_db)],  # 与鉴权链共用同一 session，请求内只建一次
):
    return db.scalars(select(Order).where(Order.owner_id == user.id)).all()`,
    },
    followUps: [
      {
        question: '为什么我的 BackgroundTasks 里 session 已关闭？',
        answer:
          '因为 yield 依赖的收尾先于后台任务执行，注入的会话那时已经 close。后台任务要自己新建会话（`with SessionLocal() as db:`），永远不要在任务里复用请求期注入的资源。',
      },
      {
        question: '多个重依赖能不能并发解析？',
        answer:
          'FastAPI 不并行执行依赖树，同层依赖串行。如果两个依赖各自要等 500ms，请求就会先花一秒。解法是把并发下沉：写一个依赖在服务层 `asyncio.gather` 两个下游，或者干脆合并成一次批量查询。',
      },
      {
        question: '依赖里能拿到当前请求的路径参数吗？',
        answer:
          '能。依赖的参数同样走 FastAPI 的请求解析，声明 `oid: int` 就会拿到路径/查询里的值；更通用的是注入 `request: Request`，从 `request.path_params` 自取。这也是做细粒度权限（「这个 oid 属不属于当前用户」）的标准姿势。',
      },
    ],
  },

  {
    id: 'async-blocking-threadpool',
    category: 'backend',
    subCategory: 'FastAPI 核心机制',
    title: '异步接口里调了同步库会怎样？def 端点和 async def 端点有什么区别？',
    frequency: 'high',
    tags: ['asyncio', '线程池', '阻塞调用', 'uvicorn'],
    tldr: 'async def 端点里跑同步阻塞代码会卡死整个事件循环，全服务请求一起停摆；FastAPI 会把普通 def 端点丢进线程池（默认 40 令牌），所以 async 声明只该留给真正 await 异步 IO 的地方。',
    standardAnswer: [
      {
        point: '两种端点的调度差',
        detail:
          'FastAPI 注册路由时会检查端点类型：`async def` 直接在事件循环里 await；普通 `def` 由框架用 `run_in_threadpool` 包一层，挪到线程池执行——这就是「同步端点不卡循环」的原因，也是它能作为逃生舱的底气。依赖函数同样按这个规则处理。',
      },
      {
        point: '阻塞的真实后果',
        detail:
          '事件循环只有一个线程。`requests.get`、`time.sleep`、同步驱动、CPU 密集循环放在 `async def` 里，期间没有任何协程能被推进，表现为「一个慢接口拖垮全站」：其他请求排队超时、健康检查失败、连接被网关掐断。',
      },
      {
        point: '同步调用的正确姿势',
        detail:
          '只有同步库时用 `await asyncio.to_thread(...)` 把它交给线程池；CPU 密集用 `ProcessPoolExecutor` 或丢任务队列（Celery/arq）异步化；数据库长期方案是换 asyncpg/aiomysql 加 SQLAlchemy async engine。',
      },
      {
        point: '线程池的默认与调优',
        detail:
          'anyio 默认 40 个令牌（`total_tokens`），全进程共享、所有同步端点与 to_thread 抢同一个池。某个慢同步接口能把令牌耗光，饿死其他同步请求。调大用 `anyio.to_thread.current_default_thread_limiter().total_tokens = N`，在 startup 里做。',
      },
      {
        point: '怎么发现问题',
        detail:
          '开 asyncio debug 模式或调大 `loop.slow_callback_duration`（默认 100ms），超阈值回调会告警；生产上监控事件循环延迟（lag）和线程池活跃数，比看接口平均耗更能定位「循环被卡」。',
      },
    ],
    deepDive: [
      {
        heading: '端点类型与工作模式',
        paragraphs: ['选型只看一个问题：函数体里 await 的是不是真异步 IO：'],
        table: {
          columns: ['写法', 'FastAPI 的调度', '适用', '风险'],
          rows: [
            ['async def + await 异步库', '事件循环内直接执行', 'IO 密集、高并发', '混进同步调用就卡全场'],
            ['async def + 同步调用', '同上，同步调用占死循环', '禁止', '全部请求排队，健康检查超时'],
            ['def + 同步调用', '自动进线程池（默认 40 令牌）', '存量同步库、简单 CRUD', '高并发下线程开销大、耗光令牌'],
            ['def + CPU 计算', '线程池但受 GIL，无并行', '禁止', '占线程占 GIL，双重浪费'],
          ],
        },
      },
      {
        heading: '为什么默认是 40，调大的代价是什么',
        paragraphs: [
          '40 是 anyio 的经验默认值，定位是「兜住零星同步调用」，不是高并发同步服务的容量。同步 IO 等待时线程释放 GIL，所以线程池里的 requests 调用确实能并发；但每线程约 8MB 栈内存，切换和锁竞争随线程数上升。',
          '真正的容量公式是：单 worker 并发 ≈ 事件循环里挂起的协程数 + 线程池空闲令牌。同步端点多的服务与其调大线程池，不如把最热的路径异步化，或者加 worker 分摊——线程池是逃生舱，不是主航道。',
        ],
      },
      {
        heading: 'CPU 密集为什么必须出进程',
        paragraphs: [
          'GIL 决定了线程池对纯 Python 计算零收益（见 core 部分 GIL 一节）：CPU 任务放 `async def` 里卡死循环，放 `def` 里也只是占住一个线程慢慢转。要么进程池（注意 Windows 的 pickle 开销与 `if __name__` 守卫），要么任务队列把计算挪出请求路径，接口先回 202 再轮询/回调。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '三类阻塞源的标准处理',
      code: `import asyncio
from contextlib import asynccontextmanager
from concurrent.futures import ProcessPoolExecutor

import anyio
import requests
from fastapi import FastAPI

pool = ProcessPoolExecutor(max_workers=4)

def heavy(n: int) -> int:
    return sum(i * i for i in range(n))  # CPU 密集：线程被 GIL 挡住，必须进进程

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 同步端点多的服务可以适当放宽，代价是线程栈与数据库连接数放大
    anyio.to_thread.current_default_thread_limiter().total_tokens = 100
    yield

app = FastAPI(lifespan=lifespan)

@app.get("/proxy")
async def proxy():
    # requests 是同步的：交给线程池，事件循环继续跑别的请求
    resp = await asyncio.to_thread(requests.get, "https://api.example.com/x", timeout=3)
    return resp.json()

@app.get("/render")
async def render(n: int):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(pool, heavy, n)`,
    },
    followUps: [
      {
        question: '线程池调多大合适？',
        answer:
          '按压测拐点定：监控线程池活跃数与排队时间，活跃长期贴顶且循环本身不忙，说明同步并发是主负载——先异步化热路径，再把线程数按「下游并发承受力」而不是 CPU 核数来给，通常几百封顶，再大瓶颈会变成下游和内存。',
      },
      {
        question: '为什么我的 async 端点比 def 端点还慢？',
        answer:
          '因为里面没有可 await 的真异步调用。async def 每次调用多一层协程创建和循环调度，下游全同步时它比 def 更差——def 走线程池至少让出了循环。结论：没异步依赖就别写 async def。',
      },
      {
        question: 'SQLAlchemy 的 sync session 能在 async 端点里用吗？',
        answer:
          '能但等于同步调用，直接 await 环境里执行会卡循环。短期 `asyncio.to_thread` 包一层，长期换 `AsyncSession` + asyncpg；混合期注意 async engine 底下如果还是同步驱动（如 aiomysql 未装而走 pymysql），照样阻塞。',
      },
    ],
  },

  {
    id: 'django-vs-fastapi',
    category: 'backend',
    subCategory: '框架选型',
    title: 'Django 和 FastAPI 怎么选？分别适合什么团队和业务？',
    frequency: 'high',
    tags: ['Django', 'FastAPI', '选型', '技术栈'],
    tldr: 'Django 自带 ORM、Admin、auth、迁移，一套解决业务后台八成问题；FastAPI 只给 HTTP 与校验层，异步和高并发接口更顺。管理系统选 Django，API 服务与 AI 应用选 FastAPI，选型本质是赌团队沉淀。',
    standardAnswer: [
      {
        point: 'Django 的家底',
        detail:
          '「batteries included」不是口号：ORM 加 schema 迁移、能直接给运营用的 Admin、认证权限、缓存会话、安全中间件全部官方维护且互相咬合。新人一周能改业务代码，安全（XSS/CSRF/SQL 注入）默认做好。',
      },
      {
        point: 'FastAPI 的长板',
        detail:
          '原生 ASGI：WebSocket、SSE、长连接是一等公民；类型注解驱动校验和 OpenAPI 文档自动生成；框架薄、分层自由，和 async 生态（httpx、asyncpg、openai SDK、LangGraph）贴合。代价是数据库、auth、Admin 都要自己选型拼装。',
      },
      {
        point: '性能边界',
        detail:
          'Django 是 WSGI 心智：视图默认同步，ORM 的 async API 从 4.1 才有且覆盖不全，Admin/DRF 生态基本还是同步；高并发 IO、流式响应场景 FastAPI 结构性占优。传统模板渲染、低频后台，Django 毫无压力。',
      },
      {
        point: '团队因素',
        detail:
          'Django 约定强，「只有一种做法」降低 code review 与人员流动成本；FastAPI 什么都不规定，分层、异常、配置全靠团队纪律，没有工程经验的新团队用它更容易写出面条山。团队已有 Django 沉淀时，慎为了「异步」重起炉灶。',
      },
      {
        point: '混合边界',
        detail:
          '常见合理形态：Django 管后台与运营侧，FastAPI 管对外高并发 API 或 AI 推理服务，两者共库但各走各的读写接口，边界用服务划分而不是互相 import。过渡期可以用 ASGI 挂载互相嵌套，长期双栈会翻倍运维和招聘成本。',
      },
    ],
    deepDive: [
      {
        heading: '能力对照表',
        paragraphs: [],
        table: {
          columns: ['维度', 'Django (+DRF)', 'FastAPI'],
          rows: [
            ['ORM/迁移', '官方内建，业界最成熟', '无，自选 SQLAlchemy/AWS + Alembic'],
            ['管理后台', 'Admin 开箱即用', '无，靠第三方或自己写'],
            ['异步支持', '协议支持 ASGI，视图/ORM 以同步为主', '原生 async 优先'],
            ['参数校验', 'DRF serializer 手写规则', '类型注解即校验，自动文档'],
            ['WebSocket/SSE', '需 Channels，链路重', '内建，一等公民'],
            ['学习曲线', '框架大，约定多', '上手快，工程决策多'],
            ['生态定位', '全栈 Web 框架', 'API/微服务/AI 服务层'],
          ],
        },
      },
      {
        heading: 'Django 的异步是「兼容」不是「换代」',
        paragraphs: [
          'Django 3.0 起可跑在 ASGI 服务器上，但同步视图会被套进线程池，模型没变；4.1 的 ORM 异步接口（`aget`/`asave`/`aio`）只覆盖部分操作，`select_related` 类预取在异步下仍有坑。也就是说：换服务器不等于并发模型升级，高并发结论和 WSGI 时代差别不大。',
        ],
      },
      {
        heading: '决策路径',
        paragraphs: [
          '内部后台、重 CRUD、要给运营的配置界面、团队 ≤5 人且没有强异步需求 → Django；对外 API、网关聚合、AI 推理与流式对话服务、需要精细分层的中大型 Python 服务 → FastAPI；已有 Django 大单体要加异步能力，优先在它旁边起 FastAPI 服务，而不是把老项目整体重写——Django 迁移成本的大头在 ORM 语义和 Admin 生态，不在路由层。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '同一个「文章列表」接口，两种框架的心智',
      code: `# ---------- Django + DRF：模型、序列化、视图三件套，Admin 白送 ----------
class Article(models.Model):
    title = models.CharField(max_length=200)
    pub_at = models.DateTimeField(auto_now_add=True)

class ArticleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Article
        fields = ["id", "title", "pub_at"]

class ArticleViewSet(ModelViewSet):
    queryset = Article.objects.order_by("-pub_at")
    serializer_class = ArticleSerializer

# ---------- FastAPI：没有内建 ORM，类型即校验，结构自己定 ----------
class ArticleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # 允许从 ORM 行对象直接导出

@app.get("/articles", response_model=list[ArticleOut])
async def list_articles(page: int = 1, db: AsyncSession = Depends(get_db)):
    rows = await db.scalars(
        select(Article).order_by(Article.pub_at.desc())
        .limit(20).offset((page - 1) * 20)
    )
    return rows.all()`,
    },
    followUps: [
      {
        question: '能把 FastAPI 挂进 Django 吗？',
        answer:
          '可以。Django 3.0+ 的 ASGI 入口允许在 URL 路由里把 FastAPI app 当 ASGI callable 挂载，Starlette 也支持 `app.mount` 反向套。但两套中间件、两套会话、两套异常处理叠在一起，排障成本很高——适合迁移过渡期，不适合终态架构。',
      },
      {
        question: 'Flask 在新项目里还值得考虑吗？',
        answer:
          '值得，当业务是同步心智、团队熟 Flask、并发量中等时：它的扩展生态和文档仍然是最厚的，配 gthread worker 也够用。新组件二选一的趋势是 FastAPI，选 Flask 更多是维护存量与团队习惯，不是能力缺陷。',
      },
      {
        question: 'Django 的 ORM 异步补齐后，FastAPI 还有优势吗？',
        answer:
          '有，但优势收窄。FastAPI 的核心差异不在 ORM（两边都靠第三方或自带），而在请求层的异步心智、类型驱动的校验与文档。若 Django 全面异步化，两者会趋近，届时选型重新回到「约定大而全 vs 组合自由」的老问题。',
      },
    ],
  },

  {
    id: 'async-framework-landscape',
    category: 'backend',
    subCategory: '框架选型',
    title: 'Starlette、Tornado、Sanic、Litestar 和 FastAPI 是什么关系？哪些场景该丢掉 FastAPI 直接用底层框架？',
    frequency: 'medium',
    tags: ['FastAPI', 'Starlette', 'Litestar', 'Tornado', 'Sanic', '选型'],
    tldr: 'FastAPI 就是 Starlette 加了一层校验、注入和文档；不需要这层或想要更规范的底座时直接选 Starlette 或 Litestar；Tornado 是异步语法之前的前代资产，Sanic 的差异已被 ASGI 标准化抹平。选型第一依据是生态与团队沉淀，不是微基准。',
    standardAnswer: [
      {
        point: 'Starlette 是 FastAPI 的底座',
        detail:
          'FastAPI 的路由、中间件、WebSocket、后台任务都由 Starlette 提供，它只在上层加了 Pydantic 校验、Depends 注入、OpenAPI 导出三件事。直接用 Starlette 意味着这三层自己手写自己保证质量，而不是换协议或换服务器。',
      },
      {
        point: 'Tornado 是前代，不是同代竞品',
        detail:
          'Tornado 在原生 async/await 出现之前就自研事件循环和 HTTP 服务器，当年靠长连接推送立足；如今能力被 ASGI 生态整体覆盖，模板与第三方库年久失修。新项目没有选它的理由，存量迁移方向是把长连接逐步换成 FastAPI 的 WebSocket/SSE。',
      },
      {
        point: 'Sanic 的差异化已被抹平',
        detail:
          'Sanic 早年自建 asyncio 服务器，是「单进程高并发」的演示标杆；ASGI 成为规范后 uvicorn、granian 在服务器层追平，它技术叙事不再独特，校验、注入、自动文档这套又缺位，社区体量也远小于 FastAPI。存量稳定不用动，新项目没有入选理由。',
      },
      {
        point: 'Litestar 是同一路线的另一种取向',
        detail:
          'Litestar（前身 Starlite）同样站在 ASGI 上但走「约定优先」：内建分层依赖注入、可换序列化后端、标准 CLI 与测试客户端，签名比 FastAPI 严谨。代价是社区、招聘与第三方适配都差一个量级，公司采用常卡在招人。',
      },
      {
        point: '判断依据',
        detail:
          '按顺序看三件事：生态与招聘、团队能不能落地工程约定（校验、分层、异常体系）、有没有 WebSocket/SSE 这类硬需求。只有薄网关、代理、纯长连接服务这类不需要逐端点校验的场景才直接上 Starlette，框架间切换成本大头在生态重配，不在代码本身。',
      },
    ],
    deepDive: [
      {
        heading: '谱系与能力对比',
        paragraphs: ['除 Tornado 自带服务器外，其余都能跑在 uvicorn/granian 上；逐层比：'],
        table: {
          columns: ['维度', 'Tornado', 'Sanic', 'Starlette', 'Litestar', 'FastAPI'],
          rows: [
            ['协议/服务器', '自带 HTTP 服务器，非 ASGI', '自带 asyncio 服务器', 'ASGI 工具包，服务器外置', 'ASGI，服务器外置', '建于 Starlette（ASGI）'],
            ['参数校验', '手写', '手写/第三方', '无，自己实现', '内建，可换后端', 'Pydantic 内建'],
            ['自动文档', '无', '第三方', '无', '内建', '内建'],
            ['依赖注入', '无', '无', '无', '内建分层', 'Depends'],
            ['生态/招聘', '存量维护', '小众', '底层库定位', '小社区', '事实标准'],
          ],
        },
      },
      {
        heading: 'FastAPI 到底站在 Starlette 上加了什么',
        paragraphs: [
          'FastAPI 的 app 对象本身就是合法 ASGI callable：路由类、请求响应对象、中间件协议都直接复用 Starlette，所以「FastAPI 挂进 Starlette 根应用」和反向挂载都成立。剥掉 FastAPI 换 Starlette，等于把请求体校验、依赖装配、OpenAPI 导出改回手写——不是换更快的引擎，而是拆掉三层服务。',
          '代价同样具体：典型 JSON 接口上，FastAPI 每次请求多走一遍依赖解析和 pydantic-core 校验，纯转发场景是白付的；但这层开销远小于手写 Python 校验，省不省得掉取决于接口有没有 schema。',
        ],
      },
      {
        heading: '什么时候真的该用底层框架',
        paragraphs: [
          '三类明确场景：流量网关/BFF 转发层，只需要路由、鉴权、流式透传，用 Starlette 心智负担最小；纯长连接推送服务，WebSocket 是主体而请求校验几乎用不上，同理；团队吃腻了 FastAPI 的自由拼凑、想要约定优先的工程结构，且扛得住小社区风险，看 Litestar。其余场景默认 FastAPI——理由不是它最快，而是校验、文档、注入、教程一次到位。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '同一个 /echo：Starlette 裸版 vs FastAPI 全家桶版',
      code: `from fastapi import FastAPI
from pydantic import BaseModel
from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import Route

# Starlette 直用：路由和响应就够了，校验自己来
async def echo_raw(request):
    payload = await request.json()          # 没有 schema、没有文档、没有约束
    return JSONResponse({"text": payload.get("text", "")})

star_app = Starlette(routes=[Route("/echo", echo_raw, methods=["POST"])])

# FastAPI：同一接口，校验 + 自动文档自带
class EchoIn(BaseModel):
    text: str

api = FastAPI()

@api.post("/echo")
async def echo(data: EchoIn) -> EchoIn:
    return data

# 两者都是合法 ASGI app：FastAPI 可以作为 Starlette 的子应用挂载
star_app.mount("/api", api)`,
    },
    followUps: [
      {
        question: 'FastAPI 层数多所以慢，Starlette 更快，对吗？',
        answer:
          '纯路由转发确实 Starlette 略快，但加上参数校验和序列化后省下的会还回去，手写 Python 校验通常比 pydantic-core 的 Rust 实现更慢。hello world 压测的差距在真实接口上会被 IO 淹没，不值得为此放弃校验和文档层。',
      },
      {
        question: '存量 Tornado 项目怎么迁？',
        answer:
          '先把业务逻辑剥成与框架无关的 service 层，再在入口用 ASGI 服务逐个接管新端点，长连接场景改 WebSocket 或 SSE。不要全量重写：Tornado 的 IO 栈至今稳定，迁移理由应该写成「生态老化」而不是「性能神话」。',
      },
      {
        question: 'aiohttp 算不算这一代里的选项？',
        answer:
          '算，但定位是「客户端为主、服务器为辅」：API 早于 ASGI 规范，中间件与流式接口较老。内部小工具、爬虫服务用它没问题；新建对外 Web 业务时服务端生态已经整体偏向 ASGI，不再首选。',
      },
    ],
  },

  {
    id: 'python-backend-ceiling',
    category: 'backend',
    subCategory: '框架选型',
    title: 'Python 后端的天花板在哪里？什么场景该换 Go/Java/Node，纯 Python 的性能问题通常靠什么解决？',
    frequency: 'high',
    tags: ['性能', 'GIL', 'Go', 'Java', 'Node.js', '选型'],
    tldr: 'Python 的天花板在单核纯计算和极限 P99，不在网络并发；多数业务接口的性能问题按缓存、异步、向量化、C 扩展的顺序解决，换语言是最后手段。真要换，动机也多是部署形态、并发成本与团队生态，而不是「快」本身。',
    standardAnswer: [
      {
        point: '天花板在哪',
        detail:
          'CPython 解释执行加动态分发，单核纯计算比 Go/Java 慢 20~100 倍，GIL 又把单进程 CPU 并行锁在一个核。但网络 IO 并发不是短板：asyncio + uvicorn 单机数万在途连接是正常水位。天花板在计算密集与微秒级延迟，不在高并发。',
      },
      {
        point: '多数问题轮不到换语言',
        detail:
          '实战顺序：先加 Redis 缓存、补索引、上连接池——九成慢接口瓶颈在数据库；IO 密集换异步驱动，并发模型就地解决；数值计算交给 NumPy，让数据留在 C 内存里。走完这三步还慢，才谈得上语言本身，先 profile 再下结论。',
      },
      {
        point: '计算密集的武器库',
        detail:
          '进程池绕开 GIL 吃满多核；热点函数用 Cython 或 Rust（PyO3）做成扩展模块，Python 只留胶水层；离线大批量丢给 Celery/Ray 分布式。所谓「Python 慢」多是「用 Python 写了 C 的循环」，把循环搬进编译代码后问题直接消失。',
      },
      {
        point: '换语言的真实动因',
        detail:
          '换 Go 买的是部署与并发成本：静态二进制、内存小、goroutine 原生，适合网关、sidecar、高 QPS 无状态服务；换 Java 买生态：大数据、事务中间件与成熟人才池；换 Node 是同栈与实时推送：BFF、WebSocket。都是工程理由，不是速度崇拜。',
      },
      {
        point: '团队成本',
        detail:
          '一门新语言等于重建招聘、code review、依赖选型、监控部署，加一个 Go 服务的成本远高于调优一个 Python 服务。常见终态是「Python 主体 + 热点异构」：语言边界等于服务边界，切在进程与进程之间，不切在同一个请求的中间。',
      },
    ],
    deepDive: [
      {
        heading: '四种语言放在后端 API 场景里比',
        paragraphs: ['性能、部署、生态、人的维度一起看：'],
        table: {
          columns: ['维度', 'Python', 'Go', 'Java', 'Node.js'],
          rows: [
            ['单核纯计算', '最慢（解释器 + 动态分发）', '快', '快（JIT 后）', '中'],
            ['并发模型', 'asyncio 协程 + 多进程破 GIL', 'goroutine 原生', '平台线程，21+ 虚拟线程', '单线程事件循环'],
            ['部署形态', '容器 + venv，依赖重', '单个静态二进制', 'JVM 镜像，内存起步大', 'node_modules 与运行时版本'],
            ['生态强项', 'AI/数据/胶水/快速迭代', '云原生/网关/工具链', '企业中间件/大数据', '前后端同栈/BFF'],
            ['典型短板', 'CPU 密集、GIL', '错误处理啰嗦、库薄', '启动慢、样板多', 'CPU 密集同样弱'],
          ],
        },
      },
      {
        heading: '诊断顺序：你撞到的到底是哪层天花板',
        paragraphs: [
          '撞哪层解哪层，成本从低到高：数据库/缓存层慢 → 索引、连接池、Redis；并发模型不对 → 异步驱动或加 worker；单核计算吃满 → 进程池拆任务；profile 显示某函数占九成 → Cython/Rust 扩展或向量化改写。以上全部做完、业务又确定要长期高负载，才考虑新服务换语言。「直接重写」跳过了中间五步，通常花三个月换来 20% 的提升。',
        ],
      },
      {
        heading: '真该换语言的场景清单',
        paragraphs: [
          '四类是实打实的：毫秒级 P99 硬 SLA（广告竞价、风控入口）；游戏帧同步、行情推送这类持续 CPU 满载；超大规模单体（30 人以上、百万行级）——Java 的静态类型与重构工具在代码量上有实质优势；以及重计算但现成原生库可用的领域，图像视频转编码交给 FFmpeg/GPU，比换语言重写更省。',
          '共性是：要么 CPU 真吃满，要么工程规模超出动态类型的驾驭范围。QPS 高但请求都在等 IO 的系统不在此列——那是 Python 的舒适区。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '瓶颈分层自检：先测，再谈换语言',
      code: `import asyncio
from concurrent.futures import ProcessPoolExecutor

import httpx
import numpy as np

def naive_sum(n: int) -> int:        # 纯 Python 循环：1e8 次加法要秒级
    total = 0
    for i in range(n):
        total += i
    return total

def fast_sum(n: int) -> int:         # 同一算法交给 NumPy：毫秒级，语言没换
    return int(np.arange(n, dtype=np.int64).sum())

async def fetch_all(urls: list[str]) -> list[str]:   # IO 密集：事件循环解决
    async with httpx.AsyncClient(timeout=10) as client:
        responses = await asyncio.gather(*(client.get(u) for u in urls))
    return [r.text for r in responses]

def map_compute(items: list[int]) -> list[int]:      # 计算密集且难向量化：进程池绕开 GIL
    with ProcessPoolExecutor(max_workers=4) as pool:
        return list(pool.map(fast_sum, items))`,
    },
    followUps: [
      {
        question: '3.13+ 的免 GIL（free-threading）版本值得押注吗？',
        answer:
          'PEP 703 的 free-threaded 构建目前是实验选项：主流 C 扩展适配不全，关闭 GIL 后单线程还有性能回退，PyTorch 这类大库的支持也不完整。观察可以，生产押注不行，选型结论未来两三年不变。',
      },
      {
        question: '就是慢，为什么不整体换 Go 重写？',
        answer:
          '因为瓶颈通常不在语言：DB、下游调用、序列化占接口耗时的大头，重写只省下最薄的一层，还要付业务停滞和生态重建的代价。先看 profile——热点若在业务代码本身，单改一个热点模块的收益/成本比远高于全项目重写。',
      },
      {
        question: 'Python + Go/Rust 混合部署怎么切最稳？',
        answer:
          '按服务边界切：入口网关、高并发转发用 Go；业务核心、AI 管道留 Python；计算热点写成 Rust 的 Python 扩展模块（PyO3）而不是独立服务，避免同一请求跨两个进程序列化传数据。一门语言一个进程，边界只出现在进程之间。',
      },
    ],
  },

  {
    id: 'gunicorn-uvicorn-deploy',
    category: 'backend',
    subCategory: '部署与工程化',
    title: '生产环境为什么是 Gunicorn + Uvicorn？worker 数怎么定，怎么优雅重启？',
    frequency: 'high',
    tags: ['Gunicorn', 'Uvicorn', '部署', '进程模型'],
    tldr: 'Gunicorn 负责进程管理（master 拉起、监控、回收、信号），每个 worker 用 UvicornWorker 跑事件循环；2×核数+1 是同步 worker 的经验值，异步 worker 从核数起步按压测调，长连接要配 graceful drain。',
    standardAnswer: [
      {
        point: '分工模型',
        detail:
          'uvicorn 本身是「单进程事件循环服务器」，多进程能力弱；Gunicorn 是成熟的 pre-fork 进程管理器：master 不接流量，只 fork/监控/recycle worker，处理 SIGHUP/SIGTERM 等信号。UvicornWorker 是 uvicorn 官方给的 Gunicorn 适配类，把 ASGI 应用装进 Gunicorn 的进程壳里。',
      },
      {
        point: 'UvicornWorker vs 纯 uvicorn',
        detail:
          '`uvicorn --workers N` 内部也是多进程，但缺 Gunicorn 的运维能力：worker 崩溃由 master 秒级拉起、`max_requests` 定期回收防泄漏、成熟的信号语义和大量生产验证。两者都可行，重运维（裸金属/虚机）选 Gunicorn 壳，容器化交给 K8s 编排时单进程 uvicorn 也成立。',
      },
      {
        point: 'worker 数',
        detail:
          '`2*N核+1` 来自同步 worker 时代：每进程同时只处理一个请求，公式给 IO 等待和滚动重启留冗余。异步 worker 不等 IO 占进程，单进程就能吃满一个核的 CPU 配额，一般 workers=N核 起步，内存富余或单核被校验/序列化打满时最多 2N；进程堆多了只会多付内存、连接数和切换。',
      },
      {
        point: '优雅重启',
        detail:
          'SIGTERM/HUP 后 master 先停止派发，通知旧 worker 关闭监听（不再接新连接）、处理完在途请求，`graceful_timeout` 到点强杀；master 同时拉起新 worker 接流量。对 WebSocket/SSE，要客户端带重连与 resume，或网关先摘流再滚。',
      },
      {
        point: '必配的边界',
        detail:
          '每 worker 一套独立连接池，DB 侧要满足 `workers × per-worker-pool ≤ max_connections`；UvicornWorker 会定期心跳 `notify()`，长请求不会被 `timeout` 误杀（同步 worker 才会）；容器里 `workers` 看的是 cgroup 核数，Gunicorn 老版本按宿主机核数算，注意设 `WEB_CONCURRENCY`。',
      },
    ],
    deepDive: [
      {
        heading: '部署模式对比',
        paragraphs: [],
        table: {
          columns: ['模式', '并发模型', '进程管理', '长连接', '适用'],
          rows: [
            ['gunicorn sync worker', '一进程一请求', 'master 成熟', '不支持', 'Flask 传统同步应用'],
            ['gunicorn + UvicornWorker', '一进程一事件循环', 'master 成熟、可回收', '支持', 'FastAPI 生产默认'],
            ['uvicorn --workers N', '一进程一事件循环', '简单（循环内置 supervisor）', '支持', '容器内少量进程'],
            ['uvicorn 单进程 + K8s', 'Pod 级横向扩', '交给编排器', '支持', '云原生、HPA 自动扩缩'],
          ],
        },
      },
      {
        heading: '2*N+1 的适用条件',
        paragraphs: [
          '公式前提是「worker 大部分时间在等 IO 且一次只能服务一个请求」：2N 覆盖等待期，+1 保证有进程可被重启轮换。异步模型下这个前提消失了——瓶颈变成单进程的 CPU（JSON 序列化、Pydantic 校验、业务计算），一个核配一个 loop 已经吃满。',
          '实践判据：压测看 CPU——workers=N 时单核已 80%+，加 worker 无用，该加机器；CPU 很低但吞吐上不去，瓶颈在下游并发或线程池令牌，同样不是加 worker 能解的。内存是另一约束：每 worker 常驻 100~300MB，容器限额要留够。',
        ],
      },
      {
        heading: '优雅重启时序',
        paragraphs: [
          'SIGHUP（重载配置并轮换）或滚动部署时：master 关闭监听 socket 的继承派发 → 旧 worker 停止 accept，等在途请求完成 → `graceful_timeout`（默认 30s）内未结束的强制 SIGKILL → 新 worker 已在并行启动并接新流量。',
          '两个坑：一，长连接不受「在途请求」约束，超时才断，发布期间 WebSocket 会集中重连，要有退避与 resume 协议；二，`preload_app` 让 worker 共享 fork 前的内存，省内存但任何在 import 期建立的 socket/连接（DB、kafka client）都会被子进程共享，fork 后行为未定义——用 preload 就必须把连接推迟到 worker 启动钩子里建。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'gunicorn_conf.py 生产要点',
      code: `# gunicorn -c gunicorn_conf.py app.main:app
import multiprocessing

bind = "0.0.0.0:8000"
worker_class = "uvicorn.workers.UvicornWorker"  # ASGI 应用装进 Gunicorn 进程壳
workers = multiprocessing.cpu_count()           # 异步 worker：核数起步，非 2N+1
threads = 1
timeout = 60            # UvicornWorker 定期 notify 心跳，长请求不会被误杀
graceful_timeout = 30   # 在途请求排空窗口，超时强杀；长连接按这个值设计 drain
keepalive = 5
max_requests = 20_000        # 定期回收 worker，对冲 C 扩展/对象泄漏
max_requests_jitter = 2_000  # 打散回收时间，避免所有 worker 同时重启
access_log_format = '%(a)s "%(r)s" %(s)s %(D)sus %{X-Trace-Id}o'`,
    },
    followUps: [
      {
        question: '发布时 WebSocket 全断怎么办？',
        answer:
          '做不到完全不断，目标是断得可恢复：graceful_timeout 前主动给客户端发「即将重启」帧让端侧重连到新实例；服务端连接状态外置 Redis，重连后按 last_seq 补发；K8s 下配 preStop 钩子先从负载均衡摘掉再等 drain。',
      },
      {
        question: '容器里 2N+1 算错了怎么办？',
        answer:
          '老版 Gunicorn 读宿主核数导致超配，K8s 按 cgroup 限额才准。对策：显式设 `WEB_CONCURRENCY` 环境变量（Gunicorn 优先读它），或 cgroup v2 环境升级到 Gunicorn 21+；K8s HPA 场景干脆 workers=1，横向扩 Pod，滚动更新也更干净。',
      },
      {
        question: 'healthcheck 打哪个端点？',
        answer:
          'K8s liveness/readiness 都别打「查数据库」的重接口，循环探测会把下游打爆。readiness 查依赖连通性但加缓存（比如 2s 内复用上次结果），liveness 只做进程自证；应用层 healthcheck 与编排层探针的语义要分开，不然一次 DB 抖动就能引发全量重启。',
      },
    ],
  },

  {
    id: 'uv-vs-pip',
    category: 'backend',
    subCategory: '部署与工程化',
    title: 'uv 为什么比 pip 快一到两个数量级？要不要迁移？',
    frequency: 'medium',
    tags: ['uv', 'pip', '依赖解析', '包管理'],
    tldr: 'uv 用 Rust 实现 PubGrub 通用解析、并发下载，靠全局缓存加硬链接让安装近乎零拷贝；pip 是回溯式解析加逐项目重复落盘。它顺带统一 venv、锁文件与 Python 版本管理，pip 工作流可平滑过渡，值得新项目直接采用。',
    standardAnswer: [
      {
        point: '解析算法',
        detail:
          'pip 是回溯（backtracking）：装到版本冲突就退回去试上一个候选，逐个下载元数据试探，复杂依赖树最坏指数级；uv 用 PubGrub（源自 Dart pub 的通用解析器），把冲突推导成「哪些版本区间不可能同时成立」，整段剪枝而不是逐版本回退，冲突越少试探越多越快。',
      },
      {
        point: '缓存与安装',
        detail:
          'pip 的 wheel 缓存只管下载，每建一个环境都重新解包落盘一份。uv 把解压后的包放全局 cache，「安装」是向 venv 写硬链接——同一版本包全机器只占一份磁盘，新建环境接近瞬时，不同项目共存不同版本也互不影响。',
      },
      {
        point: '实现语言',
        detail:
          '下载器、解析器、venv 构建、wheel 构建整条链都是 Rust 单二进制：并发拉包、无解释器启动开销、内存布局紧凑。Astral 官方博客给出的对比普遍是 10~100 倍，重复解析和 CI 冷装场景差距最大。',
      },
      {
        point: '工具面',
        detail:
          'uv 不只是 pip 替代：`uv python install` 管解释器版本（顶替 pyenv），`uv init/add/remove/sync/run/lock` 管项目（顶替 poetry/pipenv + venv + pip-tools），`uv.lock` 是跨平台统一锁文件，TOML 格式、带哈希和每个平台/Python 版本的解析结果。',
      },
      {
        point: '迁移路径',
        detail:
          '第一步只换安装层：`uv venv` + `uv pip install -r requirements.txt`，命令行参数与 pip 兼容；第二步上项目模式：`uv add` 生成 pyproject + uv.lock；锁文件进 git，CI 用 `uv sync --locked`。主要风险是冷门平台的 C 扩展 wheel 与私有源的认证配置。',
      },
    ],
    deepDive: [
      {
        heading: '逐项对比',
        paragraphs: [],
        table: {
          columns: ['维度', 'pip(+venv/poetry)', 'uv'],
          rows: [
            ['解析算法', '回溯式试探', 'PubGrub 区间推导剪枝'],
            ['下载', '顺序为主，重试粗', '高并发下载，快速失败'],
            ['缓存', '缓存 wheel 文件', '缓存解包后目录 + 硬链接进 venv'],
            ['安装', '每环境逐文件解包写入', '链接，跨环境零复制'],
            ['锁文件', 'requirements.txt 或 poetry.lock', 'uv.lock：跨平台统一解析结果'],
            ['Python 版本', 'pyenv/手动', '内建 uv python install'],
            ['语言', 'Python', 'Rust 单二进制'],
          ],
        },
      },
      {
        heading: 'PubGrub 快在哪',
        paragraphs: [
          '回溯算法在冲突时的行为是「再试一个版本」：每次试探都要拿元数据、解依赖、再检查约束；uv 官方博客提到极端案例里 pip 解析要几分钟到几十分钟，本质是试探次数爆炸。PubGrub 把失败泛化成区间约束（例如「A 需要 numpy≥1.24，而 B 锁死 numpy≤1.23，两者不可能共存」），一次推理排除整段版本空间，通常一轮就给出可执行解或明确的冲突原因。',
        ],
      },
      {
        heading: '硬链接缓存的边界',
        paragraphs: [
          '硬链接要求同一文件系统：缓存盘和 venv 跨挂载点时 uv 退化为复制，速度掉一档但仍快于 pip；Windows 上不支持时同样 fallback。另一个实践点：容器里要把 cache 做成挂载卷（`UV_CACHE_DIR`），否则每层镜像各存一份包，白搭 Rust 的速度。',
        ],
      },
    ],
    codeExample: {
      lang: 'bash',
      title: '从 pip 项目平滑切到 uv',
      code: `# 第一步：只换安装层，requirements.txt 照旧
uv venv .venv                        # 建虚拟环境，可指定 --python 3.12
uv pip install -r requirements.txt   # 兼容 pip 参数，直接吃缓存

# 第二步：升级为项目模式
uv add fastapi "sqlalchemy[asyncio]" alembic  # 写 pyproject 并生成 uv.lock
uv lock --upgrade-package fastapi             # 只升一个包，其余钉死
uv run pytest                                 # 在项目 venv 里跑，免 activate
uv sync --locked                              # CI：严格按 uv.lock，对不上直接失败
uv pip compile requirements.in -o requirements.txt  # 仍要产出传统锁文件时的过渡`,
    },
    followUps: [
      {
        question: 'uv.lock 和 requirements.txt 谁进 git？',
        answer:
          '应用项目：uv.lock 必须进 git，它是可复现构建的唯一真相，requirements.txt 可以不要或只作为导出产物；库项目：pyproject 声明宽松约束即可，锁文件用于本地和 CI 环境一致性，不发布给下游。',
      },
      {
        question: '和 poetry 是什么关系？要不要迁？',
        answer:
          '功能上是超集替代：uv 能读 pyproject 并接管 lock（`uv lock` 可迁移 poetry.lock 语义）。没有非迁不可的理由，但新仓库直接用 uv 已是社区主流（FastAPI 官方文档推荐），poetry 的发布/私仓工作流 uv 也在补齐。',
      },
      {
        question: '企业内网私有源能用吗？',
        answer:
          '能，uv 完整支持 index-url 体系：`UV_DEFAULT_INDEX`/`UV_INDEX_URL` 或 pip 配置文件同源生效，认证走 netrc 或 keyring。注意离线镜像环境要把 `UV_CACHE_DIR` 预热进基础镜像，否则「快」的优势在无网时体现不出来。',
      },
    ],
  },

  {
    id: 'layered-architecture-exceptions',
    category: 'backend',
    subCategory: '部署与工程化',
    title: 'FastAPI 项目怎么分层？统一异常处理和 trace_id 怎么落？',
    frequency: 'medium',
    tags: ['分层架构', '异常处理', '中间件', 'trace_id'],
    tldr: 'router 只做 HTTP 翻译，service 管业务与事务边界，repository 只写查询；业务异常统一基类交给 exception_handler 转结构化响应；trace_id 放 contextvar，中间件注入，日志 Filter 和线程池自动透传。',
    standardAnswer: [
      {
        point: 'Router 层',
        detail:
          '职责只有四件：参数模型（Pydantic）、依赖注入、调用 service、状态码与响应模型组装。在这里出现 SQL、`if len(x) < 3` 的业务规则、直接 raise ORM 异常，就说明分层破了——service 必须 HTTP 无关，才能被定时任务、CLI、测试复用。',
      },
      {
        point: 'Service 层',
        detail:
          '业务规则、事务边界、编排多个 repository 与外部调用都在这层；抛的是语义化业务异常（`OrderGoneError`、`QuotaExceeded`），不感知 HTTP 状态码。事务用 unit-of-work（contextmanager 包 commit/rollback），不散落在单个方法里。',
      },
      {
        point: 'Repository 层',
        detail:
          '只封装 SQLAlchemy 语句与持久化，方法签名返回实体或分页对象；查询语法泄漏到 service 会让单测必须连库。代价是文件变多，中小项目可以退一步：service 直接用 session，但绝不反向——router 永远不碰 session。',
      },
      {
        point: '统一异常处理',
        detail:
          '`@app.exception_handler(BizError)` 把业务异常转成统一结构 `{code, message, trace_id}`，HTTP 状态码按语义给（400/404/409）；`RequestValidationError` 单独 handler 返回字段级错误列表；裸 `Exception` 兜底记日志（带堆栈）并只回泛化文案——堆栈、SQL、内部 id 都不进响应体。',
      },
      {
        point: 'trace_id 透传',
        detail:
          '中间件读网关注入的 `X-Trace-Id`（没有就 uuid 生成），set 进 contextvar，响应头回写；logging 挂一个 Filter 把 contextvar 塞进 record，所有日志行自动带 id。`asyncio.Task` 和 `asyncio.to_thread` 创建时会复制当前 context，协程与线程池里都能取到；出进程（Celery、子服务）必须显式放进消息头。',
      },
    ],
    deepDive: [
      {
        heading: '三层职责对照',
        paragraphs: [],
        table: {
          columns: ['层', '可以依赖', '禁止出现', '典型越界信号'],
          rows: [
            ['router', 'service、schemas、Depends', 'session、SQL、业务 if', '端点函数超过 20 行'],
            ['service', 'repository、外部客户端、异常基类', 'Request/Response、HTTP 状态码', 'import fastapi 出现在这层'],
            ['repository', 'ORM、查询模型', '业务语义（如「余额不足」判断）', '方法名带业务动词却拼 SQL 给 router 用'],
          ],
        },
      },
      {
        heading: '中间件顺序与异常处理的嵌套',
        paragraphs: [
          'Starlette 的 `add_middleware` 是插队头：最后注册的中间件在最外层、请求最先经过。trace_id 要包在所有业务中间件外面，否则被鉴权中间件提前 short-circuit 的 401 日志没有 id。',
          '框架自身的嵌套是：`ServerErrorMiddleware`（最外，处理未捕获异常并调注册的 `Exception` handler）→ 用户中间件 → `ExceptionMiddleware`（按类型匹配 `HTTPException`/`BizError`/`RequestValidationError` 的 handler）→ 路由与依赖。含义：内层 handler 拿得到异常类型、转换精准；如果在自己的 middleware 里 try/except 兜底，等于把所有异常拍扁成统一 500，类型化的 handler 体系就废了——中间件只做日志、耗时、trace，不做错误翻译。',
        ],
      },
      {
        heading: 'contextvar 的传播边界',
        paragraphs: [
          'contextvars 的语义是「创建执行单元时复制一份」：Task、线程（to_thread/anyio 线程池）创建时把当前 context 拷进去，往下可见；子任务里 set 不会回流父上下文——所以「在 service 里改 trace_id」无效，只能在入口中间件 set 一次。',
          '跨出请求生命周期就断：BackgroundTasks 执行时原 context 已结束（trace 要随参数传进去再在任务开头重设），Celery 靠消息属性携带。最小闭环是：入口中间件 set → 日志 Filter 读 → httpx event hook 写出 `X-Trace-Id` → 下游服务同样处理，排障时一个 id grep 全链路。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '异常体系 + trace 中间件（可直接抄进项目骨架）',
      code: `import logging
import uuid
from contextvars import ContextVar

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

trace_id_var: ContextVar[str] = ContextVar("trace_id", default="-")

class BizError(Exception):
    """业务异常基类：只带语义，不带 HTTP 细节以外的东西。"""
    def __init__(self, code: str, message: str, status: int = 400):
        self.code, self.message, self.status = code, message, status

class NotFound(BizError):
    def __init__(self, resource: str):
        super().__init__("not_found", f"{resource}不存在", 404)

app = FastAPI()

@app.middleware("http")
async def trace_middleware(request: Request, call_next):
    # 网关已注入就沿用，保证跨服务同一 id；set 必须在 call_next 之前才能向下复制
    trace_id_var.set(request.headers.get("x-trace-id") or uuid.uuid4().hex)
    response = await call_next(request)
    response.headers["x-trace-id"] = trace_id_var.get()
    return response

@app.exception_handler(BizError)
async def biz_handler(request: Request, exc: BizError):
    # 业务拒绝是 WARN 不是 ERROR：ERROR 留给需要人介入的故障
    logging.getLogger("app").warning(
        "biz_reject code=%s path=%s", exc.code, request.url.path)
    return JSONResponse(exc.status, {
        "code": exc.code, "message": exc.message,
        "trace_id": trace_id_var.get(),
    })

@app.exception_handler(Exception)
async def fallback(request: Request, exc: Exception):
    logging.getLogger("app").exception("unhandled")  # 堆栈进日志，不进响应
    return JSONResponse(500, {"code": "internal_error", "message": "服务繁忙",
                              "trace_id": trace_id_var.get()})`,
    },
    followUps: [
      {
        question: '业务错误要不要返回 HTTP 200 加 body 里的 code？',
        answer:
          '不推荐。状态码是网关、监控、重试策略和 HTTP 客户端的共同语言，全 200 会让 5xx 告警失明；正确做法是语义化状态码（400/404/409/422）加 body 里更细的业务 code，两套并存各管各的粒度。',
      },
      {
        question: '事务在异常时怎么保证回滚？',
        answer:
          '把边界收进 unit-of-work：`async with session.begin()` 正常退出提交、异常自动回滚，service 方法里不写 commit。用依赖注入的 session 时，yield 依赖的 except 分支补 rollback 再 close，两层配合保证「业务异常抛出去、连接干净回池」。',
      },
      {
        question: '多个 router 的公共校验逻辑放哪？',
        answer:
          '参数级的校验（分页范围、排序字段白名单）做成 Annotated 依赖，路由签名直接复用；跨请求的横切（限流、租户解析）放中间件；业务前置条件（「订单必须属于当前用户」）放 service 入口，不要塞进 router——否则任务队列复用这段逻辑时就没有了。',
      },
    ],
  },
]
