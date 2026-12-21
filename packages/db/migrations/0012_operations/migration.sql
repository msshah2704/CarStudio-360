BEGIN;
ALTER TABLE identity_service.customer ADD COLUMN registered date;
ALTER TABLE identity_service.customer ALTER COLUMN registered SET DEFAULT CURRENT_DATE;
GRANT UPDATE(name) ON identity_service.customer TO studio_identity;

CREATE TABLE identity_service.content (
 org uuid NOT NULL, branch uuid NOT NULL, id text NOT NULL,
 draft jsonb NOT NULL, published jsonb, version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(org,branch,id), FOREIGN KEY(org,branch) REFERENCES showroom(org,id)
);
CREATE TABLE identity_service.profile (
 org uuid NOT NULL,branch uuid NOT NULL, person uuid NOT NULL,
 data jsonb NOT NULL, version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(org,branch,person), FOREIGN KEY(org,branch) REFERENCES showroom(org,id)
);
CREATE UNIQUE INDEX unique_profile_code ON identity_service.profile(org,branch,lower(data->>'code'));
CREATE TABLE identity_service.record (
 org uuid NOT NULL,branch uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('invoice','payment','job','complete','payslip','paid','activity','salary','loyalty')),
 person uuid, reference uuid, day date NOT NULL, data jsonb NOT NULL,
 actor uuid NOT NULL REFERENCES membership, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org,branch,id), FOREIGN KEY(org,branch) REFERENCES showroom(org,id),
 FOREIGN KEY(org,branch,reference) REFERENCES identity_service.record(org,branch,id)
);
CREATE UNIQUE INDEX invoice_number ON identity_service.record(org,branch,lower(data->>'number')) WHERE kind='invoice';
CREATE UNIQUE INDEX unique_completion ON identity_service.record(org,branch,kind,reference) WHERE kind IN ('complete','paid','invoice');
CREATE UNIQUE INDEX payroll_period ON identity_service.record(org,branch,person,(data->>'month')) WHERE kind='payslip';
CREATE INDEX record_by_person ON identity_service.record(org,branch,person,day);
DO $$ DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['content','profile','record'] LOOP
 EXECUTE format('ALTER TABLE identity_service.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE identity_service.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON identity_service.%I USING (org::text=current_setting(''studio.org'',true) AND branch::text=current_setting(''studio.branch'',true))',t);
END LOOP;
END $$;
GRANT SELECT,INSERT ON identity_service.record TO studio_identity;
GRANT SELECT,INSERT,UPDATE ON identity_service.profile,identity_service.content TO studio_identity;
GRANT DELETE ON identity_service.content TO studio_identity;
COMMIT;
