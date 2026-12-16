"""Website-level proxy for user consistency. Different titles on the same site are not independent people."""

import sys

from common import connect


def compare(root):
    db = connect(root, readonly=True)
    try:
        print(
            "All-purpose flour, one cup. Train-only median, p10, p90, test hosts, hosts inside range, median error (g)"
        )
        print(
            db.execute("""WITH training AS (
          SELECT median(g) pred,quantile_cont(g,.1) lo,quantile_cont(g,.9) hi FROM conversions c JOIN terms t ON t.id=c.food
          WHERE t.term='all purpose flour' AND c.unit='cup' AND hash(host)%5<>0)
        SELECT first(pred),first(lo),first(hi),count(*),countif(observed BETWEEN lo AND hi),median(abs(observed-pred))
        FROM validation v JOIN terms t ON t.id=v.food CROSS JOIN training WHERE t.term='all purpose flour' AND v.unit='cup'""").fetchone()
        )
        print(
            "Different-title replay, one vote per held-out host. Hosts, test titles, median host MAE (global / first observation), improved, tied, worse"
        )
        print(
            db.execute(r"""
            WITH by_title AS (
            SELECT c.host,norm(r.name) title,median(i.size/i.qty) grams,min(i.parent) source_id,c.predicted
            FROM validation c JOIN terms t ON t.id=c.food JOIN recipes r ON r.host=c.host
            JOIN interpreted i ON i.parent=r.id JOIN text_map m ON m.id=i.food AND m.preferred=c.food
            WHERE t.term='all purpose flour' AND c.unit='cup' AND i.unit=c.unit AND i.basis='alternate'
               AND i.size_unit='g' AND i.qty>0 AND i.qty=i.qty_max AND i.size/i.qty BETWEEN .1 AND 1000
               AND NOT regexp_matches(lower(i.raw),'(or more|to taste|[0-9] *(to|–) *[0-9])')
            GROUP BY ALL),
            trial AS (
            SELECT *, row_number() OVER w n,first_value(grams) OVER w prior_g FROM by_title
            WINDOW w AS (PARTITION BY host ORDER BY hash(title),title)),
            errors AS (
            SELECT host,count(*) heldout,avg(abs(grams-predicted)) base,avg(abs(grams-prior_g)) previous
            FROM trial WHERE n>1 GROUP BY host)
            SELECT count(*),sum(heldout),median(base),median(previous),countif(previous<base-1e-8),
                   countif(abs(previous-base)<1e-8),countif(previous>base+1e-8) FROM errors
        """).fetchone()
        )
    finally:
        db.close()


if __name__ == "__main__":
    compare(sys.argv[1])
