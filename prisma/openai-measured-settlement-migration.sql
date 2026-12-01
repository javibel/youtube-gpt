-- Prepared only. Claude applies with Javier's authorization before the code release.
-- No credentials, connection or automatic execution. No new spend is authorized.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
ALTER TABLE ytv_ai_v1.budgets DROP CONSTRAINT budgets_check;
ALTER TABLE ytv_ai_v1.budgets ADD CONSTRAINT budgets_check CHECK(reserved_micros+settled_micros<=limit_micros OR blocked);
CREATE OR REPLACE FUNCTION ytv_ai_v1.guard_operating_model_reservation_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $body$
DECLARE
 native_now timestamptz; admission_time timestamptz; day_start timestamptz;
 day_end timestamptz; encumbered numeric; approved ytv_ai_v1.budgets%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' AND OLD.budget_id LIKE 'ytv-operating-models:%' THEN
  IF NEW.run_id IS DISTINCT FROM OLD.run_id OR NEW.budget_id IS DISTINCT FROM OLD.budget_id
   OR NEW.amount_micros IS DISTINCT FROM OLD.amount_micros THEN
   RAISE EXCEPTION 'Original operating reservation terms are immutable' USING ERRCODE='P0B01';
  END IF;
 END IF;
 IF NEW.budget_id NOT LIKE 'ytv-operating-models:%' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.state='settled' AND (NEW.actual_micros IS NULL OR (NEW.actual_micros>NEW.amount_micros AND NOT EXISTS (
   SELECT 1 FROM ytv_ai_v1.results x WHERE x.run_id=NEW.run_id
    AND x.payload->>'providerId'='openai'
    AND x.payload->'usage'->>'estimated'='false'
    AND x.payload->'usage'->>'reservationPolicyBreached'='true'
    AND (x.payload->'usage'->>'costMicros')::numeric=NEW.actual_micros
  ))) THEN
   RAISE EXCEPTION 'Operating settlement exceeds its original reservation' USING ERRCODE='P0B01';
  END IF;
  RETURN NEW;
 END IF;
 -- Every original control-store admission first updates this same monthly row.
 -- This lock is held through the daily check and the original transaction.
 SELECT * INTO STRICT approved FROM ytv_ai_v1.budgets WHERE budget_id=NEW.budget_id FOR UPDATE;
 native_now:=clock_timestamp();
 IF approved.currency<>'USD' OR approved.limit_micros>30000000 OR approved.blocked
  OR NEW.budget_id<>('ytv-operating-models:'||to_char(native_now AT TIME ZONE 'Europe/Madrid','YYYY-MM'))
  OR NEW.state<>'reserved' OR NEW.actual_micros IS NOT NULL OR NEW.amount_micros>3000000 THEN
  RAISE EXCEPTION 'Operating admission does not match the current approved period' USING ERRCODE='P0B01';
 END IF;
 SELECT created_at INTO STRICT admission_time FROM ytv_ai_v1.runs WHERE run_id=NEW.run_id;
 day_start:=(date_trunc('day',native_now AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid');
 day_end:=((date_trunc('day',native_now AT TIME ZONE 'Europe/Madrid')+interval '1 day') AT TIME ZONE 'Europe/Madrid');
 IF admission_time<day_start OR admission_time>=day_end OR admission_time>native_now THEN
  RAISE EXCEPTION 'Original operating admission time is outside the current day' USING ERRCODE='P0B01';
 END IF;
 SELECT coalesce(sum(CASE WHEN q.state='settled' THEN q.actual_micros ELSE q.amount_micros END),0)
 INTO encumbered FROM ytv_ai_v1.reservations q JOIN ytv_ai_v1.runs r USING(run_id)
 WHERE q.budget_id=NEW.budget_id AND r.created_at>=day_start AND r.created_at<day_end;
 IF encumbered+NEW.amount_micros>3000000 THEN
  RAISE EXCEPTION 'Operating daily reservation cap reached' USING ERRCODE='P0B01';
 END IF;
 RETURN NEW;
END $body$;
COMMIT;
