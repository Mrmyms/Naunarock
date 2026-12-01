# NAUTILUS 4010 • Sistema de Scouting FTC & FRC

Aplicación web móvil de captura de datos en cancha (**Match Scouting**), inspección técnica en pits (**Pit Scouting**) y tablero de telemetría (**Dashboard**) para el equipo **Nautilus 4010** (temporada **FIRST Tech Challenge BIOBUZZ 2026-2027**, con esquema preparado para **FTC y FRC** multi-temporada).

## Stack Tecnológico

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript 5
- **Base de Datos**: Neon Serverless Postgres (`@neondatabase/serverless`)
- **Almacenamiento de Fotos**: Vercel Blob (`@vercel/blob`) cuando `BLOB_READ_WRITE_TOKEN` está configurado, con respaldo automático en Postgres (`BYTEA`)
- **Schedule / Eventos**: FTCScout GraphQL API (`https://api.ftcscout.org/graphql`)
- **Despliegue**: Vercel (`vercel.json`)

## Rutas y Módulos

| Ruta | Descripción |
| :--- | :--- |
| `/` | **Match Scouting**: captura por fases (`Autónomo`, `TeleOp`, `Endgame`), mapa SVG 6×6 interactivo (`A–E`), soporte para **múltiples eventos simultáneos** (FTCScout o manuales, con conmutación rápida y estación fija por evento), cálculo de puntos BIOBUZZ en vivo y **cola offline** en `localStorage` con idempotencia por `queueId`. |
| `/pit` | **Pit Scouting**: ficha técnica completa del robot por evento + subida de **múltiples fotos** comprimidas en cliente (JPEG máx. 1400px) en una sola petición binaria (`FormData`), con visor de registros guardados. |
| `/dashboard` | **Telemetría en vivo**: lectura desde Neon Postgres por evento o vista combinada `Todos`, KPIs generales y ranking de equipos por EPA neto promedio. |
| `/api/scout` | `POST`: valida/formatea y guarda el partido en `match_scouting` con `ON CONFLICT (queue_id) DO NOTHING` para evitar duplicados al reintentar cola offline. |
| `/api/data` | `GET`: consulta `match_scouting` por evento (`?event=<CODIGO>`, `?event=DEFAULT` o `?event=ALL`) y lista eventos detectados (`?listOnly=1`). Soporta filtros opcionales `program` (`FTC` \| `FRC` \| `ALL`) y `season`. |
| `/api/event` | `GET`: busca eventos y descarga matches desde FTCScout. |
| `/api/pit` | `GET` / `POST`: consulta y guarda fichas técnicas en `pit_scouting`, vinculando los `photoIds` en `pit_photos`. |
| `/api/pit/photo` | `POST` / `GET`: guarda fotos en Vercel Blob (o `BYTEA` en `pit_photos` como fallback) y las sirve o redirige por `?id=<PHOTO_ID>`. |

## Estructura en Neon Postgres (FRC + FTC, Multi-Evento)

Definida en [db/schema.sql](db/schema.sql):

- **`match_scouting`**: columnas fijas e indexadas (`program`, `season`, `event_code`, `match_number`, `team_number`, `alliance`, `queue_id`, puntajes y estatus) + `metrics` (`JSONB`) para las métricas específicas del juego de cada temporada.
- **`pit_scouting`**: ficha del robot (`program`, `season`, `event_code`, `team_number`, `chassis_type`, `weight_lb`, `preferred_role`, `notes`, `photo_ids`) + `specs` (`JSONB`).
- **`pit_photos`**: metadata de cada foto (`photo_id`, `pit_entry_id`, `program`, `season`, `event_code`, `team_number`, `caption`, `mime_type`, `size_bytes`) + `blob_url` (Vercel Blob) o `image_data` (`BYTEA` fallback).

Si no se selecciona ningún evento (`General` / `DEFAULT`), el campo `event_code` se guarda como `''`. También es posible abrir cualquier vista apuntando directamente a un evento: `/?event=MXMTY`, `/pit?event=MXMTY`, `/dashboard?event=MXMTY`.

## Resiliencia Offline en Arena

Si al guardar un partido en `/` no hay conexión a internet, ocurre un timeout (12 s) o el servidor responde con error `5xx`:
1. El registro se guarda automáticamente en `localStorage` (`nautilus_4010_scout_queue_v1`) conservando su `queueId`, marca de tiempo y código de evento original (`eventCode`).
2. El scouter puede avanzar al siguiente partido (o cambiar de evento) sin perder datos ni bloquear la captura.
3. Los partidos pendientes se sincronizan automáticamente al recuperar conexión (`online`) o manualmente desde el botón **`Cola (N)`** del header, con inserción idempotente en Postgres (`ON CONFLICT (queue_id) DO NOTHING`).

## Variables de Entorno

Configurar en `.env.local` (desarrollo, ej. con `vercel env pull .env.local`) o en Vercel (producción):

```env
DATABASE_URL=postgresql://...
# Opcional: si se conecta Vercel Blob desde Storage en Vercel
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...
```

## Desarrollo Local

```bash
npm install
npm run db:init   # Crea tablas e índices en Neon (también se auto-asegura en frío)
npm run dev
```

Validación de tipos y build de producción:

```bash
npx tsc --noEmit
npm run build
```
