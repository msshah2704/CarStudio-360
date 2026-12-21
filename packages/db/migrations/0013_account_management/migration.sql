BEGIN;
GRANT UPDATE(role_id) ON membership TO studio_identity;
GRANT UPDATE(email) ON identity_service.customer TO studio_identity;
COMMIT;
