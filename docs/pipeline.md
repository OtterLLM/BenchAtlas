# 数据流水线与存储

[返回首页](../README.zh.md) · [制图方法](methods.md) · [接口](api.md)

## 从爬取到地形

```
harvest   Hugging Face 全库元数据 + 近期增量      -> 评测候选仓库
sample    Dataset Viewer 公开预览，断点续采        -> 每仓库最多 3 个配置的题目行
digest    规则命中 + 多语言向量，随后删除题目原文   -> cache/state.sqlite3
context   关键词方向、OpenAlex 学科对照             -> 数据之海两层
build     归类、发现新地标、布局、统计、质量闸门    -> database/atlas.sqlite3
site      冻结全部只读接口                          -> dist/
```

```bash
pip install -r pipeline/requirements.txt    # Python 3.11 或更高，纯 CPU，无需密钥
python -m pipeline daily --minutes 60       # 新仓库入图，海岸线不动
python -m pipeline weekly                   # 重学原型、聚类发现新地标、从旧坐标出发重排
python -m pipeline site                     # 生成 dist/
```

每个阶段也可单独运行，见 `python -m pipeline --help`。

| | 每日 | 每周 |
| --- | --- | --- |
| 元数据、抽样、归类 | 更新 | 更新 |
| 任务原型 | 沿用 | 用积累的证据重新学习 |
| 新地标 | 不产生 | 对尚未归类的仓库聚类，至少 12 个发布者才能成立 |
| 坐标 | 冻结，新仓库就近落点 | 从旧坐标出发重算，每次只走 35% |
| OpenAlex 学科对照 | 沿用 | 重新抓取，失败则保留上一份 |

**质量闸门。** 候选、可读或入图仓库数明显低于上一版时，`build` 报错退出，旧快照与旧坐标原样保留。确认上游确实缩水后可加 `--force`。

**抽样顺序。** 按“创建年 × 领域”分层轮流取，每层交替取热门仓库和随机仓库。中途停止时各层仍然均衡，没轮到的留给下次。请求遇到 429 时全部线程一起按 Retry-After 暂停。读不到的仓库 30 天后重试。已经读过的仓库不重复读取，之后的内容改动不会反映到地图上。

**给新地标起名。** 自动发现的地标以关键词显示。`cache/ledger/discovered.json` 列出每个地标的 `key`、关键词和代表仓库。在 `database/landmarks.json` 里按 `key` 填写中英文名和所属大洲，下次 `build` 生效。没有意义的群写 `{"hide": true}`，它的成员回到“证据不足”，以后也不会重复发现。

**改规则。** `tools/collection/tasks.txt` 与 `glossary.json` 作用于题目行。题目原文默认在 `digest` 后删除，因此改动只对新读取的仓库生效。需要全量重算时，在本地用 `--keep-text` 保留预览，再运行 `python -m pipeline rescan`。`landmarks.txt` 作用于数据卡，下次每周运行即可全量生效。

## 存储方案

推荐：**SQLite 作为构建期唯一数据源，GitHub Releases 保存状态，GitHub Pages 发布静态 JSON 分片。** 线上没有数据库进程。

| 内容 | 放在哪里 | 原因 |
| --- | --- | --- |
| 代码、规则、人工标注、译名 | git | 需要评审和历史 |
| `atlas.sqlite3`、`state.sqlite3`、原型与坐标 | Release 附件，标签 `data-<时间>`。两个数据库以 gzip 压缩，合计约 133 MB | 每次运行都会变。放进 git 会让仓库每天增长数十 MB，且无法回收 |
| `dist/` | Pages 部署产物 | 每次覆盖，不进 git 历史 |
| 题目原文 | 不保存 | 只留行号、向量与规则命中。读者点开时由浏览器直接向 Hugging Face 读取该行 |

每次 `push` 新建一个不可变的快照，附 SHA-256 清单，保留最近 7 份。`pull` 从最新的开始校验，不完整就退到前一份。回滚用 `python -m pipeline pull --tag data-...`。设置环境变量 `BENCHATLAS_STORE=/some/dir` 可改存到本地目录，便于用自己的服务器和 cron 运行。

考虑过的其他方案：

- **浏览器直接查 SQLite 或 DuckDB（WASM + Range 请求）**　首屏要多下载约 1 MB 以上的运行时，多次往返。本站的查询是固定的，预先切片更快，也更容易缓存。
- **Supabase、Turso、Cloudflare D1 等托管数据库**　数据每天只写一次、全部公开只读。引入账号、密钥、配额和冷启动，没有换来功能。以后若要登录、投稿或评论，再单独增加。
- **Git LFS 或直接提交数据库**　历史只增不减，LFS 另有流量配额。
- **Hugging Face Dataset**　适合作为第二份公开镜像，供他人直接下载。需要额外的写入令牌，因此没有设为默认。

GitHub 文档给出的上限（2026 年 12 月 23 日核对）：[Pages 站点](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)不超过 1 GB，每月 100 GB 软流量限制；[Release](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) 单个附件小于 2 GB，总量与流量不限；公开仓库的标准 Linux 运行器为 4 核 16 GB。

## 首次发布到 GitHub

1. 以本目录为根建立公开仓库并推送。`.gitignore` 已排除 `cache/`、`dist/` 和 `database/atlas.sqlite3`。
2. 在已有完整 `cache/` 的机器上登录 `gh`，运行一次 `python -m pipeline push`。这样 CI 从现有状态继续，不必重新爬取。
3. 在 Settings → Pages 中把 Source 设为 **GitHub Actions**。
4. 在 Actions 页手动运行一次 `atlas`，模式选 `site`。

之后 `.github/workflows/atlas.yml` 在周一至周六 03:23 UTC 运行每日更新，周日运行每周更新。推送前端或规则改动时只重新发布网站，不爬取。

- 公开仓库连续 60 天没有活动时，GitHub 会[停用定时任务](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)。流水线本身不提交代码，长期不改代码时需到 Actions 页重新启用。
- 前端全部使用相对路径，可以直接放在 `https://<用户名>.github.io/<仓库名>/`。
- 在共享的网络盘上运行时，把 `BENCHATLAS_CACHE` 指到本机磁盘。SQLite 在网络盘上的随机读写会慢一个量级以上。
