import { NextResponse } from 'next/server';
import {
  ensureDatabaseSchema,
  getSql,
  normalizeProgram,
  normalizeSeason,
} from '@/lib/db';
import {
  ALL_EVENTS_KEY,
  DEFAULT_EVENT_KEY,
  buildAvailableEvents,
  normalizeEventCode,
} from '@/lib/events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function mapDbRowToMatch(row: Record<string, any>) {
  const m = (row.metrics && typeof row.metrics === 'object' ? row.metrics : {}) as Record<
    string,
    any
  >;
  const program = String(row.program ?? 'FTC').toUpperCase();

  if (program === 'FRC') {
    return {
      id: Number(row.id),
      _eventCode: String(row.event_code ?? ''),
      program: 'FRC',
      season: Number(row.season ?? 2026),
      Timestamp: String(row.captured_at || row.created_at || ''),
      MATCH: Number(row.match_number ?? 0),
      EQUIPO: Number(row.team_number ?? 0),
      ALIANZA: String(row.alliance ?? 'AZUL'),
      SCOUT: String(row.scouter ?? ''),
      CORREO: String(m.scouterEmail ?? ''),
      'POSICIÓN INICIAL': String(row.start_pos ?? 'Sin pos.'),
      'AUTO MOVE': m.autoMove ? 'SI' : 'NO',
      'CRUZA MEDIA CANCHA': m.crossMidfield ? 'SI' : 'NO',
      'AUTO NVL1': m.autoNvl1 ? 'SI' : 'NO',
      GLOTON: m.gloton ? 'SI' : 'NO',
      SHOOTER: m.shooter ? 'SI' : 'NO',
      ENDGAME: String(m.endgameLevel ?? 'NONE'),
      HUMAN: Number(m.humanFuel ?? 0),
      'AUTO SCORE TOTAL': Number(m.allianceAutoScore ?? row.auto_pts ?? 0),
      'TELE SCORE TOTAL': Number(m.allianceTeleScore ?? row.teleop_pts ?? 0),
      NOTAS: String(row.notes ?? ''),
      'Auto Pts': Number(row.auto_pts ?? 0),
      'TeleOp Pts': Number(row.teleop_pts ?? 0),
      'Faltas Pts': Number(row.foul_pts ?? 0),
      'Puntos Netos': Number(row.net_pts ?? 0),
      metrics: m,
    };
  }

  return {
    id: Number(row.id),
    _eventCode: String(row.event_code ?? ''),
    program: String(row.program ?? 'FTC'),
    season: Number(row.season ?? 2026),
    Timestamp: String(row.captured_at || row.created_at || ''),
    MATCH: Number(row.match_number ?? 0),
    EQUIPO: Number(row.team_number ?? 0),
    ALIANZA: String(row.alliance ?? 'AZUL'),
    SCOUT: String(row.scouter ?? ''),
    'POSICIÓN INICIAL': String(row.start_pos ?? 'Sin pos.'),
    'AUTO LEAVE': m.autoLeave ? 'SI' : 'NO',
    'AUTO PARK': m.autoPark ? 'SI' : 'NO',
    'AUTO HIVE POLLEN': Number(m.autoHivePollen ?? 0),
    'AUTO HIVE NÉCTAR': Number(m.autoHiveNectar ?? 0),
    'AUTO FLOR POLLEN': Number(m.autoFlowerPollen ?? 0),
    'AUTO FLOR NÉCTAR': Number(m.autoFlowerNectar ?? 0),
    'TELE HIVE POLLEN': Number(m.teleopHivePollen ?? 0),
    'TELE HIVE NÉCTAR': Number(m.teleopHiveNectar ?? 0),
    'PROPIEDAD FLOR': m.flowerOwner ?? 0,
    'TELE FLOR POLLEN': Number(m.flowerPollen ?? 0),
    'TELE FLOR NÉCTAR': Number(m.flowerNectar ?? 0),
    'BOTTOM NÉCTAR': m.bottomNectar ? 'SI' : 'NO',
    'GARDEN PIEZAS': Number(m.gardenElements ?? 0),
    'DEFENSA GARDEN': m.gardenDescore ? 'SI' : 'NO',
    'ENDGAME PARK': m.teleopPark ? 'SI' : 'NO',
    'ESTATUS ROBOT': String(row.robot_status ?? '100% Operativo'),
    'FALTAS MENORES': Number(row.minor_fouls ?? 0),
    'FALTAS GRAVES': Number(row.major_fouls ?? 0),
    TARJETAS: String(row.card_status ?? 'Ninguna'),
    PILOTO: Number(row.driver_rating ?? 3),
    NOTAS: String(row.notes ?? ''),
    'Auto Pts': Number(row.auto_pts ?? 0),
    'TeleOp Pts': Number(row.teleop_pts ?? 0),
    'Faltas Pts': Number(row.foul_pts ?? 0),
    'Puntos Netos': Number(row.net_pts ?? 0),
    metrics: m,
  };
}

export async function GET(request: Request) {
  try {
    await ensureDatabaseSchema();
    const sql = getSql();

    const { searchParams } = new URL(request.url);
    const listOnly = searchParams.get('listOnly') === '1';
    const rawEvent = searchParams.get('event')?.trim();

    const rawProgram = searchParams.get('program')?.trim();
    const programFilter =
      rawProgram && rawProgram.toUpperCase() === ALL_EVENTS_KEY
        ? null
        : rawProgram
          ? normalizeProgram(rawProgram)
          : 'FTC';

    const rawSeason = searchParams.get('season')?.trim();
    const seasonFilter =
      rawSeason && rawSeason.toUpperCase() === ALL_EVENTS_KEY
        ? null
        : rawSeason
          ? normalizeSeason(rawSeason)
          : 2026;

    const eventCodeRows = listOnly
      ? await sql`
          SELECT DISTINCT event_code FROM match_scouting
          WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
            AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
          UNION
          SELECT DISTINCT event_code FROM pit_scouting
          WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
            AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
        `
      : await sql`
          SELECT DISTINCT event_code FROM match_scouting
          WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
            AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
        `;

    const availableEvents = buildAvailableEvents(
      eventCodeRows.map((r) => String(r.event_code ?? ''))
    );

    if (listOnly) {
      return NextResponse.json({
        success: true,
        availableEvents,
      });
    }

    if (rawEvent && rawEvent.toUpperCase() === ALL_EVENTS_KEY) {
      const rows = await sql`
        SELECT *
        FROM match_scouting
        WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
          AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
        ORDER BY created_at ASC, id ASC
      `;

      const matches = rows.map(mapDbRowToMatch);

      return NextResponse.json({
        success: true,
        eventCode: ALL_EVENTS_KEY,
        availableEvents,
        count: matches.length,
        matches,
      });
    }

    let requestedCode = '';
    if (rawEvent !== undefined) {
      requestedCode =
        rawEvent.toUpperCase() === DEFAULT_EVENT_KEY ? '' : normalizeEventCode(rawEvent);
    } else if (availableEvents.some((ev) => ev.isDefault)) {
      requestedCode = '';
    } else if (availableEvents.length > 0) {
      requestedCode = availableEvents[0].code;
    }

    const rows = await sql`
      SELECT *
      FROM match_scouting
      WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
        AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
        AND event_code = ${requestedCode}
      ORDER BY created_at ASC, id ASC
    `;

    const matches = rows.map(mapDbRowToMatch);

    return NextResponse.json({
      success: true,
      eventCode: requestedCode,
      availableEvents,
      count: matches.length,
      matches,
    });
  } catch (error: any) {
    console.error('Error al leer datos de Neon:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al leer de la base de datos' },
      { status: 500 }
    );
  }
}
