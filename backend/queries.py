"""Read models shared by the HTTP API and the static export."""

import json
from collections import defaultdict

# Repository tuple. Pages that need less may stop after `anchor`.
HEAD = "r.id,r.slug,r.created,r.domain_id,r.evidence,r.likes,r.downloads,r.gated,r.x,r.y,r.anchor"
TAIL = "r.cluster,r.languages,r.benchmark_tag,r.eval_yaml"


def documents(conn):
    return {key: json.loads(value) for key, value in conn.execute("SELECT * FROM reference")}


def years(conn):
    return dict(conn.execute("SELECT created/10000 AS yr, count(*) FROM repository GROUP BY 1 ORDER BY 1"))


def repositories(conn, where, params=()):
    """Full tuples. Columnar rows reduce the cost of a large interactive point cloud."""
    topics, links = defaultdict(list), defaultdict(list)
    for key, t in conn.execute(
        f"""SELECT r.id, rt.topic FROM repository r JOIN repository_topic rt ON r.id=rt.repo
        WHERE {where} ORDER BY r.id,rt.position""",
        params,
    ):
        topics[key].append(t)
    for key, *link in conn.execute(
        f"""SELECT r.id, l.place, l.rows, l.grade FROM repository r JOIN link l ON r.id=l.repo
        WHERE {where} ORDER BY r.id, l.grade, l.rows DESC, l.place""",
        params,
    ):
        links[key].append(link)
    return [
        (*r, topics[r[0]], links[r[0]])
        for r in conn.execute(f"SELECT {HEAD},{TAIL} FROM repository r WHERE {where} ORDER BY r.id", params)
    ]


def catalog(conn, year):
    return repositories(conn, "r.created BETWEEN ? AND ?", (year * 10000, year * 10000 + 1231))


def frontier(conn, version):
    docs = documents(conn)
    atlas = docs.pop("atlas")
    atlas["domains"] = conn.execute("SELECT name FROM domain ORDER BY id").fetchall()
    topics = conn.execute("SELECT name,domain_id FROM topic ORDER BY id").fetchall()
    atlas["topics"], atlas["topicDomains"] = zip(*topics)
    atlas["years"] = years(conn)
    docs["assessments"] = {
        slug: (title, summary, paper)
        for slug, title, summary, paper in conn.execute(
            "SELECT slug,title,summary,paper FROM assessment JOIN repository ON repository.id=assessment.repo"
        )
    }
    docs["crossings"] = conn.execute(
        """SELECT c.year,c.a,c.b,s.repo,s.config,s.split,s.revision,c.row_no,c.field,c.summary,c.rows,c.checked
        FROM crossing c JOIN source s ON s.id=c.source ORDER BY c.id"""
    ).fetchall()
    docs["examples"] = conn.execute(
        """SELECT m.place,s.repo,s.config,s.split,s.revision,m.row_no,m.field,m.summary
        FROM match m JOIN source s ON s.id=m.source JOIN repository r ON r.id=s.repo
        WHERE m.summary IS NOT NULL ORDER BY m.place,r.created DESC,length(m.summary) DESC"""
    ).fetchall()
    craters = defaultdict(list)
    for repo, place, n in conn.execute("SELECT * FROM crater ORDER BY repo,rows DESC,place"):
        craters[repo].append((place, n))
    docs["volcanoes"] = [dict(repo=r, tasks=v, rows=sum(n for _, n in v)) for r, v in craters.items()]
    sizes = defaultdict(lambda: dict(one=[], all=[]))
    for place, span, _, *numbers in conn.execute("SELECT * FROM yearly ORDER BY place,span,year"):
        sizes[place][span].append(numbers)
    tasks = [
        dict(id=i, title=title, section=section, capability=skill, method=method, continent=land, region=region)
        | dict(x=x, y=y, mined=kind == "discovered", named=bool(named), kind=kind, stats=sizes[i])
        | (dict(words=words.split(" ")) if words else {})
        for i, _, title, kind, named, section, skill, method, land, region, words, x, y in conn.execute(
            "SELECT * FROM place ORDER BY id"
        )
    ]
    # Every repository that the first screen mentions by number.
    needed = {r for r in craters} | {e[1] for e in docs["examples"]} | {c[3] for c in docs["crossings"]}
    if docs.get("arcSource"):
        needed.add(docs["arcSource"][0])
    marks = ",".join(map(str, sorted(needed)))
    seed = conn.execute(f"SELECT {HEAD} FROM repository r WHERE r.id IN ({marks}) ORDER BY r.id").fetchall()
    return dict(api=2, version=version, atlas=atlas, tasks=tasks, repos=seed, **docs)


def place(conn, key):
    """Members and source rows of one place, loaded when a reader opens it."""
    if not conn.execute("SELECT 1 FROM place WHERE id=?", (key,)).fetchone():
        raise LookupError
    members = [
        (row[:11], *row[11:])
        for row in conn.execute(
            f"""SELECT {HEAD},l.grade,l.rows FROM link l JOIN repository r ON r.id=l.repo
            WHERE l.place=? ORDER BY l.grade,r.created DESC,r.id""",
            (key,),
        )
    ]
    position = {m[0][0]: i for i, m in enumerate(members)}
    groups = {}
    for repo, *source, field, row, size, options in conn.execute(
        """SELECT s.repo,s.config,s.split,s.revision,m.field,m.row_no,m.size,m.options
        FROM match m JOIN source s ON s.id=m.source WHERE m.place=? ORDER BY m.source,m.row_no""",
        (key,),
    ):
        if repo in position:
            groups.setdefault((position[repo], *source, field), []).append((row, size, options))
    return dict(repos=members, sources=[(*k, v) for k, v in groups.items()])


def translations(conn):
    return dict(conn.execute("SELECT zh,en FROM translation ORDER BY zh"))


def configurations(conn, group):
    return {
        repo: (total, json.loads(data))
        for repo, total, data in conn.execute(
            "SELECT * FROM configuration WHERE repo BETWEEN ? AND ?",
            (group * 500, group * 500 + 499),
        )
    }


def find(conn, query, year, domain, limit, offset):
    terms, values = [], []
    if query:
        terms.append("instr(lower(r.slug),lower(?))>0")
        values.append(query)
    if year is not None:
        terms.append("r.created BETWEEN ? AND ?")
        values.extend([year * 10000, year * 10000 + 1231])
    if domain is not None:
        terms.append("r.domain_id=?")
        values.append(domain)
    where = " WHERE " + " AND ".join(terms) if terms else ""
    total = conn.execute("SELECT count(*) FROM repository r" + where, values).fetchone()[0]
    result = conn.execute(
        """SELECT r.id,r.slug,r.created,d.name AS domain,r.anchor AS task_id,r.x,r.y,
        r.likes,r.downloads,r.rows_read FROM repository r JOIN domain d ON r.domain_id=d.id"""
        + where
        + " ORDER BY r.likes DESC,r.id LIMIT ? OFFSET ?",
        (*values, limit, offset),
    )
    return page(result, total, offset, limit)


def instances(conn, task, year, limit, offset):
    if not conn.execute("SELECT 1 FROM place WHERE id=?", (task,)).fetchone():
        raise LookupError
    tables = """ FROM match m JOIN source s ON m.source=s.id JOIN repository r ON r.id=s.repo
        WHERE m.place=?"""
    args = [task]
    if year is not None:
        tables += " AND r.created BETWEEN ? AND ?"
        args.extend([year * 10000, year * 10000 + 1231])
    total = conn.execute("SELECT count(*)" + tables, args).fetchone()[0]
    result = conn.execute(
        """SELECT r.slug,r.created,s.config,s.split,s.revision,m.row_no,m.field,m.summary"""
        + tables
        + " ORDER BY m.summary IS NULL,r.created DESC,m.source,m.row_no LIMIT ? OFFSET ?",
        (*args, limit, offset),
    )
    return page(result, total, offset, limit)


def page(cursor, total, offset, limit):
    names = [d[0] for d in cursor.description]
    return dict(total=total, offset=offset, limit=limit, items=[dict(zip(names, r)) for r in cursor])
