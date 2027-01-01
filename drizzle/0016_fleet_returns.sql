DROP INDEX fleet_one_order;
DROP INDEX fleet_one_vehicle;
CREATE INDEX fleet_vehicle_schedule ON fleet_runs(vehicle,started,expires) WHERE ended IS NULL;
--> statement-breakpoint
CREATE TABLE fleet_registration (
 vehicle uuid PRIMARY KEY REFERENCES carrier_vehicles(id) ON DELETE CASCADE,
 requested timestamptz NOT NULL DEFAULT now(),
 plate text NOT NULL DEFAULT '', details text NOT NULL DEFAULT '', feedback text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','waiting','ready')),
 revision integer NOT NULL DEFAULT 0
);
INSERT INTO fleet_registration(vehicle,status)
SELECT v.id,CASE WHEN d.vehicle IS NULL THEN 'new' ELSE 'ready' END FROM carrier_vehicles v LEFT JOIN fleet_devices d ON v.id=d.vehicle;
CREATE FUNCTION fleet_enqueue() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO fleet_registration(vehicle) VALUES (NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER fleet_enqueue_vehicle AFTER INSERT ON carrier_vehicles FOR EACH ROW EXECUTE FUNCTION fleet_enqueue();
--> statement-breakpoint
CREATE TABLE return_trips (
 id serial PRIMARY KEY, carrier uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 vehicle uuid REFERENCES carrier_vehicles(id) ON DELETE SET NULL,
 origin text NOT NULL,destination text NOT NULL,departure timestamptz NOT NULL,
 price integer NOT NULL CHECK(price>0),notes text NOT NULL DEFAULT '',
 closed boolean NOT NULL DEFAULT false, booking integer REFERENCES carrier_orders(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX return_trips_slot ON return_trips(vehicle,departure) WHERE NOT closed;
CREATE INDEX return_trips_dates ON return_trips(departure) WHERE NOT closed;
CREATE FUNCTION return_release() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IN ('cancelled','declined') THEN
  UPDATE return_trips SET booking=NULL WHERE booking=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER return_release_order AFTER UPDATE OF status ON carrier_orders FOR EACH ROW EXECUTE FUNCTION return_release();
