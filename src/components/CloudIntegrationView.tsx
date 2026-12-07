import React, { useState } from 'react';
import {
  Database,
  RotateCcw,
  Copy,
  Check,
  Server,
  Globe,
  Link2,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Smartphone,
  KeyRound,
  CheckCircle,
  UploadCloud,
  Plus,
  MessageCircle,
  MessageSquare,
  Share2,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  clearCustomSupabaseConfig,
  getActiveSupabaseConfig,
  setSupabaseConfig,
  studentVaultService,
  syncLocalDataToSupabase,
} from '../services/studentVault/studentVaultService';
import { FileSource, StudentFolder, VaultStatusSummary } from '../types/studentVault';
import { formatFileSize } from '../utils/fileHelpers';

interface CloudIntegrationViewProps {
  status: VaultStatusSummary | null;
  folders?: StudentFolder[];
  onResetDemo?: () => Promise<void>;
  onCopyShareLink?: (code?: string, label?: string) => void;
  onRefresh?: () => Promise<void>;
  onUploadSimulatedDoc?: (payload: {
    folderId: string;
    file: File;
    source: FileSource;
    description: string;
  }) => Promise<void>;
}

export const SUPABASE_SETUP_SQL = `-- ==============================================================================
-- SKEMA SUPABASE UNTUK DATA SISWA TAKEO (PUBLIC MULTI-DEVICE CLOUD STORAGE)
-- Jalankan skrip ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ==============================================================================

-- 1. Buat Tabel Folder Siswa
CREATE TABLE IF NOT EXISTS public.student_folders (
  id TEXT PRIMARY KEY,
  student_name TEXT NOT NULL,
  class_name TEXT,
  folder_access_code TEXT UNIQUE NOT NULL,
  folder_status TEXT NOT NULL DEFAULT 'Proses Dokumen',
  notes TEXT,
  notes_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Buat Tabel Berkas Siswa (dengan dukungan Public Direct URL & Asal Dokumen)
CREATE TABLE IF NOT EXISTS public.student_files (
  id TEXT PRIMARY KEY,
  folder_id TEXT NOT NULL REFERENCES public.student_folders(id) ON DELETE CASCADE,
  file_access_code TEXT UNIQUE NOT NULL,
  file_name TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  mime_type TEXT NOT NULL,
  extension TEXT,
  category TEXT NOT NULL,
  source TEXT DEFAULT 'general',
  description TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  download_count INTEGER NOT NULL DEFAULT 0,
  storage_key TEXT NOT NULL,
  public_url TEXT
);

-- Migrasi jika tabel sudah dibuat sebelumnya (Dukungan Ekspor WhatsApp & LINE)
ALTER TABLE public.student_files ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'general';
ALTER TABLE public.student_files ADD COLUMN IF NOT EXISTS description TEXT;

-- Index pencarian cepat untuk kode akses folder & file
CREATE INDEX IF NOT EXISTS idx_student_folders_code ON public.student_folders(folder_access_code);
CREATE INDEX IF NOT EXISTS idx_student_files_code ON public.student_files(file_access_code);
CREATE INDEX IF NOT EXISTS idx_student_files_folder ON public.student_files(folder_id);
CREATE INDEX IF NOT EXISTS idx_student_files_source ON public.student_files(source);

-- 3. Buat Public Storage Bucket 'siswa-files' (public = true agar link tidak kena error 403)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'siswa-files',
  'siswa-files',
  true,
  52428800, -- 50 MB
  NULL      -- Menerima semua format: PDF, DOCX, XLSX, JPG, PNG, ZIP, dll.
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 4. Aktifkan Row Level Security (RLS) pada tabel
ALTER TABLE public.student_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_files ENABLE ROW LEVEL SECURITY;

-- 5. Kebijakan RLS Akses Publik (Publik / Anon Key dapat membaca, menambah, mengedit & menghapus)
DROP POLICY IF EXISTS "Akses publik student_folders" ON public.student_folders;
CREATE POLICY "Akses publik student_folders"
  ON public.student_folders
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Akses publik student_files" ON public.student_files;
CREATE POLICY "Akses publik student_files"
  ON public.student_files
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 6. Kebijakan Storage Bucket 'siswa-files' (Bebas 403 Access Denied)
DROP POLICY IF EXISTS "Akses publik baca siswa-files" ON storage.objects;
CREATE POLICY "Akses publik baca siswa-files"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'siswa-files');

DROP POLICY IF EXISTS "Akses publik upload siswa-files" ON storage.objects;
CREATE POLICY "Akses publik upload siswa-files"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'siswa-files');

DROP POLICY IF EXISTS "Akses publik update siswa-files" ON storage.objects;
CREATE POLICY "Akses publik update siswa-files"
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (bucket_id = 'siswa-files');

DROP POLICY IF EXISTS "Akses publik hapus siswa-files" ON storage.objects;
CREATE POLICY "Akses publik hapus siswa-files"
  ON storage.objects
  FOR DELETE
  TO anon, authenticated
  USING (bucket_id = 'siswa-files');

-- 7. Aktifkan Supabase Realtime untuk sinkronisasi live multi-perangkat
ALTER PUBLICATION supabase_realtime ADD TABLE public.student_folders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.student_files;
`;

type SubTab = 'supabase' | 'webhooks' | 'share_target';

export const CloudIntegrationView: React.FC<CloudIntegrationViewProps> = ({
  status,
  folders = [],
  onResetDemo,
  onCopyShareLink,
  onRefresh,
  onUploadSimulatedDoc,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('supabase');
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedLineUrl, setCopiedLineUrl] = useState(false);
  const [copiedWaUrl, setCopiedWaUrl] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [showConfigForm, setShowConfigForm] = useState(false);

  const activeConfig = getActiveSupabaseConfig();
  const [inputUrl, setInputUrl] = useState(activeConfig.url);
  const [inputAnonKey, setInputAnonKey] = useState(activeConfig.anonKey);
  const [inputBucket, setInputBucket] = useState(activeConfig.bucket || 'siswa-files');
  const [configMessage, setConfigMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Simulator state
  const [simPlatform, setSimPlatform] = useState<FileSource>('whatsapp');
  const [simFolderId, setSimFolderId] = useState<string>(folders[0]?.id || '');
  const [simDocType, setSimDocType] = useState<'pdf' | 'word' | 'excel' | 'image'>('pdf');
  const [simSender, setSimSender] = useState('Budi Santoso (+62 812-3456-7890)');
  const [simDescription, setSimDescription] = useState('Ijazah SMK dan Sertifikat Bahasa dikirim via chat');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResult, setSimResult] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://data-siswa-takeo.vercel.app';
  const portalUrl = `${origin}/?mode=portal`;
  const lineWebhookUrl = `${origin}/api/line-webhook`;
  const waWebhookUrl = `${origin}/api/whatsapp-webhook`;
  const isCloudSynced = status?.provider === 'supabase' && status.connected;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigMessage(null);

    const cleanUrl = inputUrl.trim();
    const cleanKey = inputAnonKey.trim();
    const cleanBucket = (inputBucket.trim() || 'siswa-files');

    if (!cleanUrl.startsWith('https://')) {
      setConfigMessage({ type: 'error', text: 'Supabase URL harus dimulai dengan https://' });
      return;
    }
    if (cleanKey.length < 20) {
      setConfigMessage({ type: 'error', text: 'Anon Key Supabase tidak valid atau terlalu pendek.' });
      return;
    }

    try {
      setSupabaseConfig(cleanUrl, cleanKey, cleanBucket);
      setConfigMessage({
        type: 'success',
        text: 'Konfigurasi Supabase berhasil disimpan! Database online terhubung.',
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setConfigMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan Supabase.',
      });
    }
  };

  const [isMigrating, setIsMigrating] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  const handleMigrateLocalToCloud = async () => {
    setIsMigrating(true);
    setConfigMessage(null);
    try {
      const res = await syncLocalDataToSupabase();
      setConfigMessage({
        type: 'success',
        text: `Berhasil menyinkronkan ${res.foldersCount} folder dan ${res.filesCount} berkas lokal ke database dan storage Supabase!`,
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setConfigMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Supabase.',
      });
    } finally {
      setIsMigrating(false);
    }
  };

  const handleSeedCloudData = async () => {
    setIsSeeding(true);
    setConfigMessage(null);
    try {
      if (studentVaultService.seedInitialCloudData) {
        await studentVaultService.seedInitialCloudData();
        setConfigMessage({
          type: 'success',
          text: 'Data awal folder siswa (Budi, Siti, Andi) berhasil dibuat di Supabase!',
        });
        if (onRefresh) await onRefresh();
      }
    } catch (err) {
      setConfigMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat data awal di Supabase.',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleDisconnect = async () => {
    clearCustomSupabaseConfig();
    setInputUrl('');
    setInputAnonKey('');
    setInputBucket('siswa-files');
    setConfigMessage({
      type: 'success',
      text: 'Koneksi dikembalikan ke mode simulasi lokal.',
    });
    if (onRefresh) await onRefresh();
  };

  // Run simulated document ingestion
  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = simFolderId || folders[0]?.id;
    if (!targetId) {
      alert('Buat folder siswa terlebih dahulu sebelum menjalankan simulasi.');
      return;
    }

    setIsSimulating(true);
    setSimResult(null);

    try {
      let sampleFileName = 'Dokumen_Siswa.pdf';
      let sampleContent = '%PDF-1.4 Data Siswa Takeo Sample Document';
      let sampleMime = 'application/pdf';

      if (simDocType === 'pdf') {
        sampleFileName = `Ijazah_${Date.now().toString().slice(-4)}.pdf`;
        sampleContent = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<<>>>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000010 00000 n\n0000000053 00000 n\n0000000102 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n180\n%%EOF';
        sampleMime = 'application/pdf';
      } else if (simDocType === 'word') {
        sampleFileName = `Transkrip_Nilai_${Date.now().toString().slice(-4)}.docx`;
        sampleContent = 'PK\x03\x04Takeo Japan Konsultan Student Document Record';
        sampleMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      } else if (simDocType === 'excel') {
        sampleFileName = `Nilai_Siswa_${Date.now().toString().slice(-4)}.xlsx`;
        sampleContent = 'PK\x03\x04Takeo Japan Spreadsheet Record';
        sampleMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else {
        sampleFileName = `Foto_Paspor_${Date.now().toString().slice(-4)}.jpg`;
        sampleContent = 'IMAGE_RAW_DATA';
        sampleMime = 'image/jpeg';
      }

      const blob = new Blob([sampleContent], { type: sampleMime });
      const testFile = new File([blob], sampleFileName, { type: sampleMime });

      const desc = `${simDescription} (${simSender})`;

      if (onUploadSimulatedDoc) {
        await onUploadSimulatedDoc({
          folderId: targetId,
          file: testFile,
          source: simPlatform,
          description: desc,
        });
      } else {
        await studentVaultService.uploadFileToFolder({
          folderId: targetId,
          file: testFile,
          source: simPlatform,
          description: desc,
        });
        if (onRefresh) await onRefresh();
      }

      const folderName = folders.find((f) => f.id === targetId)?.studentName || 'Siswa';
      setSimResult(
        `Berhasil! Dokumen "${sampleFileName}" dari ${
          simPlatform === 'whatsapp' ? 'WhatsApp' : 'LINE'
        } telah berhasil disimpan ke folder ${folderName} di Supabase.`
      );
    } catch (err) {
      setSimResult(`Gagal: ${err instanceof Error ? err.message : 'Kesalahan simulasi'}`);
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('supabase')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeSubTab === 'supabase'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Supabase Cloud & Deploy</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('webhooks')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeSubTab === 'webhooks'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <div className="flex items-center gap-1">
            <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
            <MessageCircle className="w-3.5 h-3.5 text-green-500" />
          </div>
          <span>Integrasi LINE & WhatsApp Webhook</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('share_target')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeSubTab === 'share_target'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Share2 className="w-4 h-4 text-blue-500" />
          <span>Web Share Target (PWA Mobile)</span>
        </button>
      </div>

      {/* TAB 1: SUPABASE & DEPLOY */}
      {activeSubTab === 'supabase' && (
        <div className="space-y-6">
          {/* Public Link & Multi-Device Live Sync Status */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-600 shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Akses Publik & Sinkronisasi Lintas Perangkat (Multi-Device)
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold border rounded-full ${
                        isCloudSynced
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {isCloudSynced ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Supabase Cloud Online
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          Simulasi Lokal Browser
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    {isCloudSynced
                      ? 'Aplikasi telah terhubung ke database terpusat dan Public Storage Supabase. Perubahan data folder, catatan, maupun dokumen LINE & WhatsApp akan langsung tersinkronisasi secara real-time ke semua perangkat (HP, Tablet, Laptop) yang membuka link.'
                      : 'Aplikasi saat ini berjalan dalam penyimpanan browser lokal. Hubungkan Supabase menggunakan form di bawah atau via Environment Variables di Vercel/Netlify agar data tersinkronisasi lintas perangkat.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowConfigForm(!showConfigForm)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  {showConfigForm ? 'Tutup Pengaturan' : 'Atur Supabase'}
                </button>
              </div>
            </div>

            {/* Public Sharing Link Box */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Smartphone className="w-4 h-4 text-red-600" />
                <span>Tautan Portal Publik untuk Dibagikan ke Siswa / Wali / Guru:</span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 border border-slate-200 rounded-lg">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">
                    Penerima link langsung diarahkan ke halaman input Kode Akses
                  </div>
                  <div className="mt-0.5 text-xs sm:text-sm font-mono font-medium text-slate-900 truncate select-all">
                    {portalUrl}
                  </div>
                </div>
                {onCopyShareLink && (
                  <button
                    type="button"
                    onClick={() => onCopyShareLink(undefined, 'Portal Akses')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Salin Tautan Portal
                  </button>
                )}
              </div>
            </div>

            {/* Config Form (Inline / Toggleable) */}
            {showConfigForm && (
              <form
                onSubmit={handleSaveConfig}
                className="p-4 bg-white border border-slate-200 rounded-xl space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Database className="w-4 h-4 text-red-600" />
                    Konfigurasi Kunci Supabase Lintas Perangkat
                  </h3>
                  {activeConfig.isFromEnv && (
                    <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                      Aktif via Environment Variables
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-600">
                  Dapatkan data ini dari <strong>Supabase Dashboard</strong> &rarr; <strong>Project Settings</strong> &rarr; <strong>API</strong>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Project URL (https://xxxx.supabase.co)
                    </label>
                    <input
                      type="url"
                      value={inputUrl}
                      onChange={(e) => setInputUrl(e.target.value)}
                      placeholder="https://xyzcompany.supabase.co"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Anon / Public API Key
                    </label>
                    <input
                      type="password"
                      value={inputAnonKey}
                      onChange={(e) => setInputAnonKey(e.target.value)}
                      placeholder="eyJhbGciOi..."
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Public Storage Bucket (Default: siswa-files)
                    </label>
                    <input
                      type="text"
                      value={inputBucket}
                      onChange={(e) => setInputBucket(e.target.value)}
                      placeholder="siswa-files"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                      required
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-5">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      Hubungkan ke Supabase
                    </button>
                    {activeConfig.url && !activeConfig.isFromEnv && (
                      <button
                        type="button"
                        onClick={handleDisconnect}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                      >
                        Putuskan
                      </button>
                    )}
                  </div>
                </div>

                {configMessage && (
                  <div
                    className={`p-2.5 rounded-lg text-xs font-medium ${
                      configMessage.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    {configMessage.text}
                  </div>
                )}
              </form>
            )}
          </section>

          {/* Active Storage Summary & Stats */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-800 shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {status?.label || 'Penyimpanan Data Siswa Takeo'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                  {status?.description}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                  <span className="font-semibold text-slate-800">{status?.totalFolders ?? 0}</span> folder siswa
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-slate-800">{status?.totalFiles ?? 0}</span> berkas tersimpan
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(status?.totalBytes ?? 0)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {status?.provider === 'supabase' && status.connected && (
                <>
                  <button
                    type="button"
                    disabled={isMigrating}
                    onClick={handleMigrateLocalToCloud}
                    title="Unggah seluruh folder dan berkas lokal yang ada di browser ini ke Supabase Cloud"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-emerald-600" />
                    {isMigrating ? 'Mengunggah ke Cloud...' : 'Unggah Data Lokal ke Supabase'}
                  </button>
                  {status.totalFolders === 0 && (
                    <button
                      type="button"
                      disabled={isSeeding}
                      onClick={handleSeedCloudData}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-slate-600" />
                      {isSeeding ? 'Membuat...' : 'Buat Data Awal ke Cloud'}
                    </button>
                  )}
                </>
              )}

              {onResetDemo && status?.provider === 'local' && (
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={async () => {
                    setIsResetting(true);
                    try {
                      await onResetDemo();
                    } finally {
                      setIsResetting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isResetting ? 'Memulihkan...' : 'Reset Folder & File Demo'}
                </button>
              )}
            </div>
          </section>

          {/* SQL Setup & Storage Policies */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Skrip SQL & Kebijakan RLS Supabase
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" /> Tersalin!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Salin Skrip SQL
                    </>
                  )}
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Skrip ini membuat tabel <code>student_folders</code>, <code>student_files</code> (dengan kolom <code>source</code> &amp; <code>description</code>), bucket publik <code>siswa-files</code>, serta izin akses publik tanpa login.
              </p>

              <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed max-h-[320px]">
                {SUPABASE_SETUP_SQL}
              </pre>
            </section>

            {/* Public Hosting Deployment Instructions */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Panduan Deploy Publik (Vercel / Netlify)
                </h3>
              </div>

              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-lg space-y-1">
                  <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    Catatan Penting Supabase Storage Bucket:
                  </div>
                  <p className="text-amber-800 leading-relaxed text-[11px]">
                    Saat membuat bucket <strong>siswa-files</strong> di menu <em>Supabase Storage</em>, pastikan opsi <strong>&quot;Public bucket&quot;</strong> dicentang aktif. Ini memastikan file gambar, PDF, Word .docx, dan Excel .xlsx dapat langsung ditinjau di browser dari perangkat mana pun tanpa error 403.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="font-bold text-slate-900">
                    1. Environment Variables di Vercel / Netlify:
                  </span>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-800 space-y-1">
                    <div>VITE_VAULT_PROVIDER=supabase</div>
                    <div>VITE_SUPABASE_URL=https://proyek-anda.supabase.co</div>
                    <div>VITE_SUPABASE_ANON_KEY=eyJhbGciOi...</div>
                    <div>VITE_SUPABASE_BUCKET=siswa-files</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="font-bold text-slate-900">
                    2. Akses &amp; Berbagi Link Siswa:
                  </span>
                  <p>
                    Bagikan link aplikasi Anda ke siapa pun. Penerima cukup memasukkan kode akses siswa (misal: <code>BUDI-2026</code>) atau membuka link langsung <code>/?code=BUDI-2026</code> untuk melihat dan mengunduh berkas mereka.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="font-bold text-slate-900">
                    3. Realtime Multi-Perangkat Otomatis:
                  </span>
                  <p>
                    Saat Anda mengunggah atau mengedit berkas di laptop, perangkat HP siswa yang sedang membuka halaman secara otomatis memperbarui datanya secara instan.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: LINE & WHATSAPP WEBHOOK INTEGRATION */}
      {activeSubTab === 'webhooks' && (
        <div className="space-y-6">
          {/* Header Explanation */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-600 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Integrasi Otomatis LINE Messaging API &amp; WhatsApp Cloud API
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  Aplikasi web &quot;Data Siswa Takeo&quot; sudah dilengkapi dengan endpoint serverless resmi di <code>/api/line-webhook</code> dan <code>/api/whatsapp-webhook</code>. Dokumen (PDF, Word, Excel, Gambar, dll.) yang dikirimkan siswa atau admin ke bot WhatsApp/LINE otomatis terunduh dan tersimpan ke folder siswa di Supabase Storage &amp; Database.
                </p>
              </div>
            </div>

            {/* Endpoints box */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-emerald-600" />
                    Webhook URL LINE Messaging API
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(lineWebhookUrl);
                      setCopiedLineUrl(true);
                      setTimeout(() => setCopiedLineUrl(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                  >
                    {copiedLineUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedLineUrl ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
                <div className="font-mono text-xs text-slate-800 bg-white p-2 rounded border border-slate-200 truncate select-all">
                  {lineWebhookUrl}
                </div>
                <div className="text-[11px] text-slate-500">
                  Daftarkan di <strong>LINE Developers Console</strong> &rarr; Messaging API &rarr; Webhook URL &rarr; Aktifkan <em>Use webhook</em>.
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-green-600" />
                    Webhook URL WhatsApp Cloud API
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(waWebhookUrl);
                      setCopiedWaUrl(true);
                      setTimeout(() => setCopiedWaUrl(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                  >
                    {copiedWaUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedWaUrl ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
                <div className="font-mono text-xs text-slate-800 bg-white p-2 rounded border border-slate-200 truncate select-all">
                  {waWebhookUrl}
                </div>
                <div className="text-[11px] text-slate-500">
                  Verify Token: <code className="bg-slate-200 px-1 py-0.2 rounded font-semibold text-slate-800">takeo_dokumen_wa_token</code> (subscribe field <em>messages</em>).
                </div>
              </div>
            </div>
          </section>

          {/* Interactive Webhook Simulator */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Send className="w-4 h-4 text-red-600" />
                  Simulator Penerimaan Dokumen Webhook (Uji Coba Langsung)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Uji coba alur penerimaan dokumen LINE atau WhatsApp ke folder siswa tanpa harus menunggu verifikasi akun bot resmi.
                </p>
              </div>
            </div>

            <form onSubmit={handleRunSimulation} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Platform */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sumber Platform
                  </label>
                  <select
                    value={simPlatform}
                    onChange={(e) => setSimPlatform(e.target.value as FileSource)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  >
                    <option value="whatsapp">WhatsApp Cloud API</option>
                    <option value="line">LINE Messaging API</option>
                  </select>
                </div>

                {/* Target Folder */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Folder Siswa Tujuan
                  </label>
                  <select
                    value={simFolderId || folders[0]?.id || ''}
                    onChange={(e) => setSimFolderId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  >
                    {folders.length === 0 ? (
                      <option value="">Belum ada folder siswa</option>
                    ) : (
                      folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.studentName} ({f.folderAccessCode})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Document Type */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Format Dokumen
                  </label>
                  <select
                    value={simDocType}
                    onChange={(e) => setSimDocType(e.target.value as 'pdf' | 'word' | 'excel' | 'image')}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  >
                    <option value="pdf">PDF (Ijazah / Paspor)</option>
                    <option value="word">Word .docx (Transkrip)</option>
                    <option value="excel">Excel .xlsx (Nilai Ujian)</option>
                    <option value="image">Gambar JPG/PNG (Foto Dokumen)</option>
                  </select>
                </div>

                {/* Sender Info */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pengirim / Akun
                  </label>
                  <input
                    type="text"
                    value={simSender}
                    onChange={(e) => setSimSender(e.target.value)}
                    placeholder="Budi Santoso (+62 812...)"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan / Pesan Pengantar
                </label>
                <input
                  type="text"
                  value={simDescription}
                  onChange={(e) => setSimDescription(e.target.value)}
                  placeholder="Contoh: Dokumen pendaftaran gelombang 1"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="submit"
                  disabled={isSimulating || folders.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isSimulating ? 'Memproses Simulasi...' : 'Kirim Simulasi Dokumen ke Folder'}
                </button>
                <span className="text-[11px] text-slate-500">
                  Dokumen akan langsung masuk ke tabel &amp; storage dengan badge {simPlatform.toUpperCase()}
                </span>
              </div>

              {simResult && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800">
                  {simResult}
                </div>
              )}
            </form>
          </section>

          {/* Client vs Server Architecture Guide */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-slate-700" />
              Pemisahan Arsitektur: Sisi Klien (Frontend) vs Sisi Server (Serverless Function)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-2">
                <div className="font-bold text-blue-950 flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  1. Berjalan di Sisi Klien (Browser / Frontend PWA)
                </div>
                <ul className="list-disc list-inside space-y-1 text-slate-700 leading-relaxed">
                  <li>
                    <strong>UI Folder &amp; Pratinjau File:</strong> React SPA menampilkan daftar folder, catatan, dan pratinjau langsung (Gambar, PDF, Word <code>.docx</code>, Excel <code>.xlsx/.csv</code>, Chat <code>.txt</code>).
                  </li>
                  <li>
                    <strong>PWA &amp; Web Share Target:</strong> Konfigurasi <code>public/manifest.json</code> + <code>public/sw.js</code> menerima file yang dibagikan dari aplikasi LINE/WhatsApp di HP langsung ke modal unggah cepat.
                  </li>
                  <li>
                    <strong>Koneksi Supabase Publik:</strong> Menggunakan <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code> (aman di browser dengan kebijakan RLS).
                  </li>
                </ul>
              </div>

              <div className="p-4 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-2">
                <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  2. Berjalan di Sisi Server (/api/*.ts Serverless Function)
                </div>
                <ul className="list-disc list-inside space-y-1 text-slate-700 leading-relaxed">
                  <li>
                    <strong>Endpoint Webhook:</strong> <code>/api/line-webhook.ts</code> &amp; <code>/api/whatsapp-webhook.ts</code> (dibantu <code>/api/_lib/webhookVaultHelper.ts</code>) memverifikasi signature HMAC dari LINE/Meta secara aman.
                  </li>
                  <li>
                    <strong>Pencocokan Folder Otomatis:</strong> Mencocokkan <em>Kode Akses Folder</em> (mis. <code>BUDI-2026</code>) atau <em>Nama Siswa</em> dari caption/nama file/profil pengirim ke tabel <code>student_folders</code>, lalu mengunggah file ke bucket <code>siswa-files</code>.
                  </li>
                  <li>
                    <strong>Kredensial Rahasia Server:</strong> Token bot dan <code>SUPABASE_SERVICE_ROLE_KEY</code> wajib disimpan hanya di Environment Variables server (tanpa prefix <code>VITE_</code>).
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Environment Variables Reference */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Daftar Environment Variables (Serverless Function &amp; Webhook)
            </h3>
            <p className="text-xs text-slate-600">
              Tambahkan variabel berikut di pengaturan Vercel / Netlify (Project Settings &rarr; Environment Variables) untuk mengaktifkan webhook produksi LINE &amp; WhatsApp:
            </p>
            <div className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono space-y-1.5 overflow-x-auto leading-relaxed">
              <div className="text-slate-400"># Sisi Server Supabase (Untuk /api/line-webhook &amp; /api/whatsapp-webhook)</div>
              <div>SUPABASE_URL=https://proyek-anda.supabase.co</div>
              <div>SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...</div>
              <div className="text-slate-400 pt-1"># LINE Messaging API Webhook (/api/line-webhook.ts)</div>
              <div>LINE_CHANNEL_SECRET=your_channel_secret_here</div>
              <div>LINE_CHANNEL_ACCESS_TOKEN=your_channel_access_token_here</div>
              <div className="text-slate-400 pt-1"># WhatsApp Cloud API Webhook (/api/whatsapp-webhook.ts)</div>
              <div>WHATSAPP_VERIFY_TOKEN=takeo_dokumen_wa_token</div>
              <div>WHATSAPP_ACCESS_TOKEN=your_meta_system_user_token_here</div>
              <div>WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id_here</div>
              <div>WHATSAPP_APP_SECRET=your_meta_app_secret_optional</div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: WEB SHARE TARGET (PWA) */}
      {activeSubTab === 'share_target' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-blue-600 shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Dukungan Web Share Target (PWA) via manifest.json
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  Konfigurasi <code>share_target</code> telah aktif di <code>public/manifest.json</code> dan ditangani oleh Service Worker <code>public/sw.js</code>. Pengguna di HP Android atau Chrome/Edge yang memasang aplikasi <strong>Data Siswa Takeo</strong> dapat langsung membagikan dokumen atau foto dari LINE, WhatsApp, atau File Manager ke folder siswa tanpa perlu mengunduh ulang manual.
                </p>
              </div>
            </div>

            {/* How it works 3-step grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                  1
                </div>
                <h4 className="text-xs font-bold text-slate-900">Pasang PWA ke Layar Utama</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buka aplikasi via HTTPS di Chrome ponsel, ketuk tombol <strong>Install PWA</strong> di bilah atas atau menu browser <em>Install App</em>.
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                  2
                </div>
                <h4 className="text-xs font-bold text-slate-900">Bagikan dari LINE / WhatsApp</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buka dokumen PDF, Word, Excel, ZIP, atau foto di chat LINE atau WhatsApp, pilih <strong>Share / Bagikan</strong>, lalu pilih <strong>Data Siswa Takeo</strong>.
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                  3
                </div>
                <h4 className="text-xs font-bold text-slate-900">Pilih Folder &amp; Simpan ke Supabase</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Modal penerima cepat langsung terbuka dengan file terlampir. Pilih sumber (WhatsApp/LINE/Lainnya), folder siswa tujuan, keterangan, lalu simpan ke bucket <code>siswa-files</code>.
                </p>
              </div>
            </div>

            {/* Technical note on Manifest & SW */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="text-xs font-bold text-slate-900">
                Format Berkas yang Didukung Web Share Target (<code>/share-target</code>):
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  PDF (.pdf)
                </span>
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  Microsoft Word (.docx, .doc)
                </span>
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  Microsoft Excel (.xlsx, .xls, .csv)
                </span>
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  PowerPoint (.pptx, .ppt)
                </span>
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  Gambar (JPG, JPEG, PNG, WEBP, GIF)
                </span>
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  Riwayat Obrolan (.txt)
                </span>
                <span className="px-2.5 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-800">
                  Arsip Dokumen (.zip, .rar)
                </span>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
