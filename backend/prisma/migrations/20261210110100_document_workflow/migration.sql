SET lock_timeout = '5s';
SET statement_timeout = '60s';


CREATE TABLE "document_contents" (
    "document_id" UUID NOT NULL,
    "bytes" BYTEA NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "proposal_id" UUID,

    CONSTRAINT "document_contents_pkey" PRIMARY KEY ("document_id")
);

CREATE TABLE "proposal_document_info" (
    "client_snapshot" JSONB,
    "proposal_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "reason" VARCHAR(2000) NOT NULL,
    "origin" VARCHAR(30) NOT NULL,
    "request_key" UUID,

    CONSTRAINT "proposal_document_info_pkey" PRIMARY KEY ("proposal_id")
);

CREATE TABLE "contract_templates" (
    "request_key" UUID,
    "id" UUID NOT NULL,
    "template_key" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "document_id" UUID NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contract_reviews" (
    "id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "clause" VARCHAR(200),
    "text" VARCHAR(4000) NOT NULL,
    "received_on" DATE NOT NULL,
    "document_id" UUID,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_reviews_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contract_launches" (
    "contract_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "state" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "project_id" UUID,
    "error_code" VARCHAR(100),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contract_launches_pkey" PRIMARY KEY ("contract_id")
);

CREATE TABLE "project_launch_events" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_launch_events_pkey" PRIMARY KEY ("id")
);

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_document_content_proposal" ON "document_contents"("proposal_id");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_proposal_info_request" ON "proposal_document_info"("request_key");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_contract_template_document" ON "contract_templates"("document_id");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_contract_template_version" ON "contract_templates"("template_key", "version_no");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_contract_review_version" ON "contract_reviews"("contract_version_id", "created_at");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_contract_review_document" ON "contract_reviews"("document_id");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_contract_launch_deal" ON "contract_launches"("deal_id");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_contract_launch_state" ON "contract_launches"("state", "created_at");

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_launch_event_deal" ON "project_launch_events"("deal_id");

ALTER TABLE "document_contents" ADD CONSTRAINT "fk_document_content_document" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE "document_contents" VALIDATE CONSTRAINT "fk_document_content_document";

ALTER TABLE "document_contents" ADD CONSTRAINT "fk_document_content_proposal" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE "document_contents" VALIDATE CONSTRAINT "fk_document_content_proposal";

ALTER TABLE "proposal_document_info" ADD CONSTRAINT "fk_proposal_info_proposal" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE "proposal_document_info" VALIDATE CONSTRAINT "fk_proposal_info_proposal";

ALTER TABLE "contract_templates" ADD CONSTRAINT "fk_contract_template_document" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE "contract_templates" VALIDATE CONSTRAINT "fk_contract_template_document";

ALTER TABLE "contract_reviews" ADD CONSTRAINT "fk_contract_review_version" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE "contract_reviews" VALIDATE CONSTRAINT "fk_contract_review_version";

ALTER TABLE "contract_reviews" ADD CONSTRAINT "fk_contract_review_document" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE "contract_reviews" VALIDATE CONSTRAINT "fk_contract_review_document";

ALTER TABLE contract_versions ADD COLUMN template_version_id uuid;

ALTER TABLE contract_versions ADD CONSTRAINT fk_contract_versions_template FOREIGN KEY (template_version_id) REFERENCES contract_templates(id) ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;

ALTER TABLE contract_versions VALIDATE CONSTRAINT fk_contract_versions_template;

-- Replaced below to allow typed template documents; existing bindings remain valid.
-- squawk-ignore ban-drop-constraint
ALTER TABLE documents DROP CONSTRAINT ck_documents_binding;

ALTER TABLE documents ADD CONSTRAINT ck_documents_binding CHECK (num_nonnulls(client_id,project_id,contract_id,deal_id,contract_version_id) >= 1 OR type = 'TEMPLATE') NOT VALID;

ALTER TABLE documents VALIDATE CONSTRAINT ck_documents_binding;

ALTER TABLE document_contents ADD CONSTRAINT ck_document_contents_size CHECK (octet_length(bytes) BETWEEN 1 AND 5242880 AND sha256 ~ '^[a-f0-9]{64}$') NOT VALID;

ALTER TABLE document_contents VALIDATE CONSTRAINT ck_document_contents_size;

ALTER TABLE contract_templates ADD CONSTRAINT ck_contract_template_dates CHECK (valid_to IS NULL OR valid_to >= valid_from) NOT VALID;

ALTER TABLE contract_templates VALIDATE CONSTRAINT ck_contract_template_dates;

ALTER TABLE contract_reviews ADD CONSTRAINT ck_contract_review_text CHECK (length(btrim(text)) > 0 AND kind IN ('CLIENT','LEGAL','SENT')) NOT VALID;

ALTER TABLE contract_reviews VALIDATE CONSTRAINT ck_contract_review_text;

ALTER TABLE contract_launches ADD CONSTRAINT ck_contract_launch_state CHECK (state IN ('PENDING','FAILED','SUCCEEDED') AND attempts >= 0) NOT VALID;

ALTER TABLE contract_launches VALIDATE CONSTRAINT ck_contract_launch_state;

CREATE TRIGGER trg_proposal_document_info_locked BEFORE INSERT OR UPDATE OR DELETE ON proposal_document_info FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change();

INSERT INTO role_grants (role_id, resource, level, scope) SELECT id, 'document_templates', 'WRITE', 'ALL' FROM roles WHERE code = 'ACCOUNTANT' ON CONFLICT DO NOTHING;

-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_contract_template_request ON contract_templates(request_key);
