/**
 * 01 Python 核心与底层原理
 * 字段规范见 docs/content-schema.md：每个字段都要写满，不写占位文案。
 */
export default [
  {
    id: 'gil-and-concurrency',
    category: 'core',
    subCategory: '并发与异步',
    title: 'Python 有 GIL，多线程还有意义吗？CPU 密集型和 IO 密集型分别该怎么选？',
    frequency: 'high',
    tags: ['GIL', '多线程', '多进程', '并发模型'],
    tldr: 'GIL 保证同一进程内同一时刻只有一个线程执行字节码，所以 CPU 密集型用多进程绕开它，IO 密集型用多线程或协程照样能并发。',
    standardAnswer: [
      {
        point: 'GIL 是什么',
        detail:
          'CPython 解释器里的一把全局互斥锁（Global Interpreter Lock）。线程要执行 Python 字节码，必须先拿到 GIL，因此同一进程内多线程无法并行执行字节码，只能交替执行。',
      },
      {
        point: '为什么要有 GIL',
        detail:
          '一是 CPython 的引用计数不是线程安全的，加锁每个对象代价太大，索性用一把全局锁保护解释器状态；二是早期单核时代，单线程解释器实现简单、单线程性能好，还能方便地复用大量 C 扩展。',
      },
      {
        point: '它的真实影响',
        detail:
          'GIL 只在执行**字节码**期间持有。遇到 IO（socket、文件、sleep）或调用会释放 GIL 的 C 扩展（numpy、hashlib）时，线程会主动放锁，其它线程可以继续跑。所以「多线程在 Python 里没用」是错的，它的边界是 **CPU 是否被占满**。',
      },
      {
        point: '选型结论',
        detail:
          'CPU 密集型（计算、编解码、图像处理）→ `multiprocessing` / `concurrent.futures.ProcessPoolExecutor`，每个进程独立解释器和 GIL，真正并行；IO 密集型（HTTP 调用、数据库、文件）→ `asyncio` 协程优先，包着同步库时用 `ThreadPoolExecutor`。',
      },
      {
        point: '一句话收尾',
        detail: 'GIL 限制的是**字节码并行**，不是并发。面试里要主动补一句：IO 等待时会释放 GIL，这是多线程仍然有效的原因。',
      },
    ],
    deepDive: [
      {
        heading: 'GIL 的切换机制',
        paragraphs: [
          'CPython 3.2 之后不再按「每 100 条字节码」强制切换，而是按时间片：默认 `sys.getswitchinterval()` 为 5ms，持有 GIL 的线程到期后设置「请求释放」标志，等它走到安全点再交接。',
          '这也解释了一个常见现象：单个纯 Python 循环跑得很快，而两个线程同时跑同样的循环总耗时几乎不变甚至更慢——切换本身有开销，还伴随缓存失效。',
        ],
      },
      {
        heading: '三种并发模型的取舍',
        paragraphs: ['选型时按瓶颈判断，而不是按「哪个更高级」判断：'],
        table: {
          columns: ['维度', '多线程', '多进程', 'asyncio 协程'],
          rows: [
            ['并行能力', '受 GIL 限制，无 CPU 并行', '真并行，进程数≈核数', '单线程并发，无 CPU 并行'],
            ['内存开销', '小（共享地址空间）', '大（COW，但 Python 对象会复制）', '最小（几十 KB/任务）'],
            ['切换成本', '操作系统级，微秒级', '进程创建/序列化，毫秒级', '用户态，纳秒级'],
            ['适用场景', '阻塞 IO + 存量同步库', 'CPU 密集计算', '高并发网络 IO、长连接'],
            ['坑', '共享变量要加锁', '数据要能 pickle，进程间通信贵', '一个阻塞调用卡死整个循环'],
          ],
        },
      },
      {
        heading: '3.13 的无 GIL 构建',
        paragraphs: [
          'PEP 703 在 3.13 提供实验性的 free-threaded 构建（`python3.13t`），GIL 可关闭，代价是单线程性能下降、部分 C 扩展不兼容，且需显式启用。生产环境目前仍是「进程 + 协程」的组合最稳。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '同一份计算任务：线程池 vs 进程池',
      code: `import time
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor

def cpu_task(n: int) -> int:
    total = 0
    for i in range(n):
        total += i * i
    return total

def run(pool_cls, workers=4, n=8_000_000):
    start = time.perf_counter()
    with pool_cls(max_workers=workers) as pool:
        list(pool.map(cpu_task, [n] * workers))
    return round(time.perf_counter() - start, 2)

if __name__ == '__main__':
    # 线程池：GIL 让这些循环只能交替跑，耗时接近串行
    print('thread', run(ThreadPoolExecutor), 's')
    # 进程池：每个进程有自己的 GIL，能吃到多核
    print('process', run(ProcessPoolExecutor), 's')`,
    },
    followUps: [
      {
        question: '既然有 GIL，为什么还有线程安全问题？',
        answer:
          'GIL 只保证字节码级别的原子性，不保证**复合操作**的原子性。`count += 1` 会被编译成 LOAD / ADD / STORE 三条字节码，切换可能发生在任意两条之间，两个线程仍会丢更新，照样要用 `Lock`。',
      },
      {
        question: 'numpy 为什么能提速，不是也受 GIL 限制？',
        answer:
          'numpy 的重活发生在 C 层，计算期间主动释放 GIL，多线程可以真正并行；同时它的循环是编译好的机器码，没有解释器逐条分发的开销。真正卡住的只有 Python 层的粘合代码。',
      },
      {
        question: '多进程有哪些代价，怎么缓解？',
        answer:
          '进程创建与数据 pickle 序列化开销大，Windows 下还要注意 `if __name__ == "__main__"`；解法是进程池复用、传小块数据用共享内存（`multiprocessing.shared_memory`）、大对象用文件或队列传递路径。',
      },
    ],
  },

  {
    id: 'asyncio-event-loop',
    category: 'core',
    subCategory: '并发与异步',
    title: 'asyncio 是单线程，凭什么扛住上万并发？await 到底发生了什么？',
    frequency: 'high',
    tags: ['asyncio', '事件循环', '协程', 'IO多路复用'],
    tldr: '`await` 把控制权交还给事件循环，循环用 epoll/kqueue 监听所有就绪的 fd，谁的数据到了就恢复谁的协程——一个线程轮转上万个任务，因为等待期间不占线程。',
    standardAnswer: [
      {
        point: '协程的本质',
        detail:
          '协程是可以在 `await` 处**暂停并保存栈帧**的函数，编译后是生成器：`__await__` 返回迭代器，事件循环通过 `send(None)` 推进它，遇到未完成的 future 就挂起，完成后再 `send(result)` 唤醒。',
      },
      {
        point: '事件循环做什么',
        detail:
          '一个 `while True` 的调度器：把就绪回调放进队列执行，把未就绪的 IO 注册到 selector（Linux 上是 epoll），调用 `select()` 阻塞等事件，事件到达后把对应协程放回就绪队列。全程只有一个线程。',
      },
      {
        point: '为什么单线程能高并发',
        detail:
          '并发的瓶颈从来不是「线程不够」，而是「等 IO 时线程在空转」。协程在等 IO 时把线程让出来给别的任务用，不需要线程栈，单机十万级连接在内存和切换成本上都撑得住；而线程模型每连接一个栈（默认 8MB 虚拟内存），上下文切换是系统调用。',
      },
      {
        point: '什么时候它会失效',
        detail:
          '协程里出现**同步阻塞调用**（`time.sleep`、`requests`、同步数据库驱动、CPU 密集计算）时，整个事件循环被卡住，所有任务一起停摆。要么换异步库（httpx、asyncpg），要么 `await asyncio.to_thread(...)` 丢到线程池。',
      },
      {
        point: '取消与超时',
        detail:
          '协程只能在 `await` 处挂起，所以取消也只在挂起点注入：`Task.cancel()` 向协程抛 `CancelledError`，`finally` 照常执行但不许吞掉取消；`asyncio.timeout()`（3.11+）和 `wait_for` 就是这套机制的封装。不可取消的 IO（同步驱动）只能「取消了仍在跑」，线程不会因超时退出。',
      },
    ],
    deepDive: [
      {
        heading: '一个 await 的完整链路',
        paragraphs: [
          '`await coro` 等价于 `yield from coro.__await__()`：当前协程把控制权交出去，栈帧原地保留；Task 在事件循环里注册完成回调，IO 就绪后回调把结果 `send` 回去，协程从暂停点继续执行。',
          '因此协程不是「多线程的语法糖」，而是**协作式调度**：它不抢占，只在明确让出的位置切换，天然没有锁竞争，但一个不让出的任务会拖垮全场。',
        ],
      },
      {
        heading: '协程 vs 线程',
        paragraphs: [],
        table: {
          columns: ['维度', '线程', '协程'],
          rows: [
            ['调度者', '操作系统（抢占式）', '事件循环（协作式）'],
            ['切换开销', '微秒级，内核态', '纳秒级，用户态'],
            ['栈内存', '默认约 8MB 虚拟内存', '按需增长，KB 级'],
            ['竞态风险', '需要锁保护共享状态', '单线程执行，切换点明确'],
            ['最大并发', '数千级', '十万级'],
          ],
        },
      },
      {
        heading: '常见误区',
        paragraphs: [
          '`asyncio.gather` 只是并发发起，不会自动限流；对下游批量打请求要配 `asyncio.Semaphore`，否则并发数就是调用方的 QPS 上限，容易打挂依赖。',
          '协程解决的是 IO 并发，不是算力。CPU 密集型任务放进事件循环，等于让整个服务单线程串行。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '并发抓取 + 信号量限流',
      code: `import asyncio
import httpx

async def fetch(client: httpx.AsyncClient, sem: asyncio.Semaphore, url: str) -> int:
    async with sem:  # 最多 10 个请求同时在飞
        resp = await client.get(url, timeout=5)
        return resp.status_code

async def main(urls: list[str]) -> None:
    sem = asyncio.Semaphore(10)
    async with httpx.AsyncClient() as client:
        tasks = [fetch(client, sem, u) for u in urls]
        codes = await asyncio.gather(*tasks, return_exceptions=True)
    print(codes.count(200), 'ok')

if __name__ == '__main__':
    urls = [f'https://example.com/{i}' for i in range(100)]
    asyncio.run(main(urls))`,
    },
    followUps: [
      {
        question: 'async 函数里能不能直接调同步的数据库驱动？',
        answer:
          '不能直接调，会阻塞事件循环。三种处理：换异步驱动（asyncpg、aiomysql、SQLAlchemy 的 async engine）；用 `await asyncio.to_thread(...)` 交给线程池；或把重 IO 拆到独立进程/服务。面试官问这句是在确认你知不知道「假异步」的代价。',
      },
      {
        question: '协程里抛异常，gather 会怎样？',
        answer:
          '`gather` 默认在第一个异常处向外抛，其它任务**不会自动取消**，可能变成孤儿任务继续跑。需要 `return_exceptions=True` 收集结果，或用 `asyncio.TaskGroup`（3.11+）自动取消同组任务。',
      },
      {
        question: 'uvloop 是什么，为什么快？',
        answer: '基于 libuv 的事件循环实现，用 C 写的 IO 多路复用与定时器，替换默认的纯 Python selector 循环，吞吐通常提升 2~4 倍。FastAPI + uvicorn 可以用 `--loop uvloop` 启用。',
      },
    ],
  },

  {
    id: 'concurrency-model-selection',
    category: 'core',
    subCategory: '并发与异步',
    title: 'CPU 密集、IO 密集、混合负载，线程池 / 进程池 / 协程到底怎么选？',
    frequency: 'high',
    tags: ['Python', '并发', '线程池', 'asyncio', '进程池'],
    tldr: '先测瓶颈再选模型：CPU 密集用进程池吃多核，IO 密集用 asyncio 协程，存量同步库交线程池；`concurrent.futures` 是三种模型的统一门面，`to_thread` / `run_in_executor` 是协程里的阻塞逃生口。',
    standardAnswer: [
      {
        point: '先测瓶颈，再谈选型',
        detail:
          '用 `time.process_time()` 对比墙钟定位瓶颈：CPU 占满的是计算密集，GIL 下线程无法并行，只能 `ProcessPoolExecutor`，worker 数≈核数；时间花在等下游的是 IO 密集，等待不占算力，协程或线程池都有效。瓶颈没测清就选模型是常见错误。',
      },
      {
        point: 'concurrent.futures 是统一门面',
        detail:
          '它给线程池、进程池提供同一套 `submit` / `map` / `Future` 接口，换执行模型只改一行构造，是取代裸 `threading`、`multiprocessing` 的默认入口。注意 `map` 按提交顺序产出结果、`as_completed` 按完成顺序；进程池还要求参数与返回值可 pickle，连接、锁传不过去。',
      },
      {
        point: '线程池的真实定位',
        detail:
          '线程池的价值不是算力并行，而是「阻塞 IO 的并发 + 消化存量同步库」：`requests`、`PyMySQL` 这类无法 async 化的依赖，它是成本最低的方案。默认 `max_workers=min(32, cpu+4)` 对高并发服务往往偏小，要显式调大并配合限流使用。',
      },
      {
        point: '协程为主、线程兜底',
        detail:
          'asyncio 服务遇到改不动的同步调用，用 `await asyncio.to_thread(...)`（3.9+）把它丢进事件循环的默认线程池，循环照常调度其余任务；要隔离资源就用 `loop.run_in_executor` 传自建池。结论：协程为主、线程兜底，二者是组合关系不是二选一。',
      },
      {
        point: '混合负载按性质拆',
        detail:
          '一个请求内既有等待又有计算时按性质拆开：IO 部分协程并发做，CPU 部分经 `run_in_executor` 挂进程池挪出主进程，量大再拆独立 worker（Celery/arq）。红线：同步阻塞和重计算绝不能留在事件循环里，一个卡点拖垮全场。',
      },
    ],
    deepDive: [
      {
        heading: '选型四步：测瓶颈 → 看存量 → 看规模 → 定并行',
        paragraphs: [
          '第一步测瓶颈：CPU 占比高是计算密集，时间花在等待是 IO 密集；第二步看存量：依赖全异步直接 asyncio，同步库占比高就上 `ThreadPoolExecutor`；第三步看并发规模：千级以内线程够用，万级以上连接协程才体现内存优势；第四步才轮到进程——真并行只有多进程一条路。',
          '顺序不能倒过来：先定模型再找理由，典型后果是把 CPU 计算塞进线程池、GIL 下原地串行，或者给低频内部脚本上进程池，白付 pickle 与启动开销。',
        ],
      },
      {
        heading: '线程池 vs 进程池 vs 协程',
        paragraphs: [],
        table: {
          columns: ['维度', 'ThreadPoolExecutor', 'ProcessPoolExecutor', 'asyncio 协程'],
          rows: [
            ['CPU 并行', '无（GIL 串行）', '有，worker≈核数', '无（单线程）'],
            ['任务要求', '共享状态要线程安全', '参数/返回值可 pickle', '全链路 async，不能有阻塞调用'],
            ['启动与切换成本', '线程栈，微秒级', '进程创建+序列化，毫秒级', 'KB 级任务，纳秒级'],
            ['并发上限', '数百~数千', '≈核数', '数万~十万'],
            ['典型错配', 'CPU 密集想靠加线程提速', '高频小任务被 pickle 拖垮', '一个同步调用卡死整个循环'],
          ],
        },
      },
      {
        heading: 'to_thread 与 run_in_executor 的边界',
        paragraphs: [
          'to_thread 本质是 `loop.run_in_executor(None, func, *args)` 的薄封装，共用事件循环的**默认执行器**：容量 `min(32, cpu+4)`，还要与 DNS 解析等循环内部操作同池，慢依赖一多整池排队。`run_in_executor` 可以传自建池做资源隔离，也能直接挂 `ProcessPoolExecutor` 卸 CPU 任务。',
          '两个高频坑：一是 `run_in_executor` 只接受同步可调用对象，误传协程函数会拿到「coroutine was never awaited」警告，任务根本没执行；二是线程里的异常要 `await` 那一刻才重抛，不 await 就静默丢失。contextvars 会随 `copy_context` 复制进线程，但线程内 set 的值不会回流。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '三种模型混用：线程池收 IO + 进程池算 CPU + to_thread 桥接',
      code: `import asyncio
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed

def cpu_heavy(n: int) -> int:
    return sum(i * i for i in range(n))

def blocking_io(name: str) -> str:
    time.sleep(0.2)            # 模拟 requests / 同步数据库驱动
    return f'{name} ok'

async def fetch_via_thread(name: str, sem: asyncio.Semaphore) -> str:
    async with sem:            # 默认线程池容量有限，并发要在调用方限住
        return await asyncio.to_thread(blocking_io, name)

async def mixed(names: list[str]) -> None:
    sem = asyncio.Semaphore(16)
    io_results = await asyncio.gather(*(fetch_via_thread(n, sem) for n in names))
    loop = asyncio.get_running_loop()
    with ProcessPoolExecutor(max_workers=2) as pool:   # CPU 挪出主进程
        cpu = await loop.run_in_executor(pool, cpu_heavy, 3_000_000)
    print(len(io_results), 'io done; cpu sum digits =', len(str(cpu)))

if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=8) as pool:    # 纯线程池：按完成顺序收
        futures = [pool.submit(blocking_io, f't{i}') for i in range(8)]
        print([f.result() for f in as_completed(futures)])
    start = time.perf_counter()
    asyncio.run(mixed([f'u{i}' for i in range(32)]))   # 32 个 0.2s 的同步 IO
    print('mixed wall =', round(time.perf_counter() - start, 2), 's')`,
    },
    followUps: [
      {
        question: '线程池开多大合适？调大有什么副作用？',
        answer:
          '按下游容量算：池大小 ≈ 目标 QPS × 依赖平均耗时，再摊到每个实例；无脑调大只是把压力转嫁给数据库连接数和内核上下文切换。破局点在调用方限流——信号量或按依赖拆独立小池，别让一个 5s 超时的慢接口占满共享默认执行器，拖死无关请求。',
      },
      {
        question: '服务已经是 asyncio，来了个绕不开的重计算怎么办？',
        answer:
          'to_thread 救不了它——线程照样受 GIL 限制，只会把循环拖得更死。短期用 `loop.run_in_executor(process_pool, ...)` 把计算挪出主进程；要横向扩展就投消息队列给独立 worker 进程组（Celery/arq），Web 进程只做 IO，算力随核数单独扩。',
      },
      {
        question: 'concurrent.futures 的 map 和 asyncio.gather 是一回事吗？',
        answer:
          '不是。`pool.map` 按提交顺序产出结果，第一个任务不完成后面全等着；要完成序就用 `submit` + `as_completed`，协程侧对应 `asyncio.as_completed`。异常语义也不同：map 是取到该结果时才抛，gather 默认首个异常即出但其余任务继续跑——生产上要么 `return_exceptions=True`，要么用 TaskGroup 让整组一起取消，别留孤儿任务。',
      },
    ],
  },

  {
    id: 'shallow-deep-copy',
    category: 'core',
    subCategory: '内存与对象模型',
    title: '浅拷贝和深拷贝差在哪？为什么默认参数写成 `[]` 会出 bug？',
    frequency: 'medium',
    tags: ['深浅拷贝', '可变对象', '默认参数', '引用语义'],
    tldr: '`copy.copy` 只复制最外层容器，嵌套对象仍是同一引用；默认参数在函数**定义时**求值一次并被所有调用共享，所以 `def f(x=[])` 会跨调用累积。',
    standardAnswer: [
      {
        point: '赋值不是拷贝',
        detail: '`b = a` 只增加一个指向同一对象的引用，`b is a` 为 True；改 `b` 的内容，`a` 也变。',
      },
      {
        point: '浅拷贝的边界',
        detail:
          '`copy.copy(a)` 或 `a[:]`、`list(a)`、`dict(a)` 会新建外层容器，但元素仍是原对象的引用。所以「列表里套列表」时，改内层两边都变。',
      },
      {
        point: '深拷贝的代价',
        detail:
          '`copy.deepcopy(a)` 递归复制所有层级，并用 `memo` 字典处理循环引用；代价是慢，且会复制不该复制的东西（连接、锁、文件句柄），需要时用 `__deepcopy__` 定制。',
      },
      {
        point: '默认参数陷阱',
        detail:
          '默认值在 `def` 执行时创建一次，存在函数的 `__defaults__` 里，之后每次调用共用同一对象。正确写法是 `def f(items=None)` 再 `if items is None: items = []`。',
      },
      {
        point: '不可变对象不需要拷贝',
        detail: 'int、str、tuple、frozenset 不可变，`copy.copy` 通常直接返回原对象；只有容器里装了可变对象时，才需要讨论拷贝深度。',
      },
    ],
    deepDive: [
      {
        heading: '一张表判断该用哪种',
        paragraphs: [],
        table: {
          columns: ['写法', '外层容器', '嵌套对象', '典型用途'],
          rows: [
            ['b = a', '共享', '共享', '传参、给对象起别名'],
            ['copy.copy(a)', '新建', '共享', '只有一层、元素不可变'],
            ['copy.deepcopy(a)', '新建', '全部新建', '嵌套结构要独立修改'],
            ['a[:] / list(a)', '新建（仅序列）', '共享', '快速复制列表'],
          ],
        },
      },
      {
        heading: '为什么 list 的默认参数是「经典错误」',
        paragraphs: [
          '函数对象在模块导入时就创建好了，默认值随之求值并绑定；后续所有调用拿到的是同一个 list 对象，`append` 的结果会累积到下一次调用。',
          '同理，类属性上的可变对象也会被所有实例共享——`class A: items = []` 是类变量，需要 `self.items = []` 在 `__init__` 里初始化。',
        ],
      },
      {
        heading: 'is 与 == 的区别',
        paragraphs: [
          '`is` 比较对象身份（`id()` 是否相同），`==` 调用 `__eq__` 比较值。小整数（-5~256）、部分短字符串会被驻留，所以 `a is b` 偶尔为 True 属于实现细节，不能依赖；判空一律用 `is None`。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '浅拷贝 vs 深拷贝 vs 默认参数',
      code: `import copy

nested = [[1, 2], [3, 4]]
shallow = copy.copy(nested)
deep = copy.deepcopy(nested)

shallow[0].append(99)      # 内层共享 -> nested 也变了
print(nested[0], deep[0])  # [1, 2, 99] [1, 2]

def collect(item, bucket=None):   # 正确写法
    if bucket is None:
        bucket = []
    bucket.append(item)
    print(bucket)

collect(1)   # [1]
collect(2)   # [2]  而不是 [1, 2]`,
    },
    followUps: [
      {
        question: 'deepcopy 遇到循环引用会死循环吗？',
        answer: '不会。它维护 `memo` 字典记录已复制的对象 id，再次遇到直接返回副本，所以 `a = []; a.append(a)` 也能安全复制。',
      },
      {
        question: '不可变对象做默认参数就安全了吗？',
        answer:
          '安全，但不能拿它当可变状态用。`def f(x=0)` 里改不了 x；如果默认值是 tuple 却内含 list，那层 list 依然是共享的，问题照旧。',
      },
      {
        question: '为什么修改列表元素时，函数外的列表也变了？',
        answer: 'Python 传的是对象引用（传值传的是引用的值）。函数内 `lst.append(x)` 修改的是同一个对象；只有重新赋值 `lst = [...]` 才只改局部名字。',
      },
    ],
  },

  {
    id: 'garbage-collection',
    category: 'core',
    subCategory: '内存与对象模型',
    title: 'Python 的垃圾回收是怎么工作的？循环引用怎么办？',
    frequency: 'high',
    tags: ['垃圾回收', '引用计数', '分代回收', '循环引用', 'weakref'],
    tldr: 'CPython 以引用计数为主，对象计数归零**立即释放**；循环引用靠 `gc` 模块的标记清除兜底，分代只是缩小扫描范围的性能优化。',
    standardAnswer: [
      {
        point: '引用计数为主',
        detail:
          '每个 PyObject 头部都有 `ob_refcnt`：赋值、传参、放进容器时 +1，引用失效或 `del` 时 -1，归零当场回收。好处是实时、析构确定，文件关闭这类副作用立刻发生；代价是每次引用变动都要维护计数，而且处理不了循环引用。',
      },
      {
        point: '循环引用问题',
        detail:
          'a 引用 b、b 引用 a，外部引用全部删掉后两者计数仍不为零，引用计数永远回收不了它们。CPython 的解法基于一个不变式：对象的绝对引用数减去容器内部的引用数等于外部引用数，外部为零即垃圾，由 `gc` 模块周期性扫描处理。',
      },
      {
        point: '标记清除分代',
        detail:
          '`gc` 只跟踪 list、dict、类实例这类**容器对象**，int、str 自己不可能成环，根本不进回收视野。扫描时从根对象出发标记所有可达容器，不可达的清除——这是标记清除；把容器按存活轮数分成三代、优先扫年轻代——这是分代，作用只是减少每轮要扫描的对象量。',
      },
      {
        point: 'gc 触发时机',
        detail:
          '自动触发看的是净新增分配：默认 `gc.get_threshold()` 为 (700, 10, 10)，分配减释放净增满 700 次扫 gen0；gen0 连续 10 轮都有足够幸存者才升扫 gen1，gen1 同理触发 gen2。3.13 起 gen0 阈值会随堆大小自动放大，避免大堆下扫描过于频繁。',
      },
      {
        point: 'del 与弱引用',
        detail:
          '`__del__` 的调用时机不可靠：gc 回收时、解释器退出时都可能调，解释器退出阶段还可能直接跳过，其中抛的异常只打印不传播，业务清理别依赖它，要释放资源就交给 `with`。`weakref.ref` 提供不加计数的引用，对象别处消失后它自动变 None；做缓存用 `WeakValueDictionary`，缓存就永远不阻碍回收。',
      },
    ],
    deepDive: [
      {
        heading: '三套机制怎么配合',
        paragraphs: [
          '日常回收 99% 由引用计数完成，确定且即时；`gc` 模块是「容器成环」的兜底，平时几乎不参与。在 CPython 里，标记清除和分代是同一套扫描的两种说法：标记清除描述它如何判定垃圾（从根做可达性分析），分代描述它何时扫、扫哪些对象（按代与阈值）。',
          '新容器先挂在 youngest 代的链表上，被扫到仍存活才晋升上一代。对确认不会成环的大容器可以 `gc.untrack()` 摘出跟踪，这是处理百万级对象常驻服务时的常规优化。',
        ],
      },
      {
        heading: '三种机制对比',
        paragraphs: [],
        table: {
          columns: ['维度', '引用计数', '标记清除', '分代回收'],
          rows: [
            ['管理对象', '全部对象', '仅容器对象', '仅容器对象'],
            ['回收时机', '计数归零即时', 'gc 扫描时', '按代阈值触发'],
            ['核心优点', '实时、确定性析构', '能打破循环引用', '每轮扫描量可控'],
            ['主要代价', '计数维护开销、成环失效', '扫描时有停顿', '老年对象回收滞后'],
          ],
        },
      },
      {
        heading: '可控开关与热点对象',
        paragraphs: [
          '`gc.freeze()` 把当前存量对象移入永久代，之后的扫描不再检查它们；gunicorn 这类 fork 模型的服务在 worker fork 前调用，能明显降低子进程的回收开销。`gc.disable()` 只关闭循环引用的自动扫描，引用计数照常工作，批处理或 fork 窗口临时禁用、结束后手动 `gc.collect()` 是标准操作。',
          '3.8 起的 PEP 683 让 None、True、小整数这类高频对象引用计数饱和（immortal objects），解释器不再对它们做 +1/-1，既省开销也避免了在多线程库里改共享计数的问题——这也是 3.13 无 GIL 构建的前置工作之一。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '循环引用回收与弱引用缓存',
      code: `import gc
import weakref

class Node:
    __slots__ = ('peer', '__weakref__')  # 不留 __weakref__ 槽，weakref 直接 TypeError

a, b = Node(), Node()
a.peer, b.peer = b, a   # 相互引用，两边计数都不为零
del a, b
print(gc.collect())     # 返回 2：引用计数无能为力，成环的靠扫描回收

class Conn:
    def __init__(self):
        self.sock = object()   # 模拟占资源的句柄
    def __del__(self):
        print('closed')        # 时机不可靠：退出阶段可能被跳过

c = Conn()
ref = weakref.ref(c)    # 弱引用不加计数，不延长生命周期
del c                  # 计数归零，__del__ 当场执行
print(ref())           # None —— 缓存持有弱引用就不会拖住对象`,
    },
    followUps: [
      {
        question: '为什么 Python 不像 Java/Go 那样做标记整理（移动对象）？',
        answer:
          'Python 把对象地址暴露给了 C 扩展和用户（`id()` 就是地址），移动对象会让所有缓存的指针失效，代价不可控。内存碎片靠 pymalloc 的小对象分配器按 arena/pool 分级管理来缓解，不做整体搬移。',
      },
      {
        question: '线上进程内存持续上涨，怎么定位是不是循环引用？',
        answer:
          '先手动 `gc.collect()` 看内存是否回落：回落说明垃圾卡在成环，不回落说明被活引用拖着。再用 tracemalloc 对比快照、`len(gc.get_objects())` 看容器增长，用 objgraph 找最长引用链。真凶多是模块级全局 dict、注册未注销的回调、`lru_cache` 装饰实例方法（缓存持有 self）。',
      },
      {
        question: 'gc.disable() 之后内存就一直涨了吗？',
        answer:
          '不会。关掉的只是循环引用的自动扫描，引用计数照常即时回收绝大多数对象。所以批处理里临时禁用、结束补一次 `gc.collect()` 是安全的；长跑进程不能只关不扫，否则容器环会稳定泄漏。',
      },
    ],
  },

  {
    id: 'decorators-and-closures',
    category: 'core',
    subCategory: '函数与迭代器',
    title: '装饰器的原理是什么？为什么必须加 functools.wraps？',
    frequency: 'high',
    tags: ['装饰器', '闭包', 'functools.wraps', '晚绑定'],
    tldr: '装饰器是「接收函数、返回函数」的语法糖，`@deco` 等价于定义时就执行 `f = deco(f)`；闭包捕获的是 cell 里的变量而非快照，`wraps` 负责把原函数的元信息还回来。',
    standardAnswer: [
      {
        point: '本质是调用',
        detail:
          '`@deco` 没有任何运行时魔法，就是 `def f` 执行完立刻补一句 `f = deco(f)`，发生在**模块导入时**。所以 Flask 的路由注册、pytest 的 fixture 收集都在 import 阶段完成；写条件装饰器时，求值时机在定义处而不是调用处。',
      },
      {
        point: '闭包晚绑定',
        detail:
          '内层函数引用外层局部变量时，解释器把变量装进 cell，`f.__closure__` 存的是 cell 本身，每次调用读到的都是变量的**当前值**。这就是晚绑定陷阱：`fs = [lambda: i for i in range(3)]` 三个函数都返回 2。要冻结定义时的值，写 `lambda i=i: i` 用默认参数在定义时求值。',
      },
      {
        point: 'wraps 必加',
        detail:
          '不加 `functools.wraps`，`f.__name__` 变成 wrapper、docstring 丢失、`inspect.signature` 只能看到 `(*args, **kwargs)`。FastAPI 靠签名和类型注解生成请求模型，Sphinx 与 IDE 跳转靠 `__name__`，pdb 单步会跳进 wrapper 而不是原函数。wraps 复制全部元信息并设置 `__wrapped__`，把这些一次还原，没有理由省掉这一行。',
      },
      {
        point: '带参装饰器',
        detail:
          '`@retry(times=3)` 要先把 `retry(times=3)` 求值成一个真正的装饰器，再套函数，所以必然是 retry→deco→wrapper 三层嵌套，配置参数留在最外层的 cell 里。状态复杂时改用**类装饰器**：实例属性存状态、`__call__` 执行逻辑，比三层闭包好读，还能额外提供 `cache_clear()` 这类方法。',
      },
      {
        point: '框架中用法',
        detail:
          'Flask 的 `@app.route("/x")` 在导入时把函数登记进 url_map；FastAPI 的 `@app.get` 读取函数签名构建校验模型，并把端点包装成协程交给事件循环；`@pytest.fixture` 把普通函数变成可注入的依赖源。共同套路：装饰器=注册 + 包装，真正的调度在框架运行时完成。',
      },
    ],
    deepDive: [
      {
        heading: '叠加顺序与执行时机',
        paragraphs: [
          '`@a` `@b` 叠在 `def f` 上等价于 `f = a(b(f))`：离函数近的装饰器先拿到原始函数，调用时外层 wrapper 先进入、逐层向内传递。装饰器本体在导入时执行，包装后的调用开销只多一层 wrapper 调用。',
          '类里的装饰器顺序有历史坑：`@property` 叠 `@classmethod` 在 3.9 及以前直接报 TypeError，3.10 起 property 才支持套 classmethod/staticmethod。写组合时把最接近调用的放最内层。',
        ],
      },
      {
        heading: '闭包版 vs 类装饰器',
        paragraphs: [],
        table: {
          columns: ['维度', '闭包函数版', '类装饰器版'],
          rows: [
            ['状态存放', 'cell 变量，改要 nonlocal', '实例属性，直接读写'],
            ['附加能力', '无', '可挂方法、可参与描述符协议'],
            ['可读性', '三层嵌套易晕', '结构平铺'],
            ['代表实现', 'retry、log_call', 'lru_cache、mock.patch'],
          ],
        },
      },
      {
        heading: 'wraps 到底还原了什么',
        paragraphs: [
          '`functools.wraps` 复制 `__module__`、`__name__`、`__qualname__`、`__doc__`、`__dict__`，并把原函数挂在 `__wrapped__` 上。有了它，`inspect.unwrap` 能拿回被装饰前的函数，测试里可以绕开装饰器直调本体。',
          '不写 wraps 的隐性代价集中在依赖内省的框架上：FastAPI 拿不到签名就无法建模参数，pydantic 校验器、基于 `__name__` 的日志与监控全部错位。这也是「wraps 是硬性要求而不是风格建议」的原因。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '带参数装饰器与类装饰器',
      code: `import functools
import time

def retry(times: int = 3, base_delay: float = 0.2):
    def deco(func):
        @functools.wraps(func)   # 不加：__name__ 和签名都会变成 wrapper 的
        def wrapper(*args, **kwargs):
            for attempt in range(times):
                try:
                    return func(*args, **kwargs)
                except TimeoutError:
                    if attempt == times - 1:
                        raise    # 重试用尽原样抛，保留最后一次的 traceback
                    time.sleep(base_delay * 2 ** attempt)  # 指数退避，给下游喘息
        return wrapper
    return deco

class Counted:
    def __init__(self, func):
        functools.update_wrapper(self, func)  # 类装饰器用 update_wrapper 而非 wraps
        self.func = func
        self.calls = 0
    def __call__(self, *args, **kwargs):
        self.calls += 1          # 状态存实例属性，不用 nonlocal
        return self.func(*args, **kwargs)

# 晚绑定陷阱：前三行全打印 2，默认参数版本才打印 0 1 2
print([f() for f in (lambda: i for i in range(3))])
fixed = [lambda i=i: i for i in range(3)]`,
    },
    followUps: [
      {
        question: '被装饰的函数多了一层调用，性能掉多少？',
        answer:
          '一层 wrapper 是几十到百来纳秒，业务函数（带 IO 或几百行逻辑）完全无感。真要在热点上抠：把高频小函数循环里的调用改为直接引用内层实现，或者确认装饰器没有每次调用都重建闭包。',
      },
      {
        question: '怎么让同一个装饰器同时支持同步函数和 async 函数？',
        answer:
          '用 `inspect.iscoroutinefunction(func)` 分支：异步函数必须配 async 的 wrapper，否则装饰器返回的是协程对象而不是结果，调用方 await 就炸。标准写法是两套 wrapper 共用一个参数化工厂，别指望一个 wrapper 通吃。',
      },
      {
        question: '装饰器用到类方法上要注意什么？',
        answer:
          '方法上的装饰器在类定义时拿到的是普通函数，运行时 `self` 只是 `*args[0]`，所以 wrapper 用 `*args, **kwargs` 透传就没问题。叠加 `@staticmethod` 时把它放最上层，3.10 之前 staticmethod 对象不可调用，放下面会让装饰器报错。',
      },
    ],
  },

  {
    id: 'object-creation-and-metaclass',
    category: 'core',
    subCategory: '内存与对象模型',
    title: '__new__ 和 __init__ 有什么区别？什么时候才真的需要元类？',
    frequency: 'medium',
    tags: ['__new__', '__init__', '元类', 'type', '单例模式'],
    tldr: '实例化分两步：`type.__call__` 先用 `__new__` 造出对象，再用 `__init__` 就地初始化；元类控制的是「类被创建」这件事，九成需求 `__init_subclass__` 就够了。',
    standardAnswer: [
      {
        point: '对象创建链路',
        detail:
          '`C(...)` 实际执行的是 `type.__call__(C, ...)`：它先调 `C.__new__(C, ...)` 分配并返回实例，只有返回值通过 `isinstance(x, C)` 检查才会接着调 `x.__init__(...)`，最后把 x 交给调用方。所以 __new__ 返回缓存的旧对象、返回别的类型，__init__ 就可能被跳过。',
      },
      {
        point: '两者分工',
        detail:
          '`__new__` 是隐式静态方法，参数是类，职责是「给出一个对象」，新建、复用、替换都在这一步；`__init__` 是实例方法，对象已经存在，职责只有「填属性」。换对象、改不可变类型的值，只能发生在 __new__。',
      },
      {
        point: '单例与不可变',
        detail:
          '两个必须动 __new__（或元类 __call__）的场景：单例——在类属性字典里查缓存，命中直接返回同一个实例；继承 str、int、tuple 的不可变子类型——对象创建即定型，__init__ 拿到的已经是最终值，只能在 `super().__new__(cls, 加工后的值)` 里动手。',
      },
      {
        point: 'type 与元类',
        detail:
          '类是元类的实例，默认元类是 `type`；`class C(Base, metaclass=M)` 约等于 `C = M("C", (Base,), 类体namespace)`，类体执行完的命名空间只是构造参数。M 里写 `__new__` 可以改类本身的属性，写 `__call__` 则拦截 `C()` 这个实例化动作。Django Model 用元类把声明式字段收集进 `_meta`，是教科书级应用。',
      },
      {
        point: '轻量替代',
        detail:
          '`__init_subclass__` 是父类里的钩子，子类**定义时**自动触发，天然被继承、不用每个子类重复声明，还能通过类定义关键字传参。做注册、校验、约束用它或类装饰器；要拦截类属性访问、控制实例化过程、给类本身加行为，才值得上元类。',
      },
    ],
    deepDive: [
      {
        heading: '__new__ 与 __init__ 对比',
        paragraphs: [],
        table: {
          columns: ['维度', '__new__', '__init__'],
          rows: [
            ['方法类型', '隐式静态方法，参数 cls', '实例方法，参数 self'],
            ['触发时对象状态', '尚不存在，刚分配', '已存在，就地修改'],
            ['返回值要求', '必须返回实例', '必须 None，返回非 None 报 TypeError'],
            ['典型用途', '单例、不可变子类型、对象缓存', '初始化属性'],
          ],
        },
      },
      {
        heading: '三种「控制类」的方式',
        paragraphs: [],
        table: {
          columns: ['维度', '类装饰器', '__init_subclass__', '元类'],
          rows: [
            ['触发时机', '该类定义完一次', '每个子类定义时', '类创建的整个过程'],
            ['能否覆盖子类', '否，逐类手写', '是，自动继承', '是，元类沿继承链传递'],
            ['能力上限', '注册、校验、改属性', '注册、校验、定义时传参', '拦截属性访问、控制实例化'],
            ['复杂度', '最低', '低', '高，多继承要先统一元类'],
          ],
        },
      },
      {
        heading: 'type 的两种形态与实例化入口',
        paragraphs: [
          '单参 `type(x)` 查类型；三参 `type("A", (Base,), ns)` 直接动态造类——插件系统运行时生成类、把配置转成模型类，走的都是这条路，元类方案底层也是这次调用。',
          '注意「调用类」的入口是 `type(C).__call__`，不是 `C.__call__`：在元类里定义 __call__ 控制实例化，比在类的 __new__ 里到处打补丁干净。多继承时新类的元类必须是一切基类元类的最衍生者，互不兼容直接 TypeError，工程做法是让一个基类携带唯一元类。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '元类单例、不可变子类型与 __init_subclass__ 注册',
      code: `class Singleton(type):
    _insts: dict[type, object] = {}
    def __call__(cls, *args, **kwargs):
        # 拦的是 cls(...) 这个动作，比在 __new__ 里判断更稳
        if cls not in cls._insts:
            cls._insts[cls] = super().__call__(*args, **kwargs)
        return cls._insts[cls]   # 第二次起 __init__ 不再执行，热更新要另设方法

class Config(metaclass=Singleton):
    def __init__(self, path: str = "app.yaml"):
        self.path = path

class Upper(str):
    def __new__(cls, value: str):
        # str 创建即定型，__init__ 改不动值，只能在 __new__ 里加工
        return super().__new__(cls, value.upper())

class Plugin:
    registry: dict[str, type] = {}
    def __init_subclass__(cls, name: str, **kwargs):
        super().__init_subclass__(**kwargs)  # 协作式调用，基类链都要收到 kwargs
        cls.registry[name] = cls             # 子类定义即注册，不需要元类

class Ping(Plugin, name="ping"):   # 类定义关键字直达 __init_subclass__
    pass`,
    },
    followUps: [
      {
        question: '__new__ 返回了别的类的实例，__init__ 还会执行吗？',
        answer:
          '不会。`type.__call__` 里有 `isinstance(x, C)` 检查，不通过就跳过 __init__ 直接返回 x。这正是「复用缓存对象」和工厂型 __new__ 能安全存在的原因——但也意味着你绕过 __new__ 直接 `object.__new__(C)` 拿到的实例是没初始化过的。',
      },
      {
        question: '有了 __init_subclass__ 还要学元类吗？',
        answer:
          '自己写代码九成场景不用元类，但读框架绕不开：Django ORM 的字段收集、abc 的抽象校验、SQLAlchemy 的声明式基类都是元类实现。判断标准就一条：需求停留在「子类注册和校验」用 __init_subclass__；要改变「类作为对象的行为」（拦截属性、控制实例化）才用元类。',
      },
      {
        question: '元类里的 __call__ 和实例的 __call__ 是一回事吗？',
        answer:
          '同一套协议，宿主不同：`obj(...)` 调 `type(obj).__call__`，所以 `C(...)` 调的是元类的 __call__，`x(...)` 调的是类的 __call__。元类定义 __call__ 返回缓存实例，就是「调用类拿单例」的实现。',
      },
    ],
  },

  {
    id: 'generators-and-iterators',
    category: 'core',
    subCategory: '函数与迭代器',
    title: '生成器和迭代器是什么关系？yield 凭什么能做到惰性求值？',
    frequency: 'high',
    tags: ['迭代协议', '生成器', 'yield', '惰性求值', '协程'],
    tldr: '迭代器是实现了 `__iter__`/`__next__` 协议、被 for 循环拉取的对象；生成器是它的语法糖：调用函数只返回外壳、一行代码不跑，`next` 到哪算到哪，千万级数据流内存恒定。',
    standardAnswer: [
      {
        point: '迭代协议',
        detail:
          'for 先执行 `iter(obj)`：对象有 `__iter__` 就取回迭代器，否则回退到老协议，用 `__getitem__` 从 0 开始逐个试探。之后反复 `next()`，迭代器每次返回一个值，抛 `StopIteration` 宣告结束。要分清身份：list 是可迭代对象但不是迭代器，每次 `iter()` 返回新游标；迭代器本身是一次性的，重遍历必须重新取。',
      },
      {
        point: '惰性求值原理',
        detail:
          '函数体里出现 yield，编译时就打上 CO_GENERATOR 标记：调用不执行代码，而是创建一个把**栈帧搬到堆上**的生成器对象，局部变量和指令指针都保存在帧里。每次 `next` 从上次 yield 处恢复，执行到下一个 yield 再挂起。生产方只在被要求时前进一步，中间不建任何列表——这就是惰性求值，内存 O(1)。',
      },
      {
        point: 'yield from',
        detail:
          'PEP 380 引入，把迭代委托给子生成器：产出值、接收 send、转发 close 和异常全部自动直通，还正确划分了 StopIteration 的边界。asyncio 出现之前，「协程调协程」全靠它，`async/await` 本质就是 yield from 链的编译优化版。',
      },
      {
        point: 'send 双向通道',
        detail:
          '`next(g)` 等价 `g.send(None)`，只拉值；`send(x)` 会让 x 成为**当前 yield 表达式的值**，数据能流进生成器；`throw` 在挂起点注入异常，`close` 抛 GeneratorExit。生成器因此从「单向吐数的迭代器」升级为双向控制流，状态机和命令循环都能用平铺代码写出来。',
      },
      {
        point: '与协程关系',
        detail:
          '演化链是 PEP 342（send/throw）→ PEP 380（yield from）→ PEP 492（`async def` 独立成 coroutine 类型）。现在两者类型不同、接口分家：for 不能迭代协程，`await` 也不能接生成器。一句话总结：迭代器面向「拉数据」，协程面向「让控制权」，底座都是同一套帧暂停机制，语义已经分开。',
      },
    ],
    deepDive: [
      {
        heading: '生成器表达式与内存',
        paragraphs: [
          '`(n * n for n in range(10**7))` 只创建一个对象，列表推导会立刻物化七千万个整数；GB 级日志过滤用生成器链式组合，峰值内存是常量级。',
          '两个代价要知道：生成器**只能消费一次**，再遍历得到空；创建时最外层可迭代对象已经求好——把 list 传进生成器表达式，省的是产出侧内存，源列表一分不少。需要同时多次访问或随机下标时，就该老实用列表。',
        ],
      },
      {
        heading: '迭代器 vs 生成器 vs 协程',
        paragraphs: [],
        table: {
          columns: ['维度', '自定义迭代器', '生成器', '协程'],
          rows: [
            ['实现方式', '类写 __iter__/__next__', '函数 + yield', 'async def'],
            ['谁来驱动', 'for / next', 'for / next / send', '事件循环 await'],
            ['暂停位置', 'next 返回处', 'yield 表达式处', 'await 处'],
            ['典型用途', '封装游标、流式接口', '大数据管道', 'IO 并发'],
          ],
        },
      },
      {
        heading: '耗尽与 PEP 479',
        paragraphs: [
          '生成器耗尽后再 `next` 直接抛 StopIteration；在**已经结束后**调用 send/throw 同样抛 StopIteration，close 则是静默 no-op。',
          '3.7 起生成器内部逃逸的 StopIteration 会被转成 RuntimeError（PEP 479）。原因很实际：生成器里一句 `next(空的it)` 若按老行为等于「正常收尾」，会悄悄终止外层 for，造成无感的数据截断。close 触发的 GeneratorExit 处理路径里也不允许再 yield，否则同样 RuntimeError。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '惰性管道与 send 驱动的状态机',
      code: `from collections.abc import Iterator

def read_lines(path: str) -> Iterator[str]:
    with open(path, encoding='utf-8') as fh:
        yield from (line.rstrip('\\n') for line in fh)  # 逐行流式，不物化整个文件

def pipeline(rows: Iterator[str]) -> Iterator[tuple[int, int]]:
    nums = (int(r) for r in rows if r.strip())         # 过滤与映射串成常数内存的链
    return ((n, n * n) for n in nums if n % 3 == 0)

def account():
    balance = 0
    while True:
        op = yield balance          # 外部 send 进来的命令落在这里
        if op[0] == 'add':
            balance += op[1]

g = account()
next(g)                            # 先生成器「点火」：跑到第一个 yield 挂起
print(next(pipeline(iter(['1', '2', '3', '6']))))  # (3, 9)
print(g.send(('add', 100)))        # 双向通道：命令流进，余额流出`,
    },
    followUps: [
      {
        question: '处理大文件，用生成器还是列表？',
        answer:
          '单次遍历且内存受限才用生成器；需要多次遍历、切片、随机访问或序列化输出就用列表。生成器是一次性的，同一份数据要给多个消费者，直接物化成列表更诚实——二次遍历拿到空集合是最常见的事故现场。',
      },
      {
        question: 'iter(obj) 和直接调 obj.__iter__() 有什么区别？',
        answer:
          'iter() 走完整协议：没有 `__iter__` 时自动回退到 `__getitem__` 试探，还支持双参形式 `iter(callable, sentinel)`——反复调用直到返回哨兵值为止，读 socket 到特定终止符是标准用法。直接调魔术方法会跳过这些兜底。',
      },
      {
        question: '生成器里的 finally 什么时候执行？',
        answer:
          '三种时机：正常耗尽、被 close()（此时挂起点抛 GeneratorExit）、引用消失被 GC 时。规则是 finally 里可以释放资源但不能再 yield——close 路径上再产出值会 RuntimeError。跨进程或异步场景要确定时机，就显式 close，别赌 GC。',
      },
    ],
  },

  {
    id: 'with-context-managers',
    category: 'core',
    subCategory: '函数与迭代器',
    title: 'with 语句依赖什么协议？异常会被 __exit__ 吞掉吗？',
    frequency: 'medium',
    tags: ['上下文管理器', '__exit__', 'contextlib', 'async with', '资源管理'],
    tldr: 'with 把「获取—释放」固化成语法：`__enter__` 交出资源，`__exit__` 无论正常还是异常都会执行；它返回 True 就吞掉异常，返回 None/False 则原样上抛。',
    standardAnswer: [
      {
        point: '协议本身',
        detail:
          '进入时调 `type(x).__enter__()`，返回值绑定给 as 变量；离开代码块——无论是走完、return 还是抛异常——都调 `__exit__(exc_type, exc, tb)`。返回 True 表示异常已就地处理，流程从 with 之后继续；返回 None 或 False 则原异常继续传播。`__exit__` 忘了显式 return 是「意外吞异常」的经典来源。',
      },
      {
        point: '释放兜底',
        detail:
          '与 try/finally 相比，with 的释放调用由编译器生成，异常路径不可能漏；资源生命周期和代码块作用域严格对齐，读代码一眼看到边界。`__enter__` 自身抛异常时不会调 `__exit__`，所以资源必须在 `__enter__` 里获取成功，不能只登记一半。',
      },
      {
        point: '生成器版实现',
        detail:
          '`@contextlib.contextmanager` 把 yield 恰好一次的生成器变成上下文管理器：yield 之前是 `__enter__`，yield 表达式的值就是 as 拿到的东西；代码块正常结束则 `next()` 续跑收尾，代码块抛异常则 `throw()` 把异常注入 yield 点，生成器里的 try/finally 负责清理。suppress、redirect_stdout、ExitStack 全建在这一个机制上。',
      },
      {
        point: '异步版本',
        detail:
          '`async with` 走 `__aenter__/__aexit__`：获取资源这件事本身就要 await，可能被事件循环挂起，普通 with 保证不了获取与释放之间不被其他任务插队，async 协议把挂起点显式化。asyncio.Lock、aiohttp 会话、异步游标都必须用它。注意 Lock 的 `acquire()` 是协程而 `release()` 是同步方法。',
      },
      {
        point: '数据库与锁',
        detail:
          '连接、游标一律 with，保证异常路径也归还连接池；但 SQLAlchemy 的 `with session:` 退出时只 close 不提交，事务边界要显式 `with session.begin():`，或自包一层 commit/rollback 的上下文管理器。锁用 `with lock:`，把网络 IO 挪出临界区，锁块里只留必须互斥的几行。',
      },
    ],
    deepDive: [
      {
        heading: '__exit__ 与异常流转',
        paragraphs: [
          '代码块里的异常被运行时捕获后打包成三个参数传给 `__exit__`：返回 True 就抹掉现场，traceback 里查不到任何痕迹。所以排查「线上静默失败」第一步是全局搜自定义 `__exit__` 和 `contextlib.suppress` 的返回值。',
          '并列多个上下文管理器时按**后进先出**退出：`with A(), B():` 先执行 B 的 `__exit__` 再执行 A 的，与嵌套 finally 的顺序一致；任何一个退出阶段再抛异常，按未处理异常向上传播。',
        ],
      },
      {
        heading: 'with vs __del__',
        paragraphs: [],
        table: {
          columns: ['维度', 'with 上下文管理器', '__del__'],
          rows: [
            ['释放时机', '离开代码块，确定', 'GC 回收时，不确定'],
            ['异常可见性', '沿调用栈正常传播', '打印后直接忽略'],
            ['解释器退出阶段', '正常执行', '可能被整体跳过'],
            ['适用场景', '文件、锁、事务、连接', '只配做兜底日志'],
          ],
        },
      },
      {
        heading: 'ExitStack 与动态数量',
        paragraphs: [
          'with 语法要求资源数量编译期写死；运行时才知道要开 N 个（N 个连接、M 层事务）就用 `contextlib.ExitStack`，`enter_context` 逐个压栈，正常离开或异常时**倒序全部退出**，中途失败则已入栈的全部回滚。FastAPI 依赖注入里 yield 依赖的请求级清理就是这套机制。',
          '3.10 起还有 `contextlib.AsyncExitStack`，同步和异步上下文可以混着入栈，由 `async with` 统一驱动——异步框架的生命周期管理基本都落在它上面。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '协议两种写法与动态回滚',
      code: `from contextlib import contextmanager, ExitStack

class Pooled:
    def __init__(self, pool):
        self.pool = pool
    def __enter__(self):
        self.conn = self.pool.get()   # 取不到就抛；此时 __exit__ 不会被调用
        return self.conn
    def __exit__(self, exc_type, exc, tb):
        self.pool.put(self.conn)      # 不写 return 即 False：异常照常上抛
        # 只有确定能就地修好，才允许 return True 吞掉异常

@contextmanager
def transaction(session):
    trans = session.begin()           # setup 段就是 __enter__
    try:
        yield trans                   # 代码块在挂起点执行，as 拿到 trans
    except Exception:
        trans.rollback()              # 异常被 throw 注入到这里
        raise                         # 上抛与否是策略，默认要抛
    else:
        trans.commit()                # 正常结束才提交

def run_all(sessions):
    with ExitStack() as stack:        # 资源数量运行时才确定
        for s in sessions:
            stack.enter_context(transaction(s))
        # 此处之前任何异常，已开启的事务全部自动回滚`,
    },
    followUps: [
      {
        question: '__exit__ 返回 True，异常到底去哪了？',
        answer:
          '彻底消失：栈被清空，调用方和日志都不会知道发生过异常。只有 suppress 这种「语义上预期内」的场景合理，业务代码里吞异常等于埋雷。评审标准一句话：`return True` 必须配注释说明吞的是什么、为什么可以吞。',
      },
      {
        question: '能在 __exit__ 里 await 吗？',
        answer:
          '不能，`__exit__` 是同步协议，await 会直接 SyntaxError。异步释放走 `__aexit__`，由 `async with` 去 await。像 asyncio.Lock 这种「获取异步、释放同步」的资源，acquire 用 await，release 是普通方法，所以标准姿势就是 `async with lock:`。',
      },
      {
        question: 'with open() 和靠 GC 自动关文件有区别吗？',
        answer:
          'CPython 里文件对象引用归零时 close 很快发生，看着差不多；但循环里漏 with、异常路径提前 return，会攒出「too many open files」，PyPy 或对象成了环时更是不知道何时才关。跨实现、跨生命周期的代码只认 with，不赌 GC 时机。',
      },
    ],
  },
]