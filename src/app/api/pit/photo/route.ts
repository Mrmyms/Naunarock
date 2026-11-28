import { NextResponse } from 'next/server';
import {
  appendRows,
  batchGetSheetRanges,
  ensureSheetWithHeaders,
  formatSheetRange,
  getSheetRows,
  invalidateEnsuredSheet,
  listSheetTitles,
} from '@/lib/googleSheets';
import {
  PIT_PHOTOS_SHEET_PREFIX,
  getPitPhotosSheetName,
  normalizeEventCode,
} from '@/lib/events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_CELL_CHARS = 45000;
const PIT_PHOTOS_HEADERS = [
  'Timestamp',
  'PHOTO_ID',
  'EQUIPO',
  'NOMBRE_ARCHIVO',
  'MIME_TYPE',
  'ETIQUETA',
  'PARTE',
  'TOTAL_PARTES',
  'TAMANO_BYTES',
  'DATA_CHUNK',
];

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      photoId,
      teamNumber,
      fileName,
      mimeType,
      caption,
      totalParts,
      startPart,
      sizeBytes,
      parts,
    } = body ?? {};

    if (typeof photoId !== 'string' || !photoId.trim()) {
      return NextResponse.json(
        { success: false, error: 'photoId inválido o faltante' },
        { status: 400 }
      );
    }

    if (!Array.isArray(parts) || parts.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Se requiere al menos un fragmento en parts' },
        { status: 400 }
      );
    }

    const totalPartsNum = Number(totalParts);
    const startPartNum = Number(startPart);
    if (
      !Number.isInteger(totalPartsNum) ||
      totalPartsNum < 1 ||
      !Number.isInteger(startPartNum) ||
      startPartNum < 1
    ) {
      return NextResponse.json(
        { success: false, error: 'totalParts y startPart deben ser enteros >= 1' },
        { status: 400 }
      );
    }

    for (const part of parts) {
      if (typeof part !== 'string' || part.length === 0 || part.length > MAX_CELL_CHARS + 3000) {
        return NextResponse.json(
          { success: false, error: 'Cada fragmento debe ser una cadena válida <= 48000 caracteres' },
          { status: 400 }
        );
      }
    }

    const eventCode = normalizeEventCode(body?.eventCode ?? body?.event);
    const photosSheet = getPitPhotosSheetName(eventCode);

    await ensureSheetWithHeaders(photosSheet, PIT_PHOTOS_HEADERS);

    const timestamp = new Date().toLocaleString('es-MX', { timeZone: 'America/Monterrey' });
    const cleanPhotoId = photoId.trim();

    const rows: (string | number)[][] = parts.map((part: string, idx: number) => [
      timestamp,
      cleanPhotoId,
      Number(teamNumber) || 0,
      String(fileName || 'photo'),
      String(mimeType || 'application/octet-stream'),
      String(caption || ''),
      startPartNum + idx,
      totalPartsNum,
      Number(sizeBytes) || 0,
      part,
    ]);

    // Usar RAW evita que fragmentos Base64 que inicien con '+' o '=' se evalúen como fórmulas
    try {
      await appendRows(photosSheet, rows, 'RAW');
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('Unable to parse range')) {
        invalidateEnsuredSheet(photosSheet);
        await ensureSheetWithHeaders(photosSheet, PIT_PHOTOS_HEADERS);
        await appendRows(photosSheet, rows, 'RAW');
      } else {
        throw err;
      }
    }

    return NextResponse.json({
      success: true,
      photoId: cleanPhotoId,
      eventCode,
      sheetName: photosSheet,
      partsSaved: rows.length,
    });
  } catch (error: any) {
    console.error('Error guardando foto de Pit en Sheets:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al guardar foto en Google Sheets' },
      { status: 500 }
    );
  }
}

type PhotoChunkMatch = {
  rowNum: number;
  part: number;
  totalParts: number;
  mimeType: string;
  fileName: string;
  chunk?: string;
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id')?.trim();
    const eventCode = normalizeEventCode(searchParams.get('event'));

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Se requiere el parámetro id' },
        { status: 400 }
      );
    }

    const titles = await listSheetTitles();
    const candidateSheets: string[] = [];

    if (eventCode) {
      const targetSheet = getPitPhotosSheetName(eventCode);
      if (titles.includes(targetSheet)) {
        candidateSheets.push(targetSheet);
      }
      if (titles.includes(PIT_PHOTOS_SHEET_PREFIX) && !candidateSheets.includes(PIT_PHOTOS_SHEET_PREFIX)) {
        candidateSheets.push(PIT_PHOTOS_SHEET_PREFIX);
      }
    } else {
      if (titles.includes(PIT_PHOTOS_SHEET_PREFIX)) {
        candidateSheets.push(PIT_PHOTOS_SHEET_PREFIX);
      }
      for (const title of titles) {
        if (title.startsWith(`${PIT_PHOTOS_SHEET_PREFIX}_`)) {
          candidateSheets.push(title);
        }
      }
    }

    let foundSheet: string | null = null;
    let matches: PhotoChunkMatch[] = [];

    for (const sheetName of candidateSheets) {
      const metaRows = await getSheetRows(sheetName, 'A2:I');
      const sheetMatches: PhotoChunkMatch[] = [];

      metaRows.forEach((row, idx) => {
        if (String(row[1] || '').trim() === id) {
          sheetMatches.push({
            rowNum: idx + 2,
            part: Number(row[6]) || 0,
            totalParts: Number(row[7]) || 1,
            mimeType: String(row[4] || 'application/octet-stream'),
            fileName: String(row[3] || 'photo'),
          });
        }
      });

      if (sheetMatches.length > 0) {
        foundSheet = sheetName;
        matches = sheetMatches;
        break;
      }
    }

    if (!foundSheet || matches.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Foto no encontrada' },
        { status: 404 }
      );
    }

    matches.sort((a, b) => a.rowNum - b.rowNum);

    // Agrupar filas contiguas para minimizar el número de rangos en batchGet
    const runs: { startRow: number; endRow: number; items: PhotoChunkMatch[] }[] = [];
    for (const item of matches) {
      const lastRun = runs[runs.length - 1];
      if (lastRun && item.rowNum === lastRun.endRow + 1) {
        lastRun.endRow = item.rowNum;
        lastRun.items.push(item);
      } else {
        runs.push({ startRow: item.rowNum, endRow: item.rowNum, items: [item] });
      }
    }

    const ranges = runs.map((r) => formatSheetRange(foundSheet!, `J${r.startRow}:J${r.endRow}`));
    const valueRanges = await batchGetSheetRanges(ranges);

    runs.forEach((run, runIdx) => {
      const values = valueRanges[runIdx]?.values || [];
      run.items.forEach((item, offset) => {
        item.chunk = String(values[offset]?.[0] ?? '');
      });
    });

    matches.sort((a, b) => a.part - b.part);

    const expectedTotal = matches[0].totalParts;
    if (matches.length < expectedTotal || matches.some((m) => !m.chunk)) {
      return NextResponse.json(
        { success: false, error: 'La foto está incompleta en Google Sheets' },
        { status: 500 }
      );
    }

    const base64Joined = matches.map((m) => m.chunk || '').join('');
    const buffer = Buffer.from(base64Joined, 'base64');
    const safeFileName = (matches[0].fileName || 'photo').replace(/["\\\r\n]/g, '_');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': matches[0].mimeType,
        'Content-Disposition': `inline; filename="${safeFileName}"`,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (error: any) {
    console.error('Error al leer foto de Pit:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al obtener la foto' },
      { status: 500 }
    );
  }
}
