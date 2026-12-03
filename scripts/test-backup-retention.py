import runpy
import os
import tempfile
from pathlib import Path

prune = runpy.run_path(str(Path(__file__).with_name("prune-db-backups.py")))["prune"]
now = 1800000000
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    for i in range(10):
        p = root / f"db-20261101T0000{i:02d}-abcdef0.dump"
        p.touch()
        os.utime(p, (now - (20+i)*86400,)*2)
    recent = root / "db-20261130T000000-abcdef0.dump"
    recent.touch()
    os.utime(recent, (now-86400,)*2)
    unrelated = root / "study-books.json"
    unrelated.touch()
    link = root / "db-20261101T000099-abcdef0.dump"
    link.symlink_to(unrelated)
    prune(root, now)
    assert len([p for p in root.glob("*.dump") if not p.is_symlink()]) == 7
    assert recent.exists() and unrelated.exists() and link.is_symlink()
    assert (root / "db-20261101T000005-abcdef0.dump").exists()
    assert not (root / "db-20261101T000006-abcdef0.dump").exists()
    prune(root, now)
    assert len(list(root.glob("*.dump"))) == 8
print("Backup retention tests passed")
