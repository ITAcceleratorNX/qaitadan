-- ТЗ04-02: исполнитель читает собственные нормативы и их базовые значения.
INSERT INTO role_grants (role_id, resource, level, scope)
SELECT id, 'workload', 'READ', 'SELF'::"AccessScope"
FROM roles WHERE code = 'PERFORMER' AND NOT is_system
ON CONFLICT (role_id, resource, scope) DO NOTHING;
