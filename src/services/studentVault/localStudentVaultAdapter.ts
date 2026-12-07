import {
  CreateFolderPayload,
  PortalLookupResult,
  StudentFileRecord,
  StudentFolder,
  StudentFolderWithStats,
  UpdateFolderPayload,
  UploadToFolderPayload,
  VaultStatusSummary,
} from '../../types/studentVault';
import {
  createDemoStudentCardPngBlob,
  createDemoStudentDocxBlob,
  createDemoStudentPdfBlob,
  createDemoStudentWorkbookXlsxBlob,
} from '../../utils/demoBlobs';
import {
  classifyFile,
  generateFileAccessCode,
  generateStudentFolderCode,
  getFileExtension,
  isValidAccessCode,
  normalizeAccessCode,
  sanitizeStorageFileName,
} from '../../utils/fileHelpers';
import {
  deleteBlobFromIdb,
  getBlobFromIdb,
  putBlobInIdb,
} from '../vault/indexedDbBlobs';
import { StudentVaultAdapter } from './types';

const FOLDERS_KEY = 'siswavault_folders_v1';
const FILES_KEY = 'siswavault_files_v1';
const SEED_FLAG_KEY = 'siswavault_seeded_v3';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class LocalStudentVaultAdapter implements StudentVaultAdapter {
  readonly providerType = 'local' as const;

  getAllLocalData(): { folders: StudentFolder[]; files: StudentFileRecord[] } {
    return {
      folders: this.readFolders(),
      files: this.readFiles(),
    };
  }

  private readFolders(): StudentFolder[] {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeFolders(folders: StudentFolder[]): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  }

  private readFiles(): StudentFileRecord[] {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(FILES_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeFiles(files: StudentFileRecord[]): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(FILES_KEY, JSON.stringify(files));
  }

  private allUsedCodes(folders: StudentFolder[], files: StudentFileRecord[]): Set<string> {
    const set = new Set<string>();
    folders.forEach((f) => set.add(f.folderAccessCode));
    files.forEach((f) => set.add(f.fileAccessCode));
    return set;
  }

  private async ensureSeeded(): Promise<void> {
    if (typeof window === 'undefined') return;
    const seeded = window.localStorage.getItem(SEED_FLAG_KEY);
    const folders = this.readFolders();
    if (seeded || folders.length > 0) return;

    const now = Date.now();
    const budiFolderId = 'fld_budi_santoso';
    const sitiFolderId = 'fld_siti_rahma';
    const andiFolderId = 'fld_andi_wijaya';

    const demoFolders: StudentFolder[] = [
      {
        id: budiFolderId,
        studentName: 'Budi Santoso',
        className: 'XII RPL 1 · Angkatan 2026',
        folderAccessCode: 'BUDI-2026',
        folderStatus: 'Lengkap',
        notes: 'Arsip rapor, ijazah sementara, dan sertifikat kompetensi siswa. Berkas utama sudah lengkap.',
        notesUpdatedAt: new Date(now - 3600000 * 4).toISOString(),
        createdAt: new Date(now - 86400000 * 3).toISOString(),
        updatedAt: new Date(now - 3600000 * 4).toISOString(),
        provider: 'local',
      },
      {
        id: sitiFolderId,
        studentName: 'Siti Rahma',
        className: 'XII AKL 2 · Angkatan 2026',
        folderAccessCode: 'SITI-9021',
        folderStatus: 'Proses Dokumen',
        notes: 'Berkas portofolio akuntansi dan kartu sertifikasi. Menunggu unggah pas foto terbaru.',
        notesUpdatedAt: new Date(now - 3600000 * 2).toISOString(),
        createdAt: new Date(now - 86400000 * 2).toISOString(),
        updatedAt: new Date(now - 3600000 * 2).toISOString(),
        provider: 'local',
      },
      {
        id: andiFolderId,
        studentName: 'Andi Wijaya',
        className: 'XI TKJ 1 · Angkatan 2027',
        folderAccessCode: 'ANDI-4410',
        folderStatus: 'Menunggu',
        notes: 'Rekap nilai praktik jaringan dan dokumen prakerin.',
        notesUpdatedAt: new Date(now - 3600000).toISOString(),
        createdAt: new Date(now - 86400000).toISOString(),
        updatedAt: new Date(now - 3600000).toISOString(),
        provider: 'local',
      },
    ];

    const budiPdf = createDemoStudentPdfBlob('Budi Santoso', 'Transkrip_Nilai_Semester_6.pdf');
    const budiPng = await createDemoStudentCardPngBlob('Budi Santoso', 'XII RPL 1 · Angkatan 2026');
    const budiXlsx = createDemoStudentWorkbookXlsxBlob('Budi Santoso', 'XII RPL 1 · Angkatan 2026');
    const budiDocx = createDemoStudentDocxBlob('Budi Santoso', 'XII RPL 1 · Angkatan 2026');
    const sitiPdf = createDemoStudentPdfBlob('Siti Rahma', 'Sertifikat_Uji_Kompetensi.pdf');
    const sitiPng = await createDemoStudentCardPngBlob('Siti Rahma', 'XII AKL 2 · Angkatan 2026');

    const demoFiles: StudentFileRecord[] = [
      {
        id: 'fil_budi_1',
        folderId: budiFolderId,
        fileAccessCode: 'DOC-9421',
        fileName: 'Transkrip_Nilai_Budi_Santoso.pdf',
        fileSize: budiPdf.size,
        mimeType: 'application/pdf',
        extension: 'pdf',
        category: 'pdf',
        uploadedAt: new Date(now - 3600000 * 8).toISOString(),
        downloadCount: 3,
        storageKey: 'sv_demo_budi_pdf',
      },
      {
        id: 'fil_budi_2',
        folderId: budiFolderId,
        fileAccessCode: 'IMG-4820',
        fileName: 'Sertifikat_Portofolio_Budi.png',
        fileSize: budiPng.size,
        mimeType: 'image/png',
        extension: 'png',
        category: 'image',
        uploadedAt: new Date(now - 3600000 * 5).toISOString(),
        downloadCount: 2,
        storageKey: 'sv_demo_budi_png',
      },
      {
        id: 'fil_budi_3',
        folderId: budiFolderId,
        fileAccessCode: 'XLS-7315',
        fileName: 'Rekap_Nilai_Budi_Santoso.xlsx',
        fileSize: budiXlsx.size,
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        extension: 'xlsx',
        category: 'excel',
        uploadedAt: new Date(now - 3600000 * 4).toISOString(),
        downloadCount: 5,
        storageKey: 'sv_demo_budi_xlsx',
      },
      {
        id: 'fil_budi_4',
        folderId: budiFolderId,
        fileAccessCode: 'DOC-7104',
        fileName: 'Surat_Rekomendasi_Budi_Santoso.docx',
        fileSize: budiDocx.size,
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
        category: 'word',
        uploadedAt: new Date(now - 3600000 * 3).toISOString(),
        downloadCount: 1,
        storageKey: 'sv_demo_budi_docx',
      },
      {
        id: 'fil_siti_1',
        folderId: sitiFolderId,
        fileAccessCode: 'DOC-5108',
        fileName: 'Sertifikat_Kompetensi_Siti_Rahma.pdf',
        fileSize: sitiPdf.size,
        mimeType: 'application/pdf',
        extension: 'pdf',
        category: 'pdf',
        uploadedAt: new Date(now - 3600000 * 3).toISOString(),
        downloadCount: 1,
        storageKey: 'sv_demo_siti_pdf',
      },
      {
        id: 'fil_siti_2',
        folderId: sitiFolderId,
        fileAccessCode: 'IMG-6632',
        fileName: 'Kartu_Portofolio_Siti_Rahma.png',
        fileSize: sitiPng.size,
        mimeType: 'image/png',
        extension: 'png',
        category: 'image',
        uploadedAt: new Date(now - 3600000 * 2).toISOString(),
        downloadCount: 1,
        storageKey: 'sv_demo_siti_png',
      },
    ];

    try {
      await Promise.all([
        putBlobInIdb('sv_demo_budi_pdf', budiPdf),
        putBlobInIdb('sv_demo_budi_png', budiPng),
        putBlobInIdb('sv_demo_budi_xlsx', budiXlsx),
        putBlobInIdb('sv_demo_budi_docx', budiDocx),
        putBlobInIdb('sv_demo_siti_pdf', sitiPdf),
        putBlobInIdb('sv_demo_siti_png', sitiPng),
      ]);
    } catch {
      // IndexedDB fallback handled dynamically in getFileBlob
    }

    this.writeFolders(demoFolders);
    this.writeFiles(demoFiles);
    window.localStorage.setItem(SEED_FLAG_KEY, 'true');
  }

  async listFoldersWithStats(): Promise<StudentFolderWithStats[]> {
    await this.ensureSeeded();
    await wait(90);
    const folders = this.readFolders();
    const files = this.readFiles();

    return folders
      .map((folder) => {
        const folderFiles = files.filter((f) => f.folderId === folder.id);
        return {
          ...folder,
          fileCount: folderFiles.length,
          totalSize: folderFiles.reduce((acc, f) => acc + f.fileSize, 0),
          totalDownloads: folderFiles.reduce((acc, f) => acc + f.downloadCount, 0),
        };
      })
      .sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
  }

  async getFolderDetail(
    folderId: string
  ): Promise<{ folder: StudentFolder; files: StudentFileRecord[] } | null> {
    await this.ensureSeeded();
    const folder = this.readFolders().find((f) => f.id === folderId);
    if (!folder) return null;
    const files = this.readFiles()
      .filter((f) => f.folderId === folderId)
      .sort(
        (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
      );
    return { folder, files };
  }

  async isCodeTaken(code: string): Promise<boolean> {
    await this.ensureSeeded();
    const clean = normalizeAccessCode(code);
    const used = this.allUsedCodes(this.readFolders(), this.readFiles());
    return used.has(clean);
  }

  async createFolder(payload: CreateFolderPayload): Promise<StudentFolder> {
    await this.ensureSeeded();
    await wait(140);

    const name = payload.studentName.trim();
    if (!name) {
      throw new Error('Nama siswa wajib diisi.');
    }

    const folders = this.readFolders();
    const files = this.readFiles();
    const usedCodes = this.allUsedCodes(folders, files);

    let folderAccessCode: string;
    if (payload.customFolderCode && payload.customFolderCode.trim()) {
      const clean = normalizeAccessCode(payload.customFolderCode);
      if (!isValidAccessCode(clean)) {
        throw new Error(
          'Kode akses folder harus 4–24 karakter huruf, angka, atau tanda hubung (-).'
        );
      }
      if (usedCodes.has(clean)) {
        throw new Error(`Kode "${clean}" sudah digunakan folder atau berkas lain.`);
      }
      folderAccessCode = clean;
    } else {
      folderAccessCode = generateStudentFolderCode(name, usedCodes);
    }

    const now = new Date().toISOString();
    const cleanNotes = (payload.notes || '').trim();
    const folder: StudentFolder = {
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      studentName: name,
      className: payload.className.trim() || 'Umum',
      folderAccessCode,
      folderStatus: payload.folderStatus || 'Proses Dokumen',
      notes: cleanNotes,
      notesUpdatedAt: cleanNotes ? now : undefined,
      createdAt: now,
      updatedAt: now,
      provider: 'local',
    };

    this.writeFolders([folder, ...folders]);
    return folder;
  }

  async updateFolder(folderId: string, payload: UpdateFolderPayload): Promise<StudentFolder> {
    await this.ensureSeeded();
    await wait(120);

    const name = payload.studentName.trim();
    if (!name) {
      throw new Error('Nama siswa (nama folder) wajib diisi.');
    }

    const cleanCode = normalizeAccessCode(payload.folderAccessCode);
    if (!isValidAccessCode(cleanCode)) {
      throw new Error(
        'Kode akses folder harus 4–24 karakter huruf, angka, atau tanda hubung (-).'
      );
    }

    const folders = this.readFolders();
    const files = this.readFiles();
    const conflictFolder = folders.find(
      (f) => f.id !== folderId && f.folderAccessCode === cleanCode
    );
    const conflictFile = files.find((f) => f.fileAccessCode === cleanCode);
    if (conflictFolder || conflictFile) {
      throw new Error(`Kode "${cleanCode}" sudah dipakai oleh folder atau berkas lain.`);
    }

    const cleanNotes = payload.notes.trim();
    const now = new Date().toISOString();
    let updated: StudentFolder | null = null;

    const next = folders.map((f) => {
      if (f.id === folderId) {
        const notesChanged = cleanNotes !== (f.notes || '').trim();
        updated = {
          ...f,
          studentName: name,
          className: payload.className.trim() || 'Umum',
          folderStatus: payload.folderStatus,
          folderAccessCode: cleanCode,
          notes: cleanNotes,
          notesUpdatedAt: notesChanged ? now : f.notesUpdatedAt,
          updatedAt: now,
        };
        return updated;
      }
      return f;
    });

    if (!updated) throw new Error('Folder siswa tidak ditemukan.');
    this.writeFolders(next);
    return updated;
  }

  async updateFolderCode(folderId: string, newCode: string): Promise<StudentFolder> {
    await this.ensureSeeded();
    const clean = normalizeAccessCode(newCode);
    if (!isValidAccessCode(clean)) {
      throw new Error('Kode akses harus 4–24 karakter huruf, angka, atau tanda hubung (-).');
    }

    const folders = this.readFolders();
    const files = this.readFiles();
    const conflictFolder = folders.find(
      (f) => f.id !== folderId && f.folderAccessCode === clean
    );
    const conflictFile = files.find((f) => f.fileAccessCode === clean);
    if (conflictFolder || conflictFile) {
      throw new Error(`Kode "${clean}" sudah dipakai oleh folder atau berkas lain.`);
    }

    let updated: StudentFolder | null = null;
    const next = folders.map((f) => {
      if (f.id === folderId) {
        updated = { ...f, folderAccessCode: clean, updatedAt: new Date().toISOString() };
        return updated;
      }
      return f;
    });
    if (!updated) throw new Error('Folder siswa tidak ditemukan.');
    this.writeFolders(next);
    return updated;
  }

  async updateFolderNotes(folderId: string, notes: string): Promise<StudentFolder> {
    await this.ensureSeeded();
    await wait(100);
    const cleanNotes = notes.trim();
    const now = new Date().toISOString();
    const folders = this.readFolders();

    let updated: StudentFolder | null = null;
    const next = folders.map((f) => {
      if (f.id === folderId) {
        updated = {
          ...f,
          notes: cleanNotes,
          notesUpdatedAt: now,
          updatedAt: now,
        };
        return updated;
      }
      return f;
    });

    if (!updated) throw new Error('Folder siswa tidak ditemukan.');
    this.writeFolders(next);
    return updated;
  }

  async deleteFolder(folderId: string): Promise<void> {
    await this.ensureSeeded();
    await wait(140);
    const files = this.readFiles();
    const toRemove = files.filter((f) => f.folderId === folderId);
    for (const f of toRemove) {
      try {
        await deleteBlobFromIdb(f.storageKey);
      } catch {
        // ignore missing blob
      }
    }
    this.writeFiles(files.filter((f) => f.folderId !== folderId));
    this.writeFolders(this.readFolders().filter((f) => f.id !== folderId));
  }

  async uploadFileToFolder(payload: UploadToFolderPayload): Promise<StudentFileRecord> {
    await this.ensureSeeded();
    await wait(180);

    const folders = this.readFolders();
    const folder = folders.find((f) => f.id === payload.folderId);
    if (!folder) {
      throw new Error('Folder siswa tujuan tidak ditemukan.');
    }

    const files = this.readFiles();
    const usedCodes = this.allUsedCodes(folders, files);
    const category = classifyFile(payload.file.name, payload.file.type);

    let fileAccessCode: string;
    if (payload.customFileCode && payload.customFileCode.trim()) {
      const clean = normalizeAccessCode(payload.customFileCode);
      if (!isValidAccessCode(clean)) {
        throw new Error('Kode akses file harus 4–24 karakter.');
      }
      if (usedCodes.has(clean)) {
        throw new Error(`Kode "${clean}" sudah dipakai.`);
      }
      fileAccessCode = clean;
    } else {
      fileAccessCode = generateFileAccessCode(category, usedCodes);
    }

    const id = `fil_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const safeName = sanitizeStorageFileName(payload.file.name);
    const storageKey = `sv_${folder.id}_${id}_${safeName}`;

    await putBlobInIdb(storageKey, payload.file);

    const now = new Date().toISOString();
    const record: StudentFileRecord = {
      id,
      folderId: folder.id,
      fileAccessCode,
      fileName: payload.file.name,
      fileSize: payload.file.size,
      mimeType: payload.file.type || 'application/octet-stream',
      extension: getFileExtension(payload.file.name),
      category,
      source: payload.source || 'general',
      description: payload.description?.trim() || undefined,
      uploadedAt: now,
      downloadCount: 0,
      storageKey,
    };

    this.writeFiles([record, ...files]);
    this.writeFolders(
      folders.map((f) => (f.id === folder.id ? { ...f, updatedAt: now } : f))
    );
    return record;
  }

  async uploadRevisedFile(
    fileId: string,
    newFile: File,
    revisionNote?: string
  ): Promise<StudentFileRecord> {
    await this.ensureSeeded();
    await wait(150);

    const files = this.readFiles();
    const existingFile = files.find((f) => f.id === fileId);
    if (!existingFile) {
      throw new Error('Berkas yang akan direvisi tidak ditemukan.');
    }

    const safeName = sanitizeStorageFileName(newFile.name);
    const newStorageKey = `sv_${existingFile.folderId}_${fileId}_rev_${Date.now()}_${safeName}`;
    await putBlobInIdb(newStorageKey, newFile);

    // Clean up old IDB blob if different
    if (existingFile.storageKey && existingFile.storageKey !== newStorageKey) {
      deleteBlobFromIdb(existingFile.storageKey).catch(() => {});
    }

    const now = new Date().toISOString();
    const revTimestamp = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const revisionTag = revisionNote?.trim()
      ? `[Revisi ${revTimestamp}: ${revisionNote.trim()}]`
      : `[Revisi ${revTimestamp}]`;
    const updatedDesc = existingFile.description
      ? `${existingFile.description} · ${revisionTag}`
      : revisionTag;

    const updatedRecord: StudentFileRecord = {
      ...existingFile,
      fileName: newFile.name,
      fileSize: newFile.size,
      mimeType: newFile.type || 'application/octet-stream',
      extension: getFileExtension(newFile.name),
      category: classifyFile(newFile.name, newFile.type),
      description: updatedDesc,
      uploadedAt: now,
      storageKey: newStorageKey,
    };

    this.writeFiles(files.map((f) => (f.id === fileId ? updatedRecord : f)));

    const folders = this.readFolders();
    this.writeFolders(
      folders.map((f) => (f.id === existingFile.folderId ? { ...f, updatedAt: now } : f))
    );

    return updatedRecord;
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.ensureSeeded();
    const files = this.readFiles();
    const target = files.find((f) => f.id === fileId);
    if (target) {
      try {
        await deleteBlobFromIdb(target.storageKey);
      } catch {
        // ignore missing blob
      }
    }
    this.writeFiles(files.filter((f) => f.id !== fileId));
  }

  async getFileBlob(file: StudentFileRecord): Promise<Blob> {
    const stored = await getBlobFromIdb(file.storageKey);
    if (stored) return stored;

    if (file.storageKey === 'sv_demo_budi_pdf') {
      return createDemoStudentPdfBlob('Budi Santoso', 'Transkrip_Nilai_Semester_6.pdf');
    }
    if (file.storageKey === 'sv_demo_budi_png') {
      return createDemoStudentCardPngBlob('Budi Santoso', 'XII RPL 1 · Angkatan 2026');
    }
    if (file.storageKey === 'sv_demo_budi_xlsx' || file.storageKey === 'sv_demo_budi_csv') {
      return createDemoStudentWorkbookXlsxBlob('Budi Santoso', 'XII RPL 1 · Angkatan 2026');
    }
    if (file.storageKey === 'sv_demo_budi_docx') {
      return createDemoStudentDocxBlob('Budi Santoso', 'XII RPL 1 · Angkatan 2026');
    }
    if (file.storageKey === 'sv_demo_siti_pdf') {
      return createDemoStudentPdfBlob('Siti Rahma', 'Sertifikat_Uji_Kompetensi.pdf');
    }
    if (file.storageKey === 'sv_demo_siti_png') {
      return createDemoStudentCardPngBlob('Siti Rahma', 'XII AKL 2 · Angkatan 2026');
    }

    throw new Error('Berkas fisik tidak ditemukan di penyimpanan browser.');
  }

  async recordDownload(fileId: string): Promise<void> {
    const files = this.readFiles();
    this.writeFiles(
      files.map((f) =>
        f.id === fileId ? { ...f, downloadCount: f.downloadCount + 1 } : f
      )
    );
  }

  async lookupByAccessCode(code: string): Promise<PortalLookupResult> {
    await this.ensureSeeded();
    await wait(150);

    const clean = normalizeAccessCode(code);
    if (!clean) {
      return {
        status: 'not_found',
        message: 'Masukkan kode akses folder siswa atau kode berkas terlebih dahulu.',
      };
    }

    const folders = this.readFolders();
    const files = this.readFiles();

    const matchedFolder = folders.find((f) => f.folderAccessCode === clean);
    if (matchedFolder) {
      const folderFiles = files
        .filter((f) => f.folderId === matchedFolder.id)
        .sort(
          (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
        );
      return {
        status: 'folder_found',
        folder: matchedFolder,
        files: folderFiles,
      };
    }

    const matchedFile = files.find((f) => f.fileAccessCode === clean);
    if (matchedFile) {
      const ownerFolder = folders.find((f) => f.id === matchedFile.folderId);
      return {
        status: 'file_found',
        folder: ownerFolder,
        file: matchedFile,
      };
    }

    return {
      status: 'not_found',
      message: `Kode akses "${clean}" salah atau tidak ditemukan. Pastikan kode dari admin/sekolah sudah benar.`,
    };
  }

  async getStatus(): Promise<VaultStatusSummary> {
    await this.ensureSeeded();
    const folders = this.readFolders();
    const files = this.readFiles();
    return {
      provider: 'local',
      label: 'LocalStorage + IndexedDB Data Siswa Takeo',
      description:
        'Struktur folder siswa & kode akses Data Siswa Takeo disimpan di LocalStorage, sedangkan fisik berkas disimpan di IndexedDB.',
      connected: true,
      totalFolders: folders.length,
      totalFiles: files.length,
      totalBytes: files.reduce((acc, f) => acc + f.fileSize, 0),
    };
  }

  async resetDemoData(): Promise<void> {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(FOLDERS_KEY);
    window.localStorage.removeItem(FILES_KEY);
    window.localStorage.removeItem(SEED_FLAG_KEY);
    await this.ensureSeeded();
  }
}
