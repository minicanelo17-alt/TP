CREATE TABLE fleet_sources (
  carrier uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash text UNIQUE,
  blocked boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE fleet_devices (
  vehicle uuid PRIMARY KEY REFERENCES carrier_vehicles(id) ON DELETE CASCADE,
  carrier uuid NOT NULL REFERENCES fleet_sources(carrier) ON DELETE CASCADE,
  external_id text NOT NULL,
  last_fix timestamptz,
  UNIQUE (carrier, external_id)
);
CREATE TABLE fleet_runs (
  id serial PRIMARY KEY,
  carrier uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle uuid REFERENCES carrier_vehicles(id) ON DELETE SET NULL,
  model text NOT NULL,
  order_id integer NOT NULL REFERENCES carrier_orders(id) ON DELETE CASCADE,
  started timestamptz NOT NULL DEFAULT now(),
  expires timestamptz NOT NULL,
  ended timestamptz,
  stage text NOT NULL DEFAULT 'Подача',
  pickup text NOT NULL,
  eta timestamptz,
  fix timestamptz, lat double precision, lon double precision,
  events jsonb NOT NULL DEFAULT '[]'
);
CREATE UNIQUE INDEX fleet_one_vehicle ON fleet_runs(vehicle) WHERE ended IS NULL;
CREATE UNIQUE INDEX fleet_one_order ON fleet_runs(order_id) WHERE ended IS NULL;
CREATE INDEX fleet_runs_carrier ON fleet_runs(carrier, started DESC);
CREATE INDEX fleet_runs_order ON fleet_runs(order_id);
--> statement-breakpoint
CREATE FUNCTION fleet_close_run() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status NOT IN ('approved','paid') OR NEW.carrier_completed_at IS NOT NULL
    OR NEW.customer_issue_at IS NOT NULL OR NEW.carrier_user_id IS DISTINCT FROM OLD.carrier_user_id
    OR NEW.customer_user_id IS DISTINCT FROM OLD.customer_user_id
    OR NEW.trip_date IS DISTINCT FROM OLD.trip_date OR NEW.trip_time IS DISTINCT FROM OLD.trip_time THEN
    UPDATE fleet_runs SET ended=now(), stage='Показ закрыт по сделке', lat=NULL,lon=NULL,fix=NULL
    WHERE order_id=NEW.id AND ended IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fleet_order_update AFTER UPDATE ON carrier_orders FOR EACH ROW EXECUTE FUNCTION fleet_close_run();
--> statement-breakpoint
CREATE FUNCTION fleet_vehicle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM fleet_runs WHERE vehicle=OLD.id AND ended IS NULL AND expires>now()) THEN
    RAISE EXCEPTION 'Active fleet assignment';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER fleet_vehicle_delete BEFORE DELETE ON carrier_vehicles FOR EACH ROW EXECUTE FUNCTION fleet_vehicle_guard();
