-- A single owner cannot independently approve a count they submitted.
DELETE FROM role_permission p USING role r
WHERE r.id=p.role_id AND r.name='Owner' AND p.code='stock.count';
