BEGIN;
CREATE TABLE identity_service.job_team (
 org uuid NOT NULL, branch uuid NOT NULL, job uuid NOT NULL,
 revision integer NOT NULL CHECK (revision > 0),
 workers uuid[] NOT NULL, actor uuid NOT NULL REFERENCES membership,
 created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (org,branch,job,revision),
 FOREIGN KEY (org,branch,job) REFERENCES identity_service.record(org,branch,id)
);
ALTER TABLE identity_service.job_team ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity_service.job_team FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON identity_service.job_team USING
 (org::text=current_setting('studio.org',true) AND branch::text=current_setting('studio.branch',true));
GRANT SELECT,INSERT ON identity_service.job_team TO studio_identity;
CREATE VIEW identity_service.current_team WITH (security_invoker=true) AS
 SELECT DISTINCT ON (org,branch,job) org,branch,job,revision,workers
 FROM identity_service.job_team ORDER BY org,branch,job,revision DESC;
GRANT SELECT ON identity_service.current_team TO studio_identity;
COMMIT;
