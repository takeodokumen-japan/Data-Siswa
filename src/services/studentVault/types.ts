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

export interface StudentVaultAdapter {
  readonly providerType: VaultProviderType;
  listFoldersWithStats(): Promise<StudentFolderWithStats[]>;
  getFolderDetail(
    folderId: string
  ): Promise<{ folder: StudentFolder; files: StudentFileRecord[] } | null>;
  createFolder(payload: CreateFolderPayload): Promise<StudentFolder>;
  updateFolder(folderId: string, payload: UpdateFolderPayload): Promise<StudentFolder>;
  updateFolderCode(folderId: string, newCode: string): Promise<StudentFolder>;
  updateFolderNotes(folderId: string, notes: string): Promise<StudentFolder>;
  deleteFolder(folderId: string): Promise<void>;

  uploadFileToFolder(payload: UploadToFolderPayload): Promise<StudentFileRecord>;
  uploadRevisedFile?(
    fileId: string,
    newFile: File,
    revisionNote?: string
  ): Promise<StudentFileRecord>;
  deleteFile(fileId: string): Promise<void>;
  getFileBlob(file: StudentFileRecord): Promise<Blob>;
  recordDownload(fileId: string): Promise<void>;

  lookupByAccessCode(code: string): Promise<PortalLookupResult>;
  isCodeTaken(code: string): Promise<boolean>;
  getStatus(): Promise<VaultStatusSummary>;
  getPublicFileUrl?(file: StudentFileRecord): string;
  subscribeToChanges?(onChange: () => void): () => void;
  seedInitialCloudData?(): Promise<void>;
  migrateLocalData?(
    localFolders: StudentFolder[],
    localFiles: StudentFileRecord[],
    getBlob: (file: StudentFileRecord) => Promise<Blob>
  ): Promise<{ foldersCount: number; filesCount: number }>;
  resetDemoData?(): Promise<void>;
}
