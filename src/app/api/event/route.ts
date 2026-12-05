import { NextResponse } from 'next/server';

const FTCSCOUT_GRAPHQL_URL = 'https://api.ftcscout.org/graphql';
const TBA_BASE_URL = 'https://www.thebluealliance.com/api/v3';

type FTCScoutEventSummary = {
  code: string;
  name: string;
  regionCode: string;
  start: string;
};

async function fetchTbaJson(path: string, apiKey: string) {
  const res = await fetch(`${TBA_BASE_URL}${path}`, {
    headers: {
      accept: 'application/json',
      'X-TBA-Auth-Key': apiKey,
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Error HTTP ${res.status} al consultar The Blue Alliance`);
  }
  return res.json();
}

function parseTbaTeamNumber(teamKey: unknown): number {
  const digits = String(teamKey ?? '').replace(/^frc/i, '').trim();
  const n = parseInt(digits, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function buildTbaEventKey(season: number, rawCode: string): string {
  const clean = rawCode.trim().toLowerCase();
  if (/^\d{4}[a-z0-9]+$/.test(clean)) return clean;
  return `${season}${clean}`;
}

const SEARCH_EVENTS_QUERY = `
  query SearchEvents($season: Int!, $searchText: String, $region: RegionOption, $limit: Int) {
    eventsSearch(season: $season, searchText: $searchText, region: $region, limit: $limit) {
      code
      name
      regionCode
      start
    }
  }
`;

const EVENT_SUMMARY_BY_CODE_QUERY = `
  query EventSummary($season: Int!, $code: String!) {
    eventByCode(season: $season, code: $code) {
      code
      name
      regionCode
      start
    }
  }
`;

const EVENT_BY_CODE_QUERY = `
  query EventMatches($season: Int!, $code: String!) {
    eventByCode(season: $season, code: $code) {
      code
      name
      season
      regionCode
      start
      matches {
        id
        matchNum
        tournamentLevel
        teams {
          teamNumber
          alliance
          station
        }
      }
    }
  }
`;

function normalizeText(str: string): string {
  return str
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

async function queryFTCScout(query: string, variables: Record<string, unknown>) {
  const res = await fetch(FTCSCOUT_GRAPHQL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Error HTTP ${res.status} al consultar FTCScout`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(json.errors[0].message || 'Error en consulta GraphQL de FTCScout');
  }
  return json.data;
}

async function safeEventSummaryByCode(
  season: number,
  code: string
): Promise<FTCScoutEventSummary | null> {
  try {
    const data = await queryFTCScout(EVENT_SUMMARY_BY_CODE_QUERY, { season, code });
    return data?.eventByCode || null;
  } catch {
    return null;
  }
}

function dedupeEvents(list: FTCScoutEventSummary[]): FTCScoutEventSummary[] {
  const seen = new Set<string>();
  const result: FTCScoutEventSummary[] = [];
  for (const ev of list) {
    if (!ev?.code || seen.has(ev.code)) continue;
    seen.add(ev.code);
    result.push(ev);
  }
  return result;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action') || 'matches';
    const season = parseInt(searchParams.get('season') || '2026', 10);
    const program = (searchParams.get('program') || 'FTC').trim().toUpperCase() === 'FRC' ? 'FRC' : 'FTC';

    if (program === 'FRC') {
      const tbaKey = process.env.TBA_API_KEY?.trim() || '';
      if (!tbaKey) {
        return NextResponse.json(
          {
            success: false,
            error: 'Falta TBA_API_KEY en el servidor para buscar en The Blue Alliance (usa evento manual mientras tanto).',
          },
          { status: 503 }
        );
      }

      if (action === 'search') {
        const q = searchParams.get('q')?.trim() || '';
        const rawRegion = searchParams.get('region')?.trim().toUpperCase() || '';
        const region = rawRegion && rawRegion !== 'ALL' ? rawRegion : '';
        const qNorm = normalizeText(q);

        const rawEvents: any[] = await fetchTbaJson(`/events/${season}/simple`, tbaKey);
        const mapped: FTCScoutEventSummary[] = (Array.isArray(rawEvents) ? rawEvents : [])
          .filter((ev) => {
            if (!ev?.event_code) return false;
            if (region === 'MX') {
              const isMx =
                normalizeText(String(ev.country || '')) === 'mexico' ||
                String(ev.event_code || '').toLowerCase().startsWith('mx');
              if (!isMx) return false;
            }
            if (!qNorm) return true;
            const haystack = normalizeText(
              `${ev.event_code} ${ev.key || ''} ${ev.name || ''} ${ev.city || ''} ${ev.state_prov || ''} ${ev.country || ''}`
            );
            return haystack.includes(qNorm);
          })
          .map((ev) => ({
            code: String(ev.event_code).toUpperCase(),
            name: String(ev.name || ev.event_code),
            regionCode:
              normalizeText(String(ev.country || '')) === 'mexico'
                ? 'MX'
                : String(ev.state_prov || ev.country || ''),
            start: String(ev.start_date || ''),
          }))
          .sort((a, b) => a.start.localeCompare(b.start))
          .slice(0, 60);

        return NextResponse.json({
          success: true,
          events: mapped,
        });
      }

      const code = searchParams.get('code')?.trim().toUpperCase();
      if (!code) {
        return NextResponse.json(
          { success: false, error: 'Se requiere el código del evento (code)' },
          { status: 400 }
        );
      }

      const eventKey = buildTbaEventKey(season, code);
      const [eventInfo, rawMatches] = await Promise.all([
        fetchTbaJson(`/event/${encodeURIComponent(eventKey)}/simple`, tbaKey),
        fetchTbaJson(`/event/${encodeURIComponent(eventKey)}/matches/simple`, tbaKey),
      ]);

      const stations = ['One', 'Two', 'Three'] as const;
      const qualMatches = (Array.isArray(rawMatches) ? rawMatches : [])
        .filter((m: any) => m?.comp_level === 'qm')
        .sort((a: any, b: any) => Number(a.match_number || 0) - Number(b.match_number || 0));

      const matches = qualMatches.map((m: any, idx: number) => {
        const blueKeys: string[] = m?.alliances?.blue?.team_keys || [];
        const redKeys: string[] = m?.alliances?.red?.team_keys || [];
        const teams = [
          ...blueKeys.slice(0, 3).map((k, i) => ({
            teamNumber: parseTbaTeamNumber(k),
            alliance: 'Blue' as const,
            station: stations[i],
          })),
          ...redKeys.slice(0, 3).map((k, i) => ({
            teamNumber: parseTbaTeamNumber(k),
            alliance: 'Red' as const,
            station: stations[i],
          })),
        ].filter((t) => t.teamNumber > 0);

        return {
          id: idx + 1,
          matchNum: Number(m.match_number || idx + 1),
          tournamentLevel: 'Quals',
          teams,
        };
      });

      return NextResponse.json({
        success: true,
        event: {
          code: String(eventInfo?.event_code || code).toUpperCase(),
          name: String(eventInfo?.name || code),
          season: Number(eventInfo?.year || season),
          regionCode: String(eventInfo?.country || ''),
          start: String(eventInfo?.start_date || ''),
        },
        matches,
      });
    }

    if (action === 'search') {
      const q = searchParams.get('q')?.trim() || '';
      const rawRegion = searchParams.get('region')?.trim().toUpperCase() || '';
      const region = rawRegion && rawRegion !== 'ALL' ? rawRegion : '';
      const looksLikeCode = /^[A-Za-z0-9_-]{3,16}$/.test(q);
      const qNorm = normalizeText(q);

      if (region) {
        const [regionData, exactEvent] = await Promise.all([
          queryFTCScout(SEARCH_EVENTS_QUERY, {
            season,
            searchText: null,
            region,
            limit: 50,
          }),
          looksLikeCode ? safeEventSummaryByCode(season, q.toUpperCase()) : Promise.resolve(null),
        ]);

        const regionEvents: FTCScoutEventSummary[] = (regionData?.eventsSearch || [])
          .slice()
          .sort((a: FTCScoutEventSummary, b: FTCScoutEventSummary) =>
            String(a.start || '').localeCompare(String(b.start || ''))
          );

        const filtered = qNorm
          ? regionEvents.filter((ev) => {
              const haystack = normalizeText(`${ev.code} ${ev.name} ${ev.regionCode}`);
              return haystack.includes(qNorm);
            })
          : regionEvents;

        const combined = dedupeEvents([
          ...(exactEvent ? [exactEvent] : []),
          ...filtered,
        ]);

        return NextResponse.json({
          success: true,
          events: combined,
        });
      }

      const [globalData, exactEvent, mxData] = await Promise.all([
        queryFTCScout(SEARCH_EVENTS_QUERY, {
          season,
          searchText: q || null,
          region: null,
          limit: 20,
        }),
        looksLikeCode ? safeEventSummaryByCode(season, q.toUpperCase()) : Promise.resolve(null),
        qNorm === 'mexico'
          ? queryFTCScout(SEARCH_EVENTS_QUERY, {
              season,
              searchText: null,
              region: 'MX',
              limit: 50,
            })
          : Promise.resolve(null),
      ]);

      const combined = dedupeEvents([
        ...(exactEvent ? [exactEvent] : []),
        ...(mxData?.eventsSearch || []),
        ...(globalData?.eventsSearch || []),
      ]);

      return NextResponse.json({
        success: true,
        events: combined,
      });
    }

    const code = searchParams.get('code')?.trim().toUpperCase();
    if (!code) {
      return NextResponse.json(
        { success: false, error: 'Se requiere el código del evento (code)' },
        { status: 400 }
      );
    }

    const data = await queryFTCScout(EVENT_BY_CODE_QUERY, { season, code });
    const event = data.eventByCode;

    if (!event) {
      return NextResponse.json(
        { success: false, error: `No se encontró el evento ${code} en la temporada ${season}` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      event: {
        code: event.code,
        name: event.name,
        season: event.season,
        regionCode: event.regionCode,
        start: event.start,
      },
      matches: event.matches || [],
    });
  } catch (error: any) {
    console.error('Error en /api/event:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al obtener datos del evento' },
      { status: 500 }
    );
  }
}
