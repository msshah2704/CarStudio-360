BEGIN;
ALTER TABLE catalogue DROP CONSTRAINT catalogue_kind_check,
 ADD CONSTRAINT catalogue_kind_check CHECK(kind IN ('company','model','vehicle','category','sku','service','fit','rate','package'));
CREATE UNIQUE INDEX catalogue_directory_name ON catalogue(org,kind,lower(coalesce(data->>'make','')),lower(data->>'name'))
 WHERE kind IN ('company','model') AND NOT archived;
COMMIT;
