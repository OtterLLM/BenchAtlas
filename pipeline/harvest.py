"""Stage 1. Upstream metadata -> the list of evaluation candidates.

The daily hub-stats table is pinned by commit, then recent Hub API changes are laid over it.
Candidate rules (identify.py) and domain rules (topics.py) are the ones the atlas always used.
"""

import collections
import json
import pickle
import re

from . import config

SCIENCE = {
    "科研构想与假说": r"liveideabench|hypothesis generation|hypothesis driven experiment|hypothesisdrivenexperiment|generating scientific hypotheses|scientific idea generation|research idea generation|科研假设|科学假说",
    "科学发现与实验": r"\bdiscoverybench\b|lab[-_ ]?bench\b|bixbench|scientific discovery|scientific experiment|scientific data analysis|scientific research tasks|scienceagentbench|researchclawbench|\bai for science\b|科学发现|科学实验",
    "研究复现与文献": r"\bsc(iarena|icode)\b|\breplicationbench\b|paperbench|arxivresearchbench|paper replication|replicating scientific|reproduce scientific|scientific literature|科研复现",
    "物理与地球建模": r"nasa-ibm-ai4science/|physcibench|weather forecasting|climate modeling|earth system model|physical simulation|材料性质预测|气象预报",
}


def science_topics(row):
    text = (row[0] + " " + " ".join(row[5][:30]) + " " + row[-1][:450]).lower()
    if row[0].lower().startswith("futurehouse/"):
        text = text.replace("lab-bench", "lab bench")
    else:
        text = re.sub(r"lab[-_ ]?bench", "lab suite", text)
    return [i for i, rule in enumerate(SCIENCE.values()) if re.search(rule, text)]


def refresh(reuse=False):
    import fetch
    import scan

    fetch.fetch(config.HUB, reuse)
    scan.scan(config.HUB)


def catalogue():
    from atlas import ANCHORS, EVIDENCE
    from identify import evidence
    from topics import DOMAINS, TOPICS, signals

    meta, found = pickle.load(open(config.HUB / "scan.pkl", "rb"))
    keys = list(EVIDENCE)
    science = len(DOMAINS)
    rows, cards = [], {}
    for r in found:
        key = evidence(r)
        if not key:
            continue
        slug, created, likes, downloads, gated, tags, text = r
        domain, topics = signals(r)
        extra = science_topics(r)
        if extra:
            domain, topics = science, topics + [i + len(TOPICS) for i in extra]
        languages = ",".join(s[9:] for s in tags if s.startswith("language:") and len(s) < 19)
        rows.append(
            [slug, int(created.replace("-", "")), domain, keys.index(key), likes, downloads, int(gated)]
            + [topics, 0, 0, 0, languages[:100], int("benchmark" in tags), int("benchmark:eval-yaml" in tags)]
        )
        labels = [t for t in tags if ":" not in t][:12]
        labels += [t.split(":")[1] for t in tags if t.startswith(("task_categories:", "task_ids:"))][:6]
        cards[slug] = [labels, text[:600]]
    rows.sort(key=lambda r: (r[1], r[0].lower()))
    names = [[n, c, *a[:2]] for (n, c, _), a in zip(DOMAINS, ANCHORS)]
    document = {
        **meta,
        "domains": names + [["AI for Science", "#44e9e1", 415, 354]],
        "topics": TOPICS + list(SCIENCE),
        "topicDomains": [i for i, (_, _, p) in enumerate(DOMAINS) for _ in p] + [science] * len(SCIENCE),
        "evidence": EVIDENCE,
        "rows": rows,
    }
    (config.HUB / "atlas.json").write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":")))
    (config.HUB / "cards.json").write_text(json.dumps(cards, ensure_ascii=False, separators=(",", ":")))
    print(len(rows), "candidates", dict(collections.Counter(r[1] // 10000 for r in rows)), flush=True)


def run(reuse=False):
    refresh(reuse)
    catalogue()
    import config_index

    config_index.configs(config.HUB)
