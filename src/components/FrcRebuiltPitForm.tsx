'use client';

import React, { useEffect, useState } from 'react';

const MAX_PHOTO_DIMENSION = 1400;
const PHOTO_JPEG_QUALITY = 0.78;
const SCOUTER_STORAGE_KEY = 'nautilus_4010_scouter_v1';

const FRC_CHASSIS = ['Swerve', 'Tank (WCD 6WD/8WD)', 'Mecanum', 'Otro'] as const;
const FRC_WIRING = ['Limpio', 'Regular', 'Riesgoso'] as const;
const FRC_INTAKE = ['Suelo (Ground)', 'Human / Chute', 'Ambos', 'Sin Intake'] as const;
const FRC_CAPACITY = ['1–2 FUEL', '3–5 FUEL', '6+ (Hopper / Tolva)'] as const;
const FRC_SHOOTER = ['Torreta', 'Hood ajustable', 'Fijo', 'Dumper (de cerca)', 'No dispara'] as const;
const FRC_CLIMB_LEVELS = ['NVL3', 'NVL2', 'NVL1', 'NONE'] as const;
const FRC_CLIMB_TIMES = ['< 5s', '5 - 10s', '> 10s'] as const;
const FRC_VISION = ['Limelight / PhotonVision (AprilTags)', 'Odometría Swerve / Encoders', 'Sin sensores'] as const;
const FRC_ROLES = ['Shooter principal', 'Glotón / Alimentador', 'Soporte + Climb NVL3', 'Defensa'] as const;
const FRC_DRIVER_HOURS = ['< 5 horas', '5 - 15 horas', '> 15 horas'] as const;
const FRC_PHOTO_CAPTIONS = [
  'Vista General',
  'Intake',
  'Shooter / Torreta',
  'Escalador (Climb)',
  'Chasis / Swerve',
  'Electrónica',
] as const;

type PendingPhoto = {
  localId: string;
  file: File;
  previewUrl: string;
  caption: string;
};

type FrcPitEntry = {
  id: number;
  _eventCode?: string;
  EQUIPO?: number;
  NOMBRE_EQUIPO?: string;
  SCOUT?: string;
  CHASIS?: string;
  PESO_LB?: number | string;
  PASA_TRENCH?: boolean;
  CABLEADO?: string;
  INTAKE?: string;
  CAPACIDAD?: string;
  SHOOTER?: string;
  GLOTON?: boolean;
  CLIMB_MAX?: string;
  CLIMB_TIEMPO?: string;
  ZONAS_AUTO?: string;
  AUTO_NVL1?: boolean;
  AUTO_MEDIA_CANCHA?: boolean;
  ROL_PREFERIDO?: string;
  NOTAS?: string;
  photoIds?: string[];
};

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

async function compressPhoto(file: File): Promise<{ blob: Blob; fileName: string; mimeType: string }> {
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
        image.src = objectUrl;
      });
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (srcW > 0 && srcH > 0) {
        const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const blob = await canvasToBlob(canvas, PHOTO_JPEG_QUALITY);
          if (blob) {
            const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
            return { blob, fileName: `${base}.jpg`, mimeType: 'image/jpeg' };
          }
        }
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // fallback original file
  }
  return { blob: file, fileName: file.name || 'photo.jpg', mimeType: file.type || 'image/jpeg' };
}

function ChipGroup({
  options,
  value,
  onChange,
  cols = 2,
}: {
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  cols?: number;
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: '6px' }}>
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            style={{
              padding: '9px 8px',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: active ? 800 : 600,
              cursor: 'pointer',
              background: active ? 'rgba(237, 184, 36, 0.18)' : '#0B0B3B',
              border: active ? '2px solid #EDB824' : '1px solid #451F66',
              color: active ? '#EDB824' : '#D1D5DB',
              textAlign: 'center',
            }}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

function BoolPill({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
      <span className="item-main-text" style={{ fontSize: '12px' }}>{label}</span>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button
          type="button"
          onClick={() => onChange(true)}
          style={{
            padding: '6px 12px',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: 800,
            cursor: 'pointer',
            background: value ? 'rgba(16, 185, 129, 0.22)' : '#0B0B3B',
            border: value ? '2px solid #10B981' : '1px solid #451F66',
            color: value ? '#10B981' : 'var(--nautilus-gray)',
          }}
        >
          SI
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          style={{
            padding: '6px 12px',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: 800,
            cursor: 'pointer',
            background: !value ? 'rgba(239, 68, 68, 0.18)' : '#0B0B3B',
            border: !value ? '2px solid #EF4444' : '1px solid #451F66',
            color: !value ? '#FCA5A5' : 'var(--nautilus-gray)',
          }}
        >
          NO
        </button>
      </div>
    </div>
  );
}

export default function FrcRebuiltPitForm({
  activeEventCode,
  activeEventLabel,
}: {
  activeEventCode: string;
  activeEventLabel: string;
}) {
  const [viewMode, setViewMode] = useState<'form' | 'saved'>('form');
  const [teamNumber, setTeamNumber] = useState('');
  const [teamName, setTeamName] = useState('');
  const [scouter, setScouter] = useState('');
  const [chassisType, setChassisType] = useState<string>('Swerve');
  const [weight, setWeight] = useState('');
  const [passesTrench, setPassesTrench] = useState(true);
  const [wiringQuality, setWiringQuality] = useState<string>('Limpio');

  const [intakeType, setIntakeType] = useState<string>('Suelo (Ground)');
  const [fuelCapacity, setFuelCapacity] = useState<string>('6+ (Hopper / Tolva)');
  const [shooterMech, setShooterMech] = useState<string>('Torreta');
  const [isGloton, setIsGloton] = useState(false);

  const [maxClimbLevel, setMaxClimbLevel] = useState<string>('NVL3');
  const [climbTime, setClimbTime] = useState<string>('5 - 10s');

  const [autoZones, setAutoZones] = useState<string[]>(['A', 'B', 'C']);
  const [autoNvl1, setAutoNvl1] = useState(false);
  const [autoCrossMidfield, setAutoCrossMidfield] = useState(false);
  const [sensorsVision, setSensorsVision] = useState<string[]>(['Limelight / PhotonVision (AprilTags)']);

  const [preferredRole, setPreferredRole] = useState<string>('Shooter principal');
  const [driverHours, setDriverHours] = useState<string>('5 - 15 horas');
  const [notes, setNotes] = useState('');

  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [savedEntries, setSavedEntries] = useState<FrcPitEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SCOUTER_STORAGE_KEY);
      if (saved) setScouter(saved);
    } catch {
      // ignore
    }
  }, []);

  const fetchEntries = async () => {
    setLoadingEntries(true);
    try {
      const evParam = activeEventCode ? encodeURIComponent(activeEventCode) : 'DEFAULT';
      const res = await fetch(`/api/pit?program=FRC&season=2026&event=${evParam}`);
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.entries)) {
        setSavedEntries(json.entries);
      }
    } catch {
      // ignore
    } finally {
      setLoadingEntries(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'saved') {
      void fetchEntries();
    }
  }, [viewMode, activeEventCode]);

  const toggleMulti = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files) return;
    const added: PendingPhoto[] = Array.from(files).map((file, i) => ({
      localId: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      caption: FRC_PHOTO_CAPTIONS[Math.min(photos.length + i, FRC_PHOTO_CAPTIONS.length - 1)],
    }));
    setPhotos((prev) => [...prev, ...added]);
  };

  const handleSave = async () => {
    const teamNum = parseInt(teamNumber, 10);
    if (!Number.isFinite(teamNum) || teamNum <= 0) {
      setErrorMsg('Ingresa un número de equipo válido.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      if (scouter.trim()) {
        localStorage.setItem(SCOUTER_STORAGE_KEY, scouter.trim());
      }

      const uploadedIds: string[] = [];
      for (const p of photos) {
        const photoId = `frc_pit_${teamNum}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const prepared = await compressPhoto(p.file);
        const fd = new FormData();
        fd.append('file', prepared.blob, prepared.fileName);
        fd.append('photoId', photoId);
        fd.append('program', 'FRC');
        fd.append('season', '2026');
        fd.append('eventCode', activeEventCode);
        fd.append('teamNumber', String(teamNum));
        fd.append('caption', p.caption);

        const upRes = await fetch('/api/pit/photo', { method: 'POST', body: fd });
        const upJson = await upRes.json().catch(() => ({}));
        if (!upRes.ok || !upJson?.success) {
          throw new Error(upJson?.error || `Error subiendo foto ${p.caption}`);
        }
        uploadedIds.push(photoId);
      }

      const res = await fetch('/api/pit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          program: 'FRC',
          season: 2026,
          eventCode: activeEventCode,
          teamNumber: teamNum,
          teamName: teamName.trim(),
          scouter: scouter.trim() || 'Scouter 4010',
          chassisType,
          weight,
          passesTrench,
          wiringQuality,
          intakeType,
          fuelCapacity,
          shooterMech,
          isGloton,
          maxClimbLevel,
          climbTime: maxClimbLevel === 'NONE' ? '' : climbTime,
          autoZones,
          autoNvl1,
          autoCrossMidfield,
          sensorsVision,
          preferredRole,
          driverHours,
          notes: notes.trim(),
          photoIds: uploadedIds,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Error guardando Pit Scouting FRC');
      }

      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPhotos([]);
      setTeamNumber('');
      setTeamName('');
      setNotes('');
      setStatusMsg(`Equipo #${teamNum} guardado en Pit FRC (${activeEventLabel}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error guardando Pit Scouting');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingBottom: '36px' }}>
      {/* Sub-navegación Capturar / Guardados */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        <button
          type="button"
          onClick={() => setViewMode('form')}
          style={{
            padding: '9px',
            borderRadius: '4px',
            border: viewMode === 'form' ? '1px solid #EDB824' : '1px solid #451F66',
            background: viewMode === 'form' ? '#451F66' : '#070733',
            color: viewMode === 'form' ? '#EDB824' : 'var(--nautilus-gray)',
            fontSize: '12px',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Capturar Pit FRC
        </button>
        <button
          type="button"
          onClick={() => setViewMode('saved')}
          style={{
            padding: '9px',
            borderRadius: '4px',
            border: viewMode === 'saved' ? '1px solid #EDB824' : '1px solid #451F66',
            background: viewMode === 'saved' ? '#451F66' : '#070733',
            color: viewMode === 'saved' ? '#EDB824' : 'var(--nautilus-gray)',
            fontSize: '12px',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Equipos FRC ({savedEntries.length})
        </button>
      </div>

      {viewMode === 'saved' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {loadingEntries ? (
            <div style={{ textAlign: 'center', padding: '24px', color: 'var(--nautilus-gray)', fontSize: '13px' }}>
              Cargando fichas FRC...
            </div>
          ) : savedEntries.length === 0 ? (
            <div
              style={{
                background: '#070733',
                border: '1px solid #451F66',
                borderRadius: '4px',
                padding: '20px',
                textAlign: 'center',
                color: 'var(--nautilus-gray)',
                fontSize: '13px',
              }}
            >
              No hay fichas FRC guardadas para {activeEventLabel}.
            </div>
          ) : (
            savedEntries.map((entry) => (
              <div
                key={entry.id}
                style={{
                  background: '#070733',
                  border: '1px solid #451F66',
                  borderRadius: '4px',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono-tabular" style={{ fontSize: '15px', fontWeight: 900, color: '#EDB824' }}>
                    #{entry.EQUIPO} {entry.NOMBRE_EQUIPO ? `• ${entry.NOMBRE_EQUIPO}` : ''}
                  </span>
                  <span style={{ fontSize: '11px', color: '#10B981', fontWeight: 800 }}>
                    {entry.CLIMB_MAX || 'NONE'}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#D1D5DB' }}>
                  {entry.CHASIS} • {entry.SHOOTER} • {entry.INTAKE} • {entry.CAPACIDAD}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--nautilus-gray)' }}>
                  Glotón: {entry.GLOTON ? 'SI' : 'NO'} • Auto NVL1: {entry.AUTO_NVL1 ? 'SI' : 'NO'} • Zonas: {entry.ZONAS_AUTO || '—'}
                </div>
                {entry.NOTAS && (
                  <div style={{ fontSize: '11px', color: '#9CA3AF', fontStyle: 'italic' }}>{entry.NOTAS}</div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {/* Identificación */}
          <div style={{ background: '#070733', border: '1px solid #451F66', borderRadius: '4px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824', letterSpacing: '0.6px' }}>
              PIT SCOUTING FRC 2026 • REBUILT
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="item-main-text" style={{ fontSize: '12px' }}>Equipo *</span>
                <input
                  type="number"
                  min={1}
                  value={teamNumber}
                  onChange={(e) => setTeamNumber(e.target.value)}
                  placeholder="4010"
                  className="mono-tabular"
                  style={{ background: '#0B0B3B', border: '1px solid #451F66', borderRadius: '4px', padding: '9px', color: '#FFF', fontWeight: 800 }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="item-main-text" style={{ fontSize: '12px' }}>Nombre del equipo</span>
                <input
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Nautilus"
                  style={{ background: '#0B0B3B', border: '1px solid #451F66', borderRadius: '4px', padding: '9px', color: '#FFF' }}
                />
              </label>
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span className="item-main-text" style={{ fontSize: '12px' }}>¿Quién inspecciona?</span>
              <input
                type="text"
                value={scouter}
                onChange={(e) => setScouter(e.target.value)}
                placeholder="Tu nombre"
                style={{ background: '#0B0B3B', border: '1px solid #451F66', borderRadius: '4px', padding: '9px', color: '#FFF' }}
              />
            </label>
          </div>

          {/* Hardware y Chasis */}
          <div style={{ background: '#070733', border: '1px solid #451F66', borderRadius: '4px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824' }}>HARDWARE Y CHASIS</div>
            <ChipGroup options={FRC_CHASSIS} value={chassisType} onChange={setChassisType} cols={2} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', alignItems: 'end' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="item-main-text" style={{ fontSize: '12px' }}>Peso (lb)</span>
                <input
                  type="number"
                  step="0.5"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="115"
                  className="mono-tabular"
                  style={{ background: '#0B0B3B', border: '1px solid #451F66', borderRadius: '4px', padding: '9px', color: '#FFF' }}
                />
              </label>
              <div style={{ paddingBottom: '6px' }}>
                <BoolPill label="¿Pasa Trench?" value={passesTrench} onChange={setPassesTrench} />
              </div>
            </div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Cableado / Construcción</div>
              <ChipGroup options={FRC_WIRING} value={wiringQuality} onChange={setWiringQuality} cols={3} />
            </div>
          </div>

          {/* Mecanismos REBUILT */}
          <div style={{ background: '#070733', border: '1px solid #451F66', borderRadius: '4px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824' }}>MECANISMOS REBUILT (FUEL &amp; HUB)</div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Tipo de Intake</div>
              <ChipGroup options={FRC_INTAKE} value={intakeType} onChange={setIntakeType} cols={2} />
            </div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Capacidad de FUEL</div>
              <ChipGroup options={FRC_CAPACITY} value={fuelCapacity} onChange={setFuelCapacity} cols={3} />
            </div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Shooter al HUB</div>
              <ChipGroup options={FRC_SHOOTER} value={shooterMech} onChange={setShooterMech} cols={2} />
            </div>
            <BoolPill label="¿Es Glotón (dispara mientras carga)?" value={isGloton} onChange={setIsGloton} />
          </div>

          {/* Torre / Endgame */}
          <div style={{ background: '#070733', border: '1px solid #451F66', borderRadius: '4px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824' }}>TORRE / ENDGAME</div>
            <ChipGroup options={FRC_CLIMB_LEVELS} value={maxClimbLevel} onChange={setMaxClimbLevel} cols={4} />
            {maxClimbLevel !== 'NONE' && (
              <div>
                <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Tiempo estimado de Climb</div>
                <ChipGroup options={FRC_CLIMB_TIMES} value={climbTime} onChange={setClimbTime} cols={3} />
              </div>
            )}
          </div>

          {/* Autónomo y Visión */}
          <div style={{ background: '#070733', border: '1px solid #451F66', borderRadius: '4px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824' }}>AUTÓNOMO Y VISIÓN</div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Zonas de inicio programadas</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {(['A', 'B', 'C'] as const).map((z) => {
                  const active = autoZones.includes(z);
                  return (
                    <button
                      key={z}
                      type="button"
                      onClick={() => toggleMulti(autoZones, setAutoZones, z)}
                      className="mono-tabular"
                      style={{
                        padding: '10px',
                        borderRadius: '4px',
                        fontWeight: 900,
                        cursor: 'pointer',
                        background: active ? 'rgba(237, 184, 36, 0.2)' : '#0B0B3B',
                        border: active ? '2px solid #EDB824' : '1px solid #451F66',
                        color: active ? '#EDB824' : '#9CA3AF',
                      }}
                    >
                      {z}
                    </button>
                  );
                })}
              </div>
            </div>
            <BoolPill label="¿Hace AUTO NVL1 (+15 pts)?" value={autoNvl1} onChange={setAutoNvl1} />
            <BoolPill label="¿Cruza media cancha en Auto?" value={autoCrossMidfield} onChange={setAutoCrossMidfield} />
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Visión / Localización</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {FRC_VISION.map((v) => {
                  const active = sensorsVision.includes(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => toggleMulti(sensorsVision, setSensorsVision, v)}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '4px',
                        fontSize: '12px',
                        fontWeight: active ? 800 : 600,
                        textAlign: 'left',
                        cursor: 'pointer',
                        background: active ? 'rgba(237, 184, 36, 0.16)' : '#0B0B3B',
                        border: active ? '2px solid #EDB824' : '1px solid #451F66',
                        color: active ? '#EDB824' : '#D1D5DB',
                      }}
                    >
                      {v}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Estrategia, Notas y Fotos */}
          <div style={{ background: '#070733', border: '1px solid #451F66', borderRadius: '4px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#EDB824' }}>ESTRATEGIA Y FOTOS</div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Rol preferido</div>
              <ChipGroup options={FRC_ROLES} value={preferredRole} onChange={setPreferredRole} cols={2} />
            </div>
            <div>
              <div className="item-main-text" style={{ fontSize: '12px', marginBottom: '6px' }}>Horas de práctica Drive Team</div>
              <ChipGroup options={FRC_DRIVER_HOURS} value={driverHours} onChange={setDriverHours} cols={3} />
            </div>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas tácticas, debilidades, compatibilidad..."
              style={{
                width: '100%',
                background: '#0B0B3B',
                border: '1px solid #451F66',
                borderRadius: '4px',
                padding: '9px',
                color: '#FFF',
                fontSize: '12px',
                resize: 'vertical',
              }}
            />
            <label
              style={{
                display: 'block',
                textAlign: 'center',
                padding: '10px',
                borderRadius: '4px',
                border: '1px dashed #EDB824',
                background: 'rgba(237, 184, 36, 0.08)',
                color: '#EDB824',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              + Agregar Fotos del Robot ({photos.length})
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => handleFilesSelected(e.target.files)}
                style={{ display: 'none' }}
              />
            </label>
            {photos.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {photos.map((p) => (
                  <div
                    key={p.localId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: '#0B0B3B',
                      border: '1px solid #451F66',
                      borderRadius: '4px',
                      padding: '6px',
                    }}
                  >
                    <img src={p.previewUrl} alt={p.caption} style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '3px' }} />
                    <select
                      value={p.caption}
                      onChange={(e) =>
                        setPhotos((prev) =>
                          prev.map((x) => (x.localId === p.localId ? { ...x, caption: e.target.value } : x))
                        )
                      }
                      style={{
                        flex: 1,
                        background: '#070733',
                        border: '1px solid #451F66',
                        borderRadius: '4px',
                        padding: '6px',
                        color: '#FFF',
                        fontSize: '12px',
                      }}
                    >
                      {FRC_PHOTO_CAPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(p.previewUrl);
                        setPhotos((prev) => prev.filter((x) => x.localId !== p.localId));
                      }}
                      style={{
                        background: 'rgba(239,68,68,0.2)',
                        border: '1px solid #EF4444',
                        color: '#FCA5A5',
                        borderRadius: '4px',
                        padding: '4px 8px',
                        cursor: 'pointer',
                        fontSize: '11px',
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div style={{ background: 'rgba(239,68,68,0.16)', border: '1px solid #EF4444', borderRadius: '4px', padding: '10px', color: '#FCA5A5', fontSize: '12px' }}>
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div style={{ background: 'rgba(16,185,129,0.16)', border: '1px solid #10B981', borderRadius: '4px', padding: '10px', color: '#10B981', fontSize: '12px', fontWeight: 700 }}>
              {statusMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '13px',
              borderRadius: '4px',
              border: 'none',
              background: '#EDB824',
              color: '#070733',
              fontSize: '14px',
              fontWeight: 900,
              cursor: saving ? 'wait' : 'pointer',
            }}
          >
            {saving ? 'GUARDANDO PIT FRC...' : 'GUARDAR PIT FRC'}
          </button>
        </>
      )}
    </div>
  );
}
