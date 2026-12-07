import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  UploadCloud,
  Eye,
  Download,
  Trash2,
  Edit3,
  AlertCircle,
  StickyNote,
  Save,
  Clock,
  Pencil,
  Link2,
  MessageSquare,
  MessageCircle,
  Filter,
  FileEdit,
  FileText,
  FileSpreadsheet,
  X,
  Loader2,
} from 'lucide-react';
import {
  FileSource,
  StudentFileRecord,
  StudentFolder,
  UploadToFolderPayload,
} from '../types/studentVault';
import {
  formatFileSize,
  getCategoryLabel,
  normalizeAccessCode,
} from '../utils/fileHelpers';
import { FileCategoryIcon } from './FileCategoryIcon';

interface StudentFolderDetailProps {
  folder: StudentFolder;
  files: StudentFileRecord[];
  onBack: () => void;
  onEditFolder: (folder: StudentFolder) => void;
  onUpdateFolderCode: (folderId: string, newCode: string) => Promise<void>;
  onUpdateFolderNotes: (folderId: string, notes: string) => Promise<void>;
  onUploadFile: (payload: UploadToFolderPayload) => Promise<StudentFileRecord>;
  onPreviewFile: (file: StudentFileRecord) => Promise<void>;
  onDownloadFile: (file: StudentFileRecord) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onCopyShareLink: (code?: string, label?: string) => void;
  onOpenImportChatModal?: (folderId: string) => void;
  onUploadRevision?: (
    file: StudentFileRecord,
    newFile: File,
    revisionNote?: string
  ) => Promise<StudentFileRecord>;
}

export const StudentFolderDetail: React.FC<StudentFolderDetailProps> = ({
  folder,
  files,
  onBack,
  onEditFolder,
  onUpdateFolderCode,
  onUpdateFolderNotes,
  onUploadFile,
  onPreviewFile,
  onDownloadFile,
  onDeleteFile,
  onCopyShareLink,
  onOpenImportChatModal,
  onUploadRevision,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [customFileCode, setCustomFileCode] = useState('');
  const [uploadSource, setUploadSource] = useState<FileSource>('general');
  const [uploadDescription, setUploadDescription] = useState('');
  const [activeSourceFilter, setActiveSourceFilter] = useState<
    'all' | 'whatsapp' | 'line' | 'general'
  >('all');
  const [uploadError, setUploadError] = useState('');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingFolderCode, setEditingFolderCode] = useState(false);
  const [draftFolderCode, setDraftFolderCode] = useState(folder.folderAccessCode);
  const [codeUpdateError, setCodeUpdateError] = useState('');

  const [draftNotes, setDraftNotes] = useState(folder.notes || '');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesError, setNotesError] = useState('');
  const [notesSavedRecently, setNotesSavedRecently] = useState(false);

  const [pendingDeleteFile, setPendingDeleteFile] = useState<StudentFileRecord | null>(null);

  // Revision Upload Modal State
  const [revisionTargetFile, setRevisionTargetFile] = useState<StudentFileRecord | null>(null);
  const [revisionInputFile, setRevisionInputFile] = useState<File | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [isUploadingRevision, setIsUploadingRevision] = useState(false);
  const [revisionModalError, setRevisionModalError] = useState('');
  const revisionFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenOfficeAppFromTable = (file: StudentFileRecord, appType: 'word' | 'excel') => {
    if (file.publicUrl && (file.publicUrl.startsWith('https://') || file.publicUrl.startsWith('http://'))) {
      const scheme = appType === 'word' ? 'ms-word' : 'ms-excel';
      window.location.href = `${scheme}:ofe|u|${encodeURI(file.publicUrl)}`;
    } else {
      onDownloadFile(file);
    }
  };

  const handleSubmitFolderRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionTargetFile || !revisionInputFile || !onUploadRevision) return;
    setIsUploadingRevision(true);
    setRevisionModalError('');
    try {
      await onUploadRevision(
        revisionTargetFile,
        revisionInputFile,
        revisionNote.trim() || undefined
      );
      setRevisionTargetFile(null);
      setRevisionInputFile(null);
      setRevisionNote('');
    } catch (err) {
      setRevisionModalError(
        err instanceof Error ? err.message : 'Gagal mengunggah berkas revisi.'
      );
    } finally {
      setIsUploadingRevision(false);
    }
  };

  useEffect(() => {
    setDraftNotes(folder.notes || '');
    setNotesError('');
    setNotesSavedRecently(false);
  }, [folder.id, folder.notes]);

  const isNotesDirty = draftNotes.trim() !== (folder.notes || '').trim();
  const lastNotesTimestamp =
    folder.notesUpdatedAt || (folder.notes ? folder.updatedAt : undefined);

  const totalSize = files.reduce((acc, f) => acc + f.fileSize, 0);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError('');
    setIsUploading(true);
    try {
      const selected = Array.from(fileList);
      for (let i = 0; i < selected.length; i++) {
        await onUploadFile({
          folderId: folder.id,
          file: selected[i],
          // Apply custom code only if a single file is uploaded and user specified one
          customFileCode: selected.length === 1 ? customFileCode : undefined,
          source: uploadSource,
          description: uploadDescription.trim() || undefined,
        });
      }
      setCustomFileCode('');
      setUploadDescription('');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal mengunggah berkas ke folder.'
      );
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveFolderCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeUpdateError('');
    try {
      await onUpdateFolderCode(folder.id, draftFolderCode);
      setEditingFolderCode(false);
    } catch (err) {
      setCodeUpdateError(
        err instanceof Error ? err.message : 'Gagal memperbarui kode folder.'
      );
    }
  };

  const handleSaveNotes = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setNotesError('');
    setIsSavingNotes(true);
    try {
      await onUpdateFolderNotes(folder.id, draftNotes);
      setNotesSavedRecently(true);
      setTimeout(() => setNotesSavedRecently(false), 2000);
    } catch (err) {
      setNotesError(
        err instanceof Error ? err.message : 'Gagal menyimpan catatan folder.'
      );
    } finally {
      setIsSavingNotes(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Folder Header Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kembali ke Dashboard Data Siswa Takeo
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                {folder.studentName}
              </h1>
              <span
                className={`inline-block px-2.5 py-0.5 text-xs font-medium border rounded-md ${
                  folder.folderStatus === 'Lengkap'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : folder.folderStatus === 'Menunggu'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {folder.folderStatus || 'Proses Dokumen'}
              </span>
            </div>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <span className="font-sans">{folder.className}</span>
              <span aria-hidden="true">·</span>
              <span>{files.length} berkas</span>
              <span aria-hidden="true">·</span>
              <span>{formatFileSize(totalSize)}</span>
            </div>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                Diperbarui:{' '}
                {new Date(folder.updatedAt).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              {onOpenImportChatModal && (
                <button
                  type="button"
                  onClick={() => onOpenImportChatModal(folder.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors shadow-xs"
                  title="Impor kumpulan berkas hasil ekspor obrolan LINE atau WhatsApp ke folder ini"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                  Impor LINE & WA
                </button>
              )}
              <button
                type="button"
                onClick={() => onEditFolder(folder)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Folder
              </button>
            </div>
          </div>

          {/* Folder Access Code Box */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl shrink-0 min-w-[240px]">
            <div className="text-[11px] font-medium text-slate-500">
              Kode Akses Folder Siswa
            </div>
            {!editingFolderCode ? (
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="text-lg font-bold font-mono tracking-wider text-slate-900">
                  {folder.folderAccessCode}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => copyText('folder', folder.folderAccessCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    {copiedKey === 'folder' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Salin
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCopyShareLink(
                        folder.folderAccessCode,
                        `Folder ${folder.studentName}`
                      )
                    }
                    title="Salin tautan akses folder ini"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftFolderCode(folder.folderAccessCode);
                      setCodeUpdateError('');
                      setEditingFolderCode(true);
                    }}
                    title="Ubah kode akses folder"
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveFolderCode} className="mt-1.5 space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draftFolderCode}
                    onChange={(e) =>
                      setDraftFolderCode(normalizeAccessCode(e.target.value))
                    }
                    className="w-36 px-2.5 py-1 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md"
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingFolderCode(false)}
                    className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Batal
                  </button>
                </div>
                {codeUpdateError && (
                  <p className="text-[11px] text-red-600">{codeUpdateError}</p>
                )}
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Folder Notes Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-amber-600 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Catatan Folder Siswa
            </h2>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            {lastNotesTimestamp ? (
              <span>
                Pembaruan terakhir:{' '}
                {new Date(lastNotesTimestamp).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            ) : (
              <span className="font-sans">Belum ada catatan tersimpan</span>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveNotes} className="space-y-3">
          <textarea
            rows={3}
            value={draftNotes}
            onChange={(e) => setDraftNotes(e.target.value)}
            placeholder="Tulis catatan penting untuk folder siswa ini (mis. status kelengkapan berkas, progres administrasi, atau pengingat dokumen)..."
            aria-label={`Catatan untuk folder ${folder.studentName}`}
            className="w-full px-3.5 py-2.5 text-sm text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 leading-relaxed"
          />

          {notesError && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{notesError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {isNotesDirty ? (
                <span className="font-medium text-amber-700">
                  Perubahan catatan belum disimpan
                </span>
              ) : notesSavedRecently ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Catatan tersimpan
                </span>
              ) : (
                <span>Catatan ini terlihat pada daftar folder admin & portal folder.</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isNotesDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftNotes(folder.notes || '');
                    setNotesError('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batalkan
                </button>
              )}
              <button
                type="submit"
                disabled={isSavingNotes || !isNotesDirty}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingNotes ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Multi-Format Upload Zone inside Student Folder */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Unggah File ke Folder {folder.studentName} · Data Siswa Takeo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mendukung PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, JPG/PNG, ZIP, dan riwayat chat .txt
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs font-medium border border-slate-200">
              <button
                type="button"
                onClick={() => setUploadSource('other')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  uploadSource === 'general' || uploadSource === 'other'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lainnya
              </button>
              <button
                type="button"
                onClick={() => setUploadSource('whatsapp')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-all ${
                  uploadSource === 'whatsapp'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-emerald-700'
                }`}
              >
                <MessageCircle className="w-3 h-3" />
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setUploadSource('line')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-all ${
                  uploadSource === 'line'
                    ? 'bg-[#06C755] text-white shadow-xs'
                    : 'text-slate-600 hover:text-green-700'
                }`}
              >
                <MessageSquare className="w-3 h-3" />
                LINE
              </button>
            </div>

            <input
              type="text"
              placeholder="Catatan asal (opsional)"
              value={uploadDescription}
              onChange={(e) => setUploadDescription(e.target.value)}
              className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900 w-36 sm:w-44"
            />

            <input
              type="text"
              placeholder="Kode kustom"
              value={customFileCode}
              onChange={(e) => setCustomFileCode(normalizeAccessCode(e.target.value))}
              maxLength={24}
              className="px-2.5 py-1 text-xs font-mono uppercase bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900 w-28"
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFilesSelected(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`cursor-pointer border-2 border-dashed rounded-xl py-8 px-4 text-center transition-colors ${
            isDragging
              ? 'border-slate-900 bg-slate-100'
              : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-400'
          }`}
        >
          <UploadCloud className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="mt-2.5 text-sm font-medium text-slate-900">
            {isUploading
              ? 'Sedang mengunggah file ke folder...'
              : 'Seret & lepas file di sini, atau klik untuk memilih dari perangkat'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Bisa unggah satu atau beberapa berkas sekaligus · Setiap berkas otomatis mendapat kode unik
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
        </div>

        {uploadError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}
      </section>

      {/* File List inside Student Folder */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Berkas di Folder ({files.length})
            </h2>
          </div>

          {/* Filter Pills for Source */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveSourceFilter('all')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                activeSourceFilter === 'all'
                  ? 'bg-slate-900 text-white font-medium'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Semua ({files.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSourceFilter('whatsapp')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                activeSourceFilter === 'whatsapp'
                  ? 'bg-emerald-600 text-white font-medium'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <MessageCircle className="w-3 h-3" />
              WhatsApp ({files.filter((f) => f.source === 'whatsapp').length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSourceFilter('line')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                activeSourceFilter === 'line'
                  ? 'bg-[#06C755] text-white font-medium'
                  : 'bg-green-50 text-green-800 border border-green-200 hover:bg-green-100'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              LINE ({files.filter((f) => f.source === 'line').length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSourceFilter('general')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                activeSourceFilter === 'general'
                  ? 'bg-slate-800 text-white font-medium'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Lainnya ({files.filter((f) => !f.source || f.source === 'general' || f.source === 'other').length})
            </button>
          </div>
        </div>

        {files.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            Folder ini masih kosong. Unggah dokumen, gambar, atau hasil ekspor obrolan chat melalui area di atas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Nama Berkas</th>
                  <th className="py-3 px-4">Sumber Chat / Asal</th>
                  <th className="py-3 px-4">Kode File</th>
                  <th className="py-3 px-4 text-right">Ukuran</th>
                  <th className="py-3 px-4 text-right">Tanggal Unggah</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {files
                  .filter((file) => {
                    if (activeSourceFilter === 'all') return true;
                    if (activeSourceFilter === 'general') {
                      return !file.source || file.source === 'general' || file.source === 'other';
                    }
                    return file.source === activeSourceFilter;
                  })
                  .map((file) => {
                    return (
                      <tr key={file.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <FileCategoryIcon category={file.category} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 truncate max-w-[260px]">
                                {file.fileName}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[260px]">
                                {getCategoryLabel(file.category)} · {file.mimeType}
                              </div>
                              {file.description && (
                                <div className="text-[11px] text-slate-500 italic truncate max-w-[260px] mt-0.5">
                                  {file.description}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {file.source === 'whatsapp' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
                              <MessageCircle className="w-3 h-3 text-emerald-600" />
                              WhatsApp
                            </span>
                          ) : file.source === 'line' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-green-800 bg-green-50 border border-green-200 rounded-md">
                              <MessageSquare className="w-3 h-3 text-green-600" />
                              LINE
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                              {file.source === 'other' ? 'Lainnya' : 'Umum'}
                            </span>
                          )}
                        </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-xs text-slate-900">
                            {file.fileAccessCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(file.id, file.fileAccessCode)}
                            title="Salin kode file"
                            className="p-1 text-slate-400 hover:text-slate-900 rounded"
                          >
                            {copiedKey === file.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onCopyShareLink(file.fileAccessCode, file.fileName)
                            }
                            title="Salin link akses langsung file ini"
                            className="p-1 text-slate-400 hover:text-slate-900 rounded"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatFileSize(file.fileSize)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                        {new Date(file.uploadedAt).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat / Tinjau
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadFile(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Unduh
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteFile(file)}
                            title="Hapus berkas"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Delete File Confirmation */}
      {pendingDeleteFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-5 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Hapus Berkas dari Folder?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Berkas{' '}
              <span className="font-semibold text-slate-900">
                {pendingDeleteFile.fileName}
              </span>{' '}
              akan dihapus dari folder {folder.studentName}.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteFile(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteFile(pendingDeleteFile.id);
                  setPendingDeleteFile(null);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
