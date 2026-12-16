"""Replay a local append-only decision log. A decision can never silently migrate to a changed line."""

import json


def apply(db, path):
    if not path.exists():
        return
    for seq, line in enumerate(path.read_text().splitlines(), 1):
        row = json.loads(line)
        if (
            row["seq"] != seq
            or row["action"] not in ("approve", "reject", "revoke")
            or any(not row[k].strip() for k in ("reviewer", "reason", "raw"))
        ):
            raise ValueError(f"Invalid review {seq}")
        args = [
            row[k]
            for k in (
                "seq",
                "parent",
                "pos",
                "raw",
                "target",
                "action",
                "reviewer",
                "reason",
            )
        ]
        if not db.execute(
            """SELECT 1 FROM interpreted i WHERE parent=? AND pos=? AND raw=?
             AND EXISTS (SELECT 1 FROM measurements WHERE food=? AND source<>'branded')""",
            args[1:5],
        ).fetchone():
            raise ValueError(f"Stale source or unavailable target in review {seq}")
        db.execute("INSERT INTO ledger VALUES (?,?,?,?,?,?,?,?)", args)
