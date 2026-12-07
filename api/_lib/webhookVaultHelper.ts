/**
 * Shared Serverless Helper for LINE Messaging API & WhatsApp Cloud API Webhooks
 * Runs exclusively on the Server / Serverless Function environment (/api/*).
 * Handles:
 *  - Timing-safe HMAC signature verification
 *  - SSRF-safe media download URL validation
 *  - Automatic matching of incoming documents to student folders via Access Code or Student Name
 *  - Direct upload to Supabase Storage ('siswa-files') & metadata insert into 'student_files'
 */

import crypto from 'crypto';

export interface ServerlessRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[]>;
}

export interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (data: unknown) => void;
  send: (body: string) => void;
  setHeader: (name: string, value: string) => void;
}

export interface SupabaseFolderRow {
  id: string;
  student_name: string;
  class_name?: string;
  folder_access_code: string;
  updated_at?: string;
}

export interface FolderMatchResult {
  folder: SupabaseFolderRow;
  matchedBy: 'access_code' | 'student_name' | 'fallback_latest';
}

export function getSupabaseServerConfig() {
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '');
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  const bucket = process.env.VITE_SUPABASE_BUCKET || process.env.SUPABASE_BUCKET || 'siswa-files';

  return {
    supabaseUrl,
    serviceKey,
    bucket,
    isConfigured: Boolean(supabaseUrl && serviceKey),
  };
}

export function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [key, val] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(val) ? val[0] || '' : val || '';
    }
  }
  return '';
}

export function verifyHmacSha256Base64(rawBody: string, signature: string, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyMetaSha256Hex(rawBody: string, signatureHeader: string, appSecret: string): boolean {
  if (!signatureHeader || !appSecret) return false;
  const normalized = signatureHeader.startsWith('sha256=')
    ? signatureHeader.slice(7)
    : signatureHeader;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(normalized, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Prevents SSRF when downloading media URLs provided by Meta Graph API.
 */
export function isAllowedMetaMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'lookaside.fbsbx.com' ||
      host.endsWith('.fbsbx.com') ||
      host.endsWith('.whatsapp.net') ||
      host.endsWith('.fbcdn.net') ||
      host === 'graph.facebook.com'
    );
  } catch {
    return false;
  }
}

export function sanitizeStorageFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() || `dokumen_${Date.now()}`;
  const cleaned = base.replace(/\.\./g, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || `dokumen_${Date.now()}`;
}

export function classifyExtensionAndCategory(fileName: string, mimeType: string) {
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';
  const mime = (mimeType || '').toLowerCase();

  let category = 'other';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'].includes(ext) || mime.startsWith('image/')) {
    category = 'image';
  } else if (ext === 'pdf' || mime === 'application/pdf') {
    category = 'pdf';
  } else if (['doc', 'docx'].includes(ext) || mime.includes('wordprocessingml') || mime.includes('msword')) {
    category = 'word';
  } else if (['xls', 'xlsx', 'csv'].includes(ext) || mime.includes('spreadsheetml') || mime.includes('ms-excel')) {
    category = 'excel';
  } else if (['ppt', 'pptx'].includes(ext) || mime.includes('presentationml')) {
    category = 'powerpoint';
  } else if (['txt', 'md', 'json', 'log'].includes(ext) || mime.startsWith('text/')) {
    category = 'text';
  } else if (['mp4', 'mov', 'webm'].includes(ext) || mime.startsWith('video/')) {
    category = 'video';
  } else if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext) || mime.startsWith('audio/')) {
    category = 'audio';
  } else if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext) || mime.includes('zip')) {
    category = 'archive';
  }

  return { extension: ext, category };
}

/**
 * Resolves the target student folder from Supabase by checking:
 * 1) Folder access code inside caption, filename, or hints (e.g. "BUDI-2026")
 * 2) Student name inside caption, filename, or sender display name
 * 3) Fallback to most recently updated student folder
 */
export async function resolveStudentFolder(
  supabaseUrl: string,
  serviceKey: string,
  hints: {
    textHints?: Array<string | undefined>;
    senderName?: string;
    fileName?: string;
  }
): Promise<FolderMatchResult> {
  const dbHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
  };

  const folderRes = await fetch(
    `${supabaseUrl}/rest/v1/student_folders?select=id,student_name,class_name,folder_access_code,updated_at&order=updated_at.desc`,
    { headers: dbHeaders }
  );

  if (!folderRes.ok) {
    throw new Error(`Gagal membaca daftar folder siswa: ${folderRes.statusText}`);
  }

  const folders: SupabaseFolderRow[] = await folderRes.json();
  if (!folders || folders.length === 0) {
    throw new Error('Belum ada folder siswa di database Supabase.');
  }

  const combinedUpper = [
    ...(hints.textHints || []),
    hints.fileName || '',
    hints.senderName || '',
  ]
    .filter(Boolean)
    .join(' ')
    .toUpperCase();

  // 1. Match by folder_access_code (exact code token presence)
  for (const folder of folders) {
    const code = (folder.folder_access_code || '').trim().toUpperCase();
    if (code.length >= 4 && combinedUpper.includes(code)) {
      return { folder, matchedBy: 'access_code' };
    }
  }

  // 2. Match by student_name (full name or meaningful tokens >= 3 chars)
  const combinedLower = combinedUpper.toLowerCase();
  for (const folder of folders) {
    const fullName = (folder.student_name || '').trim().toLowerCase();
    if (fullName.length >= 3 && combinedLower.includes(fullName)) {
      return { folder, matchedBy: 'student_name' };
    }
  }

  // Try token-level matching (e.g., first name "Budi" in "Budi_Ijazah.pdf")
  for (const folder of folders) {
    const tokens = (folder.student_name || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (tokens.some((t) => combinedLower.includes(t))) {
      return { folder, matchedBy: 'student_name' };
    }
  }

  // 3. Fallback to most recently updated folder
  return { folder: folders[0], matchedBy: 'fallback_latest' };
}

export async function saveWebhookFileToSupabase(params: {
  supabaseUrl: string;
  serviceKey: string;
  bucket: string;
  folder: SupabaseFolderRow;
  matchedBy: FolderMatchResult['matchedBy'];
  source: 'whatsapp' | 'line';
  rawFileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
  description: string;
}) {
  const {
    supabaseUrl,
    serviceKey,
    bucket,
    folder,
    matchedBy,
    source,
    rawFileName,
    mimeType,
    buffer,
    description,
  } = params;

  const dbHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
  };

  const cleanFileName = sanitizeStorageFileName(rawFileName);
  const storageKey = `${source}/${folder.id}/${Date.now()}_${cleanFileName}`;
  if (storageKey.includes('..')) {
    throw new Error('Storage key tidak valid.');
  }

  // 1. Upload binary to Supabase Storage bucket ('siswa-files')
  const uploadRes = await fetch(
    `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${storageKey}`,
    {
      method: 'POST',
      headers: {
        ...dbHeaders,
        'Content-Type': mimeType || 'application/octet-stream',
      },
      body: buffer,
    }
  );

  if (!uploadRes.ok) {
    throw new Error(`Upload ke Supabase Storage (${bucket}) gagal: ${uploadRes.statusText}`);
  }

  const publicUrl = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${storageKey}`;
  const { extension, category } = classifyExtensionAndCategory(cleanFileName, mimeType);
  const prefix = source === 'whatsapp' ? 'WA' : 'LINE';
  const fileCode = `${prefix}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const now = new Date().toISOString();

  const matchNote =
    matchedBy === 'access_code'
      ? 'Cocok via Kode Akses'
      : matchedBy === 'student_name'
      ? 'Cocok via Nama Siswa'
      : 'Folder Terbaru';

  // 2. Insert record into student_files table
  const insertRes = await fetch(`${supabaseUrl}/rest/v1/student_files`, {
    method: 'POST',
    headers: {
      ...dbHeaders,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      id: `file_${source}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      folder_id: folder.id,
      file_access_code: fileCode,
      file_name: cleanFileName,
      file_size: buffer.byteLength,
      mime_type: mimeType || 'application/octet-stream',
      extension,
      category,
      source,
      description: `${description} · [${matchNote}]`,
      storage_key: storageKey,
      public_url: publicUrl,
      uploaded_at: now,
      download_count: 0,
    }),
  });

  if (!insertRes.ok) {
    throw new Error(`Simpan metadata ke student_files gagal: ${insertRes.statusText}`);
  }

  // 3. Touch folder updated_at so connected web clients sync via Realtime
  await fetch(
    `${supabaseUrl}/rest/v1/student_folders?id=eq.${encodeURIComponent(folder.id)}`,
    {
      method: 'PATCH',
      headers: {
        ...dbHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ updated_at: now }),
    }
  );

  return {
    fileName: cleanFileName,
    fileCode,
    folderId: folder.id,
    folderName: folder.student_name,
    folderAccessCode: folder.folder_access_code,
    matchedBy,
    publicUrl,
  };
}
