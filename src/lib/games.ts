export type ProgramType = 'FTC' | 'FRC';
export type GameProfileId = 'FTC_2026_BIOBUZZ' | 'FRC_2026_REBUILT';

export interface GameProfile {
  id: GameProfileId;
  program: ProgramType;
  season: number;
  name: string;
  shortName: string;
  allianceSize: 2 | 3;
}

export const GAME_PROFILES: Record<GameProfileId, GameProfile> = {
  FTC_2026_BIOBUZZ: {
    id: 'FTC_2026_BIOBUZZ',
    program: 'FTC',
    season: 2026,
    name: 'FTC • BIOBUZZ 2026',
    shortName: 'FTC BIOBUZZ',
    allianceSize: 2,
  },
  FRC_2026_REBUILT: {
    id: 'FRC_2026_REBUILT',
    program: 'FRC',
    season: 2026,
    name: 'FRC • REBUILT 2026',
    shortName: 'FRC REBUILT',
    allianceSize: 3,
  },
};

export const PROGRAM_STORAGE_KEY = 'nautilus_4010_program_v1';

export function getDefaultGameProfile(program: ProgramType): GameProfile {
  return program === 'FRC' ? GAME_PROFILES.FRC_2026_REBUILT : GAME_PROFILES.FTC_2026_BIOBUZZ;
}

export function normalizeProgramType(raw?: string | null): ProgramType {
  return String(raw ?? '').trim().toUpperCase() === 'FRC' ? 'FRC' : 'FTC';
}

export function readProgramFromUrl(): ProgramType | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('program') || params.get('game');
    if (!raw) return null;
    const upper = raw.trim().toUpperCase();
    if (upper === 'FRC' || upper.includes('REBUILT')) return 'FRC';
    if (upper === 'FTC' || upper.includes('BIOBUZZ')) return 'FTC';
    return null;
  } catch {
    return null;
  }
}

export function readStoredProgram(): ProgramType {
  const fromUrl = readProgramFromUrl();
  if (fromUrl) return fromUrl;
  if (typeof window === 'undefined') return 'FTC';
  try {
    const saved = window.localStorage.getItem(PROGRAM_STORAGE_KEY);
    return normalizeProgramType(saved);
  } catch {
    return 'FTC';
  }
}

export const PROGRAM_CHANGE_EVENT = 'nautilus-program-change';

export function writeStoredProgram(program: ProgramType): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROGRAM_STORAGE_KEY, program);
    window.dispatchEvent(new CustomEvent<ProgramType>(PROGRAM_CHANGE_EVENT, { detail: program }));
  } catch {
    // ignore storage errors
  }
}
