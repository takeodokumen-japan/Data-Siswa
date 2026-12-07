import React, { useRef, useState } from 'react';
import {
  X,
  UploadCloud,
  MessageCircle,
  MessageSquare,
  FileText,
  AlertCircle,
  Plus,
  Trash2,
  HelpCircle,
  Share2,
  KeyRound,
  StickyNote,
} from 'lucide-react';
import {
  CreateFolderPayload,
  FileSource,
  StudentFolder,
} from '../types/studentVault';
import {
  formatFileSize,
  getCategoryLabel,
  classifyFile,
  normalizeAccessCode,
} from '../utils/fileHelpers';
import { FileCategoryIcon } from './FileCategoryIcon';

interface ImportChatExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  folders: StudentFolder[];
  preselectedFolderId?: string;
  initialFiles?: File[];
  initialSource?: FileSource;
  initialDescription?: string;
  isShareTargetMode?: boolean;
  onImportFiles: (payload: {
    folderId: string;
    files: File[];
    source: FileSource;
    description: string;
    customFileCode?: string;
    appendToFolderNotes?: boolean;
  }) => Promise<void>;
  onCreateFolder?: (payload: CreateFolderPayload) => Promise<StudentFolder>;
}

export const ImportChatExportModal: React.FC<ImportChatExportModalProps> = ({
  isOpen,
  onClose,
  folders,
  preselectedFolderId,
  initialFiles,
  initialSource,
  initialDescription,
  isShareTargetMode = false,
  onImportFiles,
  onCreateFolder,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(
    preselectedFolderId || (folders[0]?.id ?? '')
  );
  const [source, setSource] = useState<FileSource>(initialSource || 'whatsapp');
  const [description, setDescription] = useState<string>(initialDescription || '');
  const [customFileCode, setCustomFileCode] = useState<string>('');
  const [appendToFolderNotes, setAppendToFolderNotes] = useState<boolean>(false);
  const [stagedFiles, setStagedFiles] = useState<File[]>(initialFiles || []);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [newFolderCode, setNewFolderCode] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // Sync preselected folder when prop changes
  React.useEffect(() => {
    if (preselectedFolderId) {
      setSelectedFolderId(preselectedFolderId);
    } else if (folders.length > 0 && !selectedFolderId) {
      setSelectedFolderId(folders[0].id);
    }
  }, [preselectedFolderId, folders, selectedFolderId]);

  // Sync initialFiles when opened from Web Share Target or external trigger
  React.useEffect(() => {
    if (isOpen && initialFiles && initialFiles.length > 0) {
      setStagedFiles(initialFiles);
      if (initialSource) setSource(initialSource);
      if (initialDescription) setDescription(initialDescription);
    }
  }, [isOpen, initialFiles, initialSource, initialDescription]);

  if (!isOpen) return null;

  const selectedFolder = folders.find((f) => f.id === selectedFolderId);

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg('');
    const newFiles = Array.from(fileList);

    // Auto-detect source if files match naming patterns
    for (const f of newFiles) {
      const name = f.name.toLowerCase();
      if (name.includes('whatsapp') || name.includes('_chat.txt') || name.startsWith('wa-')) {
        setSource('whatsapp');
      } else if (name.includes('line') || name.startsWith('[line]')) {
        setSource('line');
      }
    }

    setStagedFiles((prev) => [...prev, ...newFiles]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeStagedFile = (index: number) => {
    setStagedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleQuickCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim() || !onCreateFolder) return;
    setIsCreatingFolder(true);
    setErrorMsg('');
    try {
      const created = await onCreateFolder({
        studentName: newStudentName.trim(),
        className: newClassName.trim() || 'Umum',
        customFolderCode: newFolderCode.trim() || undefined,
      });
      setSelectedFolderId(created.id);
      setShowNewFolderInput(false);
      setNewStudentName('');
      setNewClassName('');
      setNewFolderCode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat folder baru.');
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleSubmitImport = async () => {
    if (!selectedFolderId) {
      setErrorMsg('Pilih folder siswa tujuan terlebih dahulu.');
      return;
    }
    if (stagedFiles.length === 0) {
      setErrorMsg('Pilih minimal satu berkas untuk disimpan.');
      return;
    }

    setIsUploading(true);
    setErrorMsg('');
    setUploadProgressText(`Menyimpan ${stagedFiles.length} berkas ke Supabase Storage...`);

    try {
      await onImportFiles({
        folderId: selectedFolderId,
        files: stagedFiles,
        source,
        description: description.trim(),
        customFileCode: stagedFiles.length === 1 && customFileCode.trim() ? customFileCode.trim() : undefined,
        appendToFolderNotes: appendToFolderNotes && Boolean(description.trim()),
      });
      setStagedFiles([]);
      setCustomFileCode('');
      setAppendToFolderNotes(false);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan berkas ke folder & cloud.'
      );
    } finally {
      setIsUploading(false);
      setUploadProgressText('');
    }
  };

  const totalSize = stagedFiles.reduce((acc, f) => acc + f.size, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isUploading) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isShareTargetMode
                  ? 'bg-blue-50 border-blue-200 text-blue-600'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-600'
              }`}
            >
              {isShareTargetMode ? (
                <Share2 className="w-5 h-5" />
              ) : (
                <MessageSquare className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {isShareTargetMode
                  ? 'Terima File Bagikan (Share Target)'
                  : 'Impor Dokumen & Chat LINE / WhatsApp'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Simpan PDF, Word, Excel, Gambar, ZIP &amp; riwayat chat langsung ke folder siswa &amp; Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {/* Web Share Target Notification Banner */}
          {isShareTargetMode && (
            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-2.5 text-xs text-blue-900">
              <Share2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  {stagedFiles.length > 0
                    ? `${stagedFiles.length} berkas diterima dari menu Bagikan (Share)`
                    : 'Mode Penerima File Bagikan (Share Target)'}
                </div>
                <p className="text-blue-700 mt-0.5 leading-relaxed">
                  Pilih sumber dokumen (WhatsApp / LINE / Lainnya) dan folder nama siswa di bawah ini, lalu tekan tombol simpan untuk mengunggah ke Supabase bucket <code>siswa-files</code>.
                </p>
              </div>
            </div>
          )}

          {/* 1. Source Selection (WhatsApp vs LINE vs Lainnya) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                1. Pilih Sumber Dokumen
              </label>
              <button
                type="button"
                onClick={() => setShowGuide(!showGuide)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-800"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Cara Unduh / Bagikan?
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setSource('whatsapp')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                  source === 'whatsapp'
                    ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600 text-emerald-950'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <MessageCircle className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold">WhatsApp</span>
                </div>
                <span className="text-[11px] text-slate-500 leading-snug">
                  Dokumen, foto &amp; chat WA
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSource('line')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                  source === 'line'
                    ? 'border-green-600 bg-green-50/70 ring-1 ring-green-600 text-green-950'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-[#06C755] text-white flex items-center justify-center shrink-0">
                    <MessageSquare className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold">LINE</span>
                </div>
                <span className="text-[11px] text-slate-500 leading-snug">
                  Berkas &amp; riwayat obrolan LINE
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSource('other')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                  source === 'other' || source === 'general'
                    ? 'border-slate-900 bg-slate-100 ring-1 ring-slate-900 text-slate-900'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-slate-700 text-white flex items-center justify-center shrink-0">
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold">Lainnya</span>
                </div>
                <span className="text-[11px] text-slate-500 leading-snug">
                  Aplikasi lain / umum
                </span>
              </button>
            </div>

            {/* Quick Export Guide collapsible */}
            {showGuide && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-2">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-emerald-600" />
                  Petunjuk Menerima File dari LINE &amp; WhatsApp:
                </div>
                <ul className="list-disc list-inside space-y-1 text-[11px] leading-relaxed">
                  <li>
                    <strong>Via Bagikan HP (PWA Share Target):</strong> Pasang aplikasi Data Siswa Takeo di HP (Install PWA), lalu pilih <em>Share / Bagikan</em> pada PDF, Word, Excel, atau foto di LINE/WhatsApp &rarr; pilih <strong>Data Siswa Takeo</strong>.
                  </li>
                  <li>
                    <strong>Via Unduhan Manual:</strong> Unduh dokumen atau ekspor obrolan (<code>.txt</code>) dari WhatsApp / LINE, lalu pilih atau seret banyak berkas sekaligus ke area unggah di bawah.
                  </li>
                </ul>
              </div>
            )}
          </div>

          {/* 2. Destination Folder Selection */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                2. Folder Siswa Tujuan
              </label>
              {onCreateFolder && !showNewFolderInput && (
                <button
                  type="button"
                  onClick={() => setShowNewFolderInput(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-800"
                >
                  <Plus className="w-3 h-3" />
                  Buat Folder Siswa Baru
                </button>
              )}
            </div>

            {!showNewFolderInput ? (
              <div className="space-y-2">
                <select
                  value={selectedFolderId}
                  onChange={(e) => setSelectedFolderId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer font-medium"
                >
                  {folders.length === 0 && (
                    <option value="">Belum ada folder siswa — buat folder baru</option>
                  )}
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.studentName} ({f.className || 'Umum'}) — Kode: {f.folderAccessCode}
                    </option>
                  ))}
                </select>
                {selectedFolder && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                    <span>
                      Kode Akses Folder:{' '}
                      <strong className="font-mono text-slate-900">
                        {selectedFolder.folderAccessCode}
                      </strong>
                    </span>
                    <span className="truncate max-w-[260px]">
                      Status: <strong>{selectedFolder.folderStatus || 'Proses Dokumen'}</strong>
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="text-xs font-semibold text-slate-900">Buat Folder Siswa Langsung:</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Nama Siswa (wajib)"
                    value={newStudentName}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="Kelas / Angkatan"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="Kode Folder (opsional)"
                    value={newFolderCode}
                    onChange={(e) => setNewFolderCode(normalizeAccessCode(e.target.value))}
                    maxLength={24}
                    className="px-3 py-1.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewFolderInput(false)}
                    className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isCreatingFolder || !newStudentName.trim()}
                    onClick={handleQuickCreateFolder}
                    className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded-lg disabled:opacity-50"
                  >
                    {isCreatingFolder ? 'Menyimpan...' : 'Buat Folder'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Description / Notes & Optional Access Code */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className={stagedFiles.length <= 1 ? 'sm:col-span-2 space-y-1.5' : 'sm:col-span-3 space-y-1.5'}>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                3. Keterangan / Catatan Singkat (Opsional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Misal: Ijazah & Paspor dikirim via WhatsApp/LINE"
                className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            {stagedFiles.length <= 1 && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  Kode File (Opsional)
                </label>
                <input
                  type="text"
                  value={customFileCode}
                  onChange={(e) => setCustomFileCode(normalizeAccessCode(e.target.value))}
                  maxLength={24}
                  placeholder="Otomatis"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono uppercase bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
            )}
          </div>

          {description.trim() && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={appendToFolderNotes}
                onChange={(e) => setAppendToFolderNotes(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <StickyNote className="w-3.5 h-3.5 text-amber-600" />
              <span>Tambahkan juga keterangan ini ke Catatan Folder siswa</span>
            </label>
          )}

          {/* 4. Drag & Drop Multi-file Selection Area */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                4. Daftar Berkas yang Akan Disimpan
              </label>
              {stagedFiles.length > 0 && (
                <span className="text-xs font-mono text-slate-500">
                  {stagedFiles.length} berkas dipilih ({formatFileSize(totalSize)})
                </span>
              )}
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
                handleFilesAdded(e.dataTransfer.files);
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
              className={`cursor-pointer border-2 border-dashed rounded-xl py-5 px-4 text-center transition-colors ${
                isDragging
                  ? 'border-emerald-600 bg-emerald-50/60'
                  : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-slate-400'
              }`}
            >
              <UploadCloud className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="mt-2 text-xs sm:text-sm font-semibold text-slate-800">
                Seret dokumen ke sini, atau klik untuk menambah berkas
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Mendukung PDF, Word (.docx/.doc), Excel (.xlsx/.xls/.csv), Gambar (JPG/PNG), ZIP &amp; riwayat chat (.txt)
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleFilesAdded(e.target.files)}
              />
            </div>

            {/* List of Staged Files */}
            {stagedFiles.length > 0 && (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto bg-white">
                {stagedFiles.map((file, idx) => {
                  const cat = classifyFile(file.name, file.type);
                  return (
                    <div
                      key={`${file.name}-${idx}`}
                      className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileCategoryIcon category={cat} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate max-w-[280px]">
                            {file.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                            {formatFileSize(file.size)} · {getCategoryLabel(cat)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeStagedFile(idx)}
                        disabled={isUploading}
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                        title="Hapus berkas"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isUploading && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                <span>{uploadProgressText}</span>
              </div>
              <div className="w-full h-1.5 bg-emerald-200 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full animate-pulse w-3/4" />
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
          <div className="text-xs text-slate-500">
            {stagedFiles.length > 0
              ? `${stagedFiles.length} berkas siap disimpan ke Supabase`
              : 'Pilih minimal 1 berkas'}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isUploading}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isUploading || stagedFiles.length === 0}
              onClick={handleSubmitImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors shadow-xs"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {isUploading ? 'Menyimpan...' : 'Simpan ke Folder & Supabase'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
