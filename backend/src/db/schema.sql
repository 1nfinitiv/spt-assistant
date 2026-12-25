CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spt_results (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  group_name TEXT NOT NULL,
  age TEXT NOT NULL,
  date TEXT NOT NULL,
  cycle TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('done', 'processing', 'pending')),
  priority TEXT NOT NULL CHECK (priority IN ('first', 'additional', 'none')),
  grounds TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spt_indicators (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL REFERENCES spt_results(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  value INTEGER NOT NULL,
  explanation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS classifications (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL UNIQUE REFERENCES spt_results(id) ON DELETE CASCADE,
  priority TEXT NOT NULL,
  grounds TEXT NOT NULL,
  model TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recommendations (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL REFERENCES spt_results(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('example', 'confirmed', 'rejected', 'edited')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS history_entries (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL REFERENCES spt_results(id) ON DELETE CASCADE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS import_jobs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS spt_results_org_idx ON spt_results(organization_id);
CREATE INDEX IF NOT EXISTS spt_results_cycle_idx ON spt_results(cycle);
CREATE INDEX IF NOT EXISTS recommendations_result_idx ON recommendations(result_id);
CREATE INDEX IF NOT EXISTS history_result_idx ON history_entries(result_id, occurred_at DESC);

ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS student_code text;
ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS fingerprint text;
ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS batch_id text;
ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false;
ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS attempt_identity ON spt_results(organization_id,cycle,student_code,fingerprint);
CREATE INDEX IF NOT EXISTS rec_result_idx ON recommendations(result_id);
CREATE INDEX IF NOT EXISTS history_result_idx ON history_entries(result_id);
CREATE INDEX IF NOT EXISTS indicator_result_idx ON spt_indicators(result_id);

ALTER TABLE spt_results ADD COLUMN IF NOT EXISTS work_state text NOT NULL DEFAULT 'Не рассмотрено';
CREATE TABLE IF NOT EXISTS class_settings (
 organization_id text REFERENCES organizations(id), cycle text, original text, label text NOT NULL,
 hidden boolean NOT NULL DEFAULT false, PRIMARY KEY(organization_id,cycle,original)
);
CREATE OR REPLACE VIEW visible_results AS
SELECT r.*,coalesce(cs.label,r.group_name) AS display_name,coalesce(cs.hidden,false) AS class_hidden
FROM spt_results r LEFT JOIN class_settings cs
ON r.organization_id=cs.organization_id AND r.cycle=cs.cycle AND r.group_name=cs.original;
