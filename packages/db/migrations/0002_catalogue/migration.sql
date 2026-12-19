INSERT INTO permission VALUES ('catalogue.read'),('catalogue.write'),('stock.open');
INSERT INTO role_permission
SELECT org,id,'catalogue.read' FROM role WHERE name IN ('Owner','Administrator','Manager','Sales','Technician','Inventory')
UNION ALL SELECT org,id,'catalogue.write' FROM role WHERE name IN ('Owner','Administrator','Manager')
UNION ALL SELECT org,id,'stock.open' FROM role WHERE name='Owner';

CREATE TABLE catalogue (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org uuid NOT NULL REFERENCES organization,
 kind text NOT NULL CHECK(kind IN ('vehicle','category','sku','service','fit','rate','package')),
 data jsonb NOT NULL,
 parent uuid, vehicle uuid,
 version integer NOT NULL DEFAULT 1,
 archived boolean NOT NULL DEFAULT false,
 UNIQUE(org,id),
 FOREIGN KEY(org,parent) REFERENCES catalogue(org,id),
 FOREIGN KEY(org,vehicle) REFERENCES catalogue(org,id)
);
CREATE UNIQUE INDEX catalogue_code ON catalogue(org,lower(data->>'code'));
CREATE UNIQUE INDEX barcode ON catalogue(org,(data->>'barcode')) WHERE data->>'barcode'<>'';
CREATE UNIQUE INDEX rate ON catalogue(org,parent,vehicle) WHERE kind='rate' AND NOT archived;
CREATE INDEX catalogue_kind ON catalogue(org,kind,archived);
CREATE INDEX catalogue_parent ON catalogue(org,parent);
CREATE INDEX catalogue_vehicle ON catalogue(org,vehicle);
CREATE TABLE catalogue_revision (
 org uuid NOT NULL,item uuid NOT NULL, version integer NOT NULL,
 snapshot jsonb NOT NULL, actor uuid NOT NULL REFERENCES membership,
 created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(item,version),
 FOREIGN KEY(org,item) REFERENCES catalogue(org,id)
);
CREATE TABLE opening (
 org uuid NOT NULL,branch uuid NOT NULL,sku uuid NOT NULL,
 quantity numeric(16,3) NOT NULL CHECK(quantity>=0),
 actor uuid NOT NULL REFERENCES membership, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(branch,sku), FOREIGN KEY(org,branch) REFERENCES showroom(org,id),
 FOREIGN KEY(org,sku) REFERENCES catalogue(org,id)
);
ALTER TABLE catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalogue FORCE ROW LEVEL SECURITY;
ALTER TABLE catalogue_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalogue_revision FORCE ROW LEVEL SECURITY;
ALTER TABLE opening ENABLE ROW LEVEL SECURITY;
ALTER TABLE opening FORCE ROW LEVEL SECURITY;
CREATE POLICY master_scope ON catalogue USING(org::text=current_setting('studio.org',true));
CREATE POLICY revision_scope ON catalogue_revision USING(org::text=current_setting('studio.org',true));
CREATE POLICY count_scope ON opening USING(org::text=current_setting('studio.org',true) AND branch::text=current_setting('studio.branch',true));
GRANT SELECT,INSERT ON catalogue,catalogue_revision,opening TO studio_runtime;
GRANT UPDATE(data,parent,vehicle,version,archived) ON catalogue TO studio_runtime;
