BEGIN;
DELETE FROM role_permission p USING role r WHERE p.role_id=r.id AND r.name NOT IN ('Owner','Administrator','Studio Admin') AND p.code IN ('price.edit','catalogue.write');

CREATE TABLE inventory_service.adjustment (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 org uuid NOT NULL,branch uuid NOT NULL,sku uuid NOT NULL,actor uuid NOT NULL REFERENCES membership,
 previous numeric(16,3),quantity numeric(16,3) NOT NULL CHECK(quantity>=0),created timestamptz DEFAULT now(),
 FOREIGN KEY(org,branch) REFERENCES showroom(org,id), FOREIGN KEY(org,sku) REFERENCES catalogue(org,id)
);
CREATE INDEX adjustment_latest ON inventory_service.adjustment(branch,sku,sequence DESC);
CREATE VIEW inventory_service.balances WITH(security_barrier=true) AS
 SELECT DISTINCT ON (branch,sku) org,branch,sku,quantity FROM (
 SELECT org,branch,sku,quantity,0 AS sequence FROM public.opening
 UNION ALL SELECT org,branch,sku,quantity,sequence FROM inventory_service.adjustment
 ) b WHERE org::text=current_setting('studio.org',true) AND branch::text=current_setting('studio.branch',true)
 ORDER BY branch,sku,sequence DESC;
GRANT SELECT ON inventory_service.balances TO studio_inventory;
CREATE FUNCTION inventory_service.set_balance(item uuid, member uuid, expected numeric, amount numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 tenant uuid:=current_setting('studio.org')::uuid;
 shop uuid:=current_setting('studio.branch')::uuid;
 prior numeric;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.membership m JOIN public.role_permission p ON m.role_id=p.role_id
 WHERE m.id=member AND m.org=tenant AND m.branch=shop AND m.active AND p.code='price.edit')
 OR NOT EXISTS (SELECT 1 FROM public.catalogue WHERE id=item AND org=tenant AND kind='sku' AND NOT archived)
 OR EXISTS (SELECT 1 FROM public.count_request WHERE sku=item AND reviewer IS NULL)
 THEN RETURN false; END IF;
 SELECT quantity INTO prior FROM inventory_service.balances WHERE sku=item;
 IF prior IS DISTINCT FROM expected THEN RETURN false; END IF;
 IF prior IS DISTINCT FROM amount THEN
 INSERT INTO inventory_service.adjustment(org,branch,sku,actor,previous,quantity) VALUES(tenant,shop,item,member,prior,amount);
 INSERT INTO public.audit(org,branch,member,action) VALUES(tenant,shop,member,'inventory.adjust.'||item);
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION inventory_service.set_balance FROM PUBLIC;
GRANT EXECUTE ON FUNCTION inventory_service.set_balance TO studio_catalogue;
CREATE OR REPLACE FUNCTION inventory_service.guard_item(item uuid,archiving boolean) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.count_request WHERE org::text=current_setting('studio.org',true) AND sku=item AND reviewer IS NULL)
 AND (NOT archiving OR NOT EXISTS(SELECT 1 FROM (
 SELECT DISTINCT ON (branch) quantity FROM (
 SELECT branch,quantity,0 AS sequence FROM public.opening WHERE org::text=current_setting('studio.org',true) AND sku=item
 UNION ALL SELECT branch,quantity,sequence FROM inventory_service.adjustment WHERE org::text=current_setting('studio.org',true) AND sku=item
 ) ledger ORDER BY branch,sequence DESC) latest WHERE quantity>0))
$$;
CREATE TABLE catalogue_service.photo(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, jpeg bytea NOT NULL CHECK(octet_length(jpeg)<=66000));
GRANT SELECT,INSERT ON catalogue_service.photo TO studio_catalogue;
ALTER TABLE catalogue_service.photo ENABLE ROW LEVEL SECURITY;
CREATE POLICY photo_org ON catalogue_service.photo USING(org::text=current_setting('studio.org',true));
COMMIT;
