import {
  CreateFolderPayload,
  PortalLookupResult,
  StudentFileRecord,
  StudentFolder,
  StudentFolderWithStats,
  UpdateFolderPayload,
  UploadToFolderPayload,
  VaultProviderType,
  VaultStatusSummary,
} from '../../types/studentVault';
import { LocalStudentVaultAdapter } from './localStudentVaultAdapter';
import { SupabaseStudentVaultAdapter } from './supabaseStudentVaultAdapter';
import { StudentVaultAdapter } from './types';

const STORAGE_KEY_SUPABASE = 'takeo_supabase_config_v1';

export interface StoredSupabaseConfig {
  url: string;
  anonKey: string;
  bucket: string;
  isFromEnv: boolean;
}

export function getActiveSupabaseConfig(): StoredSupabaseConfig {
  // 1. Check environment variables (Vite standard & Next.js / Vercel alternative)
  const envUrl = (
    import.meta.env.VITE_SUPABASE_URL ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_URL || process.env?.NEXT_PUBLIC_SUPABASE_URL : '') ||
    ''
  ).trim();

  const envKey = (
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_ANON_KEY || process.env?.NEXT_PUBLIC_SUPABASE_ANON_KEY : '') ||
    ''
  ).trim();

  const envBucket = (
    import.meta.env.VITE_SUPABASE_BUCKET ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_BUCKET : '') ||
    'siswa-files'
  ).trim();

  if (envUrl.startsWith('https://') && envKey.length > 10) {
    return {
      url: envUrl,
      anonKey: envKey,
      bucket: envBucket || 'siswa-files',
      isFromEnv: true,
    };
  }

  // 2. Check localStorage in browser
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_SUPABASE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.url?.startsWith('https://') && parsed.anonKey?.length > 10) {
          return {
            url: parsed.url.trim(),
            anonKey: parsed.anonKey.trim(),
            bucket: (parsed.bucket || 'siswa-files').trim(),
            isFromEnv: false,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    url: '',
    anonKey: '',
    bucket: 'siswa-files',
    isFromEnv: false,
  };
}

let activeAdapter: StudentVaultAdapter = instantiateAdapter();
const listeners: Array<() => void> = [];

function instantiateAdapter(): StudentVaultAdapter {
  const config = getActiveSupabaseConfig();
  if (config.url && config.anonKey) {
    return new SupabaseStudentVaultAdapter(config.url, config.anonKey, config.bucket);
  }
  return new LocalStudentVaultAdapter();
}

export function setSupabaseConfig(url: string, anonKey: string, bucket = 'siswa-files'): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(
      STORAGE_KEY_SUPABASE,
      JSON.stringify({ url: url.trim(), anonKey: anonKey.trim(), bucket: bucket.trim() })
    );
  }
  activeAdapter = instantiateAdapter();
  listeners.forEach((fn) => fn());
}

export function clearCustomSupabaseConfig(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(STORAGE_KEY_SUPABASE);
  }
  activeAdapter = instantiateAdapter();
  listeners.forEach((fn) => fn());
}

export function onAdapterSwitch(fn: () => void): () => void {
  listeners.push(fn);
  return () => {
    const idx = listeners.indexOf(fn);
    if (idx !== -1) listeners.splice(idx, 1);
  };
}

/**
 * Delegating singleton implementing StudentVaultAdapter.
 * Allows components to use studentVaultService directly while automatically routing to
 * the active cloud provider (Supabase) or local fallback.
 */
class DelegatingStudentVaultService implements StudentVaultAdapter {
  get providerType(): VaultProviderType {
    return activeAdapter.providerType;
  }

  listFoldersWithStats(): Promise<StudentFolderWithStats[]> {
    return activeAdapter.listFoldersWithStats();
  }

  getFolderDetail(
    folderId: string
  ): Promise<{ folder: StudentFolder; files: StudentFileRecord[] } | null> {
    return activeAdapter.getFolderDetail(folderId);
  }

  createFolder(payload: CreateFolderPayload): Promise<StudentFolder> {
    return activeAdapter.createFolder(payload);
  }

  updateFolder(folderId: string, payload: UpdateFolderPayload): Promise<StudentFolder> {
    return activeAdapter.updateFolder(folderId, payload);
  }

  updateFolderCode(folderId: string, newCode: string): Promise<StudentFolder> {
    return activeAdapter.updateFolderCode(folderId, newCode);
  }

  updateFolderNotes(folderId: string, notes: string): Promise<StudentFolder> {
    return activeAdapter.updateFolderNotes(folderId, notes);
  }

  deleteFolder(folderId: string): Promise<void> {
    return activeAdapter.deleteFolder(folderId);
  }

  uploadFileToFolder(payload: UploadToFolderPayload): Promise<StudentFileRecord> {
    return activeAdapter.uploadFileToFolder(payload);
  }

  uploadRevisedFile(
    fileId: string,
    newFile: File,
    revisionNote?: string
  ): Promise<StudentFileRecord> {
    if (activeAdapter.uploadRevisedFile) {
      return activeAdapter.uploadRevisedFile(fileId, newFile, revisionNote);
    }
    throw new Error('Fitur unggah revisi belum didukung oleh adapter aktif.');
  }

  deleteFile(fileId: string): Promise<void> {
    return activeAdapter.deleteFile(fileId);
  }

  getFileBlob(file: StudentFileRecord): Promise<Blob> {
    return activeAdapter.getFileBlob(file);
  }

  recordDownload(fileId: string): Promise<void> {
    return activeAdapter.recordDownload(fileId);
  }

  lookupByAccessCode(code: string): Promise<PortalLookupResult> {
    return activeAdapter.lookupByAccessCode(code);
  }

  isCodeTaken(code: string): Promise<boolean> {
    return activeAdapter.isCodeTaken(code);
  }

  getStatus(): Promise<VaultStatusSummary> {
    return activeAdapter.getStatus();
  }

  getPublicFileUrl(file: StudentFileRecord): string {
    if (activeAdapter.getPublicFileUrl) {
      return activeAdapter.getPublicFileUrl(file);
    }
    return '';
  }

  subscribeToChanges(onChange: () => void): () => void {
    if (activeAdapter.subscribeToChanges) {
      return activeAdapter.subscribeToChanges(onChange);
    }
    return () => {};
  }

  seedInitialCloudData(): Promise<void> {
    if (activeAdapter.seedInitialCloudData) {
      return activeAdapter.seedInitialCloudData();
    }
    return Promise.resolve();
  }

  migrateLocalData(
    localFolders: StudentFolder[],
    localFiles: StudentFileRecord[],
    getBlob: (file: StudentFileRecord) => Promise<Blob>
  ): Promise<{ foldersCount: number; filesCount: number }> {
    if (activeAdapter.migrateLocalData) {
      return activeAdapter.migrateLocalData(localFolders, localFiles, getBlob);
    }
    return Promise.resolve({ foldersCount: 0, filesCount: 0 });
  }

  resetDemoData(): Promise<void> {
    if (activeAdapter.resetDemoData) {
      return activeAdapter.resetDemoData();
    }
    return Promise.resolve();
  }
}

export async function syncLocalDataToSupabase(): Promise<{ foldersCount: number; filesCount: number }> {
  const local = new LocalStudentVaultAdapter();
  const { folders, files } = local.getAllLocalData();
  if (folders.length === 0) {
    return { foldersCount: 0, filesCount: 0 };
  }

  if (activeAdapter.providerType === 'supabase' && activeAdapter.migrateLocalData) {
    const res = await activeAdapter.migrateLocalData(
      folders,
      files,
      (f) => local.getFileBlob(f)
    );
    listeners.forEach((fn) => fn());
    return res;
  }
  throw new Error('Supabase belum aktif atau terhubung.');
}

export const studentVaultService: StudentVaultAdapter = new DelegatingStudentVaultService();

export function buildShareableAccessLink(code?: string): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (!code) {
    return `${origin}/?mode=portal`;
  }
  return `${origin}/?code=${encodeURIComponent(code)}`;
}

export function triggerStudentFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
