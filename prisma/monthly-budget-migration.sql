-- Effect: grants executor only EXECUTE on a zero-argument function that inserts the current Madrid month's 30 USD row; existing 3 USD/day guards and 24 USD alert stay unchanged.
-- Pending Javier's authorization. Apply before commit A; NOT executed in production.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
DO $$ BEGIN
 IF current_database()<>'neondb' OR current_user<>'neondb_owner' THEN
  RAISE EXCEPTION 'Expected neondb / neondb_owner';
 END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ytv_ai_budget_provisioner') THEN
  CREATE ROLE ytv_ai_budget_provisioner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
 END IF;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='ytv_ai_budget_provisioner' AND
   (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
  OR EXISTS (SELECT FROM pg_auth_members WHERE member='ytv_ai_budget_provisioner'::regrole
    OR (roleid='ytv_ai_budget_provisioner'::regrole AND member<>'neondb_owner'::regrole)) THEN
  RAISE EXCEPTION 'Unexpected provisioner role privileges or memberships';
 END IF;
END $$;
-- Temporary ownership-transfer rights, revoked in this same transaction.
GRANT ytv_ai_budget_provisioner TO neondb_owner;
GRANT CREATE ON SCHEMA ytv_ai_v1 TO ytv_ai_budget_provisioner;
GRANT USAGE ON SCHEMA ytv_ai_v1 TO ytv_ai_budget_provisioner;
GRANT INSERT (budget_id,currency,limit_micros,reserved_micros,settled_micros,blocked), SELECT (budget_id)
 ON ytv_ai_v1.budgets TO ytv_ai_budget_provisioner;

CREATE OR REPLACE FUNCTION ytv_ai_v1.ensure_current_operating_model_budget_v1()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE current_id text;
BEGIN
 current_id := 'ytv-operating-models:' || to_char(clock_timestamp() AT TIME ZONE 'Europe/Madrid','YYYY-MM');
 INSERT INTO ytv_ai_v1.budgets (budget_id,currency,limit_micros,reserved_micros,settled_micros,blocked)
 VALUES (current_id,'USD',30000000,0,0,false)
 ON CONFLICT (budget_id) DO NOTHING;
 RETURN current_id;
END $$;
-- The owner is a non-login role, not the database owner. No caller receives
-- INSERT/UPDATE/DELETE, schema CREATE, role membership, or a date/limit argument.
ALTER FUNCTION ytv_ai_v1.ensure_current_operating_model_budget_v1() OWNER TO ytv_ai_budget_provisioner;
REVOKE ALL ON FUNCTION ytv_ai_v1.ensure_current_operating_model_budget_v1() FROM PUBLIC;
REVOKE ALL ON FUNCTION ytv_ai_v1.ensure_current_operating_model_budget_v1() FROM ytv_ai_reader,ytv_ai_activator;
GRANT EXECUTE ON FUNCTION ytv_ai_v1.ensure_current_operating_model_budget_v1() TO ytv_ai_executor;
REVOKE CREATE ON SCHEMA ytv_ai_v1 FROM ytv_ai_budget_provisioner;
REVOKE ytv_ai_budget_provisioner FROM neondb_owner;
COMMIT;
