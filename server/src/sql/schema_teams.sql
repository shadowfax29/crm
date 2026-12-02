-- Teams — CRUD-managed list of team names. `roles.team` and `users.team`
-- both store the team's `name` directly (plain string, matching the
-- convention already used everywhere else in the app for team checks), not
-- this table's `id` — this table exists so Access Management can govern
-- which team names are valid/active, not to introduce a foreign key.

CREATE TABLE IF NOT EXISTS teams (
  id            VARCHAR(64) PRIMARY KEY,
  name          VARCHAR(120) NOT NULL UNIQUE,
  description   TEXT NULL,
  status        ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
