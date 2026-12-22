import re
import sys
import time
from pathlib import Path

def prune(directory: Path, now: float) -> None:
    pattern = re.compile(r"db-\d{8}T\d{6}-[0-9a-f]{7,40}\.dump")
    backups = [p for p in directory.iterdir()
               if pattern.fullmatch(p.name) and not p.is_symlink() and p.is_file()]
    backups.sort(key=lambda p: (p.stat().st_mtime, p.name), reverse=True)
    for path in backups[7:]:
        if path.stat().st_mtime < now - 14 * 86400:
            path.unlink()
            print(f"Pruned {path.name}")

if __name__ == "__main__":
    prune(Path(sys.argv[1]), time.time())
