BEGIN;
CREATE TABLE showroom_ops.customer_notice (
 org uuid, branch uuid, id uuid DEFAULT gen_random_uuid(), recipient uuid NOT NULL,
 event text NOT NULL, body text NOT NULL, seen boolean NOT NULL DEFAULT false,
 created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org,branch,id),
 FOREIGN KEY(org,branch,recipient) REFERENCES identity_service.customer(org,branch,id)
);
CREATE INDEX customer_inbox ON showroom_ops.customer_notice(org,branch,recipient,created DESC);
CREATE TABLE showroom_ops.destination (
 org uuid, branch uuid, recipient uuid, channel text CHECK(channel IN ('Push','Email')),
 customer boolean NOT NULL, address text NOT NULL, session_tag text,
 changed timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(org,branch,recipient,channel), FOREIGN KEY(org,branch) REFERENCES showroom(org,id)
);
DO $$ DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['customer_notice','destination'] LOOP
 EXECUTE format('ALTER TABLE showroom_ops.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE showroom_ops.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON showroom_ops.%I TO studio_identity USING (org::text=current_setting(''studio.org'',true) AND branch::text=current_setting(''studio.branch'',true))',t);
END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE(seen) ON showroom_ops.customer_notice TO studio_identity;
GRANT SELECT,INSERT,UPDATE,DELETE ON showroom_ops.destination TO studio_identity;
CREATE POLICY dispatch ON showroom_ops.destination FOR SELECT TO studio_worker USING(true);
GRANT SELECT(org,branch,recipient,channel,customer,address,changed) ON showroom_ops.destination TO studio_worker;
-- Old queued messages and demo data must never be sent externally.
ALTER TABLE showroom_ops.delivery ADD COLUMN external_route text CHECK(external_route IN ('team','customer'));
-- One shared budget across tenants and workers. Each reservation commits before network I/O.
CREATE TABLE showroom_ops.email_budget(day date PRIMARY KEY, used integer NOT NULL CHECK(used BETWEEN 1 AND 90));
GRANT SELECT,INSERT,UPDATE(used) ON showroom_ops.email_budget TO studio_worker;
COMMIT;
