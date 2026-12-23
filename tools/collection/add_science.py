"""Supplement the stratified preview with named, public science benchmarks."""
import collect_tasks as c
from pathlib import Path
import sys,json
if __name__ == '__main__':
    root=Path(sys.argv[1])
    c.folder=root/'viewer'
    names=set(Path(__file__).with_name('science_sources.txt').read_text().split())
    wanted=[r for r in json.loads((root/'atlas.json').read_text())['rows'] if r[0] in names and not r[6] and not c.SKIP.search(r[0])]
    with c.ThreadPoolExecutor(4) as pool:list(pool.map(c.sample,wanted))
