-- NAUTILUS 4010 • Esquema unificado FTC + FRC (Multi-Evento y Multi-Temporada)

CREATE TABLE IF NOT EXISTS match_scouting (
  id BIGSERIAL PRIMARY KEY,
  queue_id TEXT UNIQUE,
  program TEXT NOT NULL DEFAULT 'FTC',
  season INTEGER NOT NULL DEFAULT 2026,
  event_code TEXT NOT NULL DEFAULT '',
  event_name TEXT NOT NULL DEFAULT '',
  match_level TEXT NOT NULL DEFAULT 'Quals',
  match_number INTEGER NOT NULL DEFAULT 0,
  team_number INTEGER NOT NULL DEFAULT 0,
  alliance TEXT NOT NULL DEFAULT 'AZUL',
  scouter TEXT NOT NULL DEFAULT 'Scouter 4010',
  start_pos TEXT NOT NULL DEFAULT 'Sin pos.',
  robot_status TEXT NOT NULL DEFAULT '100% Operativo',
  minor_fouls INTEGER NOT NULL DEFAULT 0,
  major_fouls INTEGER NOT NULL DEFAULT 0,
  card_status TEXT NOT NULL DEFAULT 'Ninguna',
  driver_rating INTEGER NOT NULL DEFAULT 3,
  notes TEXT NOT NULL DEFAULT '',
  auto_pts INTEGER NOT NULL DEFAULT 0,
  teleop_pts INTEGER NOT NULL DEFAULT 0,
  foul_pts INTEGER NOT NULL DEFAULT 0,
  net_pts INTEGER NOT NULL DEFAULT 0,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  captured_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_match_scouting_event
  ON match_scouting (program, season, event_code);

CREATE INDEX IF NOT EXISTS idx_match_scouting_team
  ON match_scouting (program, season, event_code, team_number);

CREATE TABLE IF NOT EXISTS pit_scouting (
  id BIGSERIAL PRIMARY KEY,
  program TEXT NOT NULL DEFAULT 'FTC',
  season INTEGER NOT NULL DEFAULT 2026,
  event_code TEXT NOT NULL DEFAULT '',
  team_number INTEGER NOT NULL,
  team_name TEXT NOT NULL DEFAULT '',
  scouter TEXT NOT NULL DEFAULT 'Scouter 4010',
  chassis_type TEXT NOT NULL DEFAULT '',
  weight_lb NUMERIC(8, 2),
  driver_hours TEXT NOT NULL DEFAULT '',
  preferred_role TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  photo_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  captured_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pit_scouting_event
  ON pit_scouting (program, season, event_code);

CREATE INDEX IF NOT EXISTS idx_pit_scouting_team
  ON pit_scouting (program, season, event_code, team_number);

CREATE TABLE IF NOT EXISTS pit_photos (
  photo_id TEXT PRIMARY KEY,
  pit_entry_id BIGINT REFERENCES pit_scouting(id) ON DELETE SET NULL,
  program TEXT NOT NULL DEFAULT 'FTC',
  season INTEGER NOT NULL DEFAULT 2026,
  event_code TEXT NOT NULL DEFAULT '',
  team_number INTEGER NOT NULL DEFAULT 0,
  file_name TEXT NOT NULL DEFAULT 'photo.jpg',
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  caption TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  blob_url TEXT,
  image_data BYTEA,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pit_photos_event_team
  ON pit_photos (program, season, event_code, team_number);

CREATE INDEX IF NOT EXISTS idx_pit_photos_entry
  ON pit_photos (pit_entry_id);

CREATE TABLE IF NOT EXISTS timestone_rankings (
  program TEXT NOT NULL DEFAULT 'FTC',
  season INTEGER NOT NULL DEFAULT 2026,
  event_code TEXT NOT NULL,
  team_number INTEGER NOT NULL,
  rank_epa INTEGER NOT NULL DEFAULT 0,
  team_name TEXT NOT NULL DEFAULT '',
  matches INTEGER NOT NULL DEFAULT 0,
  epa DOUBLE PRECISION NOT NULL DEFAULT 0,
  epa_operational DOUBLE PRECISION NOT NULL DEFAULT 0,
  score_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  auto_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  tele_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  end_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  fouls_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  tips_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  can_top_nectar BOOLEAN NOT NULL DEFAULT FALSE,
  flores_top DOUBLE PRECISION NOT NULL DEFAULT 0,
  piezas_flor DOUBLE PRECISION NOT NULL DEFAULT 0,
  reliability_pct DOUBLE PRECISION NOT NULL DEFAULT 100,
  excluded_old_failures INTEGER NOT NULL DEFAULT 0,
  pos_estimada TEXT NOT NULL DEFAULT 'NONE',
  opr DOUBLE PRECISION,
  dpr DOUBLE PRECISION,
  ccwm DOUBLE PRECISION,
  rank_off INTEGER,
  rank_def INTEGER,
  rank_comb_avg DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (program, season, event_code, team_number)
);

CREATE TABLE IF NOT EXISTS timestone_match_sims (
  program TEXT NOT NULL DEFAULT 'FTC',
  season INTEGER NOT NULL DEFAULT 2026,
  event_code TEXT NOT NULL,
  match_level TEXT NOT NULL DEFAULT 'Quals',
  match_number INTEGER NOT NULL,
  jugado BOOLEAN NOT NULL DEFAULT FALSE,
  red1 INTEGER NOT NULL DEFAULT 0,
  red2 INTEGER NOT NULL DEFAULT 0,
  blue1 INTEGER NOT NULL DEFAULT 0,
  blue2 INTEGER NOT NULL DEFAULT 0,
  red_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  blue_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  red_win_pct DOUBLE PRECISION NOT NULL DEFAULT 50,
  blue_win_pct DOUBLE PRECISION NOT NULL DEFAULT 50,
  tie_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  ganador_est TEXT NOT NULL DEFAULT 'EMPATE',
  red_flores_tap DOUBLE PRECISION NOT NULL DEFAULT 0,
  blue_flores_tap DOUBLE PRECISION NOT NULL DEFAULT 0,
  red_auto_conflict BOOLEAN NOT NULL DEFAULT FALSE,
  blue_auto_conflict BOOLEAN NOT NULL DEFAULT FALSE,
  red_rps_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  blue_rps_est DOUBLE PRECISION NOT NULL DEFAULT 0,
  red_real DOUBLE PRECISION,
  blue_real DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (program, season, event_code, match_level, match_number)
);

CREATE TABLE IF NOT EXISTS timestone_standings (
  program TEXT NOT NULL DEFAULT 'FTC',
  season INTEGER NOT NULL DEFAULT 2026,
  event_code TEXT NOT NULL,
  team_number INTEGER NOT NULL,
  rank_proyectado INTEGER NOT NULL DEFAULT 0,
  team_name TEXT NOT NULL DEFAULT '',
  pj_jugados INTEGER NOT NULL DEFAULT 0,
  pj_restantes INTEGER NOT NULL DEFAULT 0,
  pj_sim INTEGER NOT NULL DEFAULT 0,
  rps_reales DOUBLE PRECISION NOT NULL DEFAULT 0,
  rps_totales DOUBLE PRECISION NOT NULL DEFAULT 0,
  rp_promedio DOUBLE PRECISION NOT NULL DEFAULT 0,
  score_acumulado DOUBLE PRECISION NOT NULL DEFAULT 0,
  score_promedio DOUBLE PRECISION NOT NULL DEFAULT 0,
  rank_min INTEGER NOT NULL DEFAULT 0,
  rank_max INTEGER NOT NULL DEFAULT 0,
  prob_top4_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (program, season, event_code, team_number)
);
