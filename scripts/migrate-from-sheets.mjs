import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { put } from '@vercel/blob';
import { neon } from '@neondatabase/serverless';

const RESERVED_DEFAULT_CODES = new Set(['', 'DEFAULT', 'GENERAL', 'MANUAL', 'ALL']);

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

function getGoogleCreds() {
  if (process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
    return {
      clientEmail: process.env.GOOGLE_CLIENT_EMAIL.trim(),
      privateKey: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    };
  }

  const keyPath = path.resolve(process.cwd(), 'nauticode-8b981f1cee2d.json');
  if (fs.existsSync(keyPath)) {
    const data = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    return {
      clientEmail: data.client_email,
      privateKey: data.private_key,
    };
  }

  throw new Error('Faltan credenciales de Google Service Account para leer Google Sheets');
}

function b64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(clientEmail, privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(`${header}.${claim}`)
    .sign(privateKey);

  const assertion = `${header}.${claim}.${b64url(signature)}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(`Error autenticando con Google OAuth2: ${JSON.stringify(json)}`);
  }
  return json.access_token;
}

function formatSheetRange(sheetName, range) {
  const escaped = sheetName.replace(/'/g, "''");
  return `'${escaped}'!${range}`;
}

async function fetchSheetValues(sheetId, accessToken, range) {
  const encodedRange = encodeURIComponent(range);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodedRange}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`Error leyendo rango ${range}: ${JSON.stringify(json)}`);
  }
  return Array.isArray(json.values) ? json.values : [];
}

function normalizeEventCode(raw) {
  if (!raw) return '';
  const cleaned = String(raw)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

  if (!cleaned || RESERVED_DEFAULT_CODES.has(cleaned)) {
    return '';
  }
  return cleaned;
}

function parseBool(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  return s === 'SI' || s === 'SÍ' || s === 'TRUE' || s === '1' || s === 'YES';
}

function parseNum(raw, fallback = 0) {
  if (raw === '' || raw === null || raw === undefined) return fallback;
  const n = Number(String(raw).trim().replace(/,/g, ''));
  return Number.isFinite(n) ? n : fallback;
}

function parseIntSafe(raw, fallback = 0) {
  return Math.round(parseNum(raw, fallback));
}

function normalizeTimestamp(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  const num = Number(str);
  if (Number.isFinite(num) && num > 20000 && num < 100000) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(num * 86400 * 1000);
    return new Date(ms).toLocaleString('es-MX', { timeZone: 'UTC' });
  }
  return str;
}

function splitCommaList(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  const str = String(raw ?? '').trim();
  if (!str) return [];
  return str
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function inferExtension(mimeType, fileName) {
  const fromName = String(fileName || '')
    .split('.')
    .pop()
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (fromName && fromName.length <= 5) return fromName;
  if (String(mimeType).includes('png')) return 'png';
  if (String(mimeType).includes('webp')) return 'webp';
  return 'jpg';
}

async function ensureSchema(sql) {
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

  for (const stmt of statements) {
    await sql.query(stmt);
  }
}

async function main() {
  loadEnvLocal();

  const dbUrl = process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim();
  if (!dbUrl) {
    throw new Error('Falta DATABASE_URL o POSTGRES_URL en .env.local');
  }

  const sheetId = process.env.GOOGLE_SHEET_ID?.trim();
  if (!sheetId) {
    throw new Error('Falta GOOGLE_SHEET_ID en .env.local');
  }

  const sql = neon(dbUrl);
  await ensureSchema(sql);

  const { clientEmail, privateKey } = getGoogleCreds();
  const accessToken = await getGoogleAccessToken(clientEmail, privateKey);

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=properties.title,sheets.properties(title,gridProperties.rowCount)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const meta = await metaRes.json();
  if (!metaRes.ok) {
    throw new Error(`Error leyendo metadata de Sheets: ${JSON.stringify(meta)}`);
  }

  console.log(`Spreadsheet origen: ${meta.properties?.title || sheetId}`);

  const sheets = meta.sheets || [];
  const summary = {
    match: [],
    pit: [],
    photos: [],
  };

  // 1. Migrar Match Scouting (Captura_BIOBUZZ y Captura_BIOBUZZ_*)
  for (const s of sheets) {
    const title = s.properties?.title || '';
    if (title !== 'Captura_BIOBUZZ' && !title.startsWith('Captura_BIOBUZZ_')) continue;

    const eventCode =
      title === 'Captura_BIOBUZZ'
        ? ''
        : normalizeEventCode(title.slice('Captura_BIOBUZZ_'.length));

    const rows = await fetchSheetValues(sheetId, accessToken, formatSheetRange(title, 'A1:AE'));
    if (rows.length === 0) {
      summary.match.push({ title, eventCode: eventCode || 'General', total: 0, inserted: 0, skipped: 0 });
      continue;
    }

    const row0 = rows[0] || [];
    const hasHeader =
      String(row0[0] ?? '').trim().toLowerCase() === 'timestamp' ||
      String(row0[1] ?? '').trim().toUpperCase() === 'MATCH';
    const startIdx = hasHeader ? 1 : 0;

    let total = 0;
    let inserted = 0;
    let skipped = 0;

    for (let i = startIdx; i < rows.length; i++) {
      const r = rows[i];
      if (!Array.isArray(r) || !r.some((c) => String(c ?? '').trim() !== '')) continue;

      const matchNumber = parseIntSafe(r[1], 0);
      const teamNumber = parseIntSafe(r[2], 0);
      if (matchNumber <= 0 && teamNumber <= 0) continue;

      total += 1;
      const rowNum1Based = i + 1;
      const queueId = `sheets:${title}:row:${rowNum1Based}`;

      const timestamp = normalizeTimestamp(r[0]);
      const alliance = String(r[3] ?? 'AZUL').trim().toUpperCase() || 'AZUL';
      const scouter = String(r[4] ?? 'Scouter 4010').trim() || 'Scouter 4010';
      const startPos = String(r[5] ?? 'Sin pos.').trim() || 'Sin pos.';

      const rawFlowerOwner = r[14];
      const flowerOwnerNum = Number(rawFlowerOwner);
      const flowerOwner =
        rawFlowerOwner === '' || rawFlowerOwner === null || rawFlowerOwner === undefined
          ? 0
          : Number.isFinite(flowerOwnerNum)
            ? Math.max(0, Math.min(4, Math.round(flowerOwnerNum)))
            : String(rawFlowerOwner);

      const metrics = {
        autoLeave: parseBool(r[6]),
        autoPark: parseBool(r[7]),
        autoHivePollen: parseIntSafe(r[8], 0),
        autoHiveNectar: parseIntSafe(r[9], 0),
        autoFlowerPollen: parseIntSafe(r[10], 0),
        autoFlowerNectar: parseIntSafe(r[11], 0),
        teleopHivePollen: parseIntSafe(r[12], 0),
        teleopHiveNectar: parseIntSafe(r[13], 0),
        flowerOwner,
        flowerPollen: parseIntSafe(r[15], 0),
        flowerNectar: parseIntSafe(r[16], 0),
        bottomNectar: parseBool(r[17]),
        gardenElements: parseIntSafe(r[18], 0),
        gardenDescore: parseBool(r[19]),
        teleopPark: parseBool(r[20]),
      };

      const robotStatus = String(r[21] ?? '100% Operativo').trim() || '100% Operativo';
      const minorFouls = parseIntSafe(r[22], 0);
      const majorFouls = parseIntSafe(r[23], 0);
      const cardStatus = String(r[24] ?? 'Ninguna').trim() || 'Ninguna';
      const driverRating = parseIntSafe(r[25], 3);
      const notes = String(r[26] ?? '').trim();
      const autoPts = parseIntSafe(r[27], 0);
      const teleopPts = parseIntSafe(r[28], 0);
      const foulPts = parseIntSafe(r[29], 0);
      const netPts = parseIntSafe(r[30], Math.max(0, autoPts + teleopPts - foulPts));
      const metricsJson = JSON.stringify(metrics);

      const res = await sql`
        INSERT INTO match_scouting (
          queue_id,
          program,
          season,
          event_code,
          event_name,
          match_level,
          match_number,
          team_number,
          alliance,
          scouter,
          start_pos,
          robot_status,
          minor_fouls,
          major_fouls,
          card_status,
          driver_rating,
          notes,
          auto_pts,
          teleop_pts,
          foul_pts,
          net_pts,
          metrics,
          captured_at
        )
        VALUES (
          ${queueId},
          'FTC',
          2026,
          ${eventCode},
          '',
          'Quals',
          ${matchNumber},
          ${teamNumber},
          ${alliance},
          ${scouter},
          ${startPos},
          ${robotStatus},
          ${minorFouls},
          ${majorFouls},
          ${cardStatus},
          ${driverRating},
          ${notes},
          ${autoPts},
          ${teleopPts},
          ${foulPts},
          ${netPts},
          ${metricsJson}::jsonb,
          ${timestamp}
        )
        ON CONFLICT (queue_id) DO NOTHING
        RETURNING id
      `;

      if (res.length > 0) inserted += 1;
      else skipped += 1;
    }

    summary.match.push({ title, eventCode: eventCode || 'General', total, inserted, skipped });
  }

  // 2. Migrar Pit Scouting (Pit_BIOBUZZ y Pit_BIOBUZZ_*)
  for (const s of sheets) {
    const title = s.properties?.title || '';
    if (title !== 'Pit_BIOBUZZ' && !title.startsWith('Pit_BIOBUZZ_')) continue;

    const eventCode =
      title === 'Pit_BIOBUZZ'
        ? ''
        : normalizeEventCode(title.slice('Pit_BIOBUZZ_'.length));

    const rows = await fetchSheetValues(sheetId, accessToken, formatSheetRange(title, 'A1:S'));
    if (rows.length === 0) {
      summary.pit.push({ title, eventCode: eventCode || 'General', total: 0, inserted: 0, skipped: 0 });
      continue;
    }

    const row0 = rows[0] || [];
    const hasHeader =
      String(row0[0] ?? '').trim().toLowerCase() === 'timestamp' ||
      String(row0[1] ?? '').trim().toUpperCase() === 'EQUIPO';
    const startIdx = hasHeader ? 1 : 0;

    let total = 0;
    let inserted = 0;
    let skipped = 0;

    for (let i = startIdx; i < rows.length; i++) {
      const r = rows[i];
      if (!Array.isArray(r) || !r.some((c) => String(c ?? '').trim() !== '')) continue;

      const teamNumber = parseIntSafe(r[1], 0);
      if (teamNumber <= 0) continue;

      total += 1;
      const rowNum1Based = i + 1;
      const sourceKey = `${title}:row:${rowNum1Based}`;

      const existing = await sql`
        SELECT id FROM pit_scouting
        WHERE specs->>'sheetsSource' = ${sourceKey}
        LIMIT 1
      `;
      if (existing.length > 0) {
        skipped += 1;
        continue;
      }

      const timestamp = normalizeTimestamp(r[0]);
      const teamName = String(r[2] ?? '').trim();
      const scouter = String(r[3] ?? 'Scouter 4010').trim() || 'Scouter 4010';
      const chassisType = String(r[4] ?? '').trim();

      const rawWeight = String(r[5] ?? '').trim();
      const weightNum = rawWeight === '' ? null : Number(rawWeight.replace(/,/g, ''));
      const weightLb = weightNum !== null && Number.isFinite(weightNum) ? weightNum : null;

      const specs = {
        intakeType: String(r[6] ?? '').trim(),
        capacity: String(r[7] ?? '').trim(),
        hiveMech: String(r[8] ?? '').trim(),
        flowerMech: String(r[9] ?? '').trim(),
        autoRoutines: splitCommaList(r[10]),
        autoSide: String(r[11] ?? '').trim(),
        sensorsVision: splitCommaList(r[12]),
        claimedAutoPoints: parseIntSafe(r[13], 0),
        sheetsSource: sourceKey,
      };

      const driverHours = String(r[14] ?? '').trim();
      const preferredRole = String(r[15] ?? '').trim();
      const notes = String(r[16] ?? '').trim();
      const photoIds = splitCommaList(r[18]);
      const specsJson = JSON.stringify(specs);

      await sql`
        INSERT INTO pit_scouting (
          program,
          season,
          event_code,
          team_number,
          team_name,
          scouter,
          chassis_type,
          weight_lb,
          driver_hours,
          preferred_role,
          notes,
          specs,
          photo_ids,
          captured_at
        )
        VALUES (
          'FTC',
          2026,
          ${eventCode},
          ${teamNumber},
          ${teamName},
          ${scouter},
          ${chassisType},
          ${weightLb},
          ${driverHours},
          ${preferredRole},
          ${notes},
          ${specsJson}::jsonb,
          ${photoIds}::text[],
          ${timestamp}
        )
      `;
      inserted += 1;
    }

    summary.pit.push({ title, eventCode: eventCode || 'General', total, inserted, skipped });
  }

  // 3. Migrar Pit Fotos (Pit_Fotos y Pit_Fotos_*)
  const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());

  for (const s of sheets) {
    const title = s.properties?.title || '';
    if (title !== 'Pit_Fotos' && !title.startsWith('Pit_Fotos_')) continue;

    const eventCode =
      title === 'Pit_Fotos'
        ? ''
        : normalizeEventCode(title.slice('Pit_Fotos_'.length));

    const maxRows = Number(s.properties?.gridProperties?.rowCount) || 5000;
    const photoMap = new Map();
    const BATCH_SIZE = 50;

    for (let startRow = 1; startRow <= maxRows; startRow += BATCH_SIZE) {
      const endRow = Math.min(maxRows, startRow + BATCH_SIZE - 1);
      const batchRows = await fetchSheetValues(
        sheetId,
        accessToken,
        formatSheetRange(title, `A${startRow}:J${endRow}`)
      );

      if (batchRows.length === 0) break;

      for (let offset = 0; offset < batchRows.length; offset++) {
        const r = batchRows[offset];
        if (!Array.isArray(r) || r.length === 0) continue;

        if (
          startRow === 1 &&
          offset === 0 &&
          String(r[1] ?? '').trim().toUpperCase() === 'PHOTO_ID'
        ) {
          continue;
        }

        const photoId = String(r[1] ?? '').trim();
        if (!photoId) continue;

        const part = parseIntSafe(r[6], 0);
        const totalParts = parseIntSafe(r[7], 1);
        const chunk = String(r[9] ?? '').replace(/\s+/g, '');
        if (!chunk || part < 1) continue;

        if (!photoMap.has(photoId)) {
          photoMap.set(photoId, {
            photoId,
            teamNumber: parseIntSafe(r[2], 0),
            fileName: String(r[3] ?? 'photo.jpg').trim() || 'photo.jpg',
            mimeType: String(r[4] ?? 'image/jpeg').trim() || 'image/jpeg',
            caption: String(r[5] ?? '').trim(),
            totalParts,
            sizeBytes: parseIntSafe(r[8], 0),
            chunks: new Map(),
          });
        }

        const entry = photoMap.get(photoId);
        entry.chunks.set(part, chunk);
      }

      if (batchRows.length < BATCH_SIZE) break;
    }

    let migrated = 0;
    let incomplete = 0;

    for (const entry of photoMap.values()) {
      if (entry.chunks.size < entry.totalParts) {
        incomplete += 1;
        console.warn(
          `[WARN] Foto incompleta en ${title}: ${entry.photoId} (${entry.chunks.size}/${entry.totalParts} partes)`
        );
        continue;
      }

      const orderedParts = Array.from(entry.chunks.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, c]) => c);
      const joinedBase64 = orderedParts.join('');
      const buffer = Buffer.from(joinedBase64, 'base64');
      if (buffer.length === 0) {
        incomplete += 1;
        continue;
      }

      const sizeBytes = entry.sizeBytes || buffer.length;
      let blobUrl = null;
      if (hasBlobToken) {
        const ext = inferExtension(entry.mimeType, entry.fileName);
        const pathname = `pit-photos/ftc/2026/${eventCode || 'general'}/${entry.photoId}.${ext}`;
        const blob = await put(pathname, buffer, {
          access: 'public',
          contentType: entry.mimeType,
          addRandomSuffix: false,
        });
        blobUrl = blob.url;
      }

      const canonicalBase64 = blobUrl ? null : buffer.toString('base64');

      await sql`
        INSERT INTO pit_photos (
          photo_id,
          program,
          season,
          event_code,
          team_number,
          file_name,
          mime_type,
          caption,
          size_bytes,
          blob_url,
          image_data
        )
        VALUES (
          ${entry.photoId},
          'FTC',
          2026,
          ${eventCode},
          ${entry.teamNumber},
          ${entry.fileName},
          ${entry.mimeType},
          ${entry.caption},
          ${sizeBytes},
          ${blobUrl},
          CASE
            WHEN ${canonicalBase64}::text IS NULL THEN NULL
            ELSE decode(${canonicalBase64}::text, 'base64')
          END
        )
        ON CONFLICT (photo_id) DO UPDATE SET
          program = EXCLUDED.program,
          season = EXCLUDED.season,
          event_code = EXCLUDED.event_code,
          team_number = EXCLUDED.team_number,
          file_name = EXCLUDED.file_name,
          mime_type = EXCLUDED.mime_type,
          caption = EXCLUDED.caption,
          size_bytes = EXCLUDED.size_bytes,
          blob_url = EXCLUDED.blob_url,
          image_data = EXCLUDED.image_data
      `;
      migrated += 1;
    }

    summary.photos.push({
      title,
      eventCode: eventCode || 'General',
      found: photoMap.size,
      migrated,
      incomplete,
    });
  }

  // 4. Vincular pit_photos.pit_entry_id con pit_scouting
  const linked = await sql`
    UPDATE pit_photos p
    SET pit_entry_id = s.id
    FROM pit_scouting s
    WHERE p.pit_entry_id IS NULL
      AND p.photo_id = ANY(s.photo_ids)
    RETURNING p.photo_id
  `;

  const totals = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM match_scouting) AS match_count,
      (SELECT COUNT(*)::int FROM pit_scouting) AS pit_count,
      (SELECT COUNT(*)::int FROM pit_photos) AS photo_count
  `;

  console.log('\n=== RESUMEN MIGRACIÓN SHEETS -> NEON ===');
  console.log('Match Scouting:', summary.match);
  console.log('Pit Scouting:', summary.pit);
  console.log('Pit Fotos:', summary.photos);
  console.log('Fotos vinculadas a fichas Pit:', linked.length);
  console.log('Totales actuales en Neon:', totals[0]);
}

main().catch((err) => {
  console.error('Error en migración desde Google Sheets:', err);
  process.exit(1);
});
