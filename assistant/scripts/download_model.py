"""Downloads the Tunisian derja speech model (CTranslate2, int8, ~245 MB) into ``models/whisper-tn-ct2``.

Run once on each machine:  python scripts/download_model.py
"""

from __future__ import annotations

import sys
from pathlib import Path

from huggingface_hub import snapshot_download

REPO = "TheBiggyBang/whisper-small-tunisian-derja-ct2"
TARGET = Path(__file__).resolve().parent.parent / "models" / "whisper-tn-ct2"


def main() -> int:
    TARGET.mkdir(parents=True, exist_ok=True)
    path = snapshot_download(
        REPO,
        local_dir=TARGET,
        allow_patterns=["*.bin", "*.json", "*.txt", "*.model"],
    )
    files = sorted(p.name for p in Path(path).iterdir() if p.is_file())
    print(f"model ready in {path}: {', '.join(files)}")
    return 0 if "model.bin" in files else 1


if __name__ == "__main__":
    sys.exit(main())
