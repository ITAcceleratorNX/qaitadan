SET lock_timeout = '5s';
SET statement_timeout = '60s';

CREATE TABLE proposal_confirmations (
  proposal_id uuid PRIMARY KEY,
  confirmed_on date NOT NULL,
  comment varchar(4000) NOT NULL,
  created_by_id uuid NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_proposal_confirmations_comment CHECK (length(btrim(comment)) > 0),
  CONSTRAINT fk_proposal_confirmations_proposal FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE RESTRICT,
  CONSTRAINT fk_proposal_confirmations_author FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT
);
-- New empty table in this migration; no concurrent writes are possible yet.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_proposal_confirmations_author ON proposal_confirmations(created_by_id);
