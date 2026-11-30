/**
 * 03 数据库与缓存
 * 字段规范见 docs/content-schema.md：每个字段都要写满，不写占位文案。
 */
export default [
  {
    id: 'mysql-bplus-tree-index',
    category: 'infra',
    subCategory: 'MySQL',
    title: 'MySQL 的索引为什么用 B+ 树而不是 B 树、哈希或跳表？什么是回表和覆盖索引？',
    frequency: 'high',
    tags: ['B+树', '聚簇索引', '覆盖索引', '回表', '最左前缀'],
    tldr: 'B+ 树非叶节点只存键，扇出大树高低，千万行约三层、点查三次页读取；叶子用链表串联，范围查询顺序扫。二级索引叶子存主键值，回表取整行；覆盖索引可免回表。',
    standardAnswer: [
      {
        point: 'B+ 树 vs B 树',
        detail:
          'B+ 树的非叶节点只存键和页指针、不存数据行，一个 16KB 页能放一千多个键（bigint 主键 8 字节加 6 字节指针约 1170 个），千万行数据树高稳定在 3 层左右；B 树每个节点都挂数据，键变胖、树变高，磁盘 IO 次数随之上升。另外 B+ 树把所有数据（或主键值）放在叶子层并用双向链表串联，范围查询定位到起点后顺序扫链表即可；B 树要做中序遍历，节点在磁盘上物理不连续，随机 IO 多。',
      },
      {
        point: 'B+ 树 vs 哈希',
        detail:
          '哈希索引等值查询 O(1)，比 B+ 树的 3~4 次页访问快，但它不支持范围查询、排序和前缀匹配，哈希冲突严重时退化成链表逐桶比对。InnoDB 的自适应哈希索引（adaptive hash index）就是对热点等值页自动在内存里建的哈希层，它加速的是「已经定位到某个 B+ 树页」之后的访问，不是替代 B+ 树。',
      },
      {
        point: 'B+ 树 vs 跳表',
        detail:
          '跳表是纯内存结构：节点是带随机层数的指针对象，一次查找要顺着散落的指针逐跳走，对缓存和磁盘页都不友好；B+ 树的一个节点就是一个 16KB 磁盘页，读一次页就带出一批键做二分。所以磁盘型引擎选 B+ 树，内存型结构才选跳表——Redis 的 ZSet 底层就是 skiplist，LSM 系的 RocksDB 也用跳表做 memtable。',
      },
      {
        point: '聚簇索引与回表',
        detail:
          'InnoDB 的表本身就是一棵以主键为 key 的 B+ 树，叶子节点存放整行数据，这叫聚簇索引（索引组织表）。二级索引（普通索引）的叶子节点只存「索引列 + 主键值」，于是 `WHERE 二级索引列 = x` 要先沿二级索引树找到主键值，再拿主键回到聚簇索引树取整行——走两棵树，第二段就是回表。MySQL 里回表的代价是随机 IO，一次查询回表几千行时优化器会直接放弃索引改全表扫。',
      },
      {
        point: '覆盖索引与最左前缀',
        detail:
          '如果查询需要的列全部包含在二级索引里（索引列加上叶子自带的主键列），就不用回表，EXPLAIN 的 Extra 显示 `Using index`，这就是覆盖索引，`SELECT *` 是它最常见的敌人。联合索引 `(a,b,c)` 的排序规则是先按 a、a 相同按 b、b 相同按 c，所以查询必须从最左列开始连续匹配：给了 a 才能用 b，对 b 做范围查询后 c 就不再有序、无法用于定位，只能靠 ICP（索引条件下推）在索引内部过滤。',
      },
    ],
    deepDive: [
      {
        heading: '四种索引结构对比',
        paragraphs: ['面试要把「为什么是 B+ 树」答成一组针对性排除：'],
        table: {
          columns: ['维度', 'B+ 树', 'B 树', '哈希', '跳表'],
          rows: [
            ['数据存储', '只在叶子层', '每层节点都存', '桶里存行指针', '节点即数据'],
            ['单节点容量', '键小、扇出约 1170', '键+数据、扇出小', '—', '—（内存指针）'],
            ['千万行树高', '3 层左右', '4~5 层起', '1 次（等值）', '—'],
            ['范围/排序', '叶子链表顺序扫', '中序遍历、随机 IO', '不支持', '支持（指针跳）'],
            ['存储介质适配', '磁盘页式读取', '磁盘，页利用率低', '内存场景', '内存/LSM'],
          ],
        },
      },
      {
        heading: '三层树能装多少行',
        paragraphs: [
          'InnoDB 页默认 16KB（`innodb_page_size`）。非叶节点一条记录 = 主键 bigint 8B + 页指针 6B ≈ 14B，一页约 1170 个分叉；叶子页存整行，按每行约 1KB 算一页 16 行。三层就是 1170 × 1170 × 16 ≈ 2100 万行——所以「千万级单表、主键点查约 3 次页访问」是背得出来的数字。',
          '实际上根节点和中间层几乎常驻 buffer pool（缓冲池，InnoDB 的热页缓存），一次主键点查通常只有一两次物理 IO 落在叶子层。',
        ],
      },
      {
        heading: '为什么主键建议自增',
        paragraphs: [
          '自增主键按序追加到叶子链表尾部，页写满才分裂，树紧凑；随机 UUID 会插到任意位置，频繁触发页分裂、留下一页页半空的碎片，写放大明显。还有一个连带效应：二级索引的叶子存的是主键值，主键越胖，每一棵二级索引都被跟着撑胖。工程折中是雪花 ID——64 位整型、时间前缀趋势递增。',
          '行里没有显式主键时，InnoDB 依次选：第一个非空唯一索引 → 内部生成的 6 字节 `DB_ROW_ID` 隐藏主键。',
        ],
      },
    ],
    codeExample: {
      lang: 'sql',
      title: '回表、覆盖索引与最左前缀的 SQL 验证',
      code: `-- 联合索引：先按 city 有序，city 相同再按 age 有序
CREATE INDEX idx_city_age ON users (city, age);

-- 回表：SELECT * 需要拿主键回聚簇索引取整行
EXPLAIN SELECT * FROM users WHERE city = '杭州' AND age = 25;
-- Extra 无 Using index，走了 idx_city_age 但必须回表

-- 覆盖索引：查询列全在二级索引里（含叶子自带的主键 id），免回表
EXPLAIN SELECT id, city, age FROM users WHERE city = '杭州' AND age = 25;
-- key = idx_city_age, Extra = Using index

-- 最左前缀：缺了 city 这一头，索引完全用不上
EXPLAIN SELECT id FROM users WHERE age = 25;            -- type = ALL
-- 范围断链：city 等值 + age 范围后，若还有第三列 level 则无法继续定位
SELECT id FROM users WHERE city = '杭州' AND age > 20;  -- range，仍高效`,
    },
    followUps: [
      {
        question: '长字符串字段怎么建索引？',
        answer:
          '单列索引有长度上限（utf8mb4 下 767/3072 字节），超长时用前缀索引 `INDEX(email(12))`：页内条目更多、扇出更大。代价是前缀可能撞（匹配后仍要回表确认），且前缀索引不能用于 ORDER BY；前缀长度按 `COUNT(DISTINCT LEFT(email, n)) / COUNT(*)` 选到接近全列区分度的最小 n。',
      },
      {
        question: '加了索引就一定会走吗？',
        answer:
          '不一定，优化器按成本选：低区分度列（性别、状态）或预估要回表超过全表两三成时，随机 IO 总成本高于全表顺序扫，直接 type = ALL。判断标准只有一个——EXPLAIN 的 key 和 rows，别凭直觉，也别随手 FORCE INDEX。',
      },
      {
        question: '大表加索引怎么不停写？',
        answer:
          'MySQL 5.6+ 的 online DDL（ALGORITHM = INPLACE）建索引期间可读写，只在开始和结束拿短暂的元数据锁；8.0 部分变更支持 ALGORITHM = INSTANT。超大表用 gh-ost 或 pt-online-schema-change 建影子表双写再原子改名，避免主从延迟和 MDL 排队。',
      },
    ],
  },

  {
    id: 'mysql-mvcc-transaction',
    category: 'infra',
    subCategory: 'MySQL',
    title: 'MySQL 的四大隔离级别是什么？MVCC 怎么实现可重复读，又怎么防幻读？',
    frequency: 'high',
    tags: ['MVCC', '隔离级别', 'ReadView', '间隙锁', '当前读'],
    tldr: 'RR 下第一次快照读生成 ReadView 且不再变化，旧版本沿 undo log 版本链取，所以可重复读；幻读靠快照读用 MVCC、当前读用 next-key 锁两层挡，但没有 100% 消除。',
    standardAnswer: [
      {
        point: '四大隔离级别',
        detail:
          '读未提交（RU）能读到别的事务未提交的数据，即脏读；读已提交（RC）每次读都看到最新已提交版本，解决了脏读但同一查询两次结果可能不同（不可重复读）；可重复读（RR）事务内快照一致，解决了不可重复读，理论上仍可能碰到新插入的幻影行；串行化完全靠锁串行执行。InnoDB 默认 RR；Oracle 和 PostgreSQL 默认 RC，SQL Server 也是 RC。',
      },
      {
        point: '版本链',
        detail:
          '每行记录除了用户列，还隐藏 `DB_TRX_ID`（最近修改它的事务 id）和 `DB_ROLL_PTR`（回滚指针）。UPDATE 不会原地改历史：旧值写进 undo log，新行的 roll_ptr 指向它，同一个主键的所有版本串成一条从新到旧的版本链，undo log 同时兼任事务回滚的物料。',
      },
      {
        point: 'ReadView 可见性',
        detail:
          '快照读时生成一个 ReadView，记录四个字段：活跃读写事务列表 m_ids、其中最小事务号 min_trx_id、系统下一个将分配的事务号 max_trx_id、创建者自己的事务 id。判定沿版本链从新版本往旧走：版本 trx_id 等于自己 → 可见；小于 min_trx_id → 快照前就已提交，可见；大于等于 max_trx_id → 快照之后才开启的事务，不可见；介于两者之间 → 在 m_ids 里说明当时未提交、不可见，不在则说明当时已提交、可见。第一个可见版本就是本次读到的行。',
      },
      {
        point: 'RC 与 RR 的差别',
        detail:
          '机制完全相同，唯一区别是 ReadView 的生成时机：RC 每执行一条 SELECT 都重新生成，所以总能看见别人新提交的版本——不可重复读；RR 只在事务内第一条快照读时生成一次、之后复用——所以可重复。这句话是整个 MVCC 问题最省分的答法。',
      },
      {
        point: '当前读与快照读',
        detail:
          '普通 SELECT 是快照读，走 MVCC 不加锁；UPDATE、DELETE、INSERT 和 `SELECT ... FOR UPDATE` / `FOR SHARE` 是当前读，必须读最新版本（写入基于旧值会丢更新），并且要加锁防并发插入——RR 下用 next-key 锁（记录锁 + 间隙锁）锁住索引记录和记录之间的空隙，把幻读的行「插不进来」。快照读的幻读由 MVCC 挡：幻影行出现时它的 trx_id 对旧 ReadView 不可见。',
      },
    ],
    deepDive: [
      {
        heading: '隔离级别与异常',
        paragraphs: [],
        table: {
          columns: ['隔离级别', '脏读', '不可重复读', '幻读', 'InnoDB 手段'],
          rows: [
            ['READ UNCOMMITTED', '有', '有', '有', '读不加锁基本没人用'],
            ['READ COMMITTED', '无', '有', '有', '每条 SELECT 新建 ReadView'],
            ['REPEATABLE READ（默认）', '无', '无', '基本无', 'ReadView 只建一次 + next-key 锁'],
            ['SERIALIZABLE', '无', '无', '无', '所有读都加共享锁，并发最差'],
          ],
        },
      },
      {
        heading: '间隙锁与经典死锁',
        paragraphs: [
          '锁的三件套：record lock 锁单条索引记录；gap lock 锁两条记录之间的空隙，只挡插入不挡读；next-key lock = record + gap。RR 下 `WHERE id = 7 FOR UPDATE` 而 id=7 不存在时，InnoDB 锁住它前后的空隙（如 (5,10) 区间）。',
          '经典死锁：事务 A、B 都对不存在的 id=7 做 `SELECT ... FOR UPDATE`，各自拿到同一个 gap lock（间隙锁之间互相兼容）；随后 A 先 INSERT 7——插入意向锁要与 B 的 gap lock 冲突，B 的 INSERT 又与 A 的 gap lock 冲突，互为等待，死锁成立，InnoDB 检测后回滚代价小的一个。这是 RR 上「先查后插」必爆死锁的原因。',
        ],
      },
      {
        heading: 'RR 挡不住的幻读与生产选型',
        paragraphs: [
          '反例：事务 A 先快照读（无此行）；事务 B 插入一行并提交；A 再当前读（如 `UPDATE ... WHERE` 命中它）就能看到这行新数据——快照读与当前读混用时「幻影」现身，这是 MVCC 语义下的已知缝隙，RR 不是完全可串行化。',
          '互联网公司常把隔离级别改成 RC：没有间隙锁，并发和死锁都更少，配合 ROW 格式 binlog（记录行变更而非语句）主从一致性不受影响。RR 作为默认有历史原因：statement 格式 binlog 依赖 RR 的锁语义才能保证重放一致。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '两条连接演示快照读与当前读',
      code: `import pymysql

def connect():
    # autocommit=False：手动控制事务边界，两个连接模拟两个并发会话
    return pymysql.connect(host='127.0.0.1', user='app', password='***',
                           database='shop', autocommit=False)

a, b = connect(), connect()

# 1) A 的快照读：RR 下第一条 SELECT 生成 ReadView
with a.cursor() as c:
    c.execute('SELECT balance FROM account WHERE id = 1')
    print('A 快照读:', c.fetchone())            # (1000,)

# 2) B 扣款并提交
with b.cursor() as c:
    c.execute('UPDATE account SET balance = balance - 100 WHERE id = 1')
b.commit()

# 3) A 再读：快照读仍是旧值——ReadView 没变，沿版本链取 undo 里的旧版本
with a.cursor() as c:
    c.execute('SELECT balance FROM account WHERE id = 1')
    print('A 再次快照读:', c.fetchone())        # (1000,)
    # 当前读绕过 MVCC：读最新版本，并给该行加锁（B 已提交，不会被阻塞）
    c.execute('SELECT balance FROM account WHERE id = 1 FOR UPDATE')
    print('A 当前读:', c.fetchone())            # (900,)
a.commit()`,
    },
    followUps: [
      {
        question: '为什么 UPDATE 不能用快照读？',
        answer:
          '写入必须基于最新值，否则会丢更新——A 基于快照里的旧余额写回，会把 B 刚提交的扣款抹掉。所以 UPDATE/DELETE 的匹配和写入都是当前读，永远作用于最新版本。',
      },
      {
        question: 'MVCC 和两阶段锁是什么关系？',
        answer:
          '两条并发的路，InnoDB 同时用：快照读走 MVCC，读不加锁、读写互不阻塞，靠版本链发旧数据；当前读走 2PL（两阶段锁，事务结束才释放），靠 record/gap 锁阻止冲突写入。RC 和 RR 的差异也只落在 MVCC 一侧（ReadView 时机），锁一侧 RR 才额外有间隙锁。',
      },
      {
        question: '间隙锁怎么规避？',
        answer:
          '三种判断：能改成 RC 就改 RC（RC 无间隙锁）；「先查不存在再插入」的并发写法改成 `INSERT ... ON DUPLICATE KEY UPDATE` 或唯一索引 + 捕获重复键错误，从根上不依赖锁防重；实在要留在 RR，就用 `SHOW ENGINE INNODB STATUS` 看 LATEST DETECTED DEADLOCK 定位锁区间再收窄。',
      },
    ],
  },

  {
    id: 'mysql-index-failure-slow-query',
    category: 'infra',
    subCategory: 'MySQL',
    title: '索引在什么情况下会失效？EXPLAIN 怎么读，深分页怎么优化？',
    frequency: 'high',
    tags: ['索引失效', 'EXPLAIN', '慢查询', '深分页', '隐式类型转换'],
    tldr: '失效核心是索引列被函数包裹或隐式转换、最左前缀断链、前导 % 的 LIKE；EXPLAIN 盯 type、key、rows、Extra 四列；深分页用延迟关联或游标翻页替代大 OFFSET。',
    standardAnswer: [
      {
        point: '隐式类型转换',
        detail:
          'MySQL 做不同类型比较时把字符串转数字：int 列和字符串常量比较，转的是常量一侧，索引不受影响；但 varchar 列和数字比较（`WHERE phone = 13800001111`），等于对列做 `CAST(phone AS DOUBLE)`，索引列被包了函数，只能全表扫。join 两侧列字符集不一致（utf8 与 utf8mb4）同理，被转换的一侧索引失效。',
      },
      {
        point: '函数包裹与模式匹配',
        detail:
          "索引里存的是列的原始值排好序，`WHERE YEAR(created_at) = 2024`、`WHERE id + 1 = 2` 要算完才能比，有序性用不上，改成范围条件 `created_at >= '2024-01-01' AND created_at < '2025-01-01'` 即可走索引。LIKE 同理：`'杭州%'` 前缀确定、能按有序索引定位，`'%大小%'` 起点不定、必扫。8.0.13+ 支持函数索引 `((YEAR(dt)))`，查询表达式一致就能用。",
      },
      {
        point: '最左前缀断链与 OR',
        detail:
          '联合索引 (a,b,c)：跳过 a 直接查 b 用不上；对 a 做范围查询后 b、c 不再全局有序，只能靠 ICP 在索引里过滤。不同列的 OR（`WHERE a = 1 OR b = 2`）只要有一侧没索引，MySQL 就放弃索引全表扫；两侧都有时可走 index_merge 把两个结果集求并。IN 是多个等值，不算范围断链。',
      },
      {
        point: 'EXPLAIN 四列',
        detail:
          'type 是访问类型，从好到坏 const（主键等值）> eq_ref（join 走对方主键）> ref（二级索引等值）> range（索引范围）> index（全索引扫）> ALL（全表），到 range 才算用了索引的有序性；key 是实际选中的索引，possible_keys 有但 key 为 NULL 说明优化器嫌贵放弃了；rows 是预估扫描行数，和 filtered（过滤后剩余比例）一起决定回表成本；Extra 里 `Using index` 覆盖索引（好），`Using index condition` 走了 ICP（正常），`Using filesort` 内存/磁盘重排序、`Using temporary` 建了临时表（要治理的两个信号）。',
      },
      {
        point: '深分页优化',
        detail:
          '`LIMIT 1000000, 10` 的代价是取前 100 万零 10 行再丢掉 100 万行——每行都要走完 B+ 树定位（二级索引还要逐次回表），最后只留 10 行。两条优化：延迟关联，先用覆盖索引子查询只扫出这 10 个主键 `JOIN (SELECT id ... LIMIT 1000000, 10) t`，回表只有一次；游标翻页（seek），`WHERE id > 上次最大id ORDER BY id LIMIT 10`，每页都是索引定位 O(logN)，代价是不能跳页——信息流类场景的标准答案。',
      },
    ],
    deepDive: [
      {
        heading: '失效场景与改写',
        paragraphs: [],
        table: {
          columns: ['场景', '为什么失效', '改写'],
          rows: [
            ['varchar 列 = 数字', '列被 CAST 成数字，等于套函数', '字面量加引号，类型对齐'],
            ['WHERE YEAR(t) = 2024', '索引存原始值，算完才能比', '改范围条件，或 8.0 函数索引'],
            ["LIKE '%xx%'", '前缀不确定，无法定位起点', '前缀匹配 / ES 全文检索'],
            ['联合索引跳列', '只保证最左连续前缀有序', '等值列在前，范围列在后'],
            ['OR 有一侧无索引', '结果集要靠全表兜底', '两侧都建索引或拆 UNION ALL'],
            ['!= / IS NULL / NOT IN', '不是绝对失效，按区分度算成本', '以 EXPLAIN 结果为准'],
          ],
        },
      },
      {
        heading: '失效不是绝对的',
        paragraphs: [
          '上面所有规则最终都过优化器成本估算：`WHERE status = 0` 走不走索引，取决于 status=0 占全表比例——回表是随机 IO，比例一高（经验值约 20%~30% 以上）全表顺序扫反而便宜。所以「NOT IN 一定不走索引」这类口诀只对一半，判断标准永远是 EXPLAIN 的 key 和 rows。',
        ],
      },
      {
        heading: '慢查询怎么找出来',
        paragraphs: [
          '慢查询日志默认阈值 `long_query_time = 10` 秒，生产一般压到 0.5~1 秒并开 `log_queries_not_using_indexes`；用 `mysqldumpslow` 或 pt-query-digest 按指纹聚合，拿到「出现次数 × 总耗时」最高的 SQL 再逐条 EXPLAIN。优化顺序：先看执行计划选型对不对，再看能不能覆盖索引免回表，最后才动表结构和分页方式。',
        ],
      },
    ],
    codeExample: {
      lang: 'sql',
      title: '失效改写与深分页两板斧',
      code: `-- 隐式转换：phone 是 varchar，数字字面量导致列被 CAST，type = ALL
SELECT id FROM users WHERE phone = 13800001111;
SELECT id FROM users WHERE phone = '13800001111';   -- 正确：类型一致

-- 函数包裹：改写成范围，命中 created_at 索引
SELECT id FROM orders WHERE created_at >= '2024-01-01'
  AND created_at < '2025-01-01';

-- 深分页·延迟关联：子查询只扫覆盖索引取 10 个主键，回表只发生 10 次
SELECT o.* FROM orders o
JOIN (SELECT id FROM orders ORDER BY id LIMIT 1000000, 10) AS t
  ON o.id = t.id;

-- 深分页·游标翻页：每页从上次位置 O(logN) 定位，适合App无限下滑
SELECT * FROM orders WHERE id > 1000000 ORDER BY id LIMIT 10;`,
    },
    followUps: [
      {
        question: 'LIMIT 1000000, 10 走的是主键，为什么还慢？',
        answer:
          '主键树就是表本身，不存在二级索引回表，但 MySQL 仍要沿叶子链表把前 100 万条记录逐条「取出再丢弃」，这 100 万次解引用和页访问省不掉。延迟关联把这段扫描限制在最窄的索引列上，游标翻页则直接跳过扫描——两者才是解法。',
      },
      {
        question: '覆盖索引是不是列越多越好？',
        answer:
          '不是。每多一列，写入时每个二级索引都要维护这列，写放大；长文本列还会撑大索引页、降低扇出。原则：把该查询真正 SELECT 的窄列放进去，TEXT/JSON 大列留在表里，别为一条 SQL 建二十列的覆盖索引。',
      },
      {
        question: 'ORDER BY 也优化吗？',
        answer:
          '优化。排序能否省掉 filesort 同样看最左前缀：`WHERE city = ? ORDER BY age` 配 (city, age) 时，定位到 city 段后 age 天然有序，直接顺序输出；WHERE 里对排序列之前的索引列做了范围查询，就会退化出 filesort，Extra 出现 Using filesort 就检查索引列序。',
      },
    ],
  },

  {
    id: 'sqlalchemy-async-orm',
    category: 'infra',
    subCategory: 'ORM 与查询优化',
    title: 'SQLAlchemy 异步 ORM 怎么避免 N+1？为什么懒加载会报错，expire_on_commit 怎么配？',
    frequency: 'high',
    tags: ['SQLAlchemy', 'AsyncSession', 'N+1', '连接池', 'expire_on_commit'],
    tldr: 'AsyncSession 下隐式懒加载触发不了 await，直接抛 MissingGreenlet；关联必须显式 joinedload / selectinload 预加载，提交后还要 expire_on_commit=False 才能继续用对象。',
    standardAnswer: [
      {
        point: '异步架构',
        detail:
          'SQLAlchemy 没有把同步 ORM 重写一遍，而是用 greenlet 把异步 IO 包在同步风格的代码下面：你在协程里 `await session.execute(...)`，session 内部挂起当前 greenlet、把真正的网络收发交给事件循环，底层驱动是 asyncpg、aiomysql、aiosqlite 这类异步实现。所以写法上仍是命令式，但整个 session 必须在事件循环里跑。',
      },
      {
        point: 'N+1 是什么',
        detail:
          "默认 relationship 的 lazy='select'：查 100 个订单一条 SQL，随后访问每个订单的 items 时各补一条 SELECT，总共 101 条——列表接口最常见的性能事故。异步下它更危险：属性访问是同步语法，但懒加载要 await IO，SQLAlchemy 无法在同步访问里塞进 await，直接抛 `sqlalchemy.exc.MissingGreenlet`（greenlet_spawn has not been called），等于把隐式 N+1 变成显式报错。",
      },
      {
        point: '预加载三选一',
        detail:
          'joinedload 把关联表 LEFT JOIN 进当前 SQL，一条搞定，适合多对一/一对一——行不会翻倍；对一对多集合用它，父行的列会随集合大小成倍重复，ORM 还要客户端去重。selectinload 先取父行，再发第二条 `WHERE order_id IN (...)` 取子行，两次查询没有行放大，是集合的默认选择。subqueryload 把原始查询整个复制成子查询再 join 回取子行，不依赖 IN 列表、适合集合巨大又无法用 IN 的场合，但 SQL 更重，分页场景不如 selectinload。兜底手段：模型上声明 lazy="raise"，漏写预加载立刻报错，好过线上悄悄 N+1。',
      },
      {
        point: 'expire_on_commit',
        detail:
          'Session 默认 expire_on_commit=True：commit 后所有实例属性标记过期，下次访问自动重新 SELECT 拿最新值。同步程序里这很方便，异步 session 里 commit 返回后往往已经出了 greenlet 上下文，再读属性就要发查询而发不出去——同样炸 MissingGreenlet。Web 后端的标配是 async_sessionmaker(engine, expire_on_commit=False)：commit 后把对象当普通数据直接序列化返回，需要最新库内状态就再查一次。',
      },
      {
        point: '连接池',
        detail:
          'create_async_engine 的关键参数：pool_size 常驻连接、max_overflow 突发上限、pool_pre_ping=True 取连接前先 ping 一下防止拿到已被服务端掐掉的死连接、pool_recycle 定期重建——必须小于数据库的 wait_timeout（MySQL 默认 28800 秒），否则空闲久了就是「MySQL server has gone away」。注意 asyncpg 的 async engine 默认用 NullPool（每条语句新建再关连接），要享受上面的池参数得显式传 poolclass=AsyncAdaptedQueuePool。',
      },
    ],
    deepDive: [
      {
        heading: '三种预加载取舍',
        paragraphs: [],
        table: {
          columns: ['维度', 'joinedload', 'selectinload', 'subqueryload'],
          rows: [
            ['SQL 条数', '1（LEFT JOIN）', '2（父 + IN 子）', '2（子查询复制）'],
            ['适合关系', '多对一 / 一对一', '一对多集合', '巨大集合、IN 放不下'],
            ['行放大', '集合场景严重', '无', '无'],
            ['与 LIMIT 分页', '集合需包一层子查询', '直接对当页主键取子行', '子查询里排序分页受限'],
            ['默认建议', 'to-one 首选', '集合首选', '特殊场景备用'],
          ],
        },
      },
      {
        heading: 'MissingGreenlet 的三个触发点',
        paragraphs: [
          "一、访问未加载的 relationship（隐式懒加载）——改查询加 options(selectinload(...))，或 `await session.refresh(obj, ['items'])`；二、commit / rollback 之后读过期属性——expire_on_commit=False 或重新查询；三、在非协程上下文（线程、同步测试代码）碰 AsyncSession——只能在事件循环内用。报错信息里出现 greenlet_spawn 基本都是这三种之一。",
        ],
      },
      {
        heading: '身份映射与会话边界',
        paragraphs: [
          '同一 session 内按主键缓存对象（identity map，身份映射）：`session.get(Order, 1)` 第二次不再发 SQL，直接返回同一实例。因此 session 不是线程/协程安全的，绝不能跨请求共享；标准做法是每个请求一条 session（FastAPI 用依赖 yield），长任务按阶段开关 session，别让一条连接为一个慢逻辑占几分钟。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'FastAPI + AsyncSession：池参数与显式预加载',
      code: `from typing import AsyncIterator
from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (AsyncSession, async_sessionmaker,
                                    create_async_engine)
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.pool import AsyncAdaptedQueuePool

# asyncpg 默认 NullPool（每语句新建连接），池参数要配 AsyncAdaptedQueuePool 才生效；
# pool_recycle 必须小于数据库 wait_timeout（MySQL 默认 28800s），防「server has gone away」
engine = create_async_engine(
    'postgresql+asyncpg://app:***@127.0.0.1:5432/shop',
    poolclass=AsyncAdaptedQueuePool,
    pool_size=10,
    max_overflow=20,
    pool_recycle=1800,
    pool_pre_ping=True,
)
# 默认 True：commit 后属性过期，再访问要重查——出了 greenlet 上下文就是 MissingGreenlet
SessionFactory = async_sessionmaker(engine, expire_on_commit=False)

async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionFactory() as session:
        yield session            # 请求结束自动关闭并把连接还给池

async def list_orders(session: AsyncSession = Depends(get_session)):
    stmt = (
        select(Order)
        # 多对一不会让行翻倍，JOIN 省一次往返；集合用 IN 二次查询，避免行放大
        .options(joinedload(Order.user), selectinload(Order.items))
        .order_by(Order.id.desc())
        .limit(20)
    )
    orders = (await session.execute(stmt)).scalars().all()
    await session.commit()       # 尽早结束事务，连接提前回池
    return orders                # expire_on_commit=False，提交后属性仍可读`,
    },
    followUps: [
      {
        question: '忘了写 selectinload，代码里直接 order.items 会怎样？',
        answer:
          "异步下立刻抛 MissingGreenlet，这是「好事」——它逼你把 N+1 消灭在开发期。补法二选一：改主查询加 options；或 `await session.refresh(order, ['items'])` 单独补查。想更早暴露就在模型上写 lazy='raise'。",
      },
      {
        question: '连接池大小怎么定？',
        answer:
          '从数据库侧算：总连接数 ≤ max_connections ÷ 应用实例数，留出运维余量。应用并发高于池容量时，多出的请求只是在池里排队等 pool_timeout（默认 30 秒），加大池之前先看 SQL 是不是太慢占着连接——池打爆九成是慢查询不是并发高。',
      },
      {
        question: 'expire_on_commit=False 会不会读到脏数据？',
        answer:
          '读到的是本事务提交时刻的值，不会被别人悄悄改——它是「不再自动重查」，不是「读旧快照」。风险在于你自己改了库又拿旧对象去比较，判断标准：返回给客户端直接序列化用 False；同一请求内还要依赖最新库内状态，就显式再查一次。',
      },
    ],
  },

  {
    id: 'sqlalchemy-pool-tuning',
    category: 'infra',
    subCategory: 'ORM 与查询优化',
    title: 'SQLAlchemy 连接池的 pool_size / max_overflow 怎么配？为什么异步引擎不能用默认池，连接泄漏怎么排查？',
    frequency: 'high',
    tags: ['SQLAlchemy', '连接池', 'asyncpg', '连接泄漏', 'create_async_engine'],
    tldr: 'async 驱动默认 NullPool（每语句新建再关），高并发要显式 AsyncAdaptedQueuePool；pool_size 常驻、max_overflow 突发，pre_ping 挑死连接、recycle 防变老；泄漏看 pool.checkedout() 只增不减。',
    standardAnswer: [
      {
        point: '两个核心参数',
        detail:
          'QueuePool 的总容量 = pool_size + max_overflow：pool_size 是长期常驻的连接数，max_overflow 是高峰期允许临时多开的上限，闲下来会缩回 pool_size。pool_timeout 是借不到连接时的等待上限（默认 30 秒），超了抛 TimeoutError。三者一起决定「同一瞬间最多占用多少数据库连接」，不是越大越好，要从数据库侧反推。',
      },
      {
        point: '异步为什么不能用默认池',
        detail:
          'asyncpg、aiomysql 这类异步驱动建的 async engine 默认是 NullPool：每条语句都新建连接、用完立即关闭，根本没有池复用。并发稍高就反复做 TCP + TLS 握手，数据库侧连接数瞬时飙高、认证开销打满。要享受 pool_size / recycle 这些参数，必须显式传 poolclass=AsyncAdaptedQueuePool，这是异步接不上池最隐蔽的坑。',
      },
      {
        point: 'pre_ping 与 recycle 各治什么',
        detail:
          'pool_pre_ping=True 在把连接借出去之前先发一次轻量探测（SELECT 1），剔除「服务端或防火墙已单方面断开、客户端还以为活着」的僵尸连接，否则拿它执行才报 MySQL server has gone away。pool_recycle 是让连接活到 N 秒就主动重建，必须小于数据库 wait_timeout（MySQL 默认 28800）或中间设备的空闲断连阈值。一个是被动检测坏连接，一个是主动不让连接变老，生产通常两个都开。',
      },
      {
        point: '连接泄漏三大来源',
        detail:
          '一、没用 async with，异常路径下 session/connection 没 close，连接借出去不还；二、懒加载或 refresh 在连接已释放后又触发去池里取新连接；三、手写 engine.connect() 存成全局、长期持有不还池。顶到 pool_size + max_overflow 后新请求全部在 pool_timeout 排队，报 QueuePool limit of size X overflow Y reached——这是泄漏最常见的症状，不是并发真的高。',
      },
      {
        point: '正确姿势与容量测算',
        detail:
          '一个应用全生命周期只建一个 engine 复用（它的池是进程级的），每条链路用 async with engine.connect() 让 finally 必归还。pool_size 按「数据库 max_connections ÷ 应用实例数 − 运维余量」倒推，留足给从库、迁移脚本。池打爆九成是慢查询长时间占着连接，加池只是把排队往后挪——先查 SQL 再动池参数。',
      },
    ],
    deepDive: [
      {
        heading: '三种池在异步下的行为',
        paragraphs: [],
        table: {
          columns: ['维度', 'QueuePool（同步默认）', 'AsyncAdaptedQueuePool', 'NullPool（async 驱动默认）'],
          rows: [
            ['是否复用连接', '是', '是', '否，每语句新建即关'],
            ['并发握手开销', '低', '低', '高，TCP+TLS 反复'],
            ['异步引擎可用', '否', '是', '是（默认）'],
            ['pool_size 是否生效', '是', '是', '否，参数被忽略'],
            ['适合场景', '同步 ORM', '高并发 Web 服务', '一次性脚本 / 连接极贵的外部代理'],
          ],
        },
      },
      {
        heading: 'pre_ping 的性能代价',
        paragraphs: [
          'pre_ping 是「每次借出多一次网络往返」，对高频短查询看着亏，但它换来的是一次坏连接不会让整个请求 500。asyncpg 的实现是在 checkout 事件里发一条空查询，往返在毫秒级，远小于重新握手建连的开销，所以生产建议常开。真正的连接复用率靠 pool 本身，pre_ping 只兜底「服务端悄悄断连」这一种情况。',
        ],
      },
      {
        heading: '把池状态做成指标',
        paragraphs: [
          'engine.pool 暴露 size() / checkedin() / checkedout() / overflow()。checkedout 借出未还、checkedin 空闲在册。正常曲线 checkedout 随 QPS 起伏但会回落；只增不减 = 泄漏。把 checkedout 打到监控，配一条「持续逼近 pool_size + max_overflow」的告警，比等 TimeoutError 炸了再 dump 快得多。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'create_async_engine 的池参数与泄漏自检',
      code: `from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import AsyncAdaptedQueuePool

# asyncpg 的 async engine 默认 NullPool：每条语句新建再关连接，并发下 TCP+TLS
# 握手反复打数据库。要池语义必须显式 AsyncAdaptedQueuePool，否则下面参数全被忽略
engine = create_async_engine(
    'postgresql+asyncpg://app:***@127.0.0.1:5432/shop',
    poolclass=AsyncAdaptedQueuePool,
    pool_size=10,        # 常驻：长期持有的连接数
    max_overflow=20,     # 突发：高峰临时多开，闲下来缩回 pool_size
    pool_timeout=30,     # 借不到连接的等待上限，超了抛 TimeoutError
    pool_recycle=1800,   # 必须 < 数据库 wait_timeout，防「gone away」
    pool_pre_ping=True,  # 借出前先 ping，剔除被防火墙静默掐断的死连接
)


async def diagnose() -> None:
    # 池不透明，排查泄漏直接读运行时状态：checkedout = 已借出未归还的连接数
    p = engine.pool
    print('size', p.size(), 'checked_in', p.checkedin(),
          'checked_out', p.checkedout(), 'overflow', p.overflow())
    # checked_out 只涨不回落 = 泄漏；顶到 pool_size+max_overflow 报
    # 「QueuePool limit of size 10 overflow 20 reached」就是在排队等连接


async def good(uid: int) -> None:
    # async with 保证 finally 归还连接，异常也不例外——防泄漏的第一道闸门
    async with engine.connect() as conn:
        result = await conn.exec_driver_sql('SELECT 1')
        await result.fetchone()`,
    },
    followUps: [
      {
        question: 'pool_size 到底配多大？',
        answer:
          '从数据库侧算：单实例 pool_size + max_overflow ≤ max_connections ÷ 应用实例数，再留运维余量。PostgreSQL 默认 max_connections 才 100，几个实例就能打满，这时宁可池小、请求在 pool_timeout 排队，也别把数据库连接数耗光导致它拒绝新连接。加池之前先确认不是慢查询占着连接。',
      },
      {
        question: 'pre_ping 会不会拖慢每个请求？',
        answer:
          '多一次毫秒级往返，远小于重新建连的开销，生产建议常开。真正贵的是握手 + 认证，池复用已经把这块省了，pre_ping 只是给「服务端悄悄断连」兜底。极端高频且连接稳定的内网场景可以去掉，但要接受偶发拿到坏连接直接报错。',
      },
      {
        question: 'TimeoutError 是泄漏还是真高并发，怎么区分？',
        answer:
          '看 checkedout 曲线的形状：随流量涨、流量降后能回落，是真并发不够，加池或提速 SQL；流量已降但 checkedout 高位不回落，是泄漏，重点查没用 async with 的路径和异常分支。同时看慢查询日志——一批占着连接不放的大事务，比调池参数更值得先修。',
      },
    ],
  },

  {
    id: 'session-lifecycle-transactions',
    category: 'infra',
    subCategory: 'ORM 与查询优化',
    title: 'FastAPI 里 AsyncSession 的生命周期怎么管？为什么一个请求一个 session，并发协程共用会怎样，死锁怎么重试？',
    frequency: 'high',
    tags: ['SQLAlchemy', '事务', 'FastAPI', 'AsyncSession', '死锁重试'],
    tldr: '一请求一 session（Depends yield 或 async_scoped_session 绑上下文）；expire_on_commit=False 让提交后可序列化；多个协程 await 同一 session 会状态错乱报错；死锁 1213/锁等待 1205 要整段事务回滚后带退避重试。',
    standardAnswer: [
      {
        point: '为什么一请求一 session',
        detail:
          '一个 AsyncSession 对应一条连接 + 一份身份映射（identity map）+ 一个事务上下文。它不是协程安全的：同一实例被多个协程并发调用，内部连接状态会错乱，抛出 Session is already flushing 或 greenlet 错乱。跨请求共享更糟——A 请求的 commit/rollback 会把 B 请求的事务一起带下水，身份映射还会把不同用户改过的同一主键对象串在一起。',
      },
      {
        point: 'Depends yield 方式',
        detail:
          '标准写法是依赖里 async with factory() as session: yield session。每个请求协程进到依赖时新建一个 session，请求处理完退出 async with 自动 close、连接回池，异常也不例外。优点是直观、生命周期严格贴合单个请求，FastAPI 还能把 yield 之后的清理保证一定执行。绝大多数 Web 接口用它就够。',
      },
      {
        point: 'async_scoped_session 方式',
        detail:
          '把 session 绑到「当前协程/任务上下文」：sm = async_scoped_session(factory, scopefunc=asyncio.current_task)，注入处 await sm() 拿到的就是本上下文那一个，上下文结束时 remove() 释放。适合依赖链之外的地方——后台任务、service 内部多层调用希望共享同一 session 又不想层层透传参数。两种方式的共同点都是保证生命周期闭合、绝不跨上下文共享。',
      },
      {
        point: 'expire_on_commit=False 的取舍',
        detail:
          '默认 True：commit 后所有属性过期，再访问要发 SQL 重查——异步 session 这时往往已出 greenlet 上下文，直接炸 MissingGreenlet。设 False 后提交返回的对象变成「不再自动刷新」的快照，可以直接序列化返回客户端；代价是它不反映别人之后的改动。判断标准：写完直接返回给前端用 False；同一请求内还要依赖库内最新状态，就显式再查一次。',
      },
      {
        point: '写入冲突与重试',
        detail:
          '并发写要分清三种异常：死锁 1213（数据库主动回滚代价小的一个）、锁等待超时 1205（单纯排队超过 innodb_lock_wait_timeout，没死锁）、丢失更新（不报错但结果错）。前两种重试必须整段事务 rollback 后从头来，不能只重发失败的那条 UPDATE。用 begin_nested() 把单条写入包进 SAVEPOINT，冲突时局部回滚保住前面的工作；重试次数封顶并带随机退避，乐观锁 version 从根减少冲突。',
      },
    ],
    deepDive: [
      {
        heading: '三种 session 生命周期方案',
        paragraphs: [],
        table: {
          columns: ['方式', '怎么拿 session', '关闭时机', '适用场景'],
          rows: [
            ['Depends yield', '每请求协程新建一个', 'yield 后退出 async with 自动关', '标准 Web 请求（首选）'],
            ['async_scoped_session', '按 scopefunc 绑当前上下文', '上下文结束 remove()', '后台任务 / 依赖链外的 service'],
            ['手动 async with', '调用处显式开', '代码块结束', '脚本、单测、批处理'],
          ],
        },
      },
      {
        heading: '事务边界与 commit 时机',
        paragraphs: [
          'session 在第一次 execute 时隐式开启事务，一个请求里 commit 一次还是多次取决于业务要不要分段可见。工程上推荐「service 层自己 commit」而不是在路由里 commit——service 可独立测试、复用，路由只管参数和响应。begin_nested() 提供 SAVEPOINT，一段 UPDATE 冲突只回滚到 savepoint，前面的写入保住；整段 begin() 失败则全回滚。',
          'SQLAlchemy 2.0 移除了旧 autocommit 模式，别指望「不显式提交也自动落盘」：async with session 结束只是 close 连接，未 commit 的写入会随事务回滚丢失，这是迁移 1.x 代码最常见的隐性 bug。',
        ],
      },
      {
        heading: '三种并发写异常要分清',
        paragraphs: [
          '死锁 1213：两个事务互等对方的锁，数据库检测到环、回滚代价小的一个，可安全整段重试。锁等待 1205：没有环，只是排队超过超时阈值（默认 50s），重试前先确认是不是热点行该拆桶，否则重试只会加剧排队。',
          '丢失更新：读-改-写不加控制，两个事务基于同一旧值各自写回，后者覆盖前者且不报错，MVCC 快照读下尤其隐蔽。解法是乐观锁（version 字段 CAS）或当前读 SELECT FOR UPDATE，重试只是补刀，根子上要靠冲突检测。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'FastAPI 依赖管理 session + SAVEPOINT 死锁重试',
      code: `from fastapi import Depends
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import (AsyncSession, async_sessionmaker,
                                    create_async_engine)

engine = create_async_engine('postgresql+asyncpg://app:***@127.0.0.1:5432/shop')
# expire_on_commit=False：提交后对象可直接序列化，不再触发重查（异步下会 MissingGreenlet）
factory = async_sessionmaker(engine, expire_on_commit=False)


# 方式一：Depends yield —— 每请求协程一条 session，yield 后退出 async with 自动关
async def get_session():
    async with factory() as session:
        yield session


# 方式二：async_scoped_session —— session 绑到当前协程上下文，适合依赖链外的 service
# from sqlalchemy.ext.asyncio import async_scoped_session
# import asyncio
# sm = async_scoped_session(factory, scopefunc=asyncio.current_task)
# session = await sm()


async def deduct(sku: str, session: AsyncSession = Depends(get_session)):
    last = None
    for _ in range(3):
        try:
            # begin_nested：只把这段写入包进 SAVEPOINT，冲突时局部回滚不丢前面的工作
            async with session.begin_nested():
                await session.execute(
                    text('UPDATE stock SET n = n - 1 WHERE sku = :s'), {'s': sku})
            await session.commit()
            return 'ok'
        except OperationalError as e:
            # 1213 死锁 / 1205 锁等待超时：整段事务回滚后带退避重试，不能只重发这条
            if '1213' not in str(e) and '1205' not in str(e):
                raise
            last = e
            await session.rollback()
    raise last   # 重试用尽，交给全局异常处理`,
    },
    followUps: [
      {
        question: 'session 应该在请求哪一刻 commit？',
        answer:
          '在 service 完成一段逻辑写入后 commit，而不是每个路由函数末尾机械补一刀。让 service 自己管提交边界更好测试、更好复用；依赖层（get_session）只负责开和关。一个请求要写多张表且要么全成要么全败，就放在同一个事务里一次 commit，别中途提交破坏原子性。',
      },
      {
        question: 'asyncio.gather 里几个协程共用同一个 session 报错，怎么改？',
        answer:
          'AsyncSession 不支持并发调用同一实例，会抛 Session is already flushing 或状态错乱。改法：每个并发分支用 factory() 各开自己的 session（async with factory() as s: ...），gather 完各自关闭；不要加 asyncio.Lock 串行化——那等于放弃了并发的意义，只是把报错变成变慢。',
      },
      {
        question: '死锁重试放 service 还是中间件？怎么保证幂等？',
        answer:
          '重试要重试「整个事务单元」，所以放在能拿到完整业务逻辑的 service 层，而不是笼统的 HTTP 中间件（中间件重试会重放副作用非幂等的代码）。幂等靠业务：扣减用「当前值条件」的 UPDATE（WHERE n >= 1）而非读出来再写回，配合唯一约束 / 幂等键，重试才不会把一笔业务做两次。',
      },
    ],
  },

  {
    id: 'redis-data-structures',
    category: 'infra',
    subCategory: 'Redis',
    title: 'Redis 五大数据结构的底层编码怎么选？大 key 和热 key 有什么危害、怎么处理？',
    frequency: 'high',
    tags: ['数据结构', 'listpack', '跳表', '大key', '热key'],
    tldr: '五种类型都是双轨编码：小集合用省内存的紧凑线性结构，超过阈值转指针型；大 key 阻塞单线程和网络，热 key 打爆单分片，治理靠拆分、UNLINK 和多级缓存。',
    standardAnswer: [
      {
        point: 'String',
        detail:
          '三种编码：能用 int64 表示的直接存整数（INCR 走这条）；不超过 44 字节的字符串用 embstr——对象头和 SDS 一次分配、创建后不可变，比多次 malloc 省内存缓存还友好；更长或会修改的是 raw（SDS 动态扩容）。典型用法：序列化对象缓存、INCRBY 原子计数、SET NX 锁。',
      },
      {
        point: 'Hash 与 List',
        detail:
          'Hash 在字段数 ≤ 128 且每个值 ≤ 64 字节（`hash-max-listpack-entries/value`）时用 listpack——一段连续内存、无指针，扫描极快；超过转 hashtable。对象按字段存取用它，比「每个字段一个 String key」省下大量对象头。List 底层是 quicklist：一条链表，每个节点装一个 listpack（`list-max-listpack-size` 默认 -2 即约 8KB 每节点），头尾 LPUSH/RPOP 都是 O(1)；3.6 之前节点是 ziplist。',
      },
      {
        point: 'Set 与 ZSet',
        detail:
          'Set：全整数且 ≤ 512 个用 intset（整数数组紧凑存储），小集合用 listpack，其余 hashtable；用法是标签、SADD 去重、SINTER 交并差。ZSet：小集合用 listpack，超过 128 个成员或成员 > 64 字节转 skiplist + hashtable 双结构——dict 存 member→score 保证 O(1) 按分值查，跳表按分值排序做 O(logN) 的排名和区间查；用一份数据同时支撑「按成员查」和「按序遍历」两类命令，所以不做成单结构。',
      },
      {
        point: '为什么双轨',
        detail:
          '小数据下指针型结构的开销（每个节点一个 dict entry / 跳表多层指针）远大于数据本身，listpack/intset 连续内存省一半以上，且 CPU 缓存命中率高；代价是插入要线性移动，所以只在「元素少」时成立，阈值（128/64/512）就是两种成本曲线的平衡点。编码转换只发生在元素增多时，单向、不可逆回去。',
      },
      {
        point: '大 key 与热 key',
        detail:
          '大 key 是经验值：String 值超 10KB 或集合成员上千上万。危害：Redis 单线程执行，`HGETALL`/`DEL` 一个百万元素的 key 就是 O(N) 阻塞整个实例；网络瞬间打出大流量；迁移时单 key 搬不动。热 key 是单 key QPS 逼近甚至超过单分片容量（约十万级），加机器没用——流量按 slot 只会打到一个分片。治理：大 key 用 SCAN 巡检 + 拆分（按 hash 桶 key:{uid%16}）、删除一律 UNLINK（后台线程释放）、批量读改 HSCAN；热 key 加进程内本地缓存挡一层，或拆成 key#0..N 多副本读。',
      },
    ],
    deepDive: [
      {
        heading: '类型 × 编码 × 用法',
        paragraphs: [],
        table: {
          columns: ['类型', '小数据编码（阈值）', '大数据编码', '典型用法'],
          rows: [
            ['String', 'int / embstr（≤44B）', 'raw（SDS）', '对象缓存、计数器、锁'],
            ['Hash', 'listpack（≤128字段且≤64B）', 'hashtable', '用户信息、购物车'],
            ['List', 'quicklist（节点=listpack，约8KB）', '仍是 quicklist', '最新动态 LTRIM、消息队列'],
            ['Set', 'intset（整数≤512）/ listpack', 'hashtable', '标签、去重、共同好友'],
            ['ZSet', 'listpack（≤128成员）', 'skiplist + hashtable', '排行榜、延迟队列、限流'],
          ],
        },
      },
      {
        heading: 'ZSet 为什么是跳表',
        paragraphs: [
          '按 member 查 O(1) 靠 hashtable，按 score 找排名/区间靠 skiplist——平均 O(logN)，最高 32 层、每层指针数几何递减。不用红黑树是因为跳表区间查询直接顺底层链表走，且实现简单、插入时指针调整局部，工程上比自旋平衡树好写不易错；同一理由让它也成了内存排序结构的主流选择。',
        ],
      },
      {
        heading: '大 key 的检测命令',
        paragraphs: [
          '`redis-cli --bigkeys` 用 SCAN 采样遍历，只报每种类型「元素个数最多」的 key，量纲是数量不是字节；字节维度要 `MEMORY USAGE key` 逐个确认，离线分析用 rdb-tools 对 RDB 文件排序。删除侧：Redis 4.0 起有 UNLINK，主线程只摘掉 key，释放内存交后台线程；`lazyfree-lazy-user-del` 默认关闭，所以裸 DEL 大 key 依旧是同步 O(N)——脚本里删集合一律用 UNLINK。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'redis.asyncio：ZSet 滑动窗口限流 + 大 Hash 拆桶',
      code: `import json
import time
import redis.asyncio as aioredis

r = aioredis.Redis(host='127.0.0.1', port=6379, decode_responses=True)

async def allow(key: str, limit: int = 100, window: int = 60) -> bool:
    now = time.time()
    # 事务管道：清窗口外记录、写入本次、计数必须在同一原子块，
    # 否则并发下计数会漂移，限流形同虚设
    async with r.pipeline() as pipe:
        pipe.zremrangebyscore(key, 0, now - window)
        pipe.zadd(key, {str(now): now})
        pipe.zcard(key)
        pipe.expire(key, window)
        _, _, count, _ = await pipe.execute()
    return count <= limit

async def cache_user(prefix: str, user: dict) -> None:
    # 百万级用户画像拆成 16 个桶，单 key 字段数可控，避免大 key
    uid = int(user['id'])
    await r.hset(f'{prefix}:{uid % 16}', user['id'], json.dumps(user))`,
    },
    followUps: [
      {
        question: 'HGETALL 到底能不能用？',
        answer:
          '字段数可控（百级以内）可以用，它 O(N) 但 N 小；对上万的 hash 就是自杀——单次返回占满输出缓冲区、主线程长时间不回包。批量读改 HSCAN 游标分批，代码侧保证任何 hash 不超过千级字段。',
      },
      {
        question: '为什么热 key 加从库没用？',
        answer:
          'Cluster 按 key 的 CRC16 分 slot，同一个 key 永远落同一个分片，读流量再开多少从库也只会打到它自己那份数据上（读写分离解决的是单分片读压力，跨分片无效），所以热 key 必须在应用层拆：本地缓存挡掉大头，或把 key 拆成多副本（key#随机后缀）分摊到不同分片。',
      },
      {
        question: '5.0 之后 Stream 算不算第六种结构？',
        answer:
          '算独立类型，底层是 radix tree + 紧凑条目（类似 listpack 打包），支持消费者组、ACK、重投，是 Redis 官方的消息队列形态。简单队列 LPUSH/BRPOP 够用，需要消费确认和多消费者组时才上 Stream，别为「看起来高级」引入运维复杂度。',
      },
    ],
  },

  {
    id: 'redis-persistence-rdb-aof',
    category: 'infra',
    subCategory: 'Redis',
    title: 'RDB 和 AOF 各有什么取舍？主从、哨兵、Cluster 的故障转移差在哪？',
    frequency: 'medium',
    tags: ['RDB', 'AOF', 'appendfsync', '哨兵', 'Cluster'],
    tldr: 'RDB 快照文件小恢复快但丢失窗口大；AOF 记录写命令、fsync 三档权衡安全与吞吐，7.0 默认混合持久化；哨兵解决主从自动切换，Cluster 负责分片，故障转移都丢写。',
    standardAnswer: [
      {
        point: 'RDB 机制',
        detail:
          'BGSAVE 时主进程 fork 出子进程，把某一时刻的内存写成压缩二进制快照，期间靠操作系统写时复制（COW）继续服务请求，子进程看到的还是 fork 瞬间的内存。触发靠阈值配置 `save 3600 1 300 100 60 10000`（默认三段），或手动 BGSAVE——SAVE 是主进程同步落盘，线上禁用。数据丢失窗口等于距上次快照的全部时间。',
      },
      {
        point: 'AOF 与 fsync 三档',
        detail:
          'AOF 把每条写命令追加到缓冲区，按策略 fsync 落盘。always：每次写都 fsync，最安全但吞吐被磁盘延迟钉死（SSD 毫秒级 fsync，约每秒几千写）；everysec：每秒后台 fsync 一次，最多丢 1~2 秒，默认且是生产标准答案；no：只 write 到 page cache，由 OS 决定刷盘，性能最好、宕机丢失不可控。',
      },
      {
        point: '重写与混合持久化',
        detail:
          'AOF 只追加会无限膨胀，重写（rewrite）fork 子进程按当前内存生成等价的最小命令集，重写期间的增量写先缓存在内存、子进程完成后追加回去再原子替换。触发条件 `auto-aof-rewrite-percentage 100`（比上次重写后大 100%）且至少 64MB。开启 `aof-use-rdb-preamble`（7.0 默认开）后，新 AOF 的基底是 RDB 二进制、后面跟增量命令——恢复速度接近 RDB，丢失粒度接近 AOF。7.0 起 RDB+AOF 默认都是开着的。',
      },
      {
        point: '三层高可用',
        detail:
          '主从复制本身不切换：`replicaof` 建异步复制，主挂了要人升从。哨兵（建议 3 个、奇数、quorum=2）独立进程组做监控：`down-after-milliseconds` 内连不上判定主观下线 → 哨兵之间投票达成客观下线 → Raft 式选出哨兵 leader → 按 replica-priority、复制偏移量挑从库提升，其余改 replicaof 追新主；客户端要能问哨兵拿拓扑。Cluster 管分片：16384 个 slot、gossip 心跳，主节点被多数 master 在约 2×`cluster-node-timeout`（默认 5s）内确认失效后，它的从库自动竞选提升，MOVED 重定向让客户端刷新映射；迁移期间对应 slot 写不可用几秒。',
      },
      {
        point: '共同的底线',
        detail:
          '复制是异步的：主节点返回客户端成功时从库往往还没收到（主从 offset 差就是未同步数据量），任何自动故障转移都会丢这个窗口的写入。WAIT 命令可以等 N 个从库确认再返回，用吞吐换窗口收窄。所以结论要收在「Redis 的持久化和复制保证的是少丢，不是不丢，资金级正确性放数据库」。',
      },
    ],
    deepDive: [
      {
        heading: 'RDB vs AOF',
        paragraphs: [],
        table: {
          columns: ['维度', 'RDB', 'AOF'],
          rows: [
            ['内容', '内存二进制快照', '写命令追加日志'],
            ['丢失窗口', '上次快照至今，分钟~小时', '0~2 秒（everysec）'],
            ['恢复速度', '直接载入，快', '重放命令，慢（混合后接近 RDB）'],
            ['文件', '小，适合备份/冷备', '大，靠 rewrite 压缩'],
            ['fork 影响', 'BGSAVE 每次都有', 'rewrite 时同样有'],
          ],
        },
      },
      {
        heading: 'fork 与写时复制的隐性成本',
        paragraphs: [
          'fork 本身要复制页表：几十 GB 的实例一次 fork 可能阻塞主线程数百毫秒。重写期间内存里是「旧快照 + 增量」两份，大流量写入下 COW 峰值可达内存占用接近翻倍，所以 Redis 文档要求关闭系统的 `overcommit_memory=0` 改 1（允许过度提交，宁可 OOM 也别 fork 失败）。子进程失败时默认 `stop-writes-on-bgsave-error yes` 直接拒写，磁盘满引发全线不可用的连锁要提前监控磁盘和 fork 耗时。',
        ],
      },
      {
        heading: '故障转移的行为差异',
        paragraphs: [
          '哨兵：拓扑变更发生在「主从身份」层面，节点数量不变，客户端必须重问哨兵；Cluster：拓扑变更伴随 slot 归属变更，故障的整个主名下所有 slot 一起切，切换窗口内这些 slot 的写被拒（-LOADING / -MASTERDOWN）。两者的空窗都是秒级到十几秒，期间靠应用侧超时 + 重试兜底；都救不了异步复制的丢数，区别只是丢的多少由复制积压（repl_backlog_size，默认 1MB，太小会从增量重传退化成全量同步）决定。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '用 INFO 判断丢失窗口与复制延迟',
      code: `import time
import redis

r = redis.Redis(host='127.0.0.1', decode_responses=True)

def persistence_gap() -> dict:
    p = r.info('persistence')
    return {
        # 数据丢失窗口 = 距上次 BGSAVE 完成的秒数
        'rdb_age_seconds': round(time.time() - p['rdb_last_save_time']),
        'aof_enabled': p.get('aof_enabled', 0),        # 0 = 只剩快照，窗口=rdb_age
        # fsync 落后于 everysec 节奏的次数，突增说明磁盘到瓶颈
        'aof_delayed_fsync': p.get('aof_delayed_fsync', 0),
    }

def replication_lag() -> dict:
    # INFO REPLICATION 的 slave0 行形如 ip=..,port=..,state=online,offset=..,lag=1
    info = r.info('replication')
    fields = dict(kv.split('=', 1) for kv in info.get('slave0', '').split(',') if '=' in kv)
    gap = int(info['master_repl_offset']) - int(fields.get('offset', 0))
    # gap 字节数 = 此刻主库挂掉会丢多少写——故障转移丢数风险直接读出来
    return {'unsynced_bytes': gap, 'lag_seconds': int(fields.get('lag', -1))}`,
    },
    followUps: [
      {
        question: '纯缓存实例要不要开持久化？',
        answer:
          "要区分：缓存可全量回源重建的，`appendonly no` + `save ''` 关掉省 fork 和磁盘；但仍建议留低频 RDB 兜「重启后冷启动打挂数据库」的灾。Redis 用来存锁、session、队列这类不可重建数据时，everysec AOF 是底线，且这本身就提示你选型可能错了。",
      },
      {
        question: '主从复制断了怎么恢复？',
        answer:
          '看 `master_link_status` 和 `master_last_io_seconds_ago`。短时断线走部分重同步：复制积压缓冲区（repl_backlog_size）覆盖断线期间的增量即可续传；积压太小或从库重启则退化成全量 BGSAVE + 传 RDB，大实例会占满带宽并再触发一次 fork。长期主从延迟就两个方向：加大 backlog，和查网络/磁盘导致复制输出被拖慢。',
      },
      {
        question: '哨兵只部署一个行不行？',
        answer:
          '不行。客观下线需要哨兵多数确认，单哨兵既没有法定人数也无 leader 选举，主挂时没人敢拍板切换；而且它自己挂掉后整个集群等于裸奔主从。标准：3 个哨兵分布在不同的机器/可用区，`sentinel quorum` 至少 2。',
      },
    ],
  },

  {
    id: 'cache-penetration-breakdown-avalanche',
    category: 'infra',
    subCategory: 'Redis',
    title: '缓存穿透、击穿、雪崩分别是什么？分别怎么治理？',
    frequency: 'high',
    tags: ['缓存穿透', '缓存击穿', '缓存雪崩', '布隆过滤器', '逻辑过期'],
    tldr: '穿透查不存在的 key——空值缓存或布隆过滤器；击穿单热 key 过期瞬间——互斥重建或逻辑过期；雪崩大批 key 同刻失效——TTL 打散加高可用、限流降级。',
    standardAnswer: [
      {
        point: '三者定义',
        detail:
          '穿透：请求的数据在库里根本不存在（负数 id、随机字符串），缓存永远建不起来，每个请求都打到 DB——问题在「无此数据」。击穿：一个热点 key 恰好过期的一瞬间，并发请求同时 miss，全部涌向 DB——问题在「单 key 失效时机」。雪崩：大批 key 设置了相同 TTL 在同一时刻集体过期，或 Redis 实例直接宕机，缓存层整体消失——问题在「面」不在点。',
      },
      {
        point: '穿透治理',
        detail:
          "第一层是入参校验（id<=0、格式非法直接拒绝）。第二层空值缓存：查不到也 `SET key '' EX 60`，后续 miss 打在缓存上；缺点是恶意随机 key 能让缓存塞满垃圾，TTL 要短。第三层布隆过滤器前置：把全量存在的 id 预先装入，请求先问过滤器「可能存在吗」，不存在直接返回。标准布隆不可删除（删除影响其它元素的位），数据会更新时用计数布隆或 Cuckoo Filter（RedisBloom 模块的 CF 支持删除）。",
      },
      {
        point: '击穿治理',
        detail:
          '互斥重建：miss 后用 `SET lock:{key} 1 NX EX 5` 抢重建权，抢到的查库回填，没抢到的短暂 sleep 后重试或直接返回旧值/兜底值——强一致但吞吐受损。逻辑过期：缓存不设 TTL，value 里带 `expire_at` 字段，读到已逻辑过期的值先返回旧数据、由抢到锁的单线程异步刷新——无阻塞、永远有值，代价是短时间读到陈旧数据，秒杀页这类「宁可旧不可挂」的场景用它。也可以热点 key 永不过期、由后台任务定时续写。',
      },
      {
        point: '雪崩治理',
        detail:
          'TTL 打散：`ttl + random.randint(0, 300)`，批量预热时逐个加随机量，绝不允许同一个过期时刻。Redis 侧高可用（主从 + 哨兵/Cluster）避免整机消失；应用侧进程内缓存（cachetools / TTL cache）再挡一层最热数据；最坏情况靠限流和降级保数据库——缓存是优化项，数据库必须能独立活着，这句话是雪崩问题的正确收尾。',
      },
      {
        point: '一句话区分',
        detail:
          '问三个问题就能归类和选方案：数据存在吗？不存在的→穿透。是一个 key 还是千万个？一个→击穿，一批→雪崩。是过期还是宕机？宕机走高可用和限流，不是任何一个缓存问题。',
      },
    ],
    deepDive: [
      {
        heading: '三者对比',
        paragraphs: [],
        table: {
          columns: ['维度', '穿透', '击穿', '雪崩'],
          rows: [
            ['数据在库中', '不存在', '存在', '存在'],
            ['涉及 key', '任意（恶意构造）', '单个热点', '大批量'],
            ['诱因', '缓存永不命中', '热点 key 恰好过期', 'TTL 扎堆 / Redis 宕机'],
            ['核心手段', '布隆过滤器、空值缓存', '互斥重建、逻辑过期', 'TTL 打散、高可用、限流'],
            ['对 DB 的压力', '持续、每次', '瞬间一波', '全面、可能压垮'],
          ],
        },
      },
      {
        heading: '互斥重建的两个细节',
        paragraphs: [
          '重试要有上限和退避：拿不到重建锁的请求如果死循环 sleep-retry，缓存未恢复期间会堆出新的请求风暴；重试 2~3 次仍 miss 就返回降级值，这是「击穿没防住」的最后防线。锁本身必须带过期（EX 5）：持锁进程在查库途中宕机，无 TTL 的重建锁会把所有读永久挡在门外。',
        ],
      },
      {
        heading: '布隆过滤器的数字',
        paragraphs: [
          '位数组长度 m ≈ -n·ln(p)/(ln2)²，1 亿个 id、1% 误判率约 120MB（每元素 9~10 bit），RedisBloom 里 `BF.RESERVE key 0.01 100000000`。两个边界：误判方向是单向的——说「不存在」一定不存在，说「存在」可能不存在（放过去查库）；超过预设容量后误判率会陡增，计数模型（CF 动态扩容）或容量翻倍重建是解法。新增数据要同步补进过滤器，漏写会把新纪录永久「穿不掉」。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: '互斥重建 + 逻辑过期（redis.asyncio）',
      code: `import asyncio
import json
import random
import time
import redis.asyncio as aioredis

r = aioredis.Redis(host='127.0.0.1', decode_responses=True)

async def get_with_mutex(key: str, ttl: int, loader):
    while True:
        val = await r.get(key)
        if val is not None:
            return json.loads(val)
        # NX+短TTL 的锁：持锁者宕机最多挡 5 秒，同一时刻只有一个请求打库
        if await r.set(f'lock:{key}', '1', nx=True, ex=5):
            try:
                data = await loader()
                # TTL 加随机抖动：批量 key 不会在同一秒集体过期
                await r.set(key, json.dumps(data), ex=ttl + random.randint(0, 300))
                return data
            finally:
                await r.delete(f'lock:{key}')
        await asyncio.sleep(0.05)   # 没抢到重建权：短等再试，不空转打满 CPU

async def get_logical(key: str, loader):
    raw = await r.get(key)
    if not raw:
        return await get_with_mutex(key, 1800, loader)   # 首次仍走互斥
    item = json.loads(raw)
    if item['expire_at'] > time.time():
        return item['data']
    # 逻辑过期：先返回旧值扛住流量，抢到锁的异步重建，请求线程零阻塞
    if await r.set(f'lock:{key}', '1', nx=True, ex=5):
        asyncio.create_task(refresh(key, loader))
    return item['data']

async def refresh(key: str, loader) -> None:
    data = await loader()
    await r.set(key, json.dumps({'data': data, 'expire_at': time.time() + 1800}))`,
    },
    followUps: [
      {
        question: '布隆过滤器和空值缓存选哪个？',
        answer:
          '看 miss 的来源是否有限：攻击集中在真实 id 空间（乱输订单号），空值缓存简单够用；攻击是无限随机串，空值缓存会被塞爆内存，必须布隆过滤器挡在入口。两者不互斥，生产常是「校验 → 布隆 → 空值缓存 → 库」逐层收口。',
      },
      {
        question: '逻辑过期会读到多旧的数据？',
        answer:
          '最多旧一个重建周期（刷新耗时 + 下一次触发间隔）。它能接受是因为击穿场景本来就要牺牲强一致换可用。判断标准：这份数据错了会不会造成资损？会，就用互斥重建等真值；只是展示数字、库存文案，逻辑过期更平滑。',
      },
      {
        question: 'Redis 整个宕机了，这些方案还有用吗？',
        answer:
          '全部失效，雪崩的极端形态就是它。剩下的是架构手段：进程内本地缓存继续服务最热数据、网关和应用层限流保护数据库、读接口返回降级值。上线前做一次「拔掉 Redis 能不能活」的演练，比背方案有用。',
      },
    ],
  },

  {
    id: 'redis-distributed-lock',
    category: 'infra',
    subCategory: 'Redis',
    title: 'Redis 分布式锁怎么做才算正确？Redlock 的争议在哪，什么场景不该用它？',
    frequency: 'medium',
    tags: ['分布式锁', 'SETNX', 'Lua', '看门狗', 'Redlock'],
    tldr: 'SET NX PX 原子抢占、token 认主、Lua 原子释放、看门狗按 TTL/3 续期；主从异步复制决定了故障转移锁会丢，Redlock 也没逃过时钟漂移，正确性场景别拿它当锁。',
    standardAnswer: [
      {
        point: '加锁',
        detail:
          '一条命令搞定：`SET lock:{资源} {token} NX PX 30000`——NX 保证只在不存在时设置（互斥），PX 带超时（宕机不死锁），二者在单命令内原子完成。分两步 SETNX + EXPIRE 的写法是错的：中间进程崩溃就留下永不过期的锁。token 用 uuid 加线程/进程号，用来标识锁的持有者。',
      },
      {
        point: '释放',
        detail:
          '不能先 GET 比对 token 再 DEL：GET 确认是自己的瞬间锁恰好超时、被另一个线程抢到，DEL 就删了别人的锁。必须把「判断 + 删除」交给 Lua 脚本一次 EVAL 原子执行——Redis 保证脚本整体执行期间不被其它命令插队。释放返回 0 说明锁已经不是你的（早超时被抢），要当异常记日志。',
      },
      {
        point: '看门狗续期',
        detail:
          '过期时间是个两难：设短了业务没跑完锁先失效，并发照旧；设长了持有者崩溃后别人白等。看门狗折中：持有者活着就周期性把 TTL 重置——Java Redisson 默认锁 30 秒、每 10 秒（TTL/3）续一次；redis-py 的 Lock 只给了 extend/reacquire，续期要自己起 asyncio 任务。续期失败必须立刻停止业务——它意味着锁已经不在你手里了。',
      },
      {
        point: 'Cluster 下的边界',
        detail:
          '单点主从不够：客户端 SET NX 成功返回后主库宕机、锁还没同步到从库，从库提升后第二个人又能加锁——同一资源两把锁，这是异步复制的结构性缺陷，不是配置能修的。Cluster 里锁必须全在同一个 key（同 slot）上才有意义，跨 slot 的多资源锁根本不存在原子抢占。所以 Redis 锁的正确定位是「尽力而为的性能锁」：防定时任务集群重复执行、防重复提交这类丢了也无害的场景。',
      },
      {
        point: 'Redlock 与争议',
        detail:
          'antirez 提出：部署 5 个完全独立的 master，依次用同一超时向每个 SET NX，多数派（≥3）成功且总耗时小于锁寿命才算持有，释放时逐个删。Kleppmann 的批判核心是它把安全性押在「时钟基本正确」上：节点时钟跳变、持有者经历长时间 GC 停顿后醒来，以为自己还持锁，实际别人早已拿到——互斥失效。结论要给出判断标准：需要「任意时刻至多一个持有者」的正确性保证（扣款、发号），用数据库唯一约束、乐观锁或 fencing token（把单调递增的锁版本号传给存储层，旧版本写入直接拒绝），Redis 系锁都给不出严格的 fencing。',
      },
    ],
    deepDive: [
      {
        heading: '三种锁的对比',
        paragraphs: [],
        table: {
          columns: ['维度', 'Redis 锁', 'ZooKeeper/etcd', '数据库锁'],
          rows: [
            ['互斥强度', '尽力而为，故障转移可失效', '线性一致，崩溃自动释放', '事务级，强'],
            ['释放方式', 'TTL 超时 / Lua DEL', '临时节点删除 / lease', 'commit/rollback'],
            ['续期', '需看门狗', 'session 心跳自动', '不需要'],
            ['性能', '十万级 QPS', '万级，写要过半持久化', '低，占连接'],
            ['适用', '防重复劳动', '选主、强互斥', '最终正确性兜底'],
          ],
        },
      },
      {
        heading: 'fencing token 补什么洞',
        paragraphs: [
          '锁失效的通用模型：A 拿锁 → A 停顿（GC/时钟/网络分区）→ 锁过期 B 拿锁 → A 醒来继续写存储，把 B 的临界区踩在脚下。防御办法是存储侧校验单调令牌：每次拿锁发一个递增版本号，写入必须带 `token > 已记录的最大 token` 才接受，A 的过期写入（token=33）在 B（token=34）之后会被拒。etcd 的 revision、ZK 的 zxid 天然提供；Redis 没有现成的，INCR 一个全局计数器勉强算，但多数团队到这一步已经改用 DB 乐观锁了。',
        ],
      },
      {
        heading: '工程上的实际选择',
        paragraphs: [
          'Redlock 要求 5 个独立实例的部署与运维成本，多数公司并没有，实践中主流组合是：单实例（或主从 + 客户端重试）的 Redis 锁做「防重复执行」，业务侧配幂等键（唯一索引、`INSERT IGNORE`）做最终防线。判断口诀：锁丢一次会造成资损吗？不会，Redis 锁足够；会，幂等和约束才是主角，锁只用来减少冲突概率。',
        ],
      },
    ],
    codeExample: {
      lang: 'python',
      title: 'redis.asyncio：Lua 释放 + 自建看门狗',
      code: `import asyncio
import uuid
import redis.asyncio as aioredis

# GET+DEL 分两条命令有竞态：确认后、删除前锁超时易主，删掉的是别人的锁；
# EVAL 整段脚本原子执行，检查持有者与删除之间不可能插队
RELEASE = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
"""

RENEW = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
"""

class RedisLock:
    def __init__(self, r: aioredis.Redis, key: str, ttl: int = 30):
        self.r, self.key, self.ttl = r, key, ttl
        self.token = uuid.uuid4().hex   # 持有者身份，防误删

    async def acquire(self) -> bool:
        # 单命令原子完成「不存在才写 + 设过期」；SETNX+EXPIRE 两步中间崩溃就是死锁
        return bool(await self.r.set(self.key, self.token, nx=True, px=self.ttl * 1000))

    async def release(self) -> int:
        # 返回 0 = 锁已易主（业务跑超了 TTL），要记日志而不是假装成功
        return await self.r.eval(RELEASE, 1, self.key, self.token)

    async def _watchdog(self) -> None:
        # 周期 TTL/3：一次续期失败仍有两次机会，锁才自然过期
        while True:
            await asyncio.sleep(self.ttl / 3)
            if await self.r.eval(RENEW, 1, self.key, self.token, self.ttl * 1000) != 1:
                raise RuntimeError(f'lock lost: {self.key}')   # 已易主，业务必须停

async def transfer():
    lock = RedisLock(aioredis.Redis(), 'lock:account:42')
    if not await lock.acquire():
        return
    wd = asyncio.create_task(lock._watchdog())
    try:
        pass  # 临界区业务
    finally:
        wd.cancel()              # 先停续期再释放，避免释放后仍被 PEXPIRE
        await lock.release()`,
    },
    followUps: [
      {
        question: '为什么不直接 DEL，非要 Lua？',
        answer:
          'GET 与 DEL 之间存在时间窗：你确认锁是自己的瞬间恰好超时、另一线程刚加上锁，你再 DEL 就把别人的锁删了，互斥当场失效。EVAL 把比对和删除压进同一个原子步骤，这个窗口在协议层被消灭。',
      },
      {
        question: '看门狗续期失败了，业务还在跑怎么办？',
        answer:
          '必须中断：续期失败说明你的锁已经过期、临界区已不互斥，继续跑就是裸奔。工程实现要么让续期任务抛异常驱动业务取消（协程场景用 cancel），要么业务每步检查一个 alive 标志。不处理看门狗失败，等于没用看门狗。',
      },
      {
        question: '扣款这种强一致场景用什么锁？',
        answer:
          '不用分布式锁解决正确性：数据库行锁（SELECT FOR UPDATE）、乐观锁（version 字段 CAS）、或唯一约束幂等表才是主力；要跨服务互斥再考虑 etcd/ZooKeeper 的线性一致锁（lease 自动过期，天然带 fencing revision）。Redis 锁顶多在前面挡掉重复请求，降低冲突概率。',
      },
    ],
  },
]
