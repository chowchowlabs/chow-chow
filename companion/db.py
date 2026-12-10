import os
from contextlib import contextmanager
from hashlib import sha256

import psycopg
from psycopg.rows import dict_row


def digest(value):
    return sha256(value.encode()).hexdigest()


@contextmanager
def connection(actor=None, profile=None):
    with psycopg.connect(row_factory=dict_row, connect_timeout=6) as db:
        if actor:
            db.execute("SELECT set_config('app.actor',%s,true)", (str(actor),))
        if profile:
            db.execute("SELECT set_config('app.profile',%s,true)", (str(profile),))
        yield db


def interval():
    hours = float(os.getenv("INSIGHT_INTERVAL_HOURS", "4"))
    if not 0.05 <= hours <= 720:
        raise ValueError("INSIGHT_INTERVAL_HOURS must be between 0.05 and 720")
    return hours
