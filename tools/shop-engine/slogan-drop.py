#!/usr/bin/env python3
"""Prepare new, founder-requested slogan variations using the existing curated art.
Run only in a build checkout. Source manifest on Git remains unchanged.
"""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "shop/curated-src"
MANIFEST = SRC / "designs.json"

def prepare(check=False):
    cfg = json.loads(MANIFEST.read_text())
    entries = [d for d in cfg["designs"] if "sloganLines" in d and d.get("status") != "hidden"]
    ids = set()
    for d in entries:
        i = d["id"]
        if i in ids or not i.startswith("auto-20261206-drop-"):
            raise ValueError(f"Invalid or duplicate drop id: {i}")
        ids.add(i)
        p = SRC / d["src"]
        if not p.is_file() or p.parent != SRC / "slogans/ai" or p.suffix != ".jpg":
            raise ValueError(f"Missing or invalid source art: {p}")
        lines = d["sloganLines"]
        if not 1 <= len(lines) <= 3 or any(not isinstance(t, str) or not t or len(t) > 60 for t in lines):
            raise ValueError(f"Invalid slogan: {i}")
        if " ".join(lines).casefold() != d["title"].casefold():
            raise ValueError(f"Title and slogan differ: {i}")
    if check:
        print(f"Validated {len(entries)} new drop entries.")
        return
    import slogans
    for d in entries:
        short = Path(d["src"]).stem
        line_specs = [(t, "bebas", 650 if j == 0 else 540,
                       slogans.CREAM if j == 0 else slogans.MARIGOLD, (30, 20, 35))
                      for j, t in enumerate(d["sloganLines"])]
        img, _ = slogans.ai_hero(short, line_specs)
        img = slogans.signature(img)
        box = img.getbbox()
        if not box:
            raise ValueError(f"Empty artwork: {d['id']}")
        img = img.crop(box)
        out = SRC / "slogans" / (d["id"] + ".png")
        out.parent.mkdir(parents=True, exist_ok=True)
        img.save(out, optimize=True)
        d["src"] = str(out.relative_to(SRC))
        print(d["id"], img.size, flush=True)
    tmp = MANIFEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(cfg, indent=1, ensure_ascii=False) + "\n")
    tmp.replace(MANIFEST)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="validate source assets and slogan metadata without rendering")
    prepare(parser.parse_args().check)
