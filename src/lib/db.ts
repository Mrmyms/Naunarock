import { neon } from '@neondatabase/serverless';

export type ProgramType = 'FTC' | 'FRC';

export function getSql() {
  const connectionString =
    process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();

  if (!connectionString) {
    throw new Error(
      'Falta la variable de entorno DATABASE_URL (o POSTGRES_URL) para conectar con Neon Postgres'
    );
  }

  return neon(connectionString);
}

export function normalizeProgram(raw?: string | null): ProgramType {
  return String(raw ?? '').trim().toUpperCase() === 'FRC' ? 'FRC' : 'FTC';
}

export function normalizeSeason(raw?: unknown): number {
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 2000 && n <= 2100) {
    return n;
  }
  return 2026;
}

let schemaReady = false;
let schemaPromise: Promise<void> | null = null;

/**
 * Asegura que las tablas e índices existan en Neon antes de consultar/insertar.
 * Se ejecuta una sola vez por instancia serverless en frío.
 */
export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaReady) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    const sql = getSql();

    await sql`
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
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_match_scouting_event
        ON match_scouting (program, season, event_code)
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_match_scouting_team
        ON match_scouting (program, season, event_code, team_number)
    `;

    await sql`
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
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_pit_scouting_event
        ON pit_scouting (program, season, event_code)
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_pit_scouting_team
        ON pit_scouting (program, season, event_code, team_number)
    `;

    await sql`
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
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_pit_photos_event_team
        ON pit_photos (program, season, event_code, team_number)
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_pit_photos_entry
        ON pit_photos (pit_entry_id)
    `;

    schemaReady = true;
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });

  return schemaPromise;
}
