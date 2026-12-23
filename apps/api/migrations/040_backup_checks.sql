-- 040: when a daily backup last restored cleanly (#106). The backup container writes it, and the
-- administrator's Home reads it. One row, because only the newest matters.
CREATE TABLE backup_checks (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);
