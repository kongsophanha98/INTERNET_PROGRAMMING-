-- Reference schema for Supabase PostgreSQL. The app creates these tables on startup.
CREATE TABLE IF NOT EXISTS earthquakes (
  id VARCHAR(64) PRIMARY KEY,
  time_utc TIMESTAMP WITHOUT TIME ZONE NOT NULL,
  mag REAL NOT NULL,
  depth_km REAL NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lon DOUBLE PRECISION NOT NULL,
  place VARCHAR(255) NOT NULL,
  region VARCHAR(32) NOT NULL,
  source VARCHAR(16) NOT NULL,
  updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
  ingested_at TIMESTAMP WITHOUT TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_earthquakes_time_utc ON earthquakes (time_utc);
CREATE INDEX IF NOT EXISTS ix_earthquakes_mag ON earthquakes (mag);
CREATE INDEX IF NOT EXISTS ix_earthquakes_region ON earthquakes (region);
CREATE INDEX IF NOT EXISTS ix_earthquakes_source ON earthquakes (source);
CREATE INDEX IF NOT EXISTS ix_earthquakes_time_mag ON earthquakes (time_utc, mag);
CREATE INDEX IF NOT EXISTS ix_earthquakes_region_time ON earthquakes (region, time_utc);

CREATE TABLE IF NOT EXISTS sync_log (
  id SERIAL PRIMARY KEY,
  source VARCHAR(16) NOT NULL,
  started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
  finished_at TIMESTAMP WITHOUT TIME ZONE,
  ok INTEGER NOT NULL,
  fetched INTEGER NOT NULL DEFAULT 0,
  stored INTEGER NOT NULL DEFAULT 0,
  error VARCHAR(512),
  window_start TIMESTAMP WITHOUT TIME ZONE,
  window_end TIMESTAMP WITHOUT TIME ZONE,
  min_magnitude REAL
);
CREATE INDEX IF NOT EXISTS ix_sync_log_source ON sync_log (source);

CREATE TABLE IF NOT EXISTS sync_state (
  source VARCHAR(16) PRIMARY KEY,
  last_success TIMESTAMP WITHOUT TIME ZONE,
  last_attempt TIMESTAMP WITHOUT TIME ZONE,
  last_error VARCHAR(512)
);

CREATE TABLE IF NOT EXISTS nisar_products (
  id SERIAL PRIMARY KEY,
  event_id VARCHAR(64) NOT NULL REFERENCES earthquakes(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  product_type VARCHAR(32) NOT NULL,
  granule_name VARCHAR(255),
  pass_direction VARCHAR(12),
  ref_date DATE,
  sec_date DATE,
  west DOUBLE PRECISION NOT NULL,
  south DOUBLE PRECISION NOT NULL,
  east DOUBLE PRECISION NOT NULL,
  north DOUBLE PRECISION NOT NULL,
  overlay_file VARCHAR(255) NOT NULL,
  vmax_cm REAL NOT NULL DEFAULT 50
);
CREATE INDEX IF NOT EXISTS ix_nisar_products_event_id ON nisar_products (event_id);
