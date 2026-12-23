PRAGMA foreign_keys = ON;
PRAGMA user_version = 2;

CREATE TABLE domain (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE topic (id INTEGER PRIMARY KEY, name TEXT NOT NULL, domain_id INT REFERENCES domain);

-- A place on the chart: a fine task with row rules, a seeded landmark, or a discovered cluster.
CREATE TABLE place (
  id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('task','landmark','discovered')), named INT NOT NULL,
  section INT NOT NULL, capability TEXT NOT NULL, method TEXT NOT NULL,
  continent TEXT NOT NULL, region TEXT NOT NULL, words TEXT,
  x REAL NOT NULL, y REAL NOT NULL
);
CREATE TABLE repository (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, created INTEGER NOT NULL,
  domain_id INT NOT NULL REFERENCES domain, evidence INT NOT NULL, likes INTEGER NOT NULL,
  downloads INTEGER NOT NULL, gated INT NOT NULL, x REAL NOT NULL, y REAL NOT NULL,
  anchor INT REFERENCES place,  -- the place it supports best, NULL when evidence is too thin
  near INT REFERENCES place,  -- where the point is drawn; equals anchor when that is set
  cluster INT, languages TEXT, benchmark_tag INT, eval_yaml INT,
  rows_read INT NOT NULL,
  UNIQUE(x,y)
);
CREATE INDEX repo_date ON repository(created);
CREATE INDEX repo_domain ON repository(domain_id,created);
CREATE TABLE repository_topic (
  repo INT REFERENCES repository, position INT, topic INT REFERENCES topic,
  PRIMARY KEY(repo,position)
) WITHOUT ROWID;
CREATE TABLE assessment (repo INTEGER PRIMARY KEY REFERENCES repository, title TEXT, summary TEXT, paper TEXT);
CREATE TABLE configuration (repo INTEGER PRIMARY KEY REFERENCES repository, total INT, splits_json TEXT);

-- Why a repository counts towards a place. 1 rule on rows, 2 close in meaning, 3 dataset card.
CREATE TABLE link (
  place INT REFERENCES place, repo INT REFERENCES repository,
  grade INT NOT NULL CHECK(grade IN (1,2,3)), rows INT NOT NULL,
  PRIMARY KEY(place,repo)
) WITHOUT ROWID;
CREATE INDEX link_repo ON link(repo);
CREATE TABLE source (
  id INTEGER PRIMARY KEY, repo INT NOT NULL REFERENCES repository, config TEXT NOT NULL,
  split TEXT NOT NULL, revision TEXT NOT NULL, UNIQUE(repo,config,split,revision)
);
CREATE TABLE match (
  place INT REFERENCES place, source INT REFERENCES source, row_no INT, field TEXT,
  size INT, options INT, summary TEXT,
  PRIMARY KEY(place,source,row_no)
) WITHOUT ROWID;
CREATE TABLE crossing (
  id INTEGER PRIMARY KEY, year INT, a INT REFERENCES place, b INT REFERENCES place,
  source INT REFERENCES source, row_no INT, field TEXT, summary TEXT, rows INT, checked INT
);
CREATE TABLE crater (repo INT REFERENCES repository, place INT REFERENCES place, rows INT,
  PRIMARY KEY(repo,place)) WITHOUT ROWID;

-- Sizes of every mountain. span 'one' is the creation year alone, 'all' runs up to it.
CREATE TABLE yearly (
  place INT REFERENCES place, span TEXT CHECK(span IN ('one','all')), year INT,
  publishers INT, repos INT, rows INT, read INT,
  PRIMARY KEY(place,span,year)
) WITHOUT ROWID;
CREATE TABLE translation (zh TEXT PRIMARY KEY, en TEXT NOT NULL) WITHOUT ROWID;
-- Small versioned documents, independent of the repository/place relations.
CREATE TABLE reference (name TEXT PRIMARY KEY, payload TEXT NOT NULL) WITHOUT ROWID;
