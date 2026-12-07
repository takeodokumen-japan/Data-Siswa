/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { FolderKanban, Link2 } from 'lucide-react';
import { CloudIntegrationView } from './components/CloudIntegrationView';
import { EditFolderModal } from './components/EditFolderModal';
import { FilePreviewModal } from './components/FilePreviewModal';
import { ImportChatExportModal } from './components/ImportChatExportModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StudentFolderDetail } from './components/StudentFolderDetail';
import { StudentFolderList } from './components/StudentFolderList';
import { StudentPortalAccess } from './components/StudentPortalAccess';
import { ToastMessage, ToastNotification } from './components/ToastNotification';
import { getAndClearStagedSharedFiles } from './utils/webShareTarget';
import {
  buildShareableAccessLink,
  onAdapterSwitch,
  studentVaultService,
  triggerStudentFileDownload,
} from './services/studentVault/studentVaultService';
import {
  CreateFolderPayload,
  FileSource,
  StudentFileRecord,
  StudentFolder,
  StudentFolderWithStats,
  UpdateFolderPayload,
  UploadToFolderPayload,
  VaultStatusSummary,
} from './types/studentVault';

type AppTab = 'folders' | 'portal' | 'cloud';

function readInitialUrlRoute(): {
  initialTab: AppTab;
  initialPortalCode: string;
  openedViaShareLink: boolean;
} {
  if (typeof window === 'undefined') {
    return { initialTab: 'folders', initialPortalCode: '', openedViaShareLink: false };
  }
  const params = new URLSearchParams(window.location.search);
  const rawCode = (params.get('code') || params.get('akses') || '').trim();
  const mode = (params.get('mode') || '').trim().toLowerCase();
  if (rawCode) {
    return {
      initialTab: 'portal',
      initialPortalCode: rawCode,
      openedViaShareLink: true,
    };
  }
  if (mode === 'portal' || params.get('portal') === '1') {
    return {
      initialTab: 'portal',
      initialPortalCode: '',
      openedViaShareLink: true,
    };
  }
  return { initialTab: 'folders', initialPortalCode: '', openedViaShareLink: false };
}

export default function App() {
  const [initialRoute] = useState(readInitialUrlRoute);
  const [activeTab, setActiveTab] = useState<AppTab>(initialRoute.initialTab);
  const [isRecipientView, setIsRecipientView] = useState<boolean>(
    initialRoute.openedViaShareLink
  );
  const [folders, setFolders] = useState<StudentFolderWithStats[]>([]);
  const [status, setStatus] = useState<VaultStatusSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [selectedFolderDetail, setSelectedFolderDetail] = useState<{
    folder: StudentFolder;
    files: StudentFileRecord[];
  } | null>(null);

  const [previewTarget, setPreviewTarget] = useState<{
    file: StudentFileRecord;
    blob: Blob;
    folder?: StudentFolder | null;
    siblings?: StudentFileRecord[];
  } | null>(null);

  const [editingFolder, setEditingFolder] = useState<StudentFolder | null>(null);
  const [isImportChatModalOpen, setIsImportChatModalOpen] = useState<boolean>(false);
  const [importChatFolderId, setImportChatFolderId] = useState<string | undefined>(undefined);
  const [sharedTargetFiles, setSharedTargetFiles] = useState<File[]>([]);
  const [sharedTargetSource, setSharedTargetSource] = useState<FileSource>('whatsapp');
  const [sharedTargetDescription, setSharedTargetDescription] = useState<string>('');
  const [isShareTargetMode, setIsShareTargetMode] = useState<boolean>(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAll = useCallback(
    async (keepFolderId?: string) => {
      setIsLoading(true);
      try {
        const [folderList, summary] = await Promise.all([
          studentVaultService.listFoldersWithStats(),
          studentVaultService.getStatus(),
        ]);
        setFolders(folderList);
        setStatus(summary);

        if (keepFolderId) {
          const detail = await studentVaultService.getFolderDetail(keepFolderId);
          setSelectedFolderDetail(detail);
        }
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Gagal Memuat Data Cloud',
          description:
            err instanceof Error ? err.message : 'Terjadi kesalahan saat membaca folder siswa.',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    refreshAll();

    // Listen to adapter switches (e.g. Supabase configured in UI)
    const unsubSwitch = onAdapterSwitch(() => {
      refreshAll();
    });

    // Real-time synchronization across devices (HP, Tablet, Laptop)
    const unsubRealtime = studentVaultService.subscribeToChanges
      ? studentVaultService.subscribeToChanges(() => {
          refreshAll(selectedFolderDetail?.folder?.id);
        })
      : () => {};

    // Check for files received via Web Share Target (PWA) or /share-target route
    getAndClearStagedSharedFiles().then((staged) => {
      const isSharePath =
        typeof window !== 'undefined' &&
        (window.location.pathname === '/share-target' ||
          window.location.search.includes('shared_target'));

      if (staged && (staged.files.length > 0 || staged.title || staged.text || staged.url)) {
        let detectedSource: FileSource = 'other';
        for (const f of staged.files) {
          const n = f.name.toLowerCase();
          if (n.includes('whatsapp') || n.includes('wa-')) detectedSource = 'whatsapp';
          else if (n.includes('line')) detectedSource = 'line';
        }
        setSharedTargetFiles(staged.files);
        setSharedTargetSource(detectedSource);
        setSharedTargetDescription(
          [staged.title, staged.text, staged.url].filter(Boolean).join(' · ') ||
            'Berkas diterima via Bagikan Perangkat (Share Target)'
        );
        setIsShareTargetMode(true);
        setIsImportChatModalOpen(true);
        pushToast({
          type: 'success',
          title:
            staged.files.length > 0
              ? `Menerima ${staged.files.length} Berkas Berbagi`
              : 'Menerima Data Share Target',
          description: 'Pilih folder siswa tujuan untuk menyimpan berkas ke Supabase.',
        });
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', '/');
        }
      } else if (isSharePath && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const title = params.get('title') || '';
        const text = params.get('text') || '';
        const url = params.get('url') || '';
        setSharedTargetFiles([]);
        setSharedTargetSource('whatsapp');
        setSharedTargetDescription([title, text, url].filter(Boolean).join(' · '));
        setIsShareTargetMode(true);
        setIsImportChatModalOpen(true);
        window.history.replaceState(null, '', '/');
      }
    });

    return () => {
      unsubSwitch();
      unsubRealtime();
    };
  }, [refreshAll, selectedFolderDetail?.folder?.id, pushToast]);

  const handleOpenFolder = async (folderId: string) => {
    const detail = await studentVaultService.getFolderDetail(folderId);
    if (detail) {
      setSelectedFolderDetail(detail);
      setActiveTab('folders');
    }
  };

  const handleCreateFolder = async (
    payload: CreateFolderPayload
  ): Promise<StudentFolder> => {
    const created = await studentVaultService.createFolder(payload);
    await refreshAll();
    pushToast({
      type: 'success',
      title: `Folder ${created.studentName} Dibuat`,
      description: `Kode akses folder: ${created.folderAccessCode}`,
    });
    return created;
  };

  const handleBatchImportChatFiles = async (payload: {
    folderId: string;
    files: File[];
    source: FileSource;
    description: string;
    customFileCode?: string;
    appendToFolderNotes?: boolean;
  }) => {
    let successCount = 0;
    for (let i = 0; i < payload.files.length; i++) {
      await studentVaultService.uploadFileToFolder({
        folderId: payload.folderId,
        file: payload.files[i],
        source: payload.source,
        description: payload.description,
        customFileCode:
          payload.files.length === 1 && payload.customFileCode
            ? payload.customFileCode
            : undefined,
      });
      successCount++;
    }

    if (payload.appendToFolderNotes && payload.description) {
      const target = folders.find((f) => f.id === payload.folderId);
      const existingNotes = (target?.notes || '').trim();
      const sourcePrefix =
        payload.source === 'whatsapp'
          ? '[WhatsApp]'
          : payload.source === 'line'
          ? '[LINE]'
          : '[Dokumen]';
      const updatedNotes = existingNotes
        ? `${existingNotes}\n${sourcePrefix} ${payload.description}`
        : `${sourcePrefix} ${payload.description}`;
      await studentVaultService.updateFolderNotes(payload.folderId, updatedNotes);
    }

    await refreshAll(
      selectedFolderDetail?.folder.id === payload.folderId
        ? payload.folderId
        : undefined
    );
    const sourceLabel =
      payload.source === 'whatsapp'
        ? 'WhatsApp'
        : payload.source === 'line'
        ? 'LINE'
        : 'Lainnya';
    pushToast({
      type: 'success',
      title: `Berkas ${sourceLabel} Tersimpan`,
      description: `${successCount} berkas telah tersimpan ke dalam folder siswa dan cloud storage.`,
    });
  };

  const handleUpdateFolderCode = async (folderId: string, newCode: string) => {
    const updated = await studentVaultService.updateFolderCode(folderId, newCode);
    await refreshAll(folderId);
    pushToast({
      type: 'success',
      title: 'Kode Akses Diperbarui',
      description: `Kode baru untuk ${updated.studentName}: ${updated.folderAccessCode}`,
    });
  };

  const handleUpdateFolderNotes = async (folderId: string, notes: string) => {
    const updated = await studentVaultService.updateFolderNotes(folderId, notes);
    await refreshAll(folderId);
    pushToast({
      type: 'success',
      title: 'Catatan Folder Disimpan',
      description: updated.notes
        ? `Catatan untuk folder ${updated.studentName} telah diperbarui.`
        : `Catatan folder ${updated.studentName} telah dikosongkan.`,
    });
  };

  const handleUpdateFolder = async (folderId: string, payload: UpdateFolderPayload) => {
    const updated = await studentVaultService.updateFolder(folderId, payload);
    await refreshAll(
      selectedFolderDetail?.folder.id === folderId ? folderId : undefined
    );
    pushToast({
      type: 'success',
      title: `Folder ${updated.studentName} Diperbarui`,
      description: `Status: ${updated.folderStatus || 'Proses Dokumen'} · Kode: ${updated.folderAccessCode}`,
    });
  };

  const handleDeleteFolder = async (folderId: string) => {
    await studentVaultService.deleteFolder(folderId);
    if (selectedFolderDetail?.folder.id === folderId) {
      setSelectedFolderDetail(null);
    }
    await refreshAll();
    pushToast({
      type: 'info',
      title: 'Folder Dihapus',
      description: 'Folder siswa beserta seluruh berkasnya telah dihapus dari Data Siswa Takeo.',
    });
  };

  const handleUploadFile = async (
    payload: UploadToFolderPayload
  ): Promise<StudentFileRecord> => {
    const saved = await studentVaultService.uploadFileToFolder(payload);
    await refreshAll(payload.folderId);
    pushToast({
      type: 'success',
      title: 'Berkas Berhasil Diunggah',
      description: `${saved.fileName} · Kode File: ${saved.fileAccessCode}`,
    });
    return saved;
  };

  const handleUploadRevision = async (
    file: StudentFileRecord,
    newFile: File,
    revisionNote?: string
  ): Promise<StudentFileRecord> => {
    if (!studentVaultService.uploadRevisedFile) {
      throw new Error('Fitur revisi belum tersedia pada adapter aktif.');
    }
    const updated = await studentVaultService.uploadRevisedFile(
      file.id,
      newFile,
      revisionNote
    );
    await refreshAll(file.folderId);

    // If currently previewing this file, update previewTarget state
    setPreviewTarget((prev) =>
      prev && prev.file.id === file.id
        ? {
            ...prev,
            file: updated,
            blob: newFile,
          }
        : prev
    );

    pushToast({
      type: 'success',
      title: 'Revisi Berkas Berhasil Disimpan',
      description: `${updated.fileName} telah diperbarui di folder siswa dan cloud storage.`,
    });
    return updated;
  };

  const handlePreviewFile = async (
    file: StudentFileRecord,
    context?: { folder?: StudentFolder; siblings?: StudentFileRecord[] }
  ) => {
    try {
      const blob = await studentVaultService.getFileBlob(file);
      const resolvedFolder =
        context?.folder ??
        (selectedFolderDetail?.folder.id === file.folderId
          ? selectedFolderDetail.folder
          : folders.find((f) => f.id === file.folderId) ?? null);
      const resolvedSiblings =
        context?.siblings ??
        (selectedFolderDetail?.folder.id === file.folderId
          ? selectedFolderDetail.files
          : [file]);

      setPreviewTarget({
        file,
        blob,
        folder: resolvedFolder,
        siblings: resolvedSiblings,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Gagal Membuka Pratinjau',
        description: err instanceof Error ? err.message : 'Berkas tidak dapat dimuat.',
      });
    }
  };

  const handleDownloadFile = async (
    file: StudentFileRecord,
    existingBlob?: Blob
  ) => {
    try {
      const blob = existingBlob || (await studentVaultService.getFileBlob(file));
      triggerStudentFileDownload(blob, file.fileName);
      await studentVaultService.recordDownload(file.id);
      await refreshAll(selectedFolderDetail?.folder.id);
      pushToast({
        type: 'success',
        title: 'Mengunduh Berkas',
        description: `${file.fileName}`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Unduhan Gagal',
        description: err instanceof Error ? err.message : 'Berkas tidak tersedia.',
      });
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    const activeFolderId = selectedFolderDetail?.folder.id;
    await studentVaultService.deleteFile(fileId);
    await refreshAll(activeFolderId);
    pushToast({
      type: 'info',
      title: 'Berkas Dihapus',
      description: 'Berkas telah dihapus dari folder siswa.',
    });
  };

  const handleCopyShareLink = useCallback(
    async (code?: string, label?: string) => {
      const link = buildShareableAccessLink(code);
      try {
        await navigator.clipboard.writeText(link);
        pushToast({
          type: 'success',
          title: code ? `Link ${label || code} Disalin` : 'Link Portal Akses Disalin',
          description: link,
        });
      } catch {
        pushToast({
          type: 'info',
          title: 'Salin Link Manual',
          description: link,
        });
      }
    },
    [pushToast]
  );

  const switchToAdminTab = (tab: AppTab) => {
    setIsRecipientView(false);
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const handleResetDemo = async () => {
    if (studentVaultService.resetDemoData) {
      await studentVaultService.resetDemoData();
      setSelectedFolderDetail(null);
      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Data Demo Data Siswa Takeo Dipulihkan',
        description: 'Folder Budi Santoso, Siti Rahma, dan Andi Wijaya siap digunakan.',
      });
    }
  };

  const demoCodes = [
    ...folders.slice(0, 2).map((f) => ({
      label: `Folder ${f.studentName.split(' ')[0]}`,
      code: f.folderAccessCode,
    })),
    { label: 'PDF', code: 'DOC-9421' },
    { label: 'Word', code: 'DOC-7104' },
    { label: 'Excel', code: 'XLS-7315' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark & Logo */}
          <button
            type="button"
            onClick={() => {
              if (!isRecipientView) {
                setSelectedFolderDetail(null);
                setActiveTab('folders');
              }
            }}
            className="flex items-center gap-3 text-left cursor-pointer group focus:outline-none shrink-0"
            aria-label="Beranda Data Siswa Takeo"
          >
            <div className="w-10 h-10 rounded-full overflow-hidden bg-white ring-2 ring-red-100 group-hover:ring-red-300 shadow-xs shrink-0 transition-all">
              <img
                src="/assets/aistudio/1000000773_d45dc8ae.jpeg"
                alt="Logo Takeo Japan Konsultan"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-tight group-hover:text-slate-700 transition-colors">
                Data Siswa Takeo
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold tracking-wider uppercase text-red-600/90">
                  Takeo Japan Konsultan
                </span>
                {status?.provider === 'supabase' && status.connected ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[9px] font-medium leading-none">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Cloud Sync
                  </span>
                ) : (
                  <span className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.2 bg-slate-100 text-slate-500 border border-slate-200 rounded text-[9px] font-medium leading-none">
                    Lokal
                  </span>
                )}
              </div>
            </div>
          </button>

          {/* Zone 2: Clean Single-Line Navigation */}
          {!isRecipientView ? (
            <nav
              className="flex items-center gap-5 sm:gap-7 text-sm font-medium"
              aria-label="Navigasi Utama"
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedFolderDetail(null);
                  switchToAdminTab('folders');
                }}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'folders'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Folder Siswa
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('portal')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'portal'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Portal Akses
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cloud')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'cloud'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Integrasi Cloud
              </button>
            </nav>
          ) : (
            <div className="hidden sm:flex items-center text-xs font-medium text-slate-500">
              Portal Akses Berkas Melalui Tautan Publik
            </div>
          )}

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {isRecipientView ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedFolderDetail(null);
                  switchToAdminTab('folders');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FolderKanban className="w-3.5 h-3.5" />
                Kelola Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleCopyShareLink(undefined, 'Portal Akses')}
                className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                Salin Link Portal
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'folders' && !selectedFolderDetail && (
          <StudentFolderList
            folders={folders}
            status={status}
            isLoading={isLoading}
            onOpenFolder={handleOpenFolder}
            onCreateFolder={handleCreateFolder}
            onEditFolder={(folder) => setEditingFolder(folder)}
            onDeleteFolder={handleDeleteFolder}
            onCheckCodeTaken={(code) => studentVaultService.isCodeTaken(code)}
            onCopyShareLink={handleCopyShareLink}
            onOpenImportModal={() => {
              setImportChatFolderId(undefined);
              setSharedTargetFiles([]);
              setSharedTargetDescription('');
              setIsShareTargetMode(false);
              setIsImportChatModalOpen(true);
            }}
          />
        )}

        {activeTab === 'folders' && selectedFolderDetail && (
          <StudentFolderDetail
            folder={selectedFolderDetail.folder}
            files={selectedFolderDetail.files}
            onBack={() => setSelectedFolderDetail(null)}
            onEditFolder={(folder) => setEditingFolder(folder)}
            onUpdateFolderCode={handleUpdateFolderCode}
            onUpdateFolderNotes={handleUpdateFolderNotes}
            onUploadFile={handleUploadFile}
            onPreviewFile={(file) =>
              handlePreviewFile(file, {
                folder: selectedFolderDetail.folder,
                siblings: selectedFolderDetail.files,
              })
            }
            onDownloadFile={(file) => handleDownloadFile(file)}
            onDeleteFile={handleDeleteFile}
            onCopyShareLink={handleCopyShareLink}
            onOpenImportChatModal={(folderId) => {
              setImportChatFolderId(folderId);
              setSharedTargetFiles([]);
              setSharedTargetDescription('');
              setIsShareTargetMode(false);
              setIsImportChatModalOpen(true);
            }}
            onUploadRevision={handleUploadRevision}
          />
        )}

        {activeTab === 'portal' && (
          <StudentPortalAccess
            initialCode={initialRoute.initialPortalCode}
            onLookup={(code) => studentVaultService.lookupByAccessCode(code)}
            onPreviewFile={handlePreviewFile}
            onDownloadFile={(file) => handleDownloadFile(file)}
            onCopyShareLink={handleCopyShareLink}
            demoCodes={demoCodes}
          />
        )}

        {activeTab === 'cloud' && (
          <CloudIntegrationView
            status={status}
            folders={folders}
            onResetDemo={handleResetDemo}
            onCopyShareLink={handleCopyShareLink}
            onRefresh={() => refreshAll()}
            onUploadSimulatedDoc={async ({ folderId, file, source, description }) => {
              await studentVaultService.uploadFileToFolder({
                folderId,
                file,
                source,
                description,
              });
              await refreshAll(folderId);
              pushToast({
                type: 'success',
                title: 'Dokumen Webhook Berhasil Masuk',
                description: `${file.name} telah disimpan ke folder siswa dan Supabase Storage.`,
              });
            }}
          />
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/1000000773_d45dc8ae.jpeg"
              alt="Logo Takeo Japan"
              className="w-5 h-5 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
            />
            <span>Data Siswa Takeo · Takeo Japan Konsultan Cloud Storage</span>
          </div>
          <span className="font-mono tabular-nums">
            {folders.length} folder · {status?.totalFiles ?? 0} berkas · Mode:{' '}
            {status?.provider || 'local'}
          </span>
        </div>
      </footer>

      <FilePreviewModal
        file={previewTarget?.file ?? null}
        blob={previewTarget?.blob ?? null}
        cloudFileUrl={previewTarget?.file?.publicUrl ?? null}
        folder={previewTarget?.folder ?? null}
        siblingFiles={previewTarget?.siblings ?? []}
        onSelectSibling={(next) =>
          handlePreviewFile(next, {
            folder: previewTarget?.folder ?? undefined,
            siblings: previewTarget?.siblings ?? undefined,
          })
        }
        onClose={() => setPreviewTarget(null)}
        onDownload={(file, blob) => handleDownloadFile(file, blob)}
        onUploadRevision={handleUploadRevision}
      />

      <EditFolderModal
        folder={editingFolder}
        onClose={() => setEditingFolder(null)}
        onSave={handleUpdateFolder}
        onCheckCodeTaken={(code) => studentVaultService.isCodeTaken(code)}
      />

      <ImportChatExportModal
        isOpen={isImportChatModalOpen}
        onClose={() => {
          setIsImportChatModalOpen(false);
          setSharedTargetFiles([]);
          setSharedTargetDescription('');
          setIsShareTargetMode(false);
        }}
        folders={folders}
        preselectedFolderId={importChatFolderId}
        initialFiles={sharedTargetFiles.length > 0 ? sharedTargetFiles : undefined}
        initialSource={sharedTargetFiles.length > 0 ? sharedTargetSource : undefined}
        initialDescription={sharedTargetDescription || undefined}
        isShareTargetMode={isShareTargetMode}
        onImportFiles={handleBatchImportChatFiles}
        onCreateFolder={handleCreateFolder}
      />

      <ToastNotification toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
