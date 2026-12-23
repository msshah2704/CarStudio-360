BEGIN;
CREATE TABLE identity_service.review (
 org uuid NOT NULL, branch uuid NOT NULL, invoice uuid NOT NULL,
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
 display_name text NOT NULL, description text NOT NULL, media jsonb NOT NULL,
 created timestamptz NOT NULL DEFAULT now(),
 placement text NOT NULL DEFAULT 'private' CHECK (placement IN ('private','home','reviews','both')),
 CHECK (rating >= 3 OR placement='private'),
 PRIMARY KEY(org,branch,invoice),
 FOREIGN KEY(org,branch,invoice) REFERENCES identity_service.record(org,branch,id)
);
CREATE TABLE identity_service.review_event (
 org uuid NOT NULL, branch uuid NOT NULL, invoice uuid NOT NULL, actor uuid NOT NULL,
 action text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org,branch,invoice) REFERENCES identity_service.review(org,branch,invoice)
);
DO $$ DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['review','review_event'] LOOP
 EXECUTE format('ALTER TABLE identity_service.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE identity_service.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON identity_service.%I USING (org::text=current_setting(''studio.org'',true) AND branch::text=current_setting(''studio.branch'',true))',t);
END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE(placement) ON identity_service.review TO studio_identity;
GRANT INSERT ON identity_service.review_event TO studio_identity;
COMMIT;
