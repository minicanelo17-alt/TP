CREATE TABLE route_watches (
 id serial PRIMARY KEY,
 customer uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 origin text NOT NULL, destination text NOT NULL,
 from_key text NOT NULL, to_key text NOT NULL,
 trip_day date NOT NULL, earliest timestamptz NOT NULL, latest timestamptz NOT NULL,
 passengers integer NOT NULL CHECK(passengers BETWEEN 1 AND 200),
 children boolean NOT NULL, budget integer CHECK(budget BETWEEN 100 AND 50000000),
 alert boolean NOT NULL DEFAULT false, notified_at timestamptz,
 CHECK(earliest<=latest), UNIQUE(customer,from_key,to_key,trip_day)
);
CREATE INDEX route_watches_active ON route_watches(latest);
CREATE INDEX route_watches_route ON route_watches(from_key,to_key,trip_day);
