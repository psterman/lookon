"""Deprecated: use render-icons-from-svg.py (crisp SVG→PNG, no soft-blur)."""
from pathlib import Path
import runpy

runpy.run_path(str(Path(__file__).with_name("render-icons-from-svg.py")), run_name="__main__")
