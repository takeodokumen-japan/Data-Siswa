-- ==============================================================================
-- SKEMA LENGKAP SUPABASE UNTUK APLIKASI WEB "DATA SISWA TAKEO"
-- Penyimpanan Cloud Terpusat, Multi-Format Files, & Real-Time Multi-Perangkat
-- 
-- CARA PENGGUNAAN:
-- 1. Buka Supabase Dashboard (https://supabase.com/dashboard)
-- 2. Pilih Project Anda -> Klik menu "SQL Editor" di sidebar kiri
-- 3. Klik "New Query", tempelkan seluruh isi file ini, lalu klik "Run" (tombol hijau)
-- 4. Buka menu "Storage", pastikan bucket "siswa-files" berlabel "Public"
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

-- 2. Buat Tabel Berkas Multi-Format Siswa (Dukungan Public Direct URL)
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

-- Index Pencarian Kode Akses Cepat
CREATE INDEX IF NOT EXISTS idx_student_folders_code ON public.student_folders(folder_access_code);
CREATE INDEX IF NOT EXISTS idx_student_files_code ON public.student_files(file_access_code);
CREATE INDEX IF NOT EXISTS idx_student_files_folder ON public.student_files(folder_id);
CREATE INDEX IF NOT EXISTS idx_student_files_source ON public.student_files(source);

-- 3. Buat Storage Bucket Publik 'siswa-files'
-- Penting: public = true agar file gambar, PDF, Word docx, dan Excel xlsx dapat dilihat langsung tanpa error 403
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'siswa-files',
  'siswa-files',
  true,
  52428800, -- 50 MB
  NULL      -- Menerima semua tipe file (PDF, Word, Excel, JPG, PNG, ZIP, dll.)
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 4. Aktifkan Row Level Security (RLS)
ALTER TABLE public.student_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_files ENABLE ROW LEVEL SECURITY;

-- 5. Kebijakan RLS Akses Publik Bebas Login (Publik / Anonymous Key)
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

-- 7. Aktifkan Supabase Realtime agar sinkron ke HP, Tablet, & Laptop seketika
ALTER PUBLICATION supabase_realtime ADD TABLE public.student_folders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.student_files;

-- 8. Data Awal Siswa (Opsional / Demo)
INSERT INTO public.student_folders (id, student_name, class_name, folder_access_code, folder_status, notes, created_at, updated_at)
VALUES
  ('fld_budi_santoso', 'Budi Santoso', 'XII IPA 1 · Angkatan 2026', 'BUDI-2026', 'Lengkap', 'Berkas pendaftaran Tokutei Ginou lengkap, dokumen paspor dan sertifikat JLPT sudah divalidasi.', NOW(), NOW()),
  ('fld_siti_rahma', 'Siti Rahma', 'XII IPS 2 · Angkatan 2026', 'SITI-2026', 'Proses Dokumen', 'Menunggu surat keterangan sehat dan legalisir ijazah dari sekolah asal.', NOW(), NOW()),
  ('fld_andi_wijaya', 'Andi Wijaya', 'Alumni · Angkatan 2025', 'ANDI-2025', 'Menunggu', 'Proses verifikasi dokumen kontrak kerja dan sertifikasi keahlian bidang Kaigo.', NOW(), NOW())
ON CONFLICT (id) DO NOTHING;
