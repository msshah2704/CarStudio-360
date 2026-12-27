BEGIN;
CREATE SCHEMA showroom_ops;
GRANT USAGE ON SCHEMA showroom_ops TO studio_identity,studio_worker;
CREATE TABLE showroom_ops.partner(
 org uuid,branch uuid,id uuid DEFAULT gen_random_uuid(),data jsonb NOT NULL,
 created timestamptz DEFAULT now(),PRIMARY KEY(org,branch,id),FOREIGN KEY(org,branch) REFERENCES showroom(org,id));
CREATE TABLE showroom_ops.referral(
 org uuid,branch uuid,job uuid,partner uuid NOT NULL,created timestamptz DEFAULT now(),actor uuid REFERENCES membership,
 PRIMARY KEY(org,branch,job), FOREIGN KEY(org,branch,job) REFERENCES identity_service.record(org,branch,id),
 FOREIGN KEY(org,branch,partner) REFERENCES showroom_ops.partner(org,branch,id));
CREATE TABLE showroom_ops.finance(
 org uuid,branch uuid,job uuid,revision integer,request uuid NOT NULL,
 actor uuid REFERENCES membership,data jsonb NOT NULL,created timestamptz DEFAULT now(),
 PRIMARY KEY(org,branch,job,revision),UNIQUE(org,branch,request),
 FOREIGN KEY(org,branch,job) REFERENCES showroom_ops.referral(org,branch,job));
CREATE UNIQUE INDEX payout_reference ON showroom_ops.finance(org,branch,lower(data->>'reference')) WHERE data->>'action'='pay';
CREATE TABLE showroom_ops.task(
 org uuid,branch uuid,job uuid,worker uuid REFERENCES membership,revision integer,
 actor uuid REFERENCES membership,description text NOT NULL,status text NOT NULL,created timestamptz DEFAULT now(),
 PRIMARY KEY(org,branch,job,worker,revision),FOREIGN KEY(org,branch,job) REFERENCES identity_service.record(org,branch,id));
CREATE UNIQUE INDEX scoped_registered_customer ON identity_service.customer(org,branch,id);
CREATE TABLE showroom_ops.quote(
 org uuid,branch uuid,id uuid,customer uuid NOT NULL,actor uuid REFERENCES membership,
 data jsonb NOT NULL,created timestamptz DEFAULT now(),expires timestamptz DEFAULT now()+interval '30 days',revoked boolean DEFAULT false,
 PRIMARY KEY(org,branch,id),FOREIGN KEY(org,branch,customer) REFERENCES identity_service.customer(org,branch,id));
CREATE TABLE showroom_ops.consent(
 org uuid,branch uuid,customer uuid,created timestamptz DEFAULT now(),data jsonb NOT NULL,
 FOREIGN KEY(org,branch,customer) REFERENCES identity_service.customer(org,branch,id));
CREATE TABLE showroom_ops.preference(
 org uuid,branch uuid,subject text,data jsonb NOT NULL,PRIMARY KEY(org,branch,subject),
 FOREIGN KEY(org,branch) REFERENCES showroom(org,id));
CREATE TABLE showroom_ops.notice(
 org uuid,branch uuid,id uuid DEFAULT gen_random_uuid(),recipient uuid REFERENCES membership,event text NOT NULL,
 job uuid NOT NULL,body text NOT NULL,seen boolean DEFAULT false,created timestamptz DEFAULT now(),
 PRIMARY KEY(org,branch,id), FOREIGN KEY(org,branch,job) REFERENCES identity_service.record(org,branch,id));
CREATE INDEX notice_inbox ON showroom_ops.notice(org,branch,recipient,created DESC);
CREATE TABLE showroom_ops.delivery(
 org uuid,branch uuid,id uuid DEFAULT gen_random_uuid(),request uuid NOT NULL,quote uuid,recipient uuid NOT NULL,
 actor uuid NOT NULL,channel text NOT NULL,event text NOT NULL,address text NOT NULL,body text NOT NULL,
 status text DEFAULT 'Queued',attempts int DEFAULT 0,reason text,available timestamptz DEFAULT now(),created timestamptz DEFAULT now(),
 PRIMARY KEY(org,branch,id),UNIQUE(org,branch,request,channel),
 FOREIGN KEY(org,branch,quote) REFERENCES showroom_ops.quote(org,branch,id));
CREATE INDEX delivery_due ON showroom_ops.delivery(available) WHERE status IN ('Queued','Retry');
DO $$ DECLARE t text;
BEGIN
FOREACH t IN ARRAY ARRAY['consent','partner','referral','finance','task','quote','preference','notice','delivery'] LOOP
 EXECUTE format('ALTER TABLE showroom_ops.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE showroom_ops.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON showroom_ops.%I TO studio_identity USING (org::text=current_setting(''studio.org'',true) AND branch::text=current_setting(''studio.branch'',true))',t);
END LOOP;
END $$;
GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA showroom_ops TO studio_identity;
GRANT UPDATE(data) ON showroom_ops.partner,showroom_ops.preference TO studio_identity;
GRANT UPDATE(seen) ON showroom_ops.notice TO studio_identity;
GRANT UPDATE(revoked) ON showroom_ops.quote TO studio_identity;
GRANT UPDATE(status,available,reason) ON showroom_ops.delivery TO studio_identity;
CREATE POLICY dispatch ON showroom_ops.delivery TO studio_worker USING(true);
GRANT SELECT,UPDATE(status,attempts,reason,available) ON showroom_ops.delivery TO studio_worker;
CREATE TABLE showroom_ops.event(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,branch uuid NOT NULL,job uuid NOT NULL,
 actor uuid NOT NULL REFERENCES membership,kind text NOT NULL,targets uuid[],description text,created timestamptz DEFAULT now(),
 attempts int DEFAULT 0,available timestamptz DEFAULT now(),done timestamptz,
 FOREIGN KEY(org,branch,job) REFERENCES identity_service.record(org,branch,id));
ALTER TABLE showroom_ops.event ENABLE ROW LEVEL SECURITY;
ALTER TABLE showroom_ops.event FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON showroom_ops.event TO studio_identity USING(org::text=current_setting('studio.org',true) AND branch::text=current_setting('studio.branch',true));
GRANT SELECT,INSERT,UPDATE(done,available,attempts) ON showroom_ops.event TO studio_identity;
CREATE INDEX pending_showroom_events ON showroom_ops.event(available) WHERE done IS NULL;
CREATE TABLE showroom_ops.attempt(
 org uuid,branch uuid,delivery uuid,created timestamptz DEFAULT now(),status text,reason text,
 FOREIGN KEY(org,branch,delivery) REFERENCES showroom_ops.delivery(org,branch,id));
ALTER TABLE showroom_ops.attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE showroom_ops.attempt FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON showroom_ops.attempt TO studio_identity USING(org::text=current_setting('studio.org',true) AND branch::text=current_setting('studio.branch',true));
CREATE POLICY dispatch ON showroom_ops.attempt FOR INSERT TO studio_worker WITH CHECK(true);
GRANT INSERT ON showroom_ops.attempt TO studio_worker;
GRANT SELECT ON showroom_ops.attempt TO studio_identity;
COMMIT;
