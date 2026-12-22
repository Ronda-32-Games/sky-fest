-- Par (best chain) of each Daily sky, computed ahead by the per-minute cron (a slice of one sky per run),
-- so a Daily replay reads it instead of running the solver: keeps the Worker under the Free plan CPU limit.
CREATE TABLE IF NOT EXISTS daily_par (
  day TEXT NOT NULL,                -- UTC day (YYYY-MM-DD)
  sky INTEGER NOT NULL,             -- 0-based sky number
  par INTEGER NOT NULL,             -- best found so far
  next INTEGER NOT NULL DEFAULT 0,  -- index of the next solver time to try; the par is final when it reaches the count
  PRIMARY KEY (day, sky)
);
