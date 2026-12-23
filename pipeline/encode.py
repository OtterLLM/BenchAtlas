"""Small multilingual sentence encoder on ONNX Runtime. CPU only, no GPU or API key needed."""

import os
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import requests

from . import config


def fetch():
    base = f"https://huggingface.co/{config.ENCODER['repo']}/resolve/{config.ENCODER['revision']}/"
    for name in config.ENCODER["files"]:
        path = config.MODEL / name
        if path.exists():
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        with requests.get(base + name, timeout=120, stream=True) as r, part.open("wb") as out:
            r.raise_for_status()
            for block in r.iter_content(1 << 20):
                out.write(block)
        part.replace(path)


class Encoder:
    def __init__(self, workers=None, threads=4):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        fetch()
        cores = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count()
        self.workers = workers or max(1, min(24, cores // threads))
        self.tokenizer = Tokenizer.from_file(str(config.MODEL / "tokenizer.json"))
        self.tokenizer.enable_truncation(config.ENCODER["tokens"])
        self.tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads if self.workers > 1 else cores
        options.inter_op_num_threads = 1
        path = str(config.MODEL / config.ENCODER["files"][0])
        self.sessions = [
            ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])
            for _ in range(self.workers)
        ]
        self.names = {i.name for i in self.sessions[0].get_inputs()}

    def __call__(self, texts, batch=48):
        """Unit vectors as int8. Sorted by length so padding stays small."""
        order = sorted(range(len(texts)), key=lambda i: len(texts[i]))
        out = np.zeros((len(texts), config.ENCODER["dims"]), np.int8)
        chunks = [order[i : i + batch] for i in range(0, len(order), batch)]

        def run(job):
            slot, ids = job
            enc = self.tokenizer.encode_batch(["query: " + texts[i] for i in ids])
            feed = {
                "input_ids": np.array([e.ids for e in enc], np.int64),
                "attention_mask": np.array([e.attention_mask for e in enc], np.int64),
            }
            if "token_type_ids" in self.names:
                feed["token_type_ids"] = np.zeros_like(feed["input_ids"])
            hidden = self.sessions[slot % self.workers].run(None, feed)[0]
            mask = feed["attention_mask"][..., None]
            mean = (hidden * mask).sum(1) / mask.sum(1)
            mean /= np.linalg.norm(mean, axis=1, keepdims=True)
            out[ids] = np.clip(np.round(mean * 127 * 2.2), -127, 127)

        with ThreadPoolExecutor(self.workers) as pool:
            list(pool.map(run, enumerate(chunks)))
        return out


def unit(matrix):
    m = np.asarray(matrix, np.float32)
    return m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-6)
