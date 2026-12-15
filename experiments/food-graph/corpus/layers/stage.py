"""Run a single atomic layer. A failed build leaves the previous stages intact."""

import importlib
import json
import sys
import time
from pathlib import Path

from common import connect


def run(root, step):
    args = {
        k: Path(v) for k, v in json.loads((root / "inputs.json").read_text()).items()
    }
    db = connect(root)
    db.execute(
        "CREATE TABLE IF NOT EXISTS stages(step VARCHAR PRIMARY KEY, seconds DOUBLE)"
    )
    if db.execute("SELECT 1 FROM stages WHERE step=?", [step]).fetchone():
        raise ValueError("Stage already materialized. Start a new snapshot to rebuild.")
    start = time.monotonic()
    with db:
        db.execute("BEGIN")
        if step == "wang":
            from wang import wang

            wang(db, args["sources"])
        else:
            if step not in (
                "references",
                "products",
                "taxonomy",
                "discovery",
                "resolution",
                "derive",
                "off",
                "publish",
            ):
                raise ValueError(step)
            importlib.import_module(step).build(db, root, **args)
        elapsed = time.monotonic() - start
        db.execute("INSERT INTO stages VALUES (?,?)", [step, elapsed])
        db.execute("COMMIT")
        print(step, round(elapsed, 2), "seconds", flush=True)


if __name__ == "__main__":
    for step in sys.argv[2:]:
        run(Path(sys.argv[1]).resolve(), step)
