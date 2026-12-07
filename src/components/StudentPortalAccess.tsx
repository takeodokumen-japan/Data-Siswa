import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Search,
  AlertTriangle,
  FolderOpen,
  Eye,
  Download,
  StickyNote,
  Link2,
} from 'lucide-react';
import {
  PortalLookupResult,
  StudentFileRecord,
  StudentFolder,
} from '../types/studentVault';
import {
  formatFileSize,
  getCategoryLabel,
  normalizeAccessCode,
} from '../utils/fileHelpers';
import { FileCategoryIcon } from './FileCategoryIcon';

interface StudentPortalAccessProps {
  initialCode?: string;
  onLookup: (code: string) => Promise<PortalLookupResult>;
  onPreviewFile: (
    file: StudentFileRecord,
    context?: { folder?: StudentFolder; siblings?: StudentFileRecord[] }
  ) => Promise<void>;
  onDownloadFile: (file: StudentFileRecord) => Promise<void>;
  onCopyShareLink?: (code?: string, label?: string) => void;
  demoCodes: Array<{ label: string; code: string }>;
}

export const StudentPortalAccess: React.FC<StudentPortalAccessProps> = ({
  initialCode,
  onLookup,
  onPreviewFile,
  onDownloadFile,
  onCopyShareLink,
  demoCodes,
}) => {
  const [codeInput, setCodeInput] = useState(initialCode ? normalizeAccessCode(initialCode) : '');
  const [isSearching, setIsSearching] = useState(false);
  const [result, setResult] = useState<PortalLookupResult | null>(null);

  const runLookup = useCallback(
    async (raw: string) => {
      const clean = normalizeAccessCode(raw);
      setCodeInput(clean);
      if (!clean) return;
      setIsSearching(true);
      try {
        const res = await onLookup(clean);
        setResult(res);
      } finally {
        setIsSearching(false);
      }
    },
    [onLookup]
  );

  useEffect(() => {
    if (initialCode && initialCode.trim()) {
      runLookup(initialCode);
    }
  }, [initialCode, runLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runLookup(codeInput);
  };

  return (
    <div className="space-y-6">
      {/* Portal Entry Box */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="max-w-2xl mx-auto">
          <div className="text-center space-y-3">
            <div className="flex justify-center mb-1">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-white ring-4 ring-red-100 shadow-md">
                <img
                  src="/assets/aistudio/1000000773_d45dc8ae.jpeg"
                  alt="Logo Takeo Japan Konsultan"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div>
              <span className="inline-block text-[11px] font-bold tracking-wider uppercase text-red-600 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full mb-1.5">
                Takeo Japan Konsultan
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Portal Akses Data Siswa Takeo
              </h1>
            </div>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl mx-auto">
              Masukkan Kode Akses Folder Siswa atau Kode Akses File Data Siswa Takeo
              untuk melihat pratinjau langsung di browser maupun mengunduh dokumen.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Masukkan Kode Akses (contoh: BUDI-2026 atau DOC-9421)"
                aria-label="Masukkan Kode Akses"
                className="w-full pl-10 pr-4 py-3 text-sm sm:text-base font-mono tracking-wider bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching || !codeInput.trim()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              {isSearching ? 'Memeriksa...' : 'Buka Akses'}
            </button>
          </form>

          {/* Clickable Demo Codes */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
            <span>Uji coba kode:</span>
            {demoCodes.map((d) => (
              <button
                key={d.code}
                type="button"
                onClick={() => runLookup(d.code)}
                className="font-mono font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2 decoration-slate-300 hover:decoration-slate-900"
              >
                {d.code} ({d.label})
              </button>
            ))}
            <button
              type="button"
              onClick={() => runLookup('KODE-SALAH')}
              className="font-mono font-medium text-red-600 hover:text-red-700 underline underline-offset-2 decoration-red-200"
            >
              KODE-SALAH (Uji Error)
            </button>
          </div>
        </div>
      </section>

      {/* Error State */}
      {result && result.status === 'not_found' && (
        <section
          role="alert"
          className="max-w-3xl mx-auto bg-white border border-red-200 rounded-xl p-5 flex items-start gap-3.5"
        >
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">
              Kode Akses Salah atau Tidak Ditemukan
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {result.message}
            </p>
          </div>
        </section>
      )}

      {/* Unlocked Full Student Folder */}
      {result && result.status === 'folder_found' && result.folder && (
        <section className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-800 shrink-0">
                <FolderOpen className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-mono text-emerald-700 font-medium">
                  Akses Folder Terbuka · {result.folder.folderAccessCode}
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {result.folder.studentName}
                </h2>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                  <span>
                    {result.folder.className} · {result.files?.length ?? 0} berkas tersedia
                  </span>
                  {result.folder.folderStatus && (
                    <span className="inline-block px-2 py-0.5 font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                      {result.folder.folderStatus}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {onCopyShareLink && (
              <button
                type="button"
                onClick={() =>
                  onCopyShareLink(
                    result.folder!.folderAccessCode,
                    `Folder ${result.folder!.studentName}`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 self-start sm:self-center shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                Salin Link Folder
              </button>
            )}
          </div>

          {result.folder.notes && (
            <div className="px-5 sm:px-6 py-3 bg-amber-50/70 border-b border-amber-200/80 flex items-start gap-2.5 text-xs text-slate-700">
              <StickyNote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <div className="font-semibold text-amber-900">
                  Catatan Folder
                  {(result.folder.notesUpdatedAt || result.folder.updatedAt) && (
                    <span className="ml-2 font-mono font-normal text-[11px] text-amber-700">
                      (Diperbarui{' '}
                      {new Date(
                        result.folder.notesUpdatedAt || result.folder.updatedAt
                      ).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                      )
                    </span>
                  )}
                </div>
                <p className="leading-relaxed whitespace-pre-wrap">{result.folder.notes}</p>
              </div>
            </div>
          )}

          {!result.files || result.files.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada berkas yang diunggah ke dalam folder siswa ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {result.files.map((file) => {
                return (
                  <div
                    key={file.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <FileCategoryIcon category={file.category} size="md" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {file.fileName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {getCategoryLabel(file.category)} · {formatFileSize(file.fileSize)} ·{' '}
                          {new Date(file.uploadedAt).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewFile(file, {
                            folder: result.folder,
                            siblings: result.files,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Lihat / Tinjau
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadFile(file)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Unlocked Single File */}
      {result && result.status === 'file_found' && result.file && (
        <section className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start gap-4">
            <FileCategoryIcon category={result.file.category} size="lg" />
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-mono text-emerald-700 font-medium">
                Kode File Terbuka · {result.file.fileAccessCode}
              </div>
              <h2 className="text-lg font-bold text-slate-900 break-words">
                {result.file.fileName}
              </h2>
              <div className="text-xs text-slate-600">
                Pemilik Folder:{' '}
                <span className="font-semibold text-slate-900">
                  {result.folder?.studentName || 'Siswa'}
                </span>{' '}
                {result.folder?.className ? `(${result.folder.className})` : ''}
              </div>
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs">
            <div>
              <dt className="text-slate-500">Ukuran</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                {formatFileSize(result.file.fileSize)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Tipe MIME</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 truncate">
                {result.file.mimeType}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Tanggal Unggah</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                {new Date(result.file.uploadedAt).toLocaleDateString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </dd>
            </div>
          </dl>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            {onCopyShareLink ? (
              <button
                type="button"
                onClick={() =>
                  onCopyShareLink(result.file!.fileAccessCode, result.file!.fileName)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                <Link2 className="w-3.5 h-3.5" />
                Salin Link File
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onPreviewFile(result.file!, {
                    folder: result.folder,
                    siblings: [result.file!],
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Eye className="w-4 h-4" />
                Lihat / Tinjau
              </button>
              <button
                type="button"
                onClick={() => onDownloadFile(result.file!)}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Download className="w-4 h-4" />
                Unduh File
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
