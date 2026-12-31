ALTER TABLE fleet_devices
  ADD COLUMN view_started timestamptz,
  ADD COLUMN view_until timestamptz,
  ADD COLUMN view_lat double precision,
  ADD COLUMN view_lon double precision;
