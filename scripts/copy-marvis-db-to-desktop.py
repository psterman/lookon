#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Copy the largest Marvis data.db out of AppData onto the Desktop.

Chrome blocks File System Access on AppData. Copying to Desktop lets Lookon
import via the normal file picker or by dragging the file into the side panel.

Usage:
  python scripts/copy-marvis-db-to-desktop.py
  python scripts/copy-marvis-db-to-desktop.py --list
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from pathlib import Path


def find_dbs() -> list[tuple[Path, int]]:
    appdata = os.environ.get("APPDATA") or ""
    root = Path(appdata) / "Tencent" / "Marvis" / "User"
    if not root.is_dir():
        return []
    out: list[tuple[Path, int]] = []
    for user in root.iterdir():
        if not user.is_dir():
            continue
        db = user / "database" / "data.db"
        if db.is_file():
            out.append((db, db.stat().st_size))
    out.sort(key=lambda x: x[1], reverse=True)
    return out


def desktop_dir() -> Path:
    home = Path(os.environ.get("USERPROFILE") or Path.home())
    desk = home / "Desktop"
    if desk.is_dir():
        return desk
    # Localized Desktop (e.g. 桌面)
    for name in ("桌面", "Desktop"):
        p = home / name
        if p.is_dir():
            return p
    return home


def main() -> int:
    ap = argparse.ArgumentParser(description="Copy largest Marvis data.db to Desktop")
    ap.add_argument("--list", action="store_true", help="Only list candidates")
    ap.add_argument(
        "--out",
        type=str,
        default="",
        help="Destination path (default: Desktop/marvis-data.db)",
    )
    args = ap.parse_args()
    dbs = find_dbs()
    if not dbs:
        print("No Marvis data.db under %APPDATA%\\Tencent\\Marvis\\User", file=sys.stderr)
        return 1
    print("Found:")
    for p, size in dbs:
        print(f"  {size / (1024 * 1024):8.1f} MB  {p}")
    if args.list:
        return 0
    src, size = dbs[0]
    dest = Path(args.out) if args.out else desktop_dir() / "marvis-data.db"
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"\nCopying largest → {dest}")
    shutil.copy2(src, dest)
    print(f"Done ({size / (1024 * 1024):.1f} MB). In Lookon: pick this file, or drag it into the side panel.")
    if size > 800 * 1024 * 1024:
        print(
            "Note: this DB is very large; in-browser import may run out of memory. "
            "If it fails, run: python scripts/export-marvis-qa.py",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
