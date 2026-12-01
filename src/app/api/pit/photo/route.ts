import { put } from '@vercel/blob';
import { NextResponse } from 'next/server';
import {
  ensureDatabaseSchema,
  getSql,
  normalizeProgram,
  normalizeSeason,
} from '@/lib/db';
import { normalizeEventCode } from '@/lib/events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

function inferExtension(mimeType: string, fileName: string): string {
  const fromName = fileName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromName && fromName.length <= 5) return fromName;
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  return 'jpg';
}

export async function POST(request: Request) {
  try {
    await ensureDatabaseSchema();
    const sql = getSql();

    const contentType = request.headers.get('content-type') || '';

    let cleanPhotoId = '';
    let eventCode = '';
    let program: 'FTC' | 'FRC' = 'FTC';
    let season = 2026;
    let teamNumber = 0;
    let fileName = 'photo.jpg';
    let mimeType = 'image/jpeg';
    let caption = '';
    let buffer: Buffer | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      cleanPhotoId = String(formData.get('photoId') ?? '').trim();
      eventCode = normalizeEventCode(String(formData.get('eventCode') ?? formData.get('event') ?? ''));
      program = normalizeProgram(String(formData.get('program') ?? ''));
      season = normalizeSeason(formData.get('season'));
      teamNumber = Number(formData.get('teamNumber') ?? 0) || 0;
      caption = String(formData.get('caption') ?? '');

      if (!(file instanceof File)) {
        return NextResponse.json(
          { success: false, error: 'Se requiere el archivo en el campo file' },
          { status: 400 }
        );
      }

      fileName = file.name || 'photo.jpg';
      mimeType = file.type || 'image/jpeg';
      buffer = Buffer.from(await file.arrayBuffer());
    } else {
      const body = await request.json();
      cleanPhotoId = typeof body?.photoId === 'string' ? body.photoId.trim() : '';
      eventCode = normalizeEventCode(body?.eventCode ?? body?.event);
      program = normalizeProgram(body?.program);
      season = normalizeSeason(body?.season);
      teamNumber = Number(body?.teamNumber ?? 0) || 0;
      fileName = String(body?.fileName || 'photo.jpg');
      mimeType = String(body?.mimeType || 'image/jpeg');
      caption = String(body?.caption || '');

      const base64Str =
        typeof body?.base64 === 'string'
          ? body.base64
          : Array.isArray(body?.parts)
            ? body.parts.join('')
            : '';

      if (base64Str) {
        buffer = Buffer.from(base64Str, 'base64');
      }
    }

    if (!cleanPhotoId) {
      return NextResponse.json(
        { success: false, error: 'photoId inválido o faltante' },
        { status: 400 }
      );
    }

    if (!buffer || buffer.length === 0) {
      return NextResponse.json(
        { success: false, error: 'La imagen está vacía o es inválida' },
        { status: 400 }
      );
    }

    if (buffer.length > MAX_PHOTO_BYTES) {
      return NextResponse.json(
        { success: false, error: 'La foto excede el límite máximo de 10 MB' },
        { status: 400 }
      );
    }

    const sizeBytes = buffer.length;
    const hasBlobToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());

    let blobUrl: string | null = null;
    if (hasBlobToken) {
      const ext = inferExtension(mimeType, fileName);
      const pathname = `pit-photos/${program.toLowerCase()}/${season}/${eventCode || 'general'}/${cleanPhotoId}.${ext}`;
      const blob = await put(pathname, buffer, {
        access: 'public',
        contentType: mimeType,
        addRandomSuffix: false,
      });
      blobUrl = blob.url;
    }

    const base64Payload = blobUrl ? null : buffer.toString('base64');

    await sql`
      INSERT INTO pit_photos (
        photo_id,
        program,
        season,
        event_code,
        team_number,
        file_name,
        mime_type,
        caption,
        size_bytes,
        blob_url,
        image_data
      )
      VALUES (
        ${cleanPhotoId},
        ${program},
        ${season},
        ${eventCode},
        ${teamNumber},
        ${fileName},
        ${mimeType},
        ${caption},
        ${sizeBytes},
        ${blobUrl},
        CASE
          WHEN ${base64Payload}::text IS NULL THEN NULL
          ELSE decode(${base64Payload}::text, 'base64')
        END
      )
      ON CONFLICT (photo_id) DO UPDATE SET
        program = EXCLUDED.program,
        season = EXCLUDED.season,
        event_code = EXCLUDED.event_code,
        team_number = EXCLUDED.team_number,
        file_name = EXCLUDED.file_name,
        mime_type = EXCLUDED.mime_type,
        caption = EXCLUDED.caption,
        size_bytes = EXCLUDED.size_bytes,
        blob_url = EXCLUDED.blob_url,
        image_data = EXCLUDED.image_data
    `;

    return NextResponse.json({
      success: true,
      photoId: cleanPhotoId,
      eventCode,
      storage: blobUrl ? 'vercel-blob' : 'neon-bytea',
      blobUrl,
    });
  } catch (error: any) {
    console.error('Error guardando foto de Pit:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error al guardar la foto' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    await ensureDatabaseSchema();
    const sql = getSql();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id')?.trim();

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Se requiere el parámetro id' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT
        photo_id,
        file_name,
        mime_type,
        blob_url,
        encode(image_data, 'base64') AS image_base64
      FROM pit_photos
      WHERE photo_id = ${id}
      LIMIT 1
    `;

    const row = rows[0];
    if (!row) {
      return NextResponse.json(
        { success: false, error: 'Foto no encontrada' },
        { status: 404 }
      );
    }

    if (row.blob_url) {
      return NextResponse.redirect(String(row.blob_url), {
        status: 307,
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    if (!row.image_base64) {
      return NextResponse.json(
        { success: false, error: 'Contenido de la foto no disponible' },
        { status: 404 }
      );
    }

    const buffer = Buffer.from(String(row.image_base64), 'base64');
    const safeFileName = String(row.file_name || 'photo.jpg').replace(/["\\\r\n]/g, '_');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': String(row.mime_type || 'image/jpeg'),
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
