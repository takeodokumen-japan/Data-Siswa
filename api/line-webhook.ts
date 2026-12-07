/**
 * LINE Messaging API Webhook Endpoint (/api/line-webhook)
 * Runs on Server / Serverless Function (Vercel / Netlify).
 *
 * Receives incoming documents & media (PDF, Word, Excel, JPG/PNG, ZIP, etc.)
 * sent to LINE Official Account / Bot, resolves the target student folder by
 * access code or student name, and saves directly to Supabase Storage & Database.
 */

import {
  getHeaderValue,
  getSupabaseServerConfig,
  resolveStudentFolder,
  saveWebhookFileToSupabase,
  ServerlessRequest,
  ServerlessResponse,
  verifyHmacSha256Base64,
} from './_lib/webhookVaultHelper';

interface LineMessageEvent {
  type: string;
  message?: {
    id: string;
    type: 'file' | 'image' | 'video' | 'audio' | 'text' | string;
    fileName?: string;
    fileSize?: number;
    text?: string;
  };
  source?: {
    userId?: string;
    groupId?: string;
    type?: string;
  };
  replyToken?: string;
  timestamp?: number;
}

interface LineWebhookBody {
  destination?: string;
  events?: LineMessageEvent[];
}

async function fetchLineDisplayName(
  userId: string | undefined,
  channelAccessToken: string
): Promise<string> {
  if (!userId || !/^[a-zA-Z0-9_-]{8,64}$/.test(userId)) return '';
  try {
    const res = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${channelAccessToken}` },
    });
    if (!res.ok) return '';
    const profile: { displayName?: string } = await res.json();
    return profile.displayName || '';
  } catch {
    return '';
  }
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'GET') {
    const { isConfigured } = getSupabaseServerConfig();
    return res.status(200).json({
      status: 'active',
      service: 'Data Siswa Takeo - LINE Messaging API Webhook',
      configured: Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN && isConfigured),
      instructions:
        'Daftarkan endpoint URL ini di LINE Developers Console -> Messaging API -> Webhook settings.',
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const channelSecret = process.env.LINE_CHANNEL_SECRET || '';
  const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || '';
  const { supabaseUrl, serviceKey, bucket, isConfigured } = getSupabaseServerConfig();

  const rawBody =
    typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});

  // Require valid HMAC-SHA256 x-line-signature when LINE_CHANNEL_SECRET is configured
  if (channelSecret) {
    const rawSignature = getHeaderValue(req.headers, 'x-line-signature');
    if (!rawSignature || !verifyHmacSha256Base64(rawBody, rawSignature, channelSecret)) {
      return res.status(401).json({ error: 'Invalid or missing LINE signature' });
    }
  }

  let payload: LineWebhookBody = {};
  try {
    payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body as LineWebhookBody) || {};
  } catch {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  const events = payload.events || [];
  if (events.length === 0) {
    return res.status(200).json({ success: true, processed: 0 });
  }

  const results = [];

  for (const event of events) {
    if (event.type !== 'message' || !event.message) continue;

    const msg = event.message;
    const supportedTypes = ['file', 'image', 'video', 'audio'];
    if (!supportedTypes.includes(msg.type)) {
      continue;
    }

    if (!msg.id || !/^[a-zA-Z0-9_-]{4,64}$/.test(msg.id)) {
      results.push({ status: 'error', message: 'Invalid LINE message ID' });
      continue;
    }

    if (!channelAccessToken || !isConfigured) {
      results.push({
        status: 'skipped',
        message: 'LINE_CHANNEL_ACCESS_TOKEN atau konfigurasi Supabase server belum diatur.',
      });
      continue;
    }

    try {
      // 1. Download file content from LINE Messaging Content API
      const lineContentUrl = `https://api-data.line.me/v2/bot/message/${encodeURIComponent(msg.id)}/content`;
      const lineFetch = await fetch(lineContentUrl, {
        headers: { Authorization: `Bearer ${channelAccessToken}` },
      });

      if (!lineFetch.ok) {
        throw new Error(`Gagal mengambil berkas dari LINE: ${lineFetch.statusText}`);
      }

      const buffer = await lineFetch.arrayBuffer();
      const detectedType =
        lineFetch.headers.get('content-type') ||
        (msg.type === 'image'
          ? 'image/jpeg'
          : msg.type === 'video'
          ? 'video/mp4'
          : msg.type === 'audio'
          ? 'audio/m4a'
          : 'application/octet-stream');

      const defaultExt =
        msg.type === 'image'
          ? 'jpg'
          : msg.type === 'video'
          ? 'mp4'
          : msg.type === 'audio'
          ? 'm4a'
          : 'bin';

      const fileName = msg.fileName || `dokumen_line_${Date.now()}.${defaultExt}`;

      // 2. Fetch LINE sender displayName (if available) to match student folder name
      const senderDisplayName = await fetchLineDisplayName(
        event.source?.userId,
        channelAccessToken
      );

      // 3. Match destination student folder in Supabase (Access Code -> Student Name -> Latest)
      const { folder, matchedBy } = await resolveStudentFolder(supabaseUrl, serviceKey, {
        fileName,
        senderName: senderDisplayName,
      });

      // 4. Upload to Supabase Storage & save metadata to student_files
      const saved = await saveWebhookFileToSupabase({
        supabaseUrl,
        serviceKey,
        bucket,
        folder,
        matchedBy,
        source: 'line',
        rawFileName: fileName,
        mimeType: detectedType,
        buffer,
        description: `Diterima via LINE Bot${
          senderDisplayName ? ` dari ${senderDisplayName}` : ''
        } (Msg ID: ${msg.id})`,
      });

      results.push({ status: 'success', ...saved });
    } catch (err) {
      console.error('[LINE Webhook Error]', err);
      results.push({
        status: 'error',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  return res.status(200).json({ success: true, processed: results.length, results });
}
