/**
 * Serverless API Endpoint (/api/student-vault) for Vercel / Netlify.
 * Verifies Folder or File Access Codes server-side using SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY.
 */

export interface ServerlessRequest {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[]>;
}

export interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader('Content-Type', 'application/json');

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.VITE_SUPABASE_BUCKET || 'siswa-files';

  if (!supabaseUrl || !serviceKey) {
    return res.status(200).json({
      mode: 'simulation',
      message:
        'Atur SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Environment Variables untuk verifikasi kode akses sisi server.',
      endpoints: ['GET /api/student-vault?code=BUDI-2026'],
    });
  }

  const base = supabaseUrl.replace(/\/+$/, '');
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
  };

  try {
    if (req.method === 'GET') {
      const code = normalizeCode(req.query?.code);
      if (!code || code.length < 4) {
        return res.status(400).json({ error: 'Format kode akses tidak valid.' });
      }

      // 1. Check student_folders by folder_access_code
      const folderRes = await fetch(
        `${base}/rest/v1/student_folders?folder_access_code=eq.${encodeURIComponent(code)}&select=*`,
        { headers }
      );
      const folders: Array<Record<string, unknown>> = folderRes.ok ? await folderRes.json() : [];

      if (folders.length > 0) {
        const folder = folders[0];
        const filesRes = await fetch(
          `${base}/rest/v1/student_files?folder_id=eq.${encodeURIComponent(
            String(folder.id)
          )}&select=*&order=uploaded_at.desc`,
          { headers }
        );
        const files = filesRes.ok ? await filesRes.json() : [];
        return res.status(200).json({ status: 'folder_found', folder, files });
      }

      // 2. Check student_files by file_access_code
      const fileRes = await fetch(
        `${base}/rest/v1/student_files?file_access_code=eq.${encodeURIComponent(code)}&select=*`,
        { headers }
      );
      const files: Array<Record<string, unknown>> = fileRes.ok ? await fileRes.json() : [];
      if (files.length > 0) {
        const file = files[0];
        const storageKey = String(file.storage_key || '');
        if (storageKey.includes('..')) {
          return res.status(400).json({ error: 'Jalur berkas tidak valid.' });
        }
        const signRes = await fetch(
          `${base}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${storageKey}`,
          {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ expiresIn: 120 }),
          }
        );
        const signData = signRes.ok ? await signRes.json() : null;
        return res.status(200).json({
          status: 'file_found',
          file,
          signedUrl: signData?.signedURL ? `${base}/storage/v1${signData.signedURL}` : null,
        });
      }

      return res.status(404).json({ status: 'not_found', error: 'Kode akses tidak ditemukan.' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
