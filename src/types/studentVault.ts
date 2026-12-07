export type FileCategory =
  | 'pdf'
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'other';

export type VaultProviderType = 'local' | 'supabase' | 'firebase';

export type FolderProcessStatus = 'Proses Dokumen' | 'Lengkap' | 'Menunggu';

export interface StudentFolder {
  id: string;
  studentName: string;
  className: string; // e.g., "XII IPA 1 · Angkatan 2026"
  folderAccessCode: string; // Normalized uppercase e.g. "BUDI-2026"
  folderStatus?: FolderProcessStatus;
  notes: string;
  notesUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
  provider: VaultProviderType;
}

export type FileSource = 'general' | 'whatsapp' | 'line' | 'other';

export interface StudentFileRecord {
  id: string;
  folderId: string;
  fileAccessCode: string; // Unique per-file access code e.g. "DOC-9421"
  fileName: string;
  fileSize: number;
  mimeType: string;
  extension: string;
  category: FileCategory;
  source?: FileSource; // 'whatsapp' | 'line' | 'general'
  description?: string; // Catatan asal berkas (misal: "Ekspor Chat WA 24 Nov")
  uploadedAt: string;
  downloadCount: number;
  storageKey: string;
  publicUrl?: string; // Direct public URL from Supabase Public Storage bucket (siswa-files)
}

export interface StudentFolderWithStats extends StudentFolder {
  fileCount: number;
  totalSize: number;
  totalDownloads: number;
}

export interface CreateFolderPayload {
  studentName: string;
  className: string;
  customFolderCode?: string;
  folderStatus?: FolderProcessStatus;
  notes?: string;
}

export interface UpdateFolderPayload {
  studentName: string;
  className: string;
  folderStatus: FolderProcessStatus;
  folderAccessCode: string;
  notes: string;
}

export interface UploadToFolderPayload {
  folderId: string;
  file: File;
  customFileCode?: string;
  source?: FileSource;
  description?: string;
}

export interface BatchUploadToFolderPayload {
  folderId: string;
  files: File[];
  source?: FileSource;
  commonDescription?: string;
}

export interface PortalLookupResult {
  status: 'folder_found' | 'file_found' | 'not_found';
  folder?: StudentFolder;
  files?: StudentFileRecord[];
  file?: StudentFileRecord;
  message?: string;
}

export interface VaultStatusSummary {
  provider: VaultProviderType;
  label: string;
  description: string;
  connected: boolean;
  totalFolders: number;
  totalFiles: number;
  totalBytes: number;
}
