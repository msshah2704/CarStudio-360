BEGIN;
GRANT UPDATE(password) ON staff TO studio_identity;
UPDATE identity_service.invite SET used=now() WHERE kind <> 'customer' AND used IS NULL;
ALTER TABLE identity_service.invite ADD CONSTRAINT customer_invites_only CHECK(kind='customer' OR used IS NOT NULL);
COMMIT;
