import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  ExternalLink,
  ArrowLeft,
  AlertTriangle,
  Loader2,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  MessageCircle,
  Search,
  UploadCloud,
  FileEdit,
  HelpCircle,
  Monitor,
  Smartphone,
  Info,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import { StudentFileRecord, StudentFolder } from '../types/studentVault';
import { parseChatHistory, ChatParseResult } from '../utils/chatParser';
import { formatFileSize, getCategoryLabel } from '../utils/fileHelpers';
import { renderSafeHtmlToReact } from '../utils/safeHtmlToReact';
import { FileCategoryIcon } from './FileCategoryIcon';

export interface FilePreviewModalProps {
  file: StudentFileRecord | null;
  blob: Blob | null;
  folder?: StudentFolder | null;
  siblingFiles?: StudentFileRecord[];
  cloudFileUrl?: string | null;
  onSelectSibling?: (file: StudentFileRecord) => void;
  onClose: () => void;
  onDownload: (file: StudentFileRecord, blob: Blob) => void;
  onUploadRevision?: (
    file: StudentFileRecord,
    newFile: File,
    revisionNote?: string
  ) => Promise<StudentFileRecord>;
}

interface ParsedSheetData {
  name: string;
  rows: string[][];
  totalRows: number;
  totalCols: number;
  truncatedRows: boolean;
  truncatedCols: boolean;
}

const MAX_PREVIEW_ROWS = 250;
const MAX_PREVIEW_COLS = 40;

function columnIndexToLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  blob,
  folder,
  siblingFiles = [],
  cloudFileUrl = null,
  onSelectSibling,
  onClose,
  onDownload,
  onUploadRevision,
}) => {
  const [activeFile, setActiveFile] = useState<StudentFileRecord | null>(file);
  const [resolvedBlob, setResolvedBlob] = useState<Blob | null>(blob);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string>('');
  const [docxHtml, setDocxHtml] = useState<string>('');
  const [sheets, setSheets] = useState<ParsedSheetData[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState<number>(0);

  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string>('');

  const [zoomPct, setZoomPct] = useState<number>(100);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [prettyJson, setPrettyJson] = useState<boolean>(true);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [chatData, setChatData] = useState<ChatParseResult | null>(null);
  const [chatViewMode, setChatViewMode] = useState<'chat' | 'raw'>('chat');
  const [chatSearchQuery, setChatSearchQuery] = useState<string>('');

  // Office app launch feedback & Device guide modal
  const [officeLaunchFeedback, setOfficeLaunchFeedback] = useState<{
    appName: string;
    mode: 'launched' | 'downloaded';
  } | null>(null);
  const [showDeviceGuide, setShowDeviceGuide] = useState<boolean>(false);

  // Upload Revision State
  const [isRevisionModalOpen, setIsRevisionModalOpen] = useState<boolean>(false);
  const [revisionFile, setRevisionFile] = useState<File | null>(null);
  const [revisionNote, setRevisionNote] = useState<string>('');
  const [isSubmittingRevision, setIsSubmittingRevision] = useState<boolean>(false);
  const [revisionError, setRevisionError] = useState<string>('');
  const [revisionSuccessNotice, setRevisionSuccessNotice] = useState<string>('');
  const revisionInputRef = useRef<HTMLInputElement | null>(null);

  // Sync activeFile whenever incoming prop file changes
  useEffect(() => {
    setActiveFile(file);
    setResolvedBlob(blob);
    setIsRevisionModalOpen(false);
    setRevisionFile(null);
    setRevisionNote('');
    setRevisionError('');
    setRevisionSuccessNotice('');
    setOfficeLaunchFeedback(null);
  }, [file?.id, file?.uploadedAt, blob]);

  const currentFile = activeFile;
  const ext = (currentFile?.extension || '').toLowerCase();
  const isDocx =
    ext === 'docx' ||
    currentFile?.mimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isLegacyDoc = ext === 'doc' || currentFile?.mimeType === 'application/msword';
  const isWord = isDocx || isLegacyDoc || currentFile?.category === 'word';
  const isSpreadsheet =
    ['xlsx', 'xls', 'csv', 'ods'].includes(ext) || currentFile?.category === 'excel';
  const isJson = ext === 'json';
  const isTextOnly = currentFile?.category === 'text' && !isSpreadsheet;

  // Reset UI state when active file changes
  useEffect(() => {
    setZoomPct(100);
    setRotationDeg(0);
    setPrettyJson(true);
    setCopiedCode(false);
    setActiveSheetIdx(0);
    setDocxHtml('');
    setSheets([]);
    setTextContent('');
    setPreviewError('');
    setChatData(null);
    setChatViewMode('chat');
    setChatSearchQuery('');
  }, [currentFile?.id, currentFile?.uploadedAt]);

  // Resolve blob and parse DOCX/XLSX/Text
  useEffect(() => {
    if (!currentFile) {
      setResolvedBlob(null);
      setObjectUrl(null);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;

    const loadAndParse = async () => {
      setIsLoadingPreview(true);
      setPreviewError('');

      try {
        let activeBlob = resolvedBlob;
        const directUrl = currentFile.publicUrl || cloudFileUrl;
        if (
          !activeBlob &&
          directUrl &&
          (directUrl.startsWith('https://') || directUrl.startsWith('http://'))
        ) {
          const response = await fetch(directUrl);
          if (!response.ok) {
            throw new Error(`Gagal mengambil berkas dari cloud (${response.status}).`);
          }
          activeBlob = await response.blob();
        }

        if (!activeBlob) {
          throw new Error('Berkas tidak tersedia untuk pratinjau.');
        }

        if (cancelled) return;
        setResolvedBlob(activeBlob);

        if (
          currentFile.category === 'image' ||
          currentFile.category === 'pdf' ||
          currentFile.category === 'video' ||
          currentFile.category === 'audio'
        ) {
          createdObjectUrl = URL.createObjectURL(activeBlob);
          if (!cancelled) setObjectUrl(createdObjectUrl);
        } else if (isDocx) {
          const arrayBuffer = await activeBlob.arrayBuffer();
          const mammothModule = await import('mammoth/mammoth.browser');
          const mammoth = mammothModule.default ?? mammothModule;
          const result = await mammoth.convertToHtml({ arrayBuffer });
          if (cancelled) return;
          if (!result.value || !result.value.trim()) {
            setDocxHtml('<p>(Dokumen Word tidak memiliki teks yang dapat ditampilkan.)</p>');
          } else {
            setDocxHtml(result.value);
          }
        } else if (isSpreadsheet) {
          const arrayBuffer = await activeBlob.arrayBuffer();
          const XLSX = await import('xlsx');
          const workbook = XLSX.read(arrayBuffer, { type: 'array' });
          if (cancelled) return;

          if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
            throw new Error('Spreadsheet tidak memiliki lembar kerja (sheet).');
          }

          const parsedSheets: ParsedSheetData[] = workbook.SheetNames.map((name) => {
            const ws = workbook.Sheets[name];
            const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
              header: 1,
              defval: '',
            });

            const totalRows = rawMatrix.length;
            const totalCols = rawMatrix.reduce(
              (max, row) => Math.max(max, Array.isArray(row) ? row.length : 0),
              0
            );

            const slicedRows = rawMatrix.slice(0, MAX_PREVIEW_ROWS).map((row) => {
              const arr = Array.isArray(row) ? row : [];
              const colsCount = Math.min(Math.max(totalCols, 1), MAX_PREVIEW_COLS);
              const normalized: string[] = [];
              for (let c = 0; c < colsCount; c++) {
                const cell = arr[c];
                normalized.push(cell === null || cell === undefined ? '' : String(cell));
              }
              return normalized;
            });

            return {
              name,
              rows: slicedRows,
              totalRows,
              totalCols,
              truncatedRows: totalRows > MAX_PREVIEW_ROWS,
              truncatedCols: totalCols > MAX_PREVIEW_COLS,
            };
          });

          setSheets(parsedSheets);
          setActiveSheetIdx(0);
        } else if (isTextOnly) {
          const txt = await activeBlob.text();
          if (!cancelled) {
            setTextContent(txt.slice(0, 150000));
            const parsed = parseChatHistory(txt);
            if (parsed.isChat) {
              setChatData(parsed);
              setChatViewMode('chat');
            } else {
              setChatData(null);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal memproses berkas.';
          const isEncryptedOrCorrupt =
            msg.toLowerCase().includes('password') ||
            msg.toLowerCase().includes('encrypt') ||
            msg.toLowerCase().includes('zip') ||
            msg.toLowerCase().includes('corrupt');
          setPreviewError(
            isEncryptedOrCorrupt
              ? 'Dokumen tidak dapat dipratinjau karena rusak atau terproteksi kata sandi. Silakan unduh berkas untuk membukanya.'
              : `${msg} Silakan unduh berkas untuk membukanya di perangkat Anda.`
          );
        }
      } finally {
        if (!cancelled) setIsLoadingPreview(false);
      }
    };

    loadAndParse();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [currentFile, cloudFileUrl, isDocx, isSpreadsheet, isTextOnly]);

  // Escape key closes modal
  useEffect(() => {
    if (!currentFile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isRevisionModalOpen) {
          setIsRevisionModalOpen(false);
        } else if (showDeviceGuide) {
          setShowDeviceGuide(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentFile, isRevisionModalOpen, showDeviceGuide, onClose]);

  const safeDocxElements = useMemo(() => {
    if (!docxHtml) return null;
    return renderSafeHtmlToReact(docxHtml);
  }, [docxHtml]);

  const formattedText = useMemo(() => {
    if (!isJson || !prettyJson || !textContent) return textContent;
    try {
      return JSON.stringify(JSON.parse(textContent), null, 2);
    } catch {
      return textContent;
    }
  }, [isJson, prettyJson, textContent]);

  const filteredChatMessages = useMemo(() => {
    if (!chatData) return [];
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return chatData.messages;
    return chatData.messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.sender.toLowerCase().includes(q) ||
        (m.date && m.date.toLowerCase().includes(q))
    );
  }, [chatData, chatSearchQuery]);

  if (!currentFile) return null;

  const currentIdx = siblingFiles.findIndex((f) => f.id === currentFile.id);
  const prevFile = currentIdx > 0 ? siblingFiles[currentIdx - 1] : null;
  const nextFile =
    currentIdx >= 0 && currentIdx < siblingFiles.length - 1
      ? siblingFiles[currentIdx + 1]
      : null;

  const activeSheet = sheets[activeSheetIdx] ?? null;

  const handleCopyAccessCode = async () => {
    try {
      await navigator.clipboard.writeText(currentFile.fileAccessCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  // Office URI Scheme & Online Viewer Helpers
  const effectivePublicUrl = currentFile.publicUrl || cloudFileUrl || '';
  const hasPublicHttpUrl =
    effectivePublicUrl.startsWith('https://') || effectivePublicUrl.startsWith('http://');

  const officeWordUri = hasPublicHttpUrl
    ? `ms-word:ofe|u|${encodeURI(effectivePublicUrl)}`
    : null;
  const officeExcelUri = hasPublicHttpUrl
    ? `ms-excel:ofe|u|${encodeURI(effectivePublicUrl)}`
    : null;
  const officeOnlineViewerUrl = hasPublicHttpUrl
    ? `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(
        effectivePublicUrl
      )}`
    : null;

  const handleOpenOfficeApp = (appType: 'word' | 'excel') => {
    const targetUri = appType === 'word' ? officeWordUri : officeExcelUri;
    const appLabel = appType === 'word' ? 'Microsoft Word' : 'Microsoft Excel';

    if (targetUri) {
      // Try launching desktop/mobile protocol handler
      window.location.href = targetUri;
      setOfficeLaunchFeedback({
        appName: appLabel,
        mode: 'launched',
      });
    } else {
      // If local blob or no public URL yet, download directly and advise user
      if (resolvedBlob) {
        onDownload(currentFile, resolvedBlob);
        setOfficeLaunchFeedback({
          appName: appLabel,
          mode: 'downloaded',
        });
      }
    }
  };

  const handleRevisionFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      setRevisionFile(files[0]);
      setRevisionError('');
    }
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionFile) {
      setRevisionError('Silakan pilih berkas revisi dari perangkat Anda.');
      return;
    }

    if (!onUploadRevision) {
      setRevisionError('Fungsi unggah revisi belum dikonfigurasikan.');
      return;
    }

    setIsSubmittingRevision(true);
    setRevisionError('');

    try {
      const updated = await onUploadRevision(
        currentFile,
        revisionFile,
        revisionNote.trim() || undefined
      );

      setActiveFile(updated);
      setResolvedBlob(revisionFile);
      setIsRevisionModalOpen(false);
      setRevisionFile(null);
      setRevisionNote('');
      setRevisionSuccessNotice(
        `Revisi berkas "${updated.fileName}" berhasil disimpan ke folder siswa dan Supabase Cloud!`
      );
      setTimeout(() => setRevisionSuccessNotice(''), 5000);
    } catch (err) {
      setRevisionError(
        err instanceof Error ? err.message : 'Gagal mengunggah berkas revisi.'
      );
    } finally {
      setIsSubmittingRevision(false);
    }
  };

  const renderFileMetadataPanel = (reasonNotice?: string, isErrorNotice = false) => (
    <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      <div className="flex items-start gap-4">
        <FileCategoryIcon category={currentFile.category} size="lg" />
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-medium text-slate-500">
            {getCategoryLabel(currentFile.category)} · Format{' '}
            <span className="font-mono uppercase text-slate-800">
              .{currentFile.extension || 'bin'}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 break-words">
            {currentFile.fileName}
          </h3>
          {reasonNotice && (
            <div
              className={`mt-2 p-3 rounded-lg border flex items-start gap-2 text-xs leading-relaxed ${
                isErrorNotice
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {isErrorNotice && (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{reasonNotice}</span>
            </div>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs">
        <div>
          <dt className="text-slate-500">Folder Siswa</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {folder?.studentName || '—'}
            {folder?.className ? ` (${folder.className})` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Kode Akses File</dt>
          <dd className="mt-1 flex items-center gap-1.5 font-mono font-semibold text-slate-900">
            <span>{currentFile.fileAccessCode}</span>
            <button
              type="button"
              onClick={handleCopyAccessCode}
              className="p-1 text-slate-400 hover:text-slate-900 rounded"
              title="Salin kode file"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Format & Tipe MIME</dt>
          <dd className="mt-1 font-mono text-slate-800 break-all">
            {(currentFile.extension || '—').toUpperCase()} · {currentFile.mimeType}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Ukuran & Tanggal Unggah</dt>
          <dd className="mt-1 font-mono tabular-nums text-slate-800">
            {formatFileSize(currentFile.fileSize)} ·{' '}
            {new Date(currentFile.uploadedAt).toLocaleDateString('id-ID', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={() => setIsRevisionModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
        >
          <UploadCloud className="w-4 h-4 text-slate-600" />
          Unggah Revisi File
        </button>

        {resolvedBlob && (
          <button
            type="button"
            onClick={() => onDownload(currentFile, resolvedBlob)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors ml-auto"
          >
            <Download className="w-4 h-4" />
            Unduh File ({formatFileSize(currentFile.fileSize)})
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[94vh] max-w-5xl bg-white sm:border border-slate-200 sm:rounded-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Top Modal Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg shrink-0"
              aria-label="Kembali"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali
            </button>
            <div className="min-w-0">
              <h2
                id="preview-modal-title"
                className="text-sm font-semibold text-slate-900 truncate"
              >
                {currentFile.fileName}
              </h2>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 font-mono tabular-nums mt-0.5">
                <span className="font-sans font-medium text-slate-700">
                  Data Siswa Takeo
                </span>
                {folder?.studentName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans font-medium text-slate-700">
                      {folder.studentName}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{currentFile.fileAccessCode}</span>
                <span aria-hidden="true">·</span>
                <span>{formatFileSize(currentFile.fileSize)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {siblingFiles.length > 1 && onSelectSibling && (
              <div className="hidden md:flex items-center gap-1 mr-1">
                <button
                  type="button"
                  disabled={!prevFile}
                  onClick={() => prevFile && onSelectSibling(prevFile)}
                  title="Berkas sebelumnya"
                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 rounded-lg"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500 px-1">
                  {currentIdx + 1}/{siblingFiles.length}
                </span>
                <button
                  type="button"
                  disabled={!nextFile}
                  onClick={() => nextFile && onSelectSibling(nextFile)}
                  title="Berkas berikutnya"
                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 rounded-lg"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Quick Upload Revision Button */}
            <button
              type="button"
              onClick={() => setIsRevisionModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              title="Unggah hasil revisi/editan berkas ini ke folder siswa"
            >
              <UploadCloud className="w-3.5 h-3.5 text-slate-700" />
              <span className="hidden sm:inline">Unggah Revisi</span>
              <span className="sm:hidden">Revisi</span>
            </button>

            {hasPublicHttpUrl && (
              <a
                href={effectivePublicUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka berkas langsung di tab baru via Public Storage Supabase"
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Link Publik</span>
              </a>
            )}

            {resolvedBlob && (
              <button
                type="button"
                onClick={() => onDownload(currentFile, resolvedBlob)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Unduh File</span>
                <span className="sm:hidden">Unduh</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              aria-label="Tutup pratinjau"
            >
              <X className="w-4 h-4" />
              Tutup
            </button>
          </div>
        </div>

        {/* Success Revision Notice Banner */}
        {revisionSuccessNotice && (
          <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between text-xs text-emerald-800">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {revisionSuccessNotice}
            </span>
            <button
              type="button"
              onClick={() => setRevisionSuccessNotice('')}
              className="text-emerald-700 hover:text-emerald-900 text-xs"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Office App Launch Notification Banner */}
        {officeLaunchFeedback && (
          <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                {officeLaunchFeedback.mode === 'launched' ? (
                  <>
                    Membuka di <strong>{officeLaunchFeedback.appName}</strong>. Jika aplikasi
                    tidak terbuka otomatis, pastikan aplikasi Office terpasang di perangkat Anda
                    atau klik <strong>Unduh File</strong>.
                  </>
                ) : (
                  <>
                    Dokumen telah diunduh. Silakan buka file dengan{' '}
                    <strong>{officeLaunchFeedback.appName}</strong> di komputer atau HP Anda.
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowDeviceGuide(true)}
                className="font-semibold underline underline-offset-2 hover:text-blue-950"
              >
                Lihat Panduan Buka & Edit
              </button>
              <button
                type="button"
                onClick={() => setOfficeLaunchFeedback(null)}
                className="text-blue-600 hover:text-blue-900 px-1"
                aria-label="Tutup notifikasi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Microsoft Word Specialized Toolbar */}
        {!isLoadingPreview && !previewError && isWord && (
          <div className="px-4 sm:px-5 py-2.5 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 mr-1">
                <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Dokumen Word</span>
                <span className="text-[11px] font-mono text-blue-700 bg-blue-100/70 px-1.5 py-0.5 rounded">
                  .{currentFile.extension || 'docx'}
                </span>
              </span>

              {/* Action Button: Open in Word Desktop/Mobile App */}
              <button
                type="button"
                onClick={() => handleOpenOfficeApp('word')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg shadow-xs transition-colors"
                title="Buka dokumen langsung di aplikasi Microsoft Word desktop atau HP"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>Buka di Microsoft Word</span>
              </button>

              {/* Action Button: Open in Office Online Viewer */}
              {officeOnlineViewerUrl && (
                <a
                  href={officeOnlineViewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-300 hover:bg-blue-50 rounded-lg transition-colors"
                  title="Lihat dokumen melalui Office Online Viewer resmi Microsoft"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                  <span>Office Online</span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDeviceGuide(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-800 hover:text-blue-950 hover:bg-blue-100/60 rounded-md transition-colors"
                title="Panduan penggunaan di Windows, Mac, Android, & iOS"
              >
                <HelpCircle className="w-3.5 h-3.5 text-blue-600" />
                <span>Panduan Edit</span>
              </button>
            </div>
          </div>
        )}

        {/* Microsoft Excel Specialized Toolbar */}
        {!isLoadingPreview && !previewError && isSpreadsheet && (
          <div className="px-4 sm:px-5 py-2.5 bg-emerald-50/70 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 mr-1">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Spreadsheet Excel</span>
                <span className="text-[11px] font-mono text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded">
                  .{currentFile.extension || 'xlsx'}
                </span>
              </span>

              {/* Action Button: Open in Excel Desktop/Mobile App */}
              <button
                type="button"
                onClick={() => handleOpenOfficeApp('excel')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-lg shadow-xs transition-colors"
                title="Buka berkas langsung di aplikasi Microsoft Excel desktop atau HP"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>Buka di Microsoft Excel</span>
              </button>

              {/* Action Button: Open in Office Online Viewer */}
              {officeOnlineViewerUrl && (
                <a
                  href={officeOnlineViewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg transition-colors"
                  title="Lihat spreadsheet via Office Online Viewer resmi Microsoft"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Office Online</span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeSheet && (
                <span className="text-xs font-mono tabular-nums text-emerald-800 hidden sm:inline">
                  {activeSheet.totalRows} baris × {activeSheet.totalCols} kolom
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowDeviceGuide(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:text-emerald-950 hover:bg-emerald-100/60 rounded-md transition-colors"
                title="Panduan penggunaan di Windows, Mac, Android, & iOS"
              >
                <HelpCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>Panduan Edit</span>
              </button>
            </div>
          </div>
        )}

        {/* Excel Multi-Sheet Tab Selector (when multiple sheets exist) */}
        {!isLoadingPreview && !previewError && isSpreadsheet && sheets.length > 0 && (
          <div className="px-4 sm:px-5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <span className="text-xs font-medium text-slate-500 mr-1 flex items-center gap-1 shrink-0">
                <Layers className="w-3.5 h-3.5" />
                Lembar:
              </span>
              {sheets.map((s, idx) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    idx === activeSheetIdx
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
            {activeSheet && (
              <div className="text-xs font-mono tabular-nums text-slate-500 sm:hidden">
                {activeSheet.totalRows} baris
              </div>
            )}
          </div>
        )}

        {/* Image Toolbar */}
        {!isLoadingPreview && !previewError && currentFile.category === 'image' && (
          <div className="px-4 sm:px-5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
              >
                <ZoomOut className="w-3.5 h-3.5" />
                Perkecil
              </button>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(300, z + 25))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                Perbesar
              </button>
              <button
                type="button"
                onClick={() => setRotationDeg((r) => (r - 90 + 360) % 360)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                title="Putar Kiri 90°"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                title="Putar Kanan 90°"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              {(zoomPct !== 100 || rotationDeg !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setZoomPct(100);
                    setRotationDeg(0);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600">
              Zoom: {zoomPct}% · Rotasi: {rotationDeg}°
            </div>
          </div>
        )}

        {/* JSON Toolbar */}
        {!isLoadingPreview && !previewError && isJson && (
          <div className="px-4 sm:px-5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="text-xs text-slate-600">Pratinjau Struktur JSON</div>
            <button
              type="button"
              onClick={() => setPrettyJson((v) => !v)}
              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              {prettyJson ? 'Tampilkan Mentah' : 'Format Rapi'}
            </button>
          </div>
        )}

        {/* Main Viewer Viewport */}
        <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 flex items-center justify-center min-h-[360px]">
          {isLoadingPreview ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-slate-800" />
              <div className="text-sm font-medium text-slate-800">
                Memuat pratinjau dokumen...
              </div>
              <div className="text-xs text-slate-500">
                Sedang memproses berkas {currentFile.fileName}
              </div>
            </div>
          ) : previewError ? (
            renderFileMetadataPanel(previewError, true)
          ) : currentFile.category === 'image' && objectUrl ? (
            <div className="w-full h-full flex items-center justify-center overflow-auto">
              <img
                src={objectUrl}
                alt={currentFile.fileName}
                style={{
                  transform: `scale(${zoomPct / 100}) rotate(${rotationDeg}deg)`,
                  transition: 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="max-w-full max-h-[65vh] object-contain rounded-lg border border-slate-200 bg-white origin-center"
              />
            </div>
          ) : currentFile.category === 'pdf' && objectUrl ? (
            <div className="w-full h-full flex flex-col gap-3">
              <iframe
                src={objectUrl}
                title={currentFile.fileName}
                className="w-full h-[66vh] sm:h-[70vh] rounded-lg border border-slate-200 bg-white"
              />
              <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                <span>Jika PDF tidak tampil di browser seluler, buka langsung di tab baru:</span>
                <a
                  href={objectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-slate-900 underline underline-offset-2 shrink-0"
                >
                  Buka PDF
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : isDocx && safeDocxElements ? (
            <div className="w-full max-w-3xl self-start bg-white border border-slate-200 rounded-xl p-6 sm:p-12 shadow-sm font-sans text-slate-800 leading-relaxed text-sm min-h-[500px]">
              <div className="pb-4 mb-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono">
                <span>Dokumen Word: {currentFile.fileName}</span>
                <span>Render HTML Mammoth</span>
              </div>
              <div className="prose prose-slate max-w-none text-slate-800 space-y-3 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-slate-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:my-2 [&_p]:leading-relaxed [&_table]:border-collapse [&_table]:w-full [&_table]:my-4 [&_table]:border [&_table]:border-slate-300 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_th]:bg-slate-100 [&_th]:font-semibold [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5">
                {safeDocxElements}
              </div>
            </div>
          ) : isSpreadsheet && activeSheet ? (
            <div className="w-full self-start space-y-3">
              {(activeSheet.truncatedRows || activeSheet.truncatedCols) && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Menampilkan maksimal {MAX_PREVIEW_ROWS} baris × {MAX_PREVIEW_COLS} kolom
                    pertama (total {activeSheet.totalRows} baris × {activeSheet.totalCols} kolom)
                    agar pratinjau tetap ringan.
                  </span>
                  {resolvedBlob && (
                    <button
                      type="button"
                      onClick={() => onDownload(currentFile, resolvedBlob)}
                      className="font-semibold underline underline-offset-2"
                    >
                      Unduh untuk data lengkap
                    </button>
                  )}
                </div>
              )}

              {activeSheet.rows.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                  Lembar kerja &quot;{activeSheet.name}&quot; tidak berisi data.
                </div>
              ) : (
                <div className="w-full max-h-[65vh] overflow-auto bg-white border border-slate-200 rounded-xl shadow-xs">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-300">
                      <tr>
                        <th className="py-2 px-2.5 text-center font-mono text-slate-500 border-r border-slate-200 w-10 bg-slate-100">
                          #
                        </th>
                        {activeSheet.rows[0]?.map((_, cIdx) => (
                          <th
                            key={cIdx}
                            className="py-2 px-3 text-center font-mono font-semibold text-slate-700 border-r last:border-r-0 border-slate-200 whitespace-nowrap"
                          >
                            {columnIndexToLetter(cIdx)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeSheet.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? 'bg-slate-50/90 font-semibold text-slate-900'
                              : 'hover:bg-slate-50/70 text-slate-700'
                          }
                        >
                          <td className="py-2 px-2.5 text-center font-mono tabular-nums text-slate-400 border-r border-slate-200 bg-slate-50">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="py-2 px-3 border-r last:border-r-0 border-slate-200 font-mono tabular-nums whitespace-nowrap max-w-[260px] truncate"
                              title={cell}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : isTextOnly && chatData?.isChat && chatViewMode === 'chat' ? (
            <div className="w-full h-[65vh] flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  {chatData.platform === 'whatsapp' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Ekspor Obrolan WhatsApp
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-800">
                      <MessageSquare className="w-3.5 h-3.5 text-green-600" />
                      Ekspor Obrolan LINE
                    </span>
                  )}
                  <span className="text-xs text-slate-500 font-mono">
                    {filteredChatMessages.length} pesan
                    {chatSearchQuery && ` (dari ${chatData.messages.length})`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={chatSearchQuery}
                      onChange={(e) => setChatSearchQuery(e.target.value)}
                      placeholder="Cari dalam obrolan..."
                      className="pl-8 pr-3 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900 w-36 sm:w-48"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatViewMode('raw')}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    Teks Mentah
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
                {filteredChatMessages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Tidak ada pesan yang cocok dengan &quot;{chatSearchQuery}&quot;
                  </div>
                ) : (
                  filteredChatMessages.map((msg, idx) => {
                    if (msg.isSystem) {
                      return (
                        <div key={msg.id || idx} className="flex justify-center my-1.5">
                          <span className="px-3 py-1 bg-white border border-slate-200 text-slate-600 text-[11px] rounded-full shadow-xs max-w-md text-center">
                            {msg.content}
                          </span>
                        </div>
                      );
                    }
                    const isEven = idx % 2 === 1;
                    return (
                      <div
                        key={msg.id || idx}
                        className={`flex flex-col ${isEven ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-[70%] p-3 rounded-2xl shadow-xs text-xs space-y-1 ${
                            isEven
                              ? 'bg-emerald-600 text-white rounded-br-none'
                              : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                          }`}
                        >
                          <div
                            className={`font-semibold text-[11px] flex items-center justify-between gap-4 ${
                              isEven ? 'text-emerald-100' : 'text-slate-900'
                            }`}
                          >
                            <span>{msg.sender}</span>
                            {msg.time && (
                              <span className="text-[10px] font-mono font-normal opacity-85">
                                {msg.date ? `${msg.date} ` : ''}
                                {msg.time}
                              </span>
                            )}
                          </div>
                          <div className="whitespace-pre-wrap leading-relaxed break-words font-sans">
                            {msg.content}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : isTextOnly ? (
            <div className="w-full flex flex-col space-y-2">
              {chatData?.isChat && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setChatViewMode('chat')}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                    Beralih ke Tampilan Obrolan Chat
                  </button>
                </div>
              )}
              <pre className="w-full h-[65vh] overflow-auto bg-white border border-slate-200 rounded-lg p-4 text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                {formattedText || '(Berkas teks kosong)'}
              </pre>
            </div>
          ) : currentFile.category === 'video' && objectUrl ? (
            <video
              src={objectUrl}
              controls
              className="max-w-full max-h-[68vh] rounded-lg bg-black"
            />
          ) : currentFile.category === 'audio' && objectUrl ? (
            <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center">
              <FileCategoryIcon category="audio" size="lg" />
              <div className="text-sm font-semibold text-slate-900 break-words">
                {currentFile.fileName}
              </div>
              <audio src={objectUrl} controls className="w-full" />
            </div>
          ) : isLegacyDoc ? (
            renderFileMetadataPanel(
              'Format Word lama (.doc) tidak didukung untuk konversi langsung di browser. Gunakan tombol "Buka di Microsoft Word" atau "Unduh File" untuk membukanya dengan Microsoft Word atau LibreOffice.',
              false
            )
          ) : (
            renderFileMetadataPanel(
              'Format berkas ini tidak dapat dirender langsung di browser. Unduh berkas untuk membukanya di perangkat Anda.',
              false
            )
          )}
        </div>

        {/* Mobile Bottom Prev/Next Navigation */}
        {siblingFiles.length > 1 && onSelectSibling && (
          <div className="md:hidden px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
            <button
              type="button"
              disabled={!prevFile}
              onClick={() => prevFile && onSelectSibling(prevFile)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Sebelumnya
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {currentIdx + 1} / {siblingFiles.length}
            </span>
            <button
              type="button"
              disabled={!nextFile}
              onClick={() => nextFile && onSelectSibling(nextFile)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg disabled:opacity-40"
            >
              Berikutnya
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Modal: Unggah Revisi File */}
      {isRevisionModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Pembaruan Dokumen
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Unggah Revisi File
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsRevisionModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div className="font-semibold text-slate-800">
                Dokumen Asal: {currentFile.fileName}
              </div>
              <div className="text-slate-600 font-mono">
                Folder: {folder?.studentName || 'Folder Siswa'} · Kode:{' '}
                {currentFile.fileAccessCode}
              </div>
            </div>

            <form onSubmit={handleSubmitRevision} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Pilih Berkas Revisi Baru <span className="text-red-500">*</span>
                </label>
                <div
                  onClick={() => revisionInputRef.current?.click()}
                  className="cursor-pointer border-2 border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/70 hover:bg-slate-50 rounded-xl p-5 text-center transition-colors"
                >
                  <UploadCloud className="w-7 h-7 text-slate-500 mx-auto" />
                  <div className="mt-2 text-xs font-medium text-slate-900">
                    {revisionFile
                      ? revisionFile.name
                      : 'Klik untuk memilih berkas revisi dari perangkat Anda'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {revisionFile
                      ? `${formatFileSize(revisionFile.size)} · Siap diunggah`
                      : 'Dapat berupa dokumen Word (.docx), Excel (.xlsx), PDF, dsb.'}
                  </div>
                  <input
                    ref={revisionInputRef}
                    type="file"
                    className="hidden"
                    onChange={handleRevisionFileSelect}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Catatan Revisi (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Pembaruan nilai semester 6, revisi biodata"
                  value={revisionNote}
                  onChange={(e) => setRevisionNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {revisionError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{revisionError}</span>
                </div>
              )}

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900 leading-relaxed">
                Berkas revisi akan menggantikan dokumen ini di folder siswa dan Supabase
                Cloud Storage. Riwayat tanggal dan catatan revisi akan otomatis diperbarui.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRevisionModalOpen(false)}
                  disabled={isSubmittingRevision}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!revisionFile || isSubmittingRevision}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-40 shadow-xs"
                >
                  {isSubmittingRevision ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Mengunggah Revisi...
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-3.5 h-3.5" />
                      Simpan & Perbarui Dokumen
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Panduan Perangkat (PC Desktop / Laptop / HP) */}
      {showDeviceGuide && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Panduan Akses & Edit
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Membuka & Mengedit di Word / Excel
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDeviceGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-900 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Monitor className="w-4 h-4 text-blue-600" />
                  <span>Komputer Desktop / Laptop (Windows & Mac)</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-600">
                  <li>
                    Klik <strong>Buka di Microsoft Word/Excel</strong>: browser akan memanggil
                    protokol resmi Microsoft Office (<code>ms-word:</code> / <code>ms-excel:</code>)
                    dan otomatis membuka aplikasi yang terpasang di komputer Anda.
                  </li>
                  <li>
                    Di macOS, Safari/Chrome akan meminta konfirmasi izin <em>&quot;Open Microsoft Word?&quot;</em>.
                  </li>
                  <li>
                    Jika aplikasi Office desktop tidak terpasang, gunakan opsi <strong>Office Online</strong>{' '}
                    atau <strong>Unduh File</strong> untuk mengedit di LibreOffice/Google Docs.
                  </li>
                </ul>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Smartphone className="w-4 h-4 text-emerald-600" />
                  <span>HP & Tablet (Android / iOS / iPadOS)</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-600">
                  <li>
                    Jika di HP Anda terpasang aplikasi <strong>Microsoft Word</strong>, <strong>Excel</strong>,{' '}
                    atau <strong>Microsoft 365</strong>, tombol akan langsung membuka dokumen di aplikasi HP tersebut.
                  </li>
                  <li>
                    Anda juga dapat melihat dokumen langsung secara instan tanpa aplikasi menggunakan{' '}
                    <strong>Office Online Viewer</strong> resmi.
                  </li>
                </ul>
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-1 text-blue-950">
                <div className="font-semibold flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-blue-700" />
                  <span>Cara Menyimpan Perubahan (Revisi)</span>
                </div>
                <p className="text-[11px] leading-relaxed text-blue-900">
                  Setelah selesai mengedit file di Word/Excel komputer atau HP Anda, simpan file ke perangkat,
                  lalu klik tombol <strong>Unggah Revisi</strong> di Data Siswa Takeo. Dokumen di folder siswa
                  akan otomatis diperbarui secara real-time di Supabase Cloud.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowDeviceGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs"
              >
                Saya Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
