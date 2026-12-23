<div align="center">

<img src="frontend/img/icon.svg" width="84" alt="">

# BenchAtlas · 评测前沿图谱

### 我们都在考 AI 什么？这条前沿正往哪里推进？

<a href="README.md"><img src="https://img.shields.io/badge/EN-cdbb95?style=for-the-badge" alt="EN"></a>
<a href="README.zh.md"><img src="https://img.shields.io/badge/ZH-9c3c20?style=for-the-badge" alt="ZH"></a>

[**打开在线图谱**](https://otterllm.github.io/BenchAtlas/?lang=zh) &nbsp;·&nbsp;
[收录你的评测](#致评测作者如何被收录) &nbsp;·&nbsp;
[参与贡献](#参与贡献) &nbsp;·&nbsp;
[工作原理](#工作原理)

[![在线图谱](https://img.shields.io/badge/live-otterllm.github.io%2FBenchAtlas-1d6354?style=flat-square)](https://otterllm.github.io/BenchAtlas/?lang=zh)
[![每日爬取](https://img.shields.io/badge/crawl-daily-1d6354?style=flat-square)](#持续更新)
[![每周重绘地形](https://img.shields.io/badge/terrain-weekly-1d6354?style=flat-square)](#持续更新)
[![欢迎 PR](https://img.shields.io/badge/PRs-welcome-9c3c20?style=flat-square)](#参与贡献)
[![流水线状态](https://img.shields.io/github/actions/workflow/status/OtterLLM/BenchAtlas/atlas.yml?branch=main&style=flat-square&label=pipeline)](https://github.com/OtterLLM/BenchAtlas/actions/workflows/atlas.yml)

<a href="https://otterllm.github.io/BenchAtlas/?lang=zh"><img src="docs/media/land-grows.gif" width="720" alt="2022 到 2026 年的地图：评测仓库不断积累，陆地随之生长，新出现的领域用红字标出"></a>

</div>

## 为什么做这张图

每个评测都是一个有人觉得值得衡量的问题。一个分数只说明某个模型答得怎么样。把这些问题摆到一起，才看得出大家在关注哪里、刚刚出现了什么、什么已经没人再测。

这幅全貌越来越难看清。按我们的统计，2025 年 Hugging Face 上新建了 9,790 个评测仓库，2026 年截至 12 月 22 日已有 28,005 个。没有人能逐个读完，按下载量排序的榜单也只看得到最热门的那些。

BenchAtlas 读取这些仓库的元数据和一部分题目，把它们画成一张海图。相似的任务彼此靠近，测同一件事的发布者越多，山就越高。播放时间轴可以看陆地逐年生长，一路放大可以看到单个仓库和它背后的题目。

<table>
<tr>
<td width="50%"><a href="docs/media/zoom-to-repository.gif"><img src="docs/media/zoom-to-repository.gif" alt="把鼠标移到某个领域上，再逐层放大到任务和单个仓库"></a></td>
<td width="50%"><a href="docs/media/side-view.gif"><img src="docs/media/side-view.gif" alt="地图从俯视翻到侧视，往年的地形沉在水面之下"></a></td>
</tr>
<tr>
<td><b>从领域看到仓库。</b>悬停一个领域，放大到其中的任务，再打开任意一个仓库。</td>
<td><b>往年沉在海底。</b>把地图翻到侧面，逐年比较地形。</td>
</tr>
</table>

## 持续更新

**每天爬取 Hugging Face，每周重绘地形。** 两次重绘之间，每个地点的位置保持不变，方便你再次找到它。

| | 每天 | 每周日 |
| --- | :---: | :---: |
| 发现新建和有改动的评测仓库 | ✓ | ✓ |
| 读取样题，把仓库放到地图上 | ✓ | ✓ |
| 重新学习每个任务的特征，寻找新领域 | | ✓ |
| 重绘地形 | | ✓ |

## 致评测作者：如何被收录

不需要填表。只要你的评测是 Hugging Face 上的公开数据集，每天的爬取就有机会自动找到它。做好下面三件事，它更容易被找到，也更容易落在正确的位置。

**1. 加上 `benchmark` 标签。** 这是最可靠的信号。没有标签时，我们只能靠仓库名（如 `…Bench`）或简介里类似 “a benchmark for…” 的句子来判断，可能会漏掉你。放一个 [`eval.yaml`](https://huggingface.co/docs/hub/eval-results#registering-a-benchmark) 文件也可以。

**2. 在数据卡的头两句话里说清楚测什么。** 我们只读名称、标签和简介的开头部分。

**3. 让题目能被读到。** 不要给仓库设访问限制，并确认 Dataset Viewer 能正常显示数据行。题目放在 `question`、`prompt`、`instruction` 或 `problem` 这类列里，切分命名为 `test`。每个仓库最多预览三个配置，每个配置最多读切分开头的 100 行。如果数据按主题排序，请先打乱。

一张满足全部要求的数据卡：

```markdown
---
tags:
  - benchmark
configs:
  - config_name: default
    data_files:
      - split: test
        path: test.jsonl
---

# SheetFixBench

SheetFixBench is a benchmark for repairing broken spreadsheet formulas.
Each question gives a sheet and a wrong formula, and asks for the correct one.
```

**查看结果。** 等下一次每日更新后，打开[图谱](https://otterllm.github.io/BenchAtlas/?lang=zh)，按 <kbd>/</kbd> 搜索你的仓库名。

| 图谱上显示 | 含义 | 可以怎么做 |
| --- | --- | --- |
| 通过题目级筛查 | 题目对得上地图中的某个任务 | 不用做什么 |
| 未通过 | 只凭数据卡归类 | 检查 Viewer 和列名 |
| 未归类 | 数据卡和题目提供的信息太少 | 改写简介的头两句 |
| 搜不到 | 没有被识别为评测 | 加上 `benchmark` 标签 |

还需要知道：

- 数据卡的改动会在下一次每日更新时生效。
- 题目只读取一次。读取失败的仓库 30 天后重试。如果读取之后你又改了题目，请[提 issue](https://github.com/OtterLLM/BenchAtlas/issues/new)。
- 安全、攻防、医学等主题的评测不索引题目，只凭数据卡决定位置。
- 位置不对，或地图上缺少你的领域？带上仓库链接[提 issue](https://github.com/OtterLLM/BenchAtlas/issues/new)，或者直接提 PR。

## 参与贡献

**欢迎提 PR。** 决定地图形状的规则大多写在纯文本文件里，很多修正只需要改一行。

| 你想做的事 | 修改 | 何时生效 |
| --- | --- | --- |
| 补上地图缺少的领域 | [`tools/collection/landmarks.txt`](tools/collection/landmarks.txt) | 下一次每周更新，对所有仓库生效 |
| 增加或修正某个任务的规则 | [`tools/collection/tasks.txt`](tools/collection/tasks.txt) | 合并之后读取的仓库 |
| 改进任务的英文名 | [`database/en.json`](database/en.json) | 下一次每日更新 |
| 改进网站 | [`frontend/`](frontend/) | 合并后立即发布 |
| 改进爬取或归类 | [`pipeline/`](pipeline/) | 下一次每日更新 |

一个领域就是 `landmarks.txt` 里的一行，写在最接近的标题下面，依次是中文名、英文名、能力、方法，以及在名称、标签和简介中匹配的表达式。例如机器翻译：

```text
机器翻译质量|Machine translation|语言理解|文本分析|machine.translation|\bwmt\d*|\bflores|translation (?:qual|bench|eval|pair)|parallel corp|机器翻译
```

提交 PR 前请运行 `python -m unittest discover -s tests`。

## 工作原理

```mermaid
flowchart LR
    A["Hugging Face<br/>1,197,502 个数据集"] --> B["评测候选<br/>42,250 个"]
    B --> C["读取样本行<br/>30,749 个仓库"]
    C --> D["匹配任务与领域<br/>287 处地标"]
    D --> E["形成地形<br/>31,480 个仓库"]
```

以上是 2026 年 12 月 22 日的快照，最新数字以[在线图谱](https://otterllm.github.io/BenchAtlas/?lang=zh)为准。

地图上的每个仓库都标明了归类依据：

| 题目级筛查 | 仓库数 | 依据 |
| --- | ---: | --- |
| 通过：规则命中 | 7,225 | 手写规则匹配到样本行 |
| 通过：题意相近 | 5,290 | 样本行与同一任务的已知题目相近 |
| 未通过 | 18,965 | 只有名称、标签和简介 |

其余 10,770 个候选信息太少，无法归类，只显示为单个光点，不抬高陆地。在图谱里点亮“+ 题目级筛查”，可以看到去掉第三类之后的地形。

**这张图不能说明什么。** 它呈现的是 Hugging Face 上公开评测仓库的分布，不衡量模型能力，也不代表某个主题有多重要。一片空白的海面，可能是没有人问过，可能是答案难以评分，也可能是数据没有公开。年份指仓库的创建年份。归类由程序完成：一次盲检中，语言模型判定 128 对“题意相近”的匹配里有 104 对正确，这次检查没有经过人工复核。

延伸阅读：[制图方法](docs/methods.md) · [数据流水线与存储](docs/pipeline.md) · [API](docs/api.md) · [研究札记](docs/RESEARCH.md)

## 本地运行

网站只需要 Python 3.10 或更高版本，没有其他依赖。第二条命令取回最新数据，需要登录过的 [`gh`](https://cli.github.com/)。

```sh
git clone https://github.com/OtterLLM/BenchAtlas.git && cd BenchAtlas
python -m pipeline pull
python start.py            # http://127.0.0.1:19980
```

想自己运行爬取或部署一份，请看[数据流水线与存储](docs/pipeline.md)。

<details>
<summary>目录结构</summary>

| 路径 | 内容 |
| --- | --- |
| `frontend/` | 网站：HTML、CSS 和原生 ES 模块，无需构建 |
| `backend/` | 只读 HTTP 服务与查询，只用标准库 |
| `pipeline/` | 爬取、抽样、归类、布局、检查、存储和导出 |
| `database/` | 表结构、地名、译名和人工注释 |
| `tools/collection/` | 任务与领域的规则、核对记录 |
| `tests/` | 数据不变量、HTTP 接口、译文、流水线逻辑 |

</details>

## 引用

```bibtex
@misc{benchatlas2026,
  title        = {BenchAtlas: A Living Map of AI Evaluation},
  author       = {{OtterLLM}},
  year         = {2026},
  howpublished = {\url{https://github.com/OtterLLM/BenchAtlas}}
}
```

## 数据来源与使用条款

数据集元数据来自 [cfahlgren1/hub-stats](https://huggingface.co/datasets/cfahlgren1/hub-stats)，采用 [Apache-2.0](DATA-LICENSE.txt) 许可。BenchAtlas 只发布行号、归类结果和简短摘述，不发布题目原文，原文的使用条件以来源仓库为准。字体为 IM Fell English 与 EB Garamond，采用 [Open Font License](frontend/fonts/OFL.txt)。
