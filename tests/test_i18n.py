"""Every Chinese string a reader can meet has an English entry, and none is left over."""

import html.parser
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRONT = ROOT / "frontend"
sys.path.insert(0, str(ROOT / "tools" / "collection"))
HAN = re.compile("[\u4e00-\u9fff]")
STRING = r"'((?:[^'\\\n]|\\.)*)'"


class Shell(html.parser.HTMLParser):
    """Visible text and labels of index.html."""

    def __init__(self):
        super().__init__()
        self.keys, self.quiet = set(), False

    def add(self, text):
        if text and HAN.search(text):
            self.keys.add(text.strip())

    def handle_starttag(self, tag, attrs):
        self.quiet = tag in ("script", "style")
        for name, value in attrs:
            if name in ("aria-label", "title", "placeholder"):
                self.add(value)

    def handle_data(self, data):
        if not self.quiet:
            self.add(data)


def used():
    shell = Shell()
    shell.feed((FRONT / "index.html").read_text(encoding="utf8"))
    keys = shell.keys
    for path in FRONT.glob("js/*.js"):
        if path.name == "notes.js":  # long articles keep both languages side by side
            continue
        code = re.sub(r"(?m)^\s*//.*$", "", path.read_text(encoding="utf8"))
        for key in re.findall(STRING, code):
            # Bilingual templates carry their own English.
            if HAN.search(key) and not re.search(r"\$\{|</?(p|h3|li|b)>", key):
                keys.add(key)
    return keys


def dictionary():
    code = (FRONT / "js" / "locales" / "en.js").read_text(encoding="utf8")
    entry = re.compile(r"^\s*(?:" + STRING + r"|([\u4e00-\u9fff\w]+)):", re.M)
    return {a or b: code[m.end() :] for m in entry.finditer(code) for a, b in [m.groups()]}


class InterfaceTest(unittest.TestCase):
    def test_every_label_is_translated(self):
        ours, theirs = used(), set(dictionary())
        self.assertEqual(sorted(ours - theirs), [])
        self.assertEqual(sorted(theirs - ours), [])

    def test_placeholders_survive(self):
        for key, rest in dictionary().items():
            if key == "中" or re.match("ai4science |AI for Science ", key):  # the language switch, search aliases
                continue
            value = re.match(r"\s*(?:" + STRING + r'|"((?:[^"\\\n]|\\.)*)"|`([^`]*)`)', rest)
            self.assertIsNotNone(value, key)
            english = next(g for g in value.groups() if g is not None)
            self.assertFalse(HAN.search(english), key)
            names = lambda text: set(re.findall(r"\{(\w+)", text))
            self.assertLessEqual(names(english), names(key), key)


    def test_styles_hold_no_text(self):
        for path in FRONT.glob("css/*.css"):
            self.assertIsNone(re.search(r"content:[^;]*[\u4e00-\u9fff]", path.read_text(encoding="utf8")), path.name)


class NameTest(unittest.TestCase):
    def test_atlas_names_are_translated(self):
        import task_index

        book = json.loads((ROOT / "database" / "en.json").read_text(encoding="utf8"))
        names = [r[0] for r in task_index.rules] + list(task_index.sections)
        names += [v[0] for v in json.loads((ROOT / "tools/collection/glossary.json").read_text(encoding="utf8")).values()]
        for continent, region, _ in json.loads((ROOT / "database" / "regions.json").read_text(encoding="utf8")):
            names += [continent, region]
        self.assertEqual([n for n in names if HAN.search(n) and n not in book], [])
        self.assertEqual([k for k, v in book.items() if HAN.search(v)], [])


if __name__ == "__main__":
    unittest.main()
