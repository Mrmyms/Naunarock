export const DEFAULT_EVENT_KEY = 'DEFAULT';
export const ALL_EVENTS_KEY = 'ALL';

export const SCOUT_HEADERS = [
  'Timestamp',
  'MATCH',
  'EQUIPO',
  'ALIANZA',
  'SCOUT',
  'POSICIÓN INICIAL',
  'AUTO LEAVE',
  'AUTO PARK',
  'AUTO HIVE POLLEN',
  'AUTO HIVE NÉCTAR',
  'AUTO FLOR POLLEN',
  'AUTO FLOR NÉCTAR',
  'TELE HIVE POLLEN',
  'TELE HIVE NÉCTAR',
  'PROPIEDAD FLOR',
  'TELE FLOR POLLEN',
  'TELE FLOR NÉCTAR',
  'BOTTOM NÉCTAR',
  'GARDEN PIEZAS',
  'DEFENSA GARDEN',
  'ENDGAME PARK',
  'ESTATUS ROBOT',
  'FALTAS MENORES',
  'FALTAS GRAVES',
  'TARJETAS',
  'PILOTO',
  'NOTAS',
  'Auto Pts',
  'TeleOp Pts',
  'Faltas Pts',
  'Puntos Netos',
];

export interface AvailableSheetEvent {
  code: string;
  label: string;
  sheetName: string;
  isDefault: boolean;
}

export type AvailableEvent = AvailableSheetEvent;

const RESERVED_DEFAULT_CODES = new Set(['', DEFAULT_EVENT_KEY, 'GENERAL', 'MANUAL', ALL_EVENTS_KEY]);

/**
 * Normaliza un código de evento a [A-Z0-9_-] (máx. 40 caracteres).
 * Devuelve '' para representar el espacio general sin evento específico.
 */
export function normalizeEventCode(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = raw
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

export function formatEventDisplayName(eventCode?: string | null): string {
  const code = normalizeEventCode(eventCode);
  return code || 'General';
}

export function buildAvailableEvents(eventCodes: Array<string | null | undefined>): AvailableSheetEvent[] {
  const seen = new Set<string>();
  const specificCodes: string[] = [];
  let hasDefault = false;

  for (const raw of eventCodes) {
    const code = normalizeEventCode(raw);
    if (!code) {
      hasDefault = true;
      continue;
    }
    if (!seen.has(code)) {
      seen.add(code);
      specificCodes.push(code);
    }
  }

  specificCodes.sort((a, b) => a.localeCompare(b));

  const result: AvailableSheetEvent[] = specificCodes.map((code) => ({
    code,
    label: code,
    sheetName: code,
    isDefault: false,
  }));

  if (hasDefault) {
    result.push({
      code: '',
      label: 'General',
      sheetName: 'General',
      isDefault: true,
    });
  }

  return result;
}
