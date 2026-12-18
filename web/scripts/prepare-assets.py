#!/usr/bin/env python3
"""Prepare 4K textures (downscaling any >4096px map in ../resources) and
build web/public/ephemeris-manifest.json with the 32-byte headers of every
MOONCHEB / BODYCHEB table so the browser never issues 57 header round-trips."""
from __future__ import annotations

import glob
import json
import os
import struct
import sys
from pathlib import Path

from PIL import Image

MAX_DIM = 4096
WEB_DIR = Path(__file__).resolve().parent.parent
REPO_RESOURCES = WEB_DIR.parent / "resources"
OUT_4K = WEB_DIR / "public" / "textures-4k"
OUT_MANIFEST = WEB_DIR / "public" / "ephemeris-manifest.json"


def downscale_textures(if_missing: bool) -> None:
    OUT_4K.mkdir(parents=True, exist_ok=True)
    patterns = [str(REPO_RESOURCES / "*.jpg"), str(REPO_RESOURCES / "*.png")]
    for pat in patterns:
        for src_str in sorted(glob.glob(pat)):
            src = Path(src_str)
            dst = OUT_4K / src.name
            with Image.open(src) as im:
                w, h = im.size
                if max(w, h) <= MAX_DIM:
                    continue
                if if_missing and dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
                    continue
                scale = MAX_DIM / float(max(w, h))
                nw = max(1, int(round(w * scale)))
                nh = max(1, int(round(h * scale)))
                resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
                if src.suffix.lower() in (".jpg", ".jpeg"):
                    resized.save(dst, quality=90, optimize=True, progressive=True)
                else:
                    resized.save(dst, optimize=True)
                print(
                    f"[4k] {src.name}: {w}x{h} -> {nw}x{nh} "
                    f"({src.stat().st_size / 1e6:.2f} MB -> {dst.stat().st_size / 1e6:.2f} MB)"
                )


def build_manifest(if_missing: bool) -> None:
    if if_missing and OUT_MANIFEST.exists():
        return
    OUT_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    tables: dict[str, dict] = {}
    for folder in ("moons", "bodies"):
        d = REPO_RESOURCES / folder
        if not d.is_dir():
            continue
        for p in sorted(d.glob("*.bin")):
            with open(p, "rb") as f:
                hdr = f.read(32)
            if len(hdr) < 32:
                continue
            magic = hdr[:8].decode("ascii", errors="replace")
            if magic not in ("MOONCHEB", "BODYCHEB"):
                continue
            jd_start, seg_days, count, order = struct.unpack("<ddii", hdr[8:32])
            rel = f"{folder}/{p.name}"
            tables[rel] = {
                "wide": magic == "BODYCHEB",
                "jdStart": jd_start,
                "segmentDays": seg_days,
                "segmentCount": count,
                "order": order,
                "fileSize": p.stat().st_size,
            }
    with open(OUT_MANIFEST, "w", encoding="utf-8") as f:
        json.dump(tables, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"[manifest] wrote {len(tables)} table headers to {OUT_MANIFEST.relative_to(WEB_DIR)}")


def main() -> None:
    if_missing = "--if-missing" in sys.argv[1:]
    if not REPO_RESOURCES.is_dir():
        print(f"error: resources directory not found at {REPO_RESOURCES}", file=sys.stderr)
        sys.exit(1)
    downscale_textures(if_missing)
    build_manifest(if_missing)


if __name__ == "__main__":
    main()
