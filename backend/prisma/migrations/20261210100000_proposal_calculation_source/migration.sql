SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE proposals ADD COLUMN source_calculation_id uuid;
ALTER TABLE proposals ADD CONSTRAINT fk_proposals_source_calculation
  FOREIGN KEY (source_calculation_id, deal_id) REFERENCES proposals (id, deal_id)
  ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE proposals VALIDATE CONSTRAINT fk_proposals_source_calculation;
