"""Where things live. Every Blender script imports its folders from here.

Raw Meshy downloads are too large for git, so they go in art/raw/ (ignored),
or wherever the ZB2_RAW environment variable points.
"""

import os
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]  # zoo-break-2/
CHARACTERS = ROOT / "art" / "models" / "characters"
COURTYARD = ROOT / "art" / "models" / "courtyard"
COAST = ROOT / "art" / "models" / "coast"
JUNGLE = ROOT / "art" / "models" / "jungle"
TEXTURES = ROOT / "public" / "textures"
RAW = pathlib.Path(os.environ.get("ZB2_RAW", ROOT / "art" / "raw"))
FIXES = ROOT / "art" / "fixes"  # hand-made repairs the scripts apply (in git)
PREVIEWS = ROOT / "art" / "_previews"
BAKES = ROOT / "art" / "_bakes"

for _d in (RAW, PREVIEWS, BAKES):
    _d.mkdir(parents=True, exist_ok=True)

# Superseded scripts write here so that running one can't replace a live model.
LEGACY_OUT = PREVIEWS / "legacy"
LEGACY_OUT.mkdir(parents=True, exist_ok=True)
