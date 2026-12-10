-- Session timeouts are set in migrator connection options.
-- squawk-ignore require-lock-timeout, require-statement-timeout
CREATE INDEX CONCURRENTLY ix_contract_versions_template ON contract_versions(template_version_id);
