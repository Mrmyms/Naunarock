import { NextResponse } from 'next/server';
import {
  ensureDatabaseSchema,
  getSql,
  normalizeProgram,
  normalizeSeason,
} from '@/lib/db';
import { normalizeEventCode } from '@/lib/events';

export const runtime = 'nodejs';

function clampFlowerOwner(raw: unknown): number | string {
  if (raw === '' || raw === null || raw === undefined) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.round(n))) : String(raw);
}

export async function POST(request: Request) {
  try {
    const data = await request.json();

    await ensureDatabaseSchema();
    const sql = getSql();

    const eventCode = normalizeEventCode(data?.eventCode ?? data?.event);
    const eventName = typeof data?.eventName === 'string' ? data.eventName.trim() : '';
    const program = normalizeProgram(data?.program);
    const season = normalizeSeason(data?.season);
    const matchLevel =
      typeof data?.matchLevel === 'string' && data.matchLevel.trim()
        ? data.matchLevel.trim()
        : 'Quals';
    const queueId =
      typeof data?.queueId === 'string' && data.queueId.trim()
        ? data.queueId.trim()
        : null;

    const timestamp =
      typeof data.timestamp === 'string' && data.timestamp.trim()
        ? data.timestamp.trim()
        : new Date().toLocaleString('es-MX', { timeZone: 'America/Monterrey' });

    const tags = Array.isArray(data.tags) ? data.tags.filter(Boolean) : [];
    const notesText = data.notes
      ? `${data.notes} ${tags.length ? '[' + tags.join(', ') + ']' : ''}`.trim()
      : tags.length
        ? '[' + tags.join(', ') + ']'
        : '';

    const extraMetrics =
      data?.metrics && typeof data.metrics === 'object' && !Array.isArray(data.metrics)
        ? data.metrics
        : {};

    const metrics =
      program === 'FRC'
        ? {
            ...extraMetrics,
            scouterEmail: String(data.scouterEmail ?? '').trim(),
            autoMove: Boolean(data.autoMove),
            crossMidfield: Boolean(data.crossMidfield),
            autoNvl1: Boolean(data.autoNvl1),
            gloton: Boolean(data.gloton),
            shooter: Boolean(data.shooter),
            endgameLevel: String(data.endgameLevel || 'NONE').toUpperCase(),
            humanFuel: Number(data.humanFuel ?? 0),
            allianceAutoScore: Number(data.allianceAutoScore ?? data.autoScore ?? 0),
            allianceTeleScore: Number(data.allianceTeleScore ?? data.teleScore ?? 0),
          }
        : {
            ...extraMetrics,
            autoLeave: Boolean(data.autoLeave),
            autoPark: Boolean(data.autoPark),
            autoHivePollen: Number(data.autoHivePollen ?? 0),
            autoHiveNectar: Number(data.autoHiveNectar ?? 0),
            autoFlowerPollen: Number(data.autoFlowerPollen ?? 0),
            autoFlowerNectar: Number(data.autoFlowerNectar ?? 0),
            teleopHivePollen: Number(data.teleopHivePollen ?? 0),
            teleopHiveNectar: Number(data.teleopHiveNectar ?? 0),
            flowerOwner: clampFlowerOwner(data.flowerOwner ?? data.flowerOwnership),
            flowerPollen: Number(data.flowerPollen ?? 0),
            flowerNectar: Number(data.flowerNectar ?? 0),
            bottomNectar: Boolean(data.bottomNectar),
            gardenElements: Number(data.gardenElements ?? 0),
            gardenDescore: Boolean(data.gardenDescore),
            teleopPark: Boolean(data.teleopPark),
          };

    const matchNumber = Number(data.match) || 0;
    const teamNumber = Number(data.team) || 0;
    const alliance = String(data.alliance || 'AZUL').toUpperCase();
    const scouter = String(data.scouter || 'Scouter 4010').trim() || 'Scouter 4010';
    const startPos = String(data.startPos || 'Sin pos.');
    const robotStatus = String(data.status || '100% Operativo');
    const minorFouls = Number(data.minorFouls ?? 0);
    const majorFouls = Number(data.majorFouls ?? 0);
    const cardStatus = String(data.cardStatus || 'Ninguna');
    const driverRating = Number(data.driverRating ?? data.driverSkill ?? 3);
    const autoPts =
      program === 'FRC'
        ? Number(data.allianceAutoScore ?? data.autoScore ?? 0)
        : Number(data.autoScore ?? 0);
    const teleopPts =
      program === 'FRC'
        ? Number(data.allianceTeleScore ?? data.teleScore ?? 0)
        : Number(data.teleScore ?? 0);
    const foulPts = Number(data.foulsScore ?? 0);
    const netPts =
      program === 'FRC'
        ? Number(data.netScore ?? autoPts + teleopPts)
        : Number(data.netScore ?? 0);
    const metricsJson = JSON.stringify(metrics);

    const rows = await sql`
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
        ${program},
        ${season},
        ${eventCode},
        ${eventName},
        ${matchLevel},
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
        ${notesText},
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

    const insertedId = rows[0]?.id ? Number(rows[0].id) : null;

    return NextResponse.json({
      success: true,
      id: insertedId,
      duplicate: Boolean(queueId && insertedId === null),
      eventCode,
      program,
      season,
    });
  } catch (error: any) {
    console.error('Error al guardar match en Neon:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al guardar en la base de datos' },
      { status: 500 }
    );
  }
}
