import fs from 'fs';
import path from 'path';
import { neon } from '@neondatabase/serverless';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocal();

  const connectionString =
    process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();
  if (!connectionString) {
    throw new Error('No se encontró DATABASE_URL ni POSTGRES_URL en el entorno o .env.local');
  }

  const schemaPath = path.resolve(process.cwd(), 'db/schema.sql');
  const rawSql = fs.readFileSync(schemaPath, 'utf8');
  const cleanedSql = rawSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  const statements = cleanedSql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const sql = neon(connectionString);
  for (const stmt of statements) {
    await sql.query(stmt);
  }

  console.log(`Esquema inicializado correctamente en Neon (${statements.length} sentencias ejecutadas).`);
}

main().catch((err) => {
  console.error('Error inicializando base de datos:', err);
  process.exit(1);
});
