'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScheduleMatch } from '@/lib/eventStore';
import { enqueueScoutPayload } from '@/lib/offlineQueue';

const SCOUTER_STORAGE_KEY = 'nautilus_4010_scouter_v1';
const SCOUTER_EMAIL_STORAGE_KEY = 'nautilus_4010_scouter_email_v1';

type SaveState = 'idle' | 'saving' | 'saved' | 'queued' | 'error';
type EndgameLevel = 'NVL3' | 'NVL2' | 'NVL1' | 'NONE';

interface FrcRebuiltScoutFormProps {
  activeEventCode: string;
  activeEventName?: string;
  scheduleMatches: ScheduleMatch[];
  match: number;
  setMatch: React.Dispatch<React.SetStateAction<number>>;
  team: number;
  setTeam: React.Dispatch<React.SetStateAction<number>>;
  alliance: 'blue' | 'red';
  setAlliance: React.Dispatch<React.SetStateAction<'blue' | 'red'>>;
  scouter: string;
  setScouter: React.Dispatch<React.SetStateAction<string>>;
  onQueuedChange: () => void;
  onSavedSuccess: (nextMatch: number) => void;
  showToast: (msg: string) => void;
}

function SiNoRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle: string;
  value: boolean | null;
  onChange: (val: boolean) => void;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '12px',
        background: '#070733',
        border: value === null ? '1px solid rgba(237, 184, 36, 0.35)' : '1px solid #451F66',
        borderRadius: '4px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
        <div style={{ minWidth: 0 }}>
          <div className="item-main-text">{title}</div>
          <div className="item-sub-text">{subtitle}</div>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => onChange(true)}
            style={{
              minWidth: '52px',
              padding: '8px 12px',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
              background: value === true ? 'rgba(16, 185, 129, 0.22)' : '#0B0B3B',
              border: value === true ? '2px solid #10B981' : '1px solid #451F66',
              color: value === true ? '#10B981' : 'var(--nautilus-gray)',
            }}
          >
            SI
          </button>
          <button
            type="button"
            onClick={() => onChange(false)}
            style={{
              minWidth: '52px',
              padding: '8px 12px',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
              background: value === false ? 'rgba(239, 68, 68, 0.2)' : '#0B0B3B',
              border: value === false ? '2px solid #EF4444' : '1px solid #451F66',
              color: value === false ? '#FCA5A5' : 'var(--nautilus-gray)',
            }}
          >
            NO
          </button>
        </div>
      </div>
    </div>
  );
}

export default function FrcRebuiltScoutForm({
  activeEventCode,
  activeEventName,
  scheduleMatches,
  match,
  setMatch,
  team,
  setTeam,
  alliance,
  setAlliance,
  scouter,
  setScouter,
  onQueuedChange,
  onSavedSuccess,
  showToast,
}: FrcRebuiltScoutFormProps) {
  const [scouterEmail, setScouterEmail] = useState('');
  const [startPos, setStartPos] = useState<'A' | 'B' | 'C' | ''>('');
  const [autoMove, setAutoMove] = useState<boolean | null>(null);
  const [crossMidfield, setCrossMidfield] = useState<boolean | null>(null);
  const [autoNvl1, setAutoNvl1] = useState<boolean | null>(null);
  const [gloton, setGloton] = useState<boolean | null>(null);
  const [shooter, setShooter] = useState<boolean | null>(null);
  const [endgameLevel, setEndgameLevel] = useState<EndgameLevel | ''>('');
  const [humanFuel, setHumanFuel] = useState<number>(0);
  const [allianceAutoScore, setAllianceAutoScore] = useState<string>('');
  const [allianceTeleScore, setAllianceTeleScore] = useState<string>('');

  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const savedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem(SCOUTER_EMAIL_STORAGE_KEY);
      if (savedEmail) setScouterEmail(savedEmail);
    } catch {
      // ignore
    }
    return () => {
      if (savedResetTimerRef.current) clearTimeout(savedResetTimerRef.current);
    };
  }, []);

  const currentMatchSchedule = useMemo(
    () => scheduleMatches.find((m) => m.matchNum === match) ?? null,
    [scheduleMatches, match]
  );

  const parsedAutoScore = allianceAutoScore.trim() === '' ? null : Math.max(0, parseInt(allianceAutoScore, 10) || 0);
  const parsedTeleScore = allianceTeleScore.trim() === '' ? null : Math.max(0, parseInt(allianceTeleScore, 10) || 0);
  const totalAllianceScore = (parsedAutoScore ?? 0) + (parsedTeleScore ?? 0);

  const missingItems = useMemo(() => {
    const items: { key: string; label: string }[] = [];
    if (!scouterEmail.trim() || !scouterEmail.includes('@')) {
      items.push({ key: 'scouterEmail', label: 'Correo electrónico válido' });
    }
    if (!scouter.trim()) items.push({ key: 'scouter', label: '¿Quién captura?' });
    if (!team || team < 1) items.push({ key: 'team', label: 'Equipo (solo número)' });
    if (!match || match < 1) items.push({ key: 'match', label: 'Match #' });
    if (!startPos) items.push({ key: 'startPos', label: 'Posición inicial (A / B / C)' });
    if (autoMove === null) items.push({ key: 'autoMove', label: 'AUTO MOVE' });
    if (crossMidfield === null) items.push({ key: 'crossMidfield', label: 'CRUZA MEDIA CANCHA' });
    if (autoNvl1 === null) items.push({ key: 'autoNvl1', label: 'AUTO NVL1' });
    if (gloton === null) items.push({ key: 'gloton', label: 'GLOTÓN' });
    if (shooter === null) items.push({ key: 'shooter', label: 'SHOOTER' });
    if (!endgameLevel) items.push({ key: 'endgameLevel', label: 'ENDGAME (NVL3/NVL2/NVL1/NONE)' });
    if (parsedAutoScore === null) items.push({ key: 'autoScoreTotal', label: 'AUTO SCORE TOTAL' });
    if (parsedTeleScore === null) items.push({ key: 'teleScoreTotal', label: 'TELE SCORE TOTAL' });
    return items;
  }, [
    scouterEmail,
    scouter,
    team,
    match,
    startPos,
    autoMove,
    crossMidfield,
    autoNvl1,
    gloton,
    shooter,
    endgameLevel,
    parsedAutoScore,
    parsedTeleScore,
  ]);

  const isFormComplete = missingItems.length === 0;

  const resetMatchFields = (nextMatch: number) => {
    setMatch(nextMatch);
    setStartPos('');
    setAutoMove(null);
    setCrossMidfield(null);
    setAutoNvl1(null);
    setGloton(null);
    setShooter(null);
    setEndgameLevel('');
    setHumanFuel(0);
    setAllianceAutoScore('');
    setAllianceTeleScore('');
    setShowValidation(false);
  };

  const handleSave = async () => {
    if (!isFormComplete) {
      setShowValidation(true);
      showToast(`Faltan ${missingItems.length} campo${missingItems.length === 1 ? '' : 's'} obligatorio${missingItems.length === 1 ? '' : 's'}`);
      return;
    }

    try {
      localStorage.setItem(SCOUTER_STORAGE_KEY, scouter.trim());
      localStorage.setItem(SCOUTER_EMAIL_STORAGE_KEY, scouterEmail.trim());
    } catch {
      // ignore
    }

    const queueId = `frc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const capturedAt = new Date().toLocaleString('es-MX', { timeZone: 'America/Monterrey' });
    const payload = {
      queueId,
      program: 'FRC',
      season: 2026,
      timestamp: capturedAt,
      eventCode: activeEventCode,
      eventName: activeEventName || '',
      match,
      team,
      alliance: alliance === 'red' ? 'ROJO' : 'AZUL',
      scouter: scouter.trim(),
      scouterEmail: scouterEmail.trim(),
      startPos,
      autoMove: Boolean(autoMove),
      crossMidfield: Boolean(crossMidfield),
      autoNvl1: Boolean(autoNvl1),
      gloton: Boolean(gloton),
      shooter: Boolean(shooter),
      endgameLevel,
      humanFuel,
      allianceAutoScore: parsedAutoScore ?? 0,
      allianceTeleScore: parsedTeleScore ?? 0,
      autoScore: parsedAutoScore ?? 0,
      teleScore: parsedTeleScore ?? 0,
      netScore: totalAllianceScore,
    };

    setSaveState('saving');
    setSaveError(null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueScoutPayload(payload, 'Sin conexión a internet');
      onQueuedChange();
      setSaveState('queued');
      showToast(`Guardado offline (M${match} • #${team})`);
      const nextMatch = match + 1;
      resetMatchFields(nextMatch);
      onSavedSuccess(nextMatch);
      if (savedResetTimerRef.current) clearTimeout(savedResetTimerRef.current);
      savedResetTimerRef.current = setTimeout(() => setSaveState('idle'), 2200);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch('/api/scout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        if (res.status >= 500) {
          enqueueScoutPayload(payload, json?.error || `Error HTTP ${res.status}`);
          onQueuedChange();
          setSaveState('queued');
          showToast(`Servidor ocupado: guardado en cola offline (M${match})`);
          const nextMatch = match + 1;
          resetMatchFields(nextMatch);
          onSavedSuccess(nextMatch);
          return;
        }
        setSaveState('error');
        setSaveError(json?.error || `Error HTTP ${res.status}`);
        return;
      }

      setSaveState('saved');
      showToast(`FRC M${match} • #${team} guardado en Neon`);
      const nextMatch = match + 1;
      resetMatchFields(nextMatch);
      onSavedSuccess(nextMatch);
      if (savedResetTimerRef.current) clearTimeout(savedResetTimerRef.current);
      savedResetTimerRef.current = setTimeout(() => setSaveState('idle'), 2000);
    } catch (err: any) {
      clearTimeout(timeoutId);
      enqueueScoutPayload(
        payload,
        err?.name === 'AbortError' ? 'Timeout de red (12s)' : err?.message || 'Error de red'
      );
      onQueuedChange();
      setSaveState('queued');
      showToast(`Sin conexión estable: guardado en cola offline (M${match})`);
      const nextMatch = match + 1;
      resetMatchFields(nextMatch);
      onSavedSuccess(nextMatch);
      if (savedResetTimerRef.current) clearTimeout(savedResetTimerRef.current);
      savedResetTimerRef.current = setTimeout(() => setSaveState('idle'), 2200);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '108px' }}>
      {/* Selector Alianza + Match */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '8px', alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => setAlliance('blue')}
          className="dock-pill-btn"
          style={{
            background: alliance === 'blue' ? 'rgba(59, 130, 246, 0.16)' : '#070733',
            border: alliance === 'blue' ? '2px solid #3B82F6' : '1px solid #451F66',
            color: alliance === 'blue' ? '#FFFFFF' : 'var(--nautilus-gray)',
            borderRadius: '4px',
          }}
        >
          <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#3B82F6' }} />
          <span>Alianza Azul</span>
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            background: '#070733',
            border: '1px solid #451F66',
            borderRadius: '4px',
            padding: '4px 10px',
            height: '38px',
          }}
        >
          <span className="mono-tabular" style={{ fontSize: '11px', color: 'var(--nautilus-gray)', fontWeight: 700 }}>
            M#
          </span>
          <input
            type="number"
            min={1}
            value={match}
            onChange={(e) => setMatch(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="mono-tabular"
            style={{
              width: '40px',
              background: 'transparent',
              border: 'none',
              color: '#FFFFFF',
              fontSize: '14px',
              fontWeight: 800,
              textAlign: 'center',
              outline: 'none',
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => setAlliance('red')}
          className="dock-pill-btn"
          style={{
            background: alliance === 'red' ? 'rgba(239, 68, 68, 0.16)' : '#070733',
            border: alliance === 'red' ? '2px solid #EF4444' : '1px solid #451F66',
            color: alliance === 'red' ? '#FFFFFF' : 'var(--nautilus-gray)',
            borderRadius: '4px',
          }}
        >
          <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: '#EF4444' }} />
          <span>Alianza Roja</span>
        </button>
      </div>

      {/* Equipo + Schedule rápido 3v3 */}
      <div
        style={{
          background: '#070733',
          border: '1px solid #451F66',
          borderRadius: '4px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
          <div>
            <div className="item-main-text">EQUIPO (SOLO EL NÚMERO)</div>
            <div className="item-sub-text">¿Qué equipo vas a capturar?</div>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: '#0B0B3B',
              border: '1px solid #451F66',
              borderRadius: '4px',
              padding: '6px 12px',
              gap: '4px',
            }}
          >
            <span className="mono-tabular" style={{ color: '#EDB824', fontWeight: 800 }}>#</span>
            <input
              type="number"
              min={1}
              value={team || ''}
              placeholder="4010"
              onChange={(e) => setTeam(parseInt(e.target.value, 10) || 0)}
              className="mono-tabular"
              style={{
                width: '74px',
                background: 'transparent',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '16px',
                fontWeight: 800,
                outline: 'none',
              }}
            />
          </div>
        </div>

        {currentMatchSchedule && currentMatchSchedule.teams.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
            {currentMatchSchedule.teams.map((st, idx) => {
              const isBlue = st.alliance === 'Blue';
              const selected = team === st.teamNumber;
              return (
                <button
                  key={`${st.alliance}-${st.station}-${idx}`}
                  type="button"
                  onClick={() => {
                    setTeam(st.teamNumber);
                    setAlliance(isBlue ? 'blue' : 'red');
                  }}
                  className="mono-tabular"
                  style={{
                    padding: '6px 4px',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: selected
                      ? isBlue
                        ? 'rgba(59, 130, 246, 0.25)'
                        : 'rgba(239, 68, 68, 0.25)'
                      : '#0B0B3B',
                    border: selected
                      ? `2px solid ${isBlue ? '#3B82F6' : '#EF4444'}`
                      : '1px solid #451F66',
                    color: '#FFFFFF',
                  }}
                >
                  {isBlue ? 'B' : 'R'} • #{st.teamNumber}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Datos del Scouter */}
      <div
        style={{
          background: '#070733',
          border: '1px solid #451F66',
          borderRadius: '4px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824', letterSpacing: '0.6px' }}>
          TIME STONE FRC 2026 • REBUILT
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span className="item-main-text" style={{ fontSize: '12px' }}>Correo electrónico *</span>
          <input
            type="email"
            value={scouterEmail}
            onChange={(e) => setScouterEmail(e.target.value)}
            placeholder="nombre@nautilus4010.com"
            style={{
              width: '100%',
              background: '#0B0B3B',
              border: '1px solid #451F66',
              borderRadius: '4px',
              padding: '9px 10px',
              color: '#FFFFFF',
              fontSize: '13px',
              outline: 'none',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span className="item-main-text" style={{ fontSize: '12px' }}>¿Quién captura? *</span>
          <input
            type="text"
            value={scouter}
            onChange={(e) => setScouter(e.target.value)}
            placeholder="Tu nombre"
            style={{
              width: '100%',
              background: '#0B0B3B',
              border: '1px solid #451F66',
              borderRadius: '4px',
              padding: '9px 10px',
              color: '#FFFFFF',
              fontSize: '13px',
              outline: 'none',
            }}
          />
        </label>
      </div>

      {/* POSICIÓN INICIAL (A / B / C) */}
      <div
        style={{
          background: '#070733',
          border: startPos ? '1px solid #451F66' : '1px solid rgba(237, 184, 36, 0.35)',
          borderRadius: '4px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div>
          <div className="item-main-text">POSICIÓN INICIAL *</div>
          <div className="item-sub-text">Selecciona la zona de arranque (A, B o C)</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          {(['A', 'B', 'C'] as const).map((zone) => {
            const active = startPos === zone;
            return (
              <button
                key={zone}
                type="button"
                onClick={() => setStartPos(zone)}
                className="mono-tabular"
                style={{
                  padding: '12px 0',
                  borderRadius: '4px',
                  fontSize: '16px',
                  fontWeight: 900,
                  cursor: 'pointer',
                  background: active ? 'rgba(237, 184, 36, 0.2)' : '#0B0B3B',
                  border: active ? '2px solid #EDB824' : '1px solid #451F66',
                  color: active ? '#EDB824' : '#FFFFFF',
                }}
              >
                {zone}
              </button>
            );
          })}
        </div>
      </div>

      {/* FASE AUTÓNOMO */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824', letterSpacing: '0.6px', paddingLeft: '2px' }}>
          AUTÓNOMO
        </div>
        <SiNoRow
          title="AUTO MOVE *"
          subtitle="¿El robot se mueve en autónomo?"
          value={autoMove}
          onChange={setAutoMove}
        />
        <SiNoRow
          title="CRUZA MEDIA CANCHA *"
          subtitle="¿El robot cruza a media cancha para recargar FUEL?"
          value={crossMidfield}
          onChange={setCrossMidfield}
        />
        <SiNoRow
          title="AUTO NVL1 *"
          subtitle="¿Se colgó en el nvl 1 de la torre en AUTÓNOMO?"
          value={autoNvl1}
          onChange={setAutoNvl1}
        />
      </div>

      {/* TELEOPERADO / ROLES & HUMAN */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824', letterSpacing: '0.6px', paddingLeft: '2px' }}>
          TELEOPERADO &amp; HUMAN
        </div>
        <SiNoRow
          title="GLOTÓN *"
          subtitle="¿El robot dispara mientras se alimenta de FUEL?"
          value={gloton}
          onChange={setGloton}
        />
        <SiNoRow
          title="SHOOTER *"
          subtitle="¿Aportó disparando al HUB?"
          value={shooter}
          onChange={setShooter}
        />

        <div
          style={{
            background: '#070733',
            border: '1px solid #451F66',
            borderRadius: '4px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div>
            <div className="item-main-text">HUMAN *</div>
            <div className="item-sub-text">¿Cuántas FUEL metió el human al HUB durante el TELEOPERADO/ENDGAME?</div>
          </div>
          <div className="counter-split-row">
            <button
              type="button"
              className="counter-big-btn"
              onClick={() => setHumanFuel((v) => Math.max(0, v - 1))}
              aria-label="Restar HUMAN FUEL"
            >
              −
            </button>
            <div className="counter-center-info">
              <div className="item-main-text">FUEL HUMAN</div>
              <div className="counter-center-value">{humanFuel}</div>
            </div>
            <button
              type="button"
              className="counter-big-btn gold"
              onClick={() => setHumanFuel((v) => v + 1)}
              aria-label="Sumar HUMAN FUEL"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* ENDGAME */}
      <div
        style={{
          background: '#070733',
          border: endgameLevel ? '1px solid #451F66' : '1px solid rgba(237, 184, 36, 0.35)',
          borderRadius: '4px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div>
          <div className="item-main-text">ENDGAME *</div>
          <div className="item-sub-text">¿Qué ENDGAME fue el que se contó al final del match?</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
          {(['NVL3', 'NVL2', 'NVL1', 'NONE'] as const).map((lvl) => {
            const active = endgameLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => setEndgameLevel(lvl)}
                className="mono-tabular"
                style={{
                  padding: '10px 4px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: active
                    ? lvl === 'NONE'
                      ? 'rgba(239, 68, 68, 0.18)'
                      : 'rgba(16, 185, 129, 0.22)'
                    : '#0B0B3B',
                  border: active
                    ? `2px solid ${lvl === 'NONE' ? '#EF4444' : '#10B981'}`
                    : '1px solid #451F66',
                  color: active ? '#FFFFFF' : 'var(--nautilus-gray)',
                }}
              >
                {lvl}
              </button>
            );
          })}
        </div>
      </div>

      {/* MARCADORES OFICIALES EN PANTALLA */}
      <div
        style={{
          background: '#070733',
          border: '1px solid #451F66',
          borderRadius: '4px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824', letterSpacing: '0.6px' }}>
          MARCADOR DE TU ALIANZA EN PANTALLA
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span className="item-main-text" style={{ fontSize: '12px' }}>AUTO SCORE TOTAL *</span>
          <span className="item-sub-text">Puntaje que finaliza en pantalla de AUTÓNOMO de tu ALIANZA</span>
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={allianceAutoScore}
            onChange={(e) => setAllianceAutoScore(e.target.value)}
            placeholder="0"
            className="mono-tabular"
            style={{
              width: '100%',
              background: '#0B0B3B',
              border: '1px solid #451F66',
              borderRadius: '4px',
              padding: '10px 12px',
              color: '#FFFFFF',
              fontSize: '16px',
              fontWeight: 800,
              outline: 'none',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span className="item-main-text" style={{ fontSize: '12px' }}>TELE SCORE TOTAL *</span>
          <span className="item-sub-text">Puntaje que finaliza en pantalla de TELEOPERADO de tu ALIANZA</span>
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={allianceTeleScore}
            onChange={(e) => setAllianceTeleScore(e.target.value)}
            placeholder="0"
            className="mono-tabular"
            style={{
              width: '100%',
              background: '#0B0B3B',
              border: '1px solid #451F66',
              borderRadius: '4px',
              padding: '10px 12px',
              color: '#FFFFFF',
              fontSize: '16px',
              fontWeight: 800,
              outline: 'none',
            }}
          />
        </label>
      </div>

      {/* Validación / Error */}
      {showValidation && missingItems.length > 0 && (
        <div
          style={{
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.45)',
            borderRadius: '4px',
            padding: '10px 12px',
            fontSize: '12px',
            color: '#FCA5A5',
          }}
        >
          <strong>Faltan {missingItems.length} campos:</strong>{' '}
          {missingItems.map((m) => m.label).join(', ')}
        </div>
      )}

      {saveError && (
        <div
          style={{
            background: 'rgba(239, 68, 68, 0.16)',
            border: '1px solid #EF4444',
            borderRadius: '4px',
            padding: '10px 12px',
            fontSize: '12px',
            color: '#FCA5A5',
          }}
        >
          {saveError}
        </div>
      )}

      {/* Dock Inferior Fijo */}
      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'rgba(5, 5, 36, 0.96)',
          backdropFilter: 'blur(10px)',
          borderTop: '2px solid #451F66',
          padding: '10px 16px',
          zIndex: 80,
        }}
      >
        <div
          style={{
            maxWidth: '520px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '10px', color: 'var(--nautilus-gray)', fontWeight: 700 }}>
              ALIANZA {alliance === 'red' ? 'ROJA' : 'AZUL'} • FRC
            </span>
            <span className="mono-tabular" style={{ fontSize: '18px', fontWeight: 900, color: '#EDB824' }}>
              {totalAllianceScore} <span style={{ fontSize: '11px', fontWeight: 600, color: '#FFFFFF' }}>pts</span>
            </span>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saveState === 'saving'}
            style={{
              flex: 1,
              maxWidth: '240px',
              padding: '12px 16px',
              borderRadius: '4px',
              border: 'none',
              background:
                saveState === 'saved'
                  ? '#10B981'
                  : saveState === 'queued'
                    ? '#F59E0B'
                    : isFormComplete
                      ? '#EDB824'
                      : '#2D1B4E',
              color: isFormComplete || saveState === 'saved' || saveState === 'queued' ? '#070733' : '#9CA3AF',
              fontSize: '13px',
              fontWeight: 900,
              cursor: saveState === 'saving' ? 'wait' : 'pointer',
              letterSpacing: '0.4px',
            }}
          >
            {saveState === 'saving'
              ? 'GUARDANDO...'
              : saveState === 'saved'
                ? 'GUARDADO ✓'
                : saveState === 'queued'
                  ? 'EN COLA OFFLINE'
                  : 'GUARDAR MATCH FRC'}
          </button>
        </div>
      </div>
    </div>
  );
}
