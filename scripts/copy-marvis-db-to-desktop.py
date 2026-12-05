#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OPTIONAL fallback: copy the largest Marvis database folder to the Desktop.

Prefer importing in place: in Lookon's file picker, paste
%%APPDATA%%\\Tencent\\Marvis\\User, open the largest user\\database, and
multi-select data.db + data.db-wal. Lookon pages those files with wa-sqlite
and does not need a Desktop copy.

Use this script only if the file dialog cannot reach AppData on your machine.

Usage:
  python scripts/copy-marvis-db-to-desktop.py
  python scripts/copy-marvis-db-to-desktop.py --list
"""

from __future__ import annotations

import argparse
import ctypes
import os
import shutil
import sys
from ctypes import wintypes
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
    """Resolve the real Windows Desktop folder (OneDrive / 桌面 / redirected)."""
    if sys.platform == "win32":
        try:
            # CSIDL_DESKTOPDIRECTORY = filesystem Desktop (not the virtual Desktop).
            CSIDL_DESKTOPDIRECTORY = 0x0010
            SHGFP_TYPE_CURRENT = 0
            buf = ctypes.create_unicode_buffer(wintypes.MAX_PATH)
            hr = ctypes.windll.shell32.SHGetFolderPathW(
                None, CSIDL_DESKTOPDIRECTORY, None, SHGFP_TYPE_CURRENT, buf
            )
            if hr == 0 and buf.value:
                p = Path(buf.value)
                if p.is_dir():
                    return p
        except Exception:
            pass

    home = Path(os.environ.get("USERPROFILE") or Path.home())
    for name in ("Desktop", "桌面"):
        p = home / name
        if p.is_dir():
            return p
    for key in ("OneDrive", "OneDriveConsumer", "OneDriveCommercial"):
        root = os.environ.get(key) or ""
        if not root:
            continue
        p = Path(root) / "Desktop"
        if p.is_dir():
            return p
    return home


def copy_with_sidecars(src_db: Path, dest_dir: Path) -> list[Path]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    copied: list[Path] = []
    for name in ("data.db", "data.db-wal", "data.db-shm"):
        src = src_db.parent / name
        if not src.is_file():
            continue
        dest = dest_dir / name
        shutil.copy2(src, dest)
        copied.append(dest)
    return copied


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Copy largest Marvis database folder (db+wal) to Desktop"
    )
    ap.add_argument("--list", action="store_true", help="Only list candidates")
    ap.add_argument(
        "--out",
        type=str,
        default="",
        help="Destination directory (default: <Desktop>/marvis-database)",
    )
    args = ap.parse_args()
    dbs = find_dbs()
    if not dbs:
        print("No Marvis data.db under %APPDATA%\\Tencent\\Marvis\\User", file=sys.stderr)
        return 1
    print("Found:")
    for p, size in dbs:
        wal = p.parent / "data.db-wal"
        wal_mb = wal.stat().st_size / (1024 * 1024) if wal.is_file() else 0
        print(f"  {size / (1024 * 1024):8.1f} MB db  + {wal_mb:6.1f} MB wal  {p}")
    if args.list:
        return 0
    src, size = dbs[0]
    dest = Path(args.out) if args.out else desktop_dir() / "marvis-database"
    print(f"\nSource: {src.parent}")
    print(f"Copy → {dest}")
    copied = copy_with_sidecars(src, dest)
    if not copied:
        print("Copy failed — no files written", file=sys.stderr)
        return 1
    for p in copied:
        print(f"  {p.name:16} {p.stat().st_size / (1024 * 1024):8.1f} MB")
    # Sidecar so Lookon / the user can paste an absolute path (pickers rarely
    # expand %USERPROFILE%).
    marker = dest / "LOOKON_IMPORT_PATH.txt"
    try:
        marker.write_text(str(dest) + "\n", encoding="utf-8")
    except OSError:
        marker = None
    print()
    print("Paste this exact path into Lookon's folder picker:")
    print(dest)
    if marker:
        print(f"(also written to {marker.name})")
    if size > 800 * 1024 * 1024:
        print(
            "Note: large DB — Lookon pages via wa-sqlite; keep WAL beside data.db.",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
