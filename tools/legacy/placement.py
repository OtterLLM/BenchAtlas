"""Fit candidates to the task chart. Only sampled repositories are terrain anchors."""

from collections import Counter, defaultdict
from math import cos, sin, sqrt, tau, hypot
from random import Random

# Navigation hints for metadata domains without direct samples. No task links are added.
CENTRES = [
    (762, 367),
    (88, 395),
    (310, 290),
    (257, 444),
    (525, 224),
    (478, 160),
    (420, 440),
    (590, 370),
    (456, 100),
    (622, 547),
    (862, 228),
    (441, 118),
    (475, 354),
    (679, 165),
]


def anchors(fine, records, positions):
    counts = defaultdict(Counter)
    for task_id, (name, _, groups, _) in enumerate(fine["tasks"]):
        for ref, _, values in groups:
            counts[fine["refs"][ref][0]][task_id] += len(values)
    placed = {}
    for key in sorted(counts, key=lambda i: (records[i][1], i)):
        task = counts[key].most_common(1)[0][0]
        cx, cy = positions[fine["tasks"][task][0]]
        # Preserve the previous chart's deterministic offset for co-located vents.
        phase = (((517 + key) * 1664525 + 1013904223) % 2**32) / 2**32 * tau
        best = -1e9
        for j in range(39):
            a, d = phase + j * 2.39996, 8 + sqrt(j) * 3.6
            x, y = cx + d * cos(a), cy + d * sin(a)
            gap = min((hypot(x - u, y - v) for u, v, _ in placed.values()), default=50)
            score = min(14, gap) - d * 0.16
            if score > best:
                best, point = score, (round(x, 3), round(y, 3), task)
        placed[key] = point
    return placed


def layout(fine, records, positions):
    placed = anchors(fine, records, positions)
    topical, local = defaultdict(list), defaultdict(list)
    grid = 3
    occupied = set()
    for i, (x, y, _) in placed.items():
        row = records[i]
        local[row[2]].append((x, y))
        for topic in row[7]:
            topical[row[2], topic].append((x, y))
        occupied.update(
            (round(x / grid) + a, round(y / grid) + b) for a in (-1, 0, 1) for b in (-1, 0, 1)
        )
    if len(records) > (346 + 13) * (220 + 12) - len(occupied) + len(placed):
        raise ValueError("Enlarge the placement grid for this snapshot")
    for i, row in enumerate(records):
        if i in placed:
            continue
        rng = Random(row[0])
        domain = row[2]
        near = [p for t in row[7] for p in topical.get((domain, t), ())]
        # Use the same broad area as observed repositories sharing this metadata.
        # The deterministic scatter is only for picking. It never enters the terrain.
        x, y = rng.choice(near or local.get(domain) or [CENTRES[domain]])
        sigma = 56 if near else 80
        while True:
            a, b = round(rng.gauss(x, sigma) / grid), round(rng.gauss(y, sigma) / grid)
            if -12 <= a <= 346 and -11 <= b <= 220 and (a, b) not in occupied:
                occupied.add((a, b))
                placed[i] = (
                    round(grid * a + rng.uniform(-0.39, 0.39), 2),
                    round(grid * b + rng.uniform(-0.39, 0.39), 2),
                    None,
                )
                break
            sigma = min(300, sigma + 2)
    return placed
