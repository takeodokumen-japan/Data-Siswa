/**
 * WhatsApp Cloud API Webhook Endpoint (/api/whatsapp-webhook)
 * Runs on Server / Serverless Function (Vercel / Netlify).
 *
 * Handles Meta Webhook Verification (GET) and receives incoming documents/media
 * (PDF, Word, Excel, JPG/PNG, ZIP, etc.) via WhatsApp Cloud API (POST),
 * resolves the target student folder by access code or student name, and saves
 * directly to Supabase Storage & Database.
 */

import {
  getHeaderValue,
  getSupabaseServerConfig,
  isAllowedMetaMediaUrl,
  resolveStudentFolder,
  saveWebhookFileToSupabase,
  ServerlessRequest,
  ServerlessResponse,
  verifyMetaSha256Hex,
} from './_lib/webhookVaultHelper';

interface WhatsAppChangeValue {
  messaging_product?: string;
  contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
  messages?: Array<{
    from?: string;
    id?: string;
    type?: string;
    document?: {
      id?: string;
      filename?: string;
      mime_type?: string;
      caption?: string;
    };
    image?: {
      id?: string;
      mime_type?: string;
      caption?: string;
    };
    video?: {
      id?: string;
      mime_type?: string;
      caption?: string;
    };
    audio?: {
      id?: string;
      mime_type?: string;
    };
    text?: {
      body?: string;
    };
  }>;
}

interface WhatsAppWebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      value?: WhatsAppChangeValue;
      field?: string;
    }>;
  }>;
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  // 1. Meta Webhook Verification Handshake (GET)
  if (req.method === 'GET') {
    const mode = req.query?.['hub.mode'];
    const token = req.query?.['hub.verify_token'];
    const challenge = req.query?.['hub.challenge'];

    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || 'takeo_dokumen_wa_token';

    if (mode === 'subscribe' && token === expectedToken) {
      res.setHeader('Content-Type', 'text/plain');
      return res.status(200).send(typeof challenge === 'string' ? challenge : String(challenge || 'OK'));
    }

    const { isConfigured } = getSupabaseServerConfig();
    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({
      status: 'active',
      service: 'Data Siswa Takeo - WhatsApp Cloud API Webhook',
      configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && isConfigured),
      instructions:
        'Daftarkan endpoint URL ini di Meta App Dashboard -> WhatsApp -> Configuration -> Webhook.',
      verifyTokenInfo: 'Cocokkan Verify Token dengan env WHATSAPP_VERIFY_TOKEN.',
    });
  }

  // 2. Incoming Notification (POST)
  if (req.method !== 'POST') {
    res.setHeader('Content-Type', 'application/json');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Content-Type', 'application/json');

  const appSecret = process.env.WHATSAPP_APP_SECRET || '';
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN || '';
  const { supabaseUrl, serviceKey, bucket, isConfigured } = getSupabaseServerConfig();

  const rawBody =
    typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});

  // Optional Meta App Secret x-hub-signature-256 verification
  if (appSecret) {
    const signatureHeader = getHeaderValue(req.headers, 'x-hub-signature-256');
    if (!signatureHeader || !verifyMetaSha256Hex(rawBody, signatureHeader, appSecret)) {
      return res.status(401).json({ error: 'Invalid or missing WhatsApp x-hub-signature-256' });
    }
  }

  let payload: WhatsAppWebhookBody = {};
  try {
    payload =
      typeof req.body === 'string'
        ? JSON.parse(req.body || '{}')
        : (req.body as WhatsAppWebhookBody) || {};
  } catch {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  const entries = payload.entry || [];
  const results = [];

  for (const entry of entries) {
    const changes = entry.changes || [];
    for (const change of changes) {
      const messages = change.value?.messages || [];
      const contact = change.value?.contacts?.[0];
      const senderName = contact?.profile?.name || '';
      const senderPhone = contact?.wa_id || '';

      for (const msg of messages) {
        let mediaId: string | undefined;
        let rawFileName = `dokumen_wa_${Date.now()}.bin`;
        let mimeType = 'application/octet-stream';
        let caption: string | undefined;

        if (msg.type === 'document' && msg.document?.id) {
          mediaId = msg.document.id;
          rawFileName = msg.document.filename || `dokumen_wa_${Date.now()}.pdf`;
          mimeType = msg.document.mime_type || 'application/pdf';
          caption = msg.document.caption;
        } else if (msg.type === 'image' && msg.image?.id) {
          mediaId = msg.image.id;
          mimeType = msg.image.mime_type || 'image/jpeg';
          const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
          rawFileName = `foto_wa_${Date.now()}.${ext}`;
          caption = msg.image.caption;
        } else if (msg.type === 'video' && msg.video?.id) {
          mediaId = msg.video.id;
          mimeType = msg.video.mime_type || 'video/mp4';
          rawFileName = `video_wa_${Date.now()}.mp4`;
          caption = msg.video.caption;
        } else if (msg.type === 'audio' && msg.audio?.id) {
          mediaId = msg.audio.id;
          mimeType = msg.audio.mime_type || 'audio/ogg';
          rawFileName = `audio_wa_${Date.now()}.ogg`;
        } else {
          continue;
        }

        if (!mediaId || !/^[a-zA-Z0-9_-]{4,128}$/.test(mediaId)) {
          results.push({ status: 'error', message: 'Invalid WhatsApp media ID' });
          continue;
        }

        if (!accessToken || !isConfigured) {
          results.push({
            status: 'skipped',
            message: 'WHATSAPP_ACCESS_TOKEN atau konfigurasi Supabase server belum diatur.',
          });
          continue;
        }

        try {
          // 1. Get media metadata & download URL from Meta Graph API
          const metaMediaRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(mediaId)}`,
            {
              headers: { Authorization: `Bearer ${accessToken}` },
            }
          );

          if (!metaMediaRes.ok) {
            throw new Error(`Gagal mengambil media URL Meta: ${metaMediaRes.statusText}`);
          }

          const mediaData: { url?: string } = await metaMediaRes.json();
          if (!mediaData.url || !isAllowedMetaMediaUrl(mediaData.url)) {
            throw new Error('Media URL Meta tidak valid atau di luar domain resmi WhatsApp CDN.');
          }

          // 2. Download binary file from validated Meta CDN URL
          const fileDownloadRes = await fetch(mediaData.url, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });

          if (!fileDownloadRes.ok) {
            throw new Error(`Gagal mengunduh berkas dari WhatsApp: ${fileDownloadRes.statusText}`);
          }

          const buffer = await fileDownloadRes.arrayBuffer();

          // 3. Match destination student folder in Supabase (Access Code -> Student Name -> Latest)
          const { folder, matchedBy } = await resolveStudentFolder(supabaseUrl, serviceKey, {
            textHints: [caption],
            fileName: rawFileName,
            senderName,
          });

          // 4. Upload to Supabase Storage & save metadata to student_files
          const senderInfo = [senderName, senderPhone].filter(Boolean).join(' · ');
          const saved = await saveWebhookFileToSupabase({
            supabaseUrl,
            serviceKey,
            bucket,
            folder,
            matchedBy,
            source: 'whatsapp',
            rawFileName,
            mimeType,
            buffer,
            description: `Diterima via WhatsApp${senderInfo ? ` (${senderInfo})` : ''}${
              caption ? ` · ${caption}` : ''
            }`,
          });

          results.push({ status: 'success', ...saved });
        } catch (err) {
          console.error('[WhatsApp Webhook Error]', err);
          results.push({
            status: 'error',
            message: err instanceof Error ? err.message : 'Unknown error',
          });
        }
      }
    }
  }

  return res.status(200).json({ success: true, processed: results.length, results });
}
