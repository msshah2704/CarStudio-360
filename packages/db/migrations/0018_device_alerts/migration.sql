BEGIN;
-- A separate opaque reference for each browser. Tokens never enter delivery logs.
ALTER TABLE showroom_ops.destination ADD COLUMN device uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE showroom_ops.destination DROP CONSTRAINT destination_pkey,
 ADD PRIMARY KEY(org,branch,recipient,channel,device);
CREATE UNIQUE INDEX one_email_per_recipient ON showroom_ops.destination(org,branch,recipient) WHERE channel='Email';
CREATE UNIQUE INDEX one_browser_per_session ON showroom_ops.destination(org,branch,recipient,session_tag) WHERE channel='Push';
CREATE UNIQUE INDEX one_push_owner ON showroom_ops.destination(org,branch,address) WHERE channel='Push';
GRANT SELECT(device) ON showroom_ops.destination TO studio_worker;
-- Only the branch delivery switches are readable by the dispatcher.
CREATE POLICY delivery_rules ON showroom_ops.preference FOR SELECT TO studio_worker USING(subject='delivery-policy');
GRANT SELECT(org,branch,subject,data) ON showroom_ops.preference TO studio_worker;
ALTER TABLE showroom_ops.delivery ADD COLUMN assigned_job uuid,
 ADD FOREIGN KEY(org,branch,assigned_job) REFERENCES identity_service.record(org,branch,id);
COMMIT;
