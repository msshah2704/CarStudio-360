INSERT INTO permission VALUES ('stock.count');
INSERT INTO role_permission SELECT org,id,'stock.count' FROM role WHERE name IN ('Inventory','Manager','Owner');
CREATE TABLE count_request (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org uuid NOT NULL,branch uuid NOT NULL,sku uuid NOT NULL,
 quantity numeric(16,3) NOT NULL CHECK(quantity>=0),
 version int NOT NULL,
 actor uuid NOT NULL REFERENCES membership,created timestamptz NOT NULL DEFAULT now(),
 reviewer uuid REFERENCES membership,approved boolean,reviewed timestamptz,
 CHECK(reviewer IS DISTINCT FROM actor),
 CHECK((reviewer IS NULL)=(approved IS NULL) AND (reviewer IS NULL)=(reviewed IS NULL)),
 FOREIGN KEY(org,branch) REFERENCES showroom(org,id),
 FOREIGN KEY(org,sku) REFERENCES catalogue(org,id)
);
CREATE UNIQUE INDEX pending_count ON count_request(branch,sku) WHERE reviewer IS NULL;
ALTER TABLE count_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE count_request FORCE ROW LEVEL SECURITY;
CREATE POLICY count_review ON count_request USING(org::text=current_setting('studio.org',true) AND branch::text=current_setting('studio.branch',true));
GRANT SELECT,INSERT,UPDATE(reviewer,approved,reviewed) ON count_request TO studio_runtime;
REVOKE INSERT ON opening FROM studio_runtime;
CREATE FUNCTION apply_opening() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public AS $$
BEGIN
 IF OLD.reviewer IS NOT NULL THEN RAISE EXCEPTION 'Already reviewed'; END IF;
 IF NEW.approved THEN
 INSERT INTO public.opening(org,branch,sku,quantity,actor) VALUES(NEW.org,NEW.branch,NEW.sku,NEW.quantity,NEW.reviewer);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_opening AFTER UPDATE ON count_request FOR EACH ROW EXECUTE FUNCTION apply_opening();
