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

function mapDbRowToPitEntry(row: Record<string, any>) {
  const specs = (row.specs && typeof row.specs === 'object' ? row.specs : {}) as Record<
    string,
    any
  >;
  const photoIds = Array.isArray(row.photo_ids)
    ? row.photo_ids.map((id) => String(id ?? '').trim()).filter(Boolean)
    : [];
  const program = String(row.program ?? 'FTC').toUpperCase();

  if (program === 'FRC') {
    return {
      id: Number(row.id),
      _eventCode: String(row.event_code ?? ''),
      program: 'FRC',
      season: Number(row.season ?? 2026),
      Timestamp: String(row.captured_at || row.created_at || ''),
      EQUIPO: Number(row.team_number ?? 0),
      NOMBRE_EQUIPO: String(row.team_name ?? ''),
      SCOUT: String(row.scouter ?? ''),
      CHASIS: String(row.chassis_type ?? ''),
      PESO_LB: row.weight_lb !== null && row.weight_lb !== undefined ? Number(row.weight_lb) : '',
      PASA_TRENCH: Boolean(specs.passesTrench),
      CABLEADO: String(specs.wiringQuality ?? ''),
      INTAKE: String(specs.intakeType ?? ''),
      CAPACIDAD: String(specs.fuelCapacity ?? specs.capacity ?? ''),
      SHOOTER: String(specs.shooterMech ?? ''),
      GLOTON: Boolean(specs.isGloton),
      CLIMB_MAX: String(specs.maxClimbLevel ?? 'NONE'),
      CLIMB_TIEMPO: String(specs.climbTime ?? ''),
      ZONAS_AUTO: Array.isArray(specs.autoZones) ? specs.autoZones.join(', ') : String(specs.autoZones ?? ''),
      AUTO_NVL1: Boolean(specs.autoNvl1),
      AUTO_MEDIA_CANCHA: Boolean(specs.autoCrossMidfield),
      SENSORES_VISION: Array.isArray(specs.sensorsVision)
        ? specs.sensorsVision.join(', ')
        : String(specs.sensorsVision ?? ''),
      HORAS_DRIVER: String(row.driver_hours ?? ''),
      ROL_PREFERIDO: String(row.preferred_role ?? ''),
      NOTAS: String(row.notes ?? ''),
      FOTOS_COUNT: photoIds.length,
      photoIds,
      specs,
    };
  }

  return {
    id: Number(row.id),
    _eventCode: String(row.event_code ?? ''),
    program: String(row.program ?? 'FTC'),
    season: Number(row.season ?? 2026),
    Timestamp: String(row.captured_at || row.created_at || ''),
    EQUIPO: Number(row.team_number ?? 0),
    NOMBRE_EQUIPO: String(row.team_name ?? ''),
    SCOUT: String(row.scouter ?? ''),
    CHASIS: String(row.chassis_type ?? ''),
    PESO_LB: row.weight_lb !== null && row.weight_lb !== undefined ? Number(row.weight_lb) : '',
    INTAKE: String(specs.intakeType ?? ''),
    CAPACIDAD: String(specs.capacity ?? ''),
    MECANISMO_HIVE: String(specs.hiveMech ?? ''),
    MECANISMO_FLOR: String(specs.flowerMech ?? ''),
    RUTINAS_AUTO: Array.isArray(specs.autoRoutines)
      ? specs.autoRoutines.join(', ')
      : String(specs.autoRoutines ?? ''),
    LADO_AUTO: String(specs.autoSide ?? ''),
    SENSORES_VISION: Array.isArray(specs.sensorsVision)
      ? specs.sensorsVision.join(', ')
      : String(specs.sensorsVision ?? ''),
    AUTO_PTS_EST: Number(specs.claimedAutoPoints ?? 0),
    HORAS_DRIVER: String(row.driver_hours ?? ''),
    ROL_PREFERIDO: String(row.preferred_role ?? ''),
    NOTAS: String(row.notes ?? ''),
    FOTOS_COUNT: photoIds.length,
    photoIds,
    specs,
  };
}

export async function GET(request: Request) {
  try {
    await ensureDatabaseSchema();
    const sql = getSql();

    const { searchParams } = new URL(request.url);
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

    const eventCodeRows = await sql`
      SELECT DISTINCT event_code FROM pit_scouting
      WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
        AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
      UNION
      SELECT DISTINCT event_code FROM match_scouting
      WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
        AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
    `;

    const availableEvents = buildAvailableEvents(
      eventCodeRows.map((r) => String(r.event_code ?? ''))
    );

    if (rawEvent && rawEvent.toUpperCase() === ALL_EVENTS_KEY) {
      const rows = await sql`
        SELECT *
        FROM pit_scouting
        WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
          AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
        ORDER BY created_at ASC, id ASC
      `;

      const entries = rows.map(mapDbRowToPitEntry);

      return NextResponse.json({
        success: true,
        eventCode: ALL_EVENTS_KEY,
        availableEvents,
        count: entries.length,
        entries,
      });
    }

    const requestedCode =
      rawEvent === undefined
        ? ''
        : rawEvent.toUpperCase() === DEFAULT_EVENT_KEY
          ? ''
          : normalizeEventCode(rawEvent);

    const rows = await sql`
      SELECT *
      FROM pit_scouting
      WHERE (${programFilter}::text IS NULL OR program = ${programFilter})
        AND (${seasonFilter}::int IS NULL OR season = ${seasonFilter})
        AND event_code = ${requestedCode}
      ORDER BY created_at ASC, id ASC
    `;

    const entries = rows.map(mapDbRowToPitEntry);

    return NextResponse.json({
      success: true,
      eventCode: requestedCode,
      availableEvents,
      count: entries.length,
      entries,
    });
  } catch (error: any) {
    console.error('Error al leer Pit Scouting de Neon:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al leer Pit Scouting de la base de datos' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const teamNumber = Number(data?.teamNumber);

    if (!Number.isFinite(teamNumber) || teamNumber <= 0) {
      return NextResponse.json(
        { success: false, error: 'El número de equipo es obligatorio y debe ser mayor a 0' },
        { status: 400 }
      );
    }

    await ensureDatabaseSchema();
    const sql = getSql();

    const eventCode = normalizeEventCode(data?.eventCode ?? data?.event);
    const program = normalizeProgram(data?.program);
    const season = normalizeSeason(data?.season);

    const photoIds: string[] = Array.isArray(data.photoIds)
      ? data.photoIds.map((id: unknown) => String(id ?? '').trim()).filter(Boolean)
      : [];

    const timestamp = new Date().toLocaleString('es-MX', { timeZone: 'America/Monterrey' });
    const rawWeight = data.weight;
    const weightVal =
      rawWeight === '' || rawWeight === null || rawWeight === undefined
        ? null
        : Number.isFinite(Number(rawWeight))
          ? Number(rawWeight)
          : null;

    const extraSpecs =
      data?.specs && typeof data.specs === 'object' && !Array.isArray(data.specs)
        ? data.specs
        : {};

    const specs =
      program === 'FRC'
        ? {
            ...extraSpecs,
            passesTrench: Boolean(data.passesTrench),
            wiringQuality: String(data.wiringQuality || ''),
            intakeType: String(data.intakeType || ''),
            fuelCapacity: String(data.fuelCapacity || data.capacity || ''),
            shooterMech: String(data.shooterMech || ''),
            isGloton: Boolean(data.isGloton),
            maxClimbLevel: String(data.maxClimbLevel || 'NONE').toUpperCase(),
            climbTime: String(data.climbTime || ''),
            autoZones: Array.isArray(data.autoZones) ? data.autoZones : [],
            autoNvl1: Boolean(data.autoNvl1),
            autoCrossMidfield: Boolean(data.autoCrossMidfield),
            sensorsVision: Array.isArray(data.sensorsVision)
              ? data.sensorsVision
              : String(data.sensorsVision || ''),
          }
        : {
            ...extraSpecs,
            intakeType: String(data.intakeType || ''),
            capacity: String(data.capacity || ''),
            hiveMech: String(data.hiveMech || ''),
            flowerMech: String(data.flowerMech || ''),
            autoRoutines: Array.isArray(data.autoRoutines)
              ? data.autoRoutines
              : String(data.autoRoutines || ''),
            autoSide: String(data.autoSide || ''),
            sensorsVision: Array.isArray(data.sensorsVision)
              ? data.sensorsVision
              : String(data.sensorsVision || ''),
            claimedAutoPoints: Number(data.claimedAutoPoints ?? 0) || 0,
          };

    const teamName = String(data.teamName || '').trim();
    const scouter = String(data.scouter || 'Scouter 4010').trim() || 'Scouter 4010';
    const chassisType = String(data.chassisType || '');
    const driverHours = String(data.driverHours || '');
    const preferredRole = String(data.preferredRole || '');
    const notes = String(data.notes || '').trim();
    const specsJson = JSON.stringify(specs);

    const inserted = await sql`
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
        ${program},
        ${season},
        ${eventCode},
        ${teamNumber},
        ${teamName},
        ${scouter},
        ${chassisType},
        ${weightVal},
        ${driverHours},
        ${preferredRole},
        ${notes},
        ${specsJson}::jsonb,
        ${photoIds}::text[],
        ${timestamp}
      )
      RETURNING id
    `;

    const entryId = Number(inserted[0].id);

    if (photoIds.length > 0) {
      await sql`
        UPDATE pit_photos
        SET pit_entry_id = ${entryId}
        WHERE photo_id = ANY(${photoIds}::text[])
      `;
    }

    return NextResponse.json({
      success: true,
      id: entryId,
      eventCode,
      program,
      season,
      photoCount: photoIds.length,
    });
  } catch (error: any) {
    console.error('Error al guardar Pit Scouting en Neon:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al guardar Pit Scouting en la base de datos' },
      { status: 500 }
    );
  }
}
