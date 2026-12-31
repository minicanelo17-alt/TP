ALTER TABLE fleet_sources
  ADD COLUMN provider text,
  ADD COLUMN help_at timestamptz,
  ADD COLUMN help_note text,
  ADD COLUMN help_reply text;
