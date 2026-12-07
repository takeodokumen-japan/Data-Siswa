import React, { useMemo, useState } from 'react';
import {
  Folder,
  FolderPlus,
  Search,
  Copy,
  Check,
  Trash2,
  ArrowRight,
  X,
  AlertCircle,
  StickyNote,
  Pencil,
  Link2,
  MessageSquare,
} from 'lucide-react';
import {
  CreateFolderPayload,
  FolderProcessStatus,
  StudentFolder,
  StudentFolderWithStats,
  VaultStatusSummary,
} from '../types/studentVault';
import { formatFileSize, normalizeAccessCode } from '../utils/fileHelpers';

interface StudentFolderListProps {
  folders: StudentFolderWithStats[];
  status: VaultStatusSummary | null;
  isLoading: boolean;
  onOpenFolder: (folderId: string) => void;
  onCreateFolder: (payload: CreateFolderPayload) => Promise<void | StudentFolder>;
  onEditFolder: (folder: StudentFolderWithStats) => void;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onCheckCodeTaken: (code: string) => Promise<boolean>;
  onCopyShareLink: (code?: string, label?: string) => void;
  onOpenImportModal?: () => void;
}

function getStatusBadgeClasses(status?: FolderProcessStatus): string {
  if (status === 'Lengkap') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (status === 'Menunggu') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export const StudentFolderList: React.FC<StudentFolderListProps> = ({
  folders,
  status,
  isLoading,
  onOpenFolder,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
  onCheckCodeTaken,
  onCopyShareLink,
  onOpenImportModal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmDeleteFolder, setConfirmDeleteFolder] =
    useState<StudentFolderWithStats | null>(null);

  // Create Folder modal state
  const [studentName, setStudentName] = useState('');
  const [className, setClassName] = useState('');
  const [folderStatus, setFolderStatus] =
    useState<FolderProcessStatus>('Proses Dokumen');
  const [codeMode, setCodeMode] = useState<'auto' | 'custom'>('auto');
  const [customFolderCode, setCustomFolderCode] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const filteredFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter(
      (f) =>
        f.studentName.toLowerCase().includes(q) ||
        f.className.toLowerCase().includes(q) ||
        f.folderAccessCode.toLowerCase().includes(q) ||
        (f.folderStatus || '').toLowerCase().includes(q) ||
        f.notes.toLowerCase().includes(q)
    );
  }, [folders, searchQuery]);

  const totalDownloads = useMemo(
    () => folders.reduce((acc, f) => acc + f.totalDownloads, 0),
    [folders]
  );

  const handleCopyCode = async (e: React.MouseEvent, id: string, code: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!studentName.trim()) {
      setFormError('Nama siswa wajib diisi.');
      return;
    }

    if (codeMode === 'custom') {
      const clean = normalizeAccessCode(customFolderCode);
      if (clean.length < 4) {
        setFormError('Kode akses kustom minimal 4 karakter.');
        return;
      }
      const taken = await onCheckCodeTaken(clean);
      if (taken) {
        setFormError(`Kode "${clean}" sudah dipakai folder atau berkas lain.`);
        return;
      }
    }

    setIsCreating(true);
    try {
      await onCreateFolder({
        studentName,
        className,
        customFolderCode: codeMode === 'custom' ? customFolderCode : undefined,
        folderStatus,
        notes,
      });
      setCreateOpen(false);
      setStudentName('');
      setClassName('');
      setFolderStatus('Proses Dokumen');
      setCustomFolderCode('');
      setNotes('');
      setCodeMode('auto');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal membuat folder siswa.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dashboard Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full overflow-hidden bg-white ring-2 ring-red-100 shadow-xs shrink-0">
            <img
              src="/assets/aistudio/1000000773_d45dc8ae.jpeg"
              alt="Logo Takeo Japan Konsultan"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Dashboard Data Siswa Takeo
              </h1>
              <span className="hidden sm:inline-block text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                Takeo Japan Konsultan
              </span>
              {status?.provider === 'supabase' && status.connected ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Cloud Terhubung
                </span>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Mode Lokal
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {status?.provider === 'supabase' && status.connected
                ? 'Data tersimpan terpusat di Supabase Cloud · Terbuka & tersinkronisasi lintas perangkat.'
                : 'Kelola folder berkas per nama siswa, unggah multi-format, dan bagikan kode akses.'}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Folder Siswa</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {folders.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Direktori per nama siswa</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total File Tersimpan</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {status?.totalFiles ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">Lintas semua folder siswa</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Kapasitas</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatFileSize(status?.totalBytes ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">PDF, Office, Gambar, ZIP</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Unduhan</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalDownloads}
          </div>
          <div className="mt-1 text-xs text-slate-500">Akses wali & siswa</div>
        </div>
      </div>

      {/* Search & Create Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama siswa, kelas, kode folder, atau catatan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenImportModal && (
            <button
              type="button"
              onClick={onOpenImportModal}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Impor kumpulan berkas hasil ekspor obrolan LINE atau WhatsApp"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
              Impor Chat LINE / WA
            </button>
          )}
          <button
            type="button"
            onClick={() => onCopyShareLink(undefined, 'Portal Akses')}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-4 h-4" />
            Salin Link Portal
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-4 h-4" />
            Buat Folder Siswa
          </button>
        </div>
      </div>

      {/* Student Folder Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 bg-white border border-slate-200 rounded-xl p-5"
              aria-hidden="true"
            />
          ))}
        </div>
      ) : filteredFolders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center">
          <Folder className="w-9 h-9 text-slate-300 mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            {folders.length === 0
              ? 'Belum ada folder siswa'
              : 'Nama siswa tidak ditemukan'}
          </h3>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            {folders.length === 0
              ? 'Mulai dengan membuat folder baru berdasarkan nama siswa untuk menyimpan dan membagikan dokumen.'
              : 'Coba kata kunci nama siswa atau kelas yang berbeda.'}
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            <FolderPlus className="w-4 h-4" />
            Buat Folder Siswa Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFolders.map((folder) => (
            <article
              key={folder.id}
              onClick={() => onOpenFolder(folder.id)}
              className="group cursor-pointer bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-5 flex flex-col justify-between transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
                      <Folder className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900 truncate">
                        {folder.studentName}
                      </h2>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {folder.className}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditFolder(folder);
                      }}
                      title="Edit informasi folder"
                      className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                      aria-label={`Edit folder ${folder.studentName}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteFolder(folder);
                      }}
                      title="Hapus folder siswa"
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                      aria-label={`Hapus folder ${folder.studentName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`inline-block px-2 py-0.5 font-medium border rounded-md ${getStatusBadgeClasses(
                      folder.folderStatus
                    )}`}
                  >
                    {folder.folderStatus || 'Proses Dokumen'}
                  </span>
                  <span className="text-slate-400 font-mono tabular-nums">
                    Diperbarui{' '}
                    {new Date(folder.updatedAt).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                {folder.notes ? (
                  <div className="mt-3 p-2.5 bg-amber-50/70 border border-amber-200/80 rounded-lg space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-amber-800">
                      <span className="inline-flex items-center gap-1">
                        <StickyNote className="w-3 h-3 shrink-0" />
                        Catatan Folder
                      </span>
                      {(folder.notesUpdatedAt || folder.updatedAt) && (
                        <span className="font-mono tabular-nums text-[10px] text-amber-700/80">
                          {new Date(
                            folder.notesUpdatedAt || folder.updatedAt
                          ).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 line-clamp-2 leading-relaxed">
                      {folder.notes}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                    <StickyNote className="w-3.5 h-3.5 shrink-0" />
                    <span>Belum ada catatan</span>
                  </div>
                )}
              </div>

              <div className="mt-5 pt-3.5 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>
                    {folder.fileCount} file · {formatFileSize(folder.totalSize)}
                  </span>
                  <span>
                    {new Date(folder.updatedAt).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">Kode:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {folder.folderAccessCode}
                    </span>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleCopyCode(e, folder.id, folder.folderAccessCode)
                      }
                      title="Salin kode akses folder"
                      className="p-1 text-slate-400 hover:text-slate-900 rounded"
                    >
                      {copiedId === folder.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyShareLink(
                          folder.folderAccessCode,
                          `Folder ${folder.studentName}`
                        );
                      }}
                      title="Salin link akses langsung folder ini"
                      className="p-1 text-slate-400 hover:text-slate-900 rounded"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 group-hover:text-slate-900">
                    Buka Folder
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create Student Folder Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-folder-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="create-folder-title" className="text-base font-semibold text-slate-900">
                Buat Folder Siswa Baru
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap Siswa
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Budi Santoso"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kelas / Angkatan / Program
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: XII RPL 1 · Angkatan 2026"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status Berkas / Proses
                  </label>
                  <select
                    value={folderStatus}
                    onChange={(e) =>
                      setFolderStatus(e.target.value as FolderProcessStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="Proses Dokumen">Proses Dokumen</option>
                    <option value="Lengkap">Lengkap</option>
                    <option value="Menunggu">Menunggu</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Akses Folder
                </label>
                <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200 mb-2">
                  <button
                    type="button"
                    onClick={() => setCodeMode('auto')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      codeMode === 'auto'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Otomatis (Mis. BUDI-4821)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeMode('custom')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      codeMode === 'custom'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Tentukan Sendiri
                  </button>
                </div>

                {codeMode === 'custom' && (
                  <input
                    type="text"
                    placeholder="Contoh: BUDI-2026"
                    value={customFolderCode}
                    onChange={(e) =>
                      setCustomFolderCode(normalizeAccessCode(e.target.value))
                    }
                    maxLength={24}
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Folder (Opsional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Keterangan berkas rapor, ijazah, sertifikat, dll."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  {isCreating ? 'Membuat...' : 'Simpan Folder Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Folder Modal */}
      {confirmDeleteFolder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-5 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Hapus Folder {confirmDeleteFolder.studentName}?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Seluruh{' '}
              <span className="font-semibold text-slate-900 tabular-nums">
                {confirmDeleteFolder.fileCount} berkas
              </span>{' '}
              di dalam folder ini akan ikut terhapus secara permanen.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteFolder(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteFolder(confirmDeleteFolder.id);
                  setConfirmDeleteFolder(null);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                Ya, Hapus Folder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
