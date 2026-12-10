-- Single concurrent statement; migrator session timeouts are configured by deployment.
-- squawk-ignore require-lock-timeout, require-statement-timeout
CREATE INDEX CONCURRENTLY ix_proposals_source_calculation ON proposals (source_calculation_id, deal_id);
