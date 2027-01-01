ALTER TABLE fleet_devices ADD COLUMN nearby_until timestamptz;
CREATE FUNCTION dispatch_hide() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.view_started IS DISTINCT FROM OLD.view_started OR NEW.view_until IS NULL OR NEW.external_id<>OLD.external_id THEN NEW.nearby_until=NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER dispatch_hide BEFORE UPDATE ON fleet_devices FOR EACH ROW EXECUTE FUNCTION dispatch_hide();
ALTER TABLE return_trips ADD COLUMN previous_price integer, ADD COLUMN reduced_at timestamptz;
ALTER TABLE route_watches ADD COLUMN drop_alert boolean NOT NULL DEFAULT false;
CREATE TABLE dispatch_calls(
 id serial PRIMARY KEY, job int NOT NULL REFERENCES carrier_orders ON DELETE CASCADE,
 urgent boolean NOT NULL, opened timestamptz NOT NULL DEFAULT now(), until_at timestamptz NOT NULL,
 closed boolean NOT NULL DEFAULT false, selected int, replacement int REFERENCES carrier_orders ON DELETE SET NULL
);
CREATE UNIQUE INDEX dispatch_active ON dispatch_calls(job) WHERE NOT closed;
CREATE TABLE dispatch_bids(
 id serial PRIMARY KEY, call_id int NOT NULL REFERENCES dispatch_calls ON DELETE CASCADE,
 partner uuid NOT NULL REFERENCES users ON DELETE CASCADE, vehicle uuid NOT NULL REFERENCES carrier_vehicles ON DELETE CASCADE,
 price int NOT NULL CHECK(price>0), UNIQUE(call_id,partner)
);
CREATE TABLE dispatch_arrivals(
 job int PRIMARY KEY REFERENCES carrier_orders ON DELETE CASCADE, lat float8 NOT NULL,lon float8 NOT NULL,
 planned timestamptz NOT NULL, created timestamptz NOT NULL DEFAULT now(), arrived timestamptz
);
--> statement-breakpoint
CREATE FUNCTION dispatch_checkin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.fix IS NOT NULL AND NEW.lat IS NOT NULL AND NEW.lon IS NOT NULL THEN
 UPDATE dispatch_arrivals SET arrived=NEW.fix WHERE job=NEW.order_id AND arrived IS NULL AND NEW.fix>=created
 AND NEW.fix BETWEEN planned-interval '30 minutes' AND planned+interval '2 hours'
 AND sin(radians(lat-NEW.lat)/2)^2+cos(radians(lat))*cos(radians(NEW.lat))*sin(radians(lon-NEW.lon)/2)^2 <= sin(300.0/12742000)^2;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER dispatch_checkin AFTER UPDATE OF fix ON fleet_runs FOR EACH ROW EXECUTE FUNCTION dispatch_checkin();
CREATE FUNCTION dispatch_reset() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.trip_date IS DISTINCT FROM OLD.trip_date OR NEW.trip_time IS DISTINCT FROM OLD.trip_time OR NEW.carrier_user_id IS DISTINCT FROM OLD.carrier_user_id OR NEW.customer_user_id IS DISTINCT FROM OLD.customer_user_id OR NEW.origin IS DISTINCT FROM OLD.origin THEN
 DELETE FROM dispatch_arrivals WHERE job=NEW.id;
 UPDATE dispatch_calls SET closed=true WHERE job=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER dispatch_reset AFTER UPDATE ON carrier_orders FOR EACH ROW EXECUTE FUNCTION dispatch_reset();