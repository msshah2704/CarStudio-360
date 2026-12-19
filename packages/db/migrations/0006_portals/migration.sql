BEGIN;
CREATE TABLE identity_service.invite (
 digest text primary key, kind text NOT NULL CHECK(kind IN ('customer','staff','admin')),
 org uuid NOT NULL, branch uuid NOT NULL, email text, issuer uuid REFERENCES membership,
 factor text, expires timestamptz NOT NULL, used timestamptz,
 FOREIGN KEY(org,branch) REFERENCES showroom(org,id),
 CHECK((kind='admin' AND issuer IS NULL AND factor IS NOT NULL) OR (kind<>'admin' AND issuer IS NOT NULL AND email IS NOT NULL))
);
CREATE UNIQUE INDEX first_admin ON identity_service.invite(branch) WHERE kind='admin';
CREATE TABLE identity_service.customer (
 id uuid primary key default gen_random_uuid(), org uuid NOT NULL, branch uuid NOT NULL,
 email text UNIQUE NOT NULL, name text NOT NULL, password text NOT NULL, active boolean NOT NULL DEFAULT true,
 FOREIGN KEY(org,branch) REFERENCES showroom(org,id)
);
CREATE TABLE identity_service.customer_session (
 digest text primary key, account uuid NOT NULL REFERENCES identity_service.customer, expires timestamptz NOT NULL,touched timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE(used) ON identity_service.invite TO studio_identity;
GRANT SELECT,INSERT,UPDATE(active) ON identity_service.customer TO studio_identity;
GRANT SELECT,INSERT,DELETE,UPDATE ON identity_service.customer_session TO studio_identity;
GRANT INSERT(email,password,factor) ON staff TO studio_identity;
GRANT INSERT(org,principal,name) ON employee TO studio_identity;
GRANT INSERT(org,branch,employee_id,role_id),UPDATE(active) ON membership TO studio_identity;
INSERT INTO permission VALUES ('accounts.manage'),('customers.invite'),('price.edit');
INSERT INTO role_permission SELECT org,id,'accounts.manage' FROM role WHERE name IN ('Owner','Administrator')
UNION ALL SELECT org,id,'customers.invite' FROM role WHERE name IN ('Owner','Administrator','Sales','Manager','Inventory')
UNION ALL SELECT org,id,'price.edit' FROM role WHERE name IN ('Owner','Administrator','Sales','Manager','Inventory');
COMMIT;
