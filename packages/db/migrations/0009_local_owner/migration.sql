BEGIN;
CREATE TABLE identity_service.local_owner_setup (
 member uuid PRIMARY KEY REFERENCES membership,
 initial_digest text NOT NULL,
 used timestamptz
);
GRANT SELECT,UPDATE(used) ON identity_service.local_owner_setup TO studio_identity;
GRANT UPDATE(name) ON employee TO studio_identity;
COMMIT;
