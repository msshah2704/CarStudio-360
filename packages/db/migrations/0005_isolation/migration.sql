BEGIN;
CREATE ROLE studio_identity LOGIN CONNECTION LIMIT 10;
CREATE ROLE studio_catalogue LOGIN CONNECTION LIMIT 10;
CREATE ROLE studio_inventory LOGIN CONNECTION LIMIT 10;
CREATE ROLE studio_worker LOGIN CONNECTION LIMIT 6;
CREATE SCHEMA identity_service;
CREATE SCHEMA catalogue_service;
CREATE SCHEMA inventory_service;
CREATE SCHEMA delivery;
GRANT USAGE ON SCHEMA identity_service TO studio_identity;
GRANT USAGE ON SCHEMA catalogue_service TO studio_catalogue,studio_inventory;
GRANT USAGE ON SCHEMA inventory_service TO studio_inventory,studio_catalogue;
GRANT USAGE ON SCHEMA delivery TO studio_worker;
GRANT SELECT ON organization,showroom,staff,employee,membership,role,role_permission,audit TO studio_identity;
GRANT UPDATE(last_step) ON staff TO studio_identity;
GRANT SELECT,INSERT,DELETE,UPDATE ON login_session TO studio_identity;
GRANT INSERT ON audit TO studio_identity,studio_catalogue,studio_inventory;
GRANT SELECT,INSERT ON catalogue,catalogue_revision TO studio_catalogue;
GRANT UPDATE(data,parent,vehicle,version,archived) ON catalogue TO studio_catalogue;
GRANT SELECT ON opening,count_request TO studio_inventory;
GRANT INSERT(org,branch,sku,quantity,actor,version),UPDATE(reviewer,approved,reviewed) ON count_request TO studio_inventory;

-- Preserve existing FK targets. Expose only the SKU fields inventory requires.
CREATE VIEW catalogue_service.skus WITH (security_barrier=true) AS
 SELECT id,org,version,data->>'unit' AS unit FROM public.catalogue
 WHERE org::text=current_setting('studio.org',true) AND kind='sku' AND NOT archived;
GRANT SELECT ON catalogue_service.skus TO studio_inventory;
CREATE VIEW identity_service.directory WITH(security_invoker=true) AS
 SELECT m.id,m.org,m.branch,e.name,r.name AS role,r.privileged,b.name AS showroom,
 s.id AS principal,s.factor,s.password,s.last_step,s.email,s.active AND m.active AS active
 FROM public.membership m JOIN public.employee e ON m.employee_id=e.id JOIN public.staff s ON e.principal=s.id
 JOIN public.showroom b ON m.branch=b.id JOIN public.role r ON r.id=m.role_id;
GRANT SELECT ON identity_service.directory TO studio_identity;
-- Check ALL branches before allowing an org-wide SKU edit. Caller holds the shared org lock.
CREATE FUNCTION inventory_service.guard_item(item uuid,archiving boolean) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.count_request WHERE org::text=current_setting('studio.org',true) AND sku=item AND reviewer IS NULL)
 AND (NOT archiving OR NOT EXISTS(SELECT 1 FROM public.opening WHERE org::text=current_setting('studio.org',true) AND sku=item AND quantity>0))
$$;
REVOKE ALL ON FUNCTION inventory_service.guard_item FROM PUBLIC;
GRANT EXECUTE ON FUNCTION inventory_service.guard_item TO studio_catalogue;

CREATE TABLE delivery.outbox(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, branch uuid NOT NULL,
 event_type text NOT NULL,aggregate_id uuid NOT NULL, version int NOT NULL DEFAULT 1,
 correlation text,created timestamptz NOT NULL DEFAULT now(),available timestamptz NOT NULL DEFAULT now(),
 attempts int NOT NULL DEFAULT 0,done timestamptz,dead timestamptz
);
CREATE INDEX pending_delivery ON delivery.outbox(available) WHERE done IS NULL AND dead IS NULL;
CREATE TABLE delivery.receipt(id uuid PRIMARY KEY REFERENCES delivery.outbox,received timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON delivery.outbox TO studio_worker;
GRANT UPDATE(attempts,available,done,dead) ON delivery.outbox TO studio_worker;
GRANT INSERT,SELECT ON delivery.receipt TO studio_worker;
CREATE FUNCTION delivery.capture() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO delivery.outbox(org,branch,event_type,aggregate_id,correlation)
 VALUES(NEW.org,NEW.branch,split_part(NEW.action,'.',2),split_part(NEW.action,'.',3)::uuid,current_setting('studio.request',true));
 RETURN NEW;
END $$;
CREATE TRIGGER catalogue_event AFTER INSERT ON public.audit FOR EACH ROW
 WHEN(NEW.action ~ '^catalogue[.](save|archive|open|review)[.][0-9a-f-]{36}$') EXECUTE FUNCTION delivery.capture();
COMMIT;
