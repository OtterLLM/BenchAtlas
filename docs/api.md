# BenchAtlas 数据接口

[返回首页](../README.zh.md)

从项目目录运行 `python start.py`。接口前缀为 `http://127.0.0.1:19980/api/v1/`，返回结构为第 2 版（`"api": 2`）。GET 返回 UTF-8 JSON，HEAD 仅返回响应头。非法分页或年度参数返回 400，找不到路径、分块或任务时返回 404。

## 本地查询

| 路径 | 用法 |
| --- | --- |
| [health](http://127.0.0.1:19980/api/v1/health) | 版本号及按 HF 创建年统计的候选仓库数 |
| [repositories?q=ai2_arc&limit=5](http://127.0.0.1:19980/api/v1/repositories?q=ai2_arc&limit=5) | `q` 对仓库路径做子串匹配，忽略英文大小写。可附加 `domain` 数字 ID 和 `year`。按点赞数降序、仓库 ID 升序排列。 |
| [tasks/131/samples?year=2022](http://127.0.0.1:19980/api/v1/tasks/131/samples?year=2022) | 某项任务匹配到的题目行。含仓库、配置、切分、采集版本、行号、匹配字段和可为空的中文摘述。省略 `year` 查询所有年份。 |

两个列表返回 `{total, offset, limit, items}`。`offset` 从 0 开始，默认每页 30 条，`limit` 取 1 至 200。年份始终指仓库创建年。

## 静态分块

以下端点同时写入 `dist/`，供 GitHub Pages 使用。前端先取地图，其余按需加载，并在地址后附 `?v=<快照版本>`，避免混用新旧快照。

| 路径 | 内容 |
| --- | --- |
| `frontier.json` | 快照版本、年度统计、任务与逐年规模、抽样统计 `survey`、火山、交汇、人工摘述、数据之海 |
| `i18n/en.json` | 数据库中文名称到英文的对照，仅英文界面加载 |
| `tasks/{id}.json` | 一项任务的全部关联仓库（含证据等级和命中行数）与题目行号，打开任务时加载 |
| `catalog/{year}.json` | 单年仓库数组，首次进入仓库层、搜索或趋势分析时加载 |
| `configs/{group}.json` | 每组覆盖连续 500 个仓库 ID，值为配置总数及展示列表 |

仓库记录为数组，前 11 项在各处相同：id、slug、created（YYYYMMDD）、domain_id、evidence、likes、downloads、gated、x、y、anchor。`catalog` 另附 cluster、languages、benchmark_tag、eval_yaml、topic_ids 和 links，links 每项为 `[任务, 命中行数, 证据等级]`。

任务的 `stats.one` 与 `stats.all` 按年排列，每项为 `[发布者数, 仓库数, 行数, 通过题目级筛查的仓库数]`。`one` 只计当年，`all` 累计至当年。

## 题目原文

接口不含原文。读者点击“读取原题”时，浏览器用仓库、配置、切分和行号向 `datasets-server.huggingface.co/rows` 请求这一行。该服务允许跨域读取，因此在 github.io 上同样可用。返回的是仓库当前版本，可能与采集时不同，采集版本记录在 `source.revision`。

## 核对数据

`link` 说明一个仓库为何计入一项任务：`grade` 1 为规则命中，2 为题意相近，这两级算通过题目级筛查；3 为未通过，按简介归类。`anchor` 为空表示未归类、不参与地形，`near` 只决定点画在哪里。下面的查询逐年核对参与地形的仓库数。

```sql
SELECT created / 10000 AS year, count(*) AS candidates, count(anchor) AS charted,
       sum(rows_read > 0) AS readable
FROM repository GROUP BY 1 ORDER BY 1;
```
