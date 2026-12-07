import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  CreateFolderPayload,
  FolderProcessStatus,
  PortalLookupResult,
  StudentFileRecord,
  StudentFolder,
  StudentFolderWithStats,
  UpdateFolderPayload,
  UploadToFolderPayload,
  VaultStatusSummary,
} from '../../types/studentVault';
import {
  classifyFile,
  generateFileAccessCode,
  generateStudentFolderCode,
  getFileExtension,
  isValidAccessCode,
  normalizeAccessCode,
  sanitizeStorageFileName,
} from '../../utils/fileHelpers';
import { StudentVaultAdapter } from './types';

/**
 * Public Multi-Device Supabase Storage + Relational PostgreSQL Adapter.
 * Uses tables: `student_folders` and `student_files` + Public Bucket (e.g. `siswa-files`).
 */
export class SupabaseStudentVaultAdapter implements StudentVaultAdapter {
  readonly providerType = 'supabase' as const;
  readonly url: string;
  readonly anonKey: string;
  readonly bucket: string;
  private readonly supabase: SupabaseClient;

  constructor(url: string, anonKey: string, bucket = 'siswa-files') {
    this.url = url.replace(/\/+$/, '');
    this.anonKey = anonKey;
    this.bucket = (bucket || 'siswa-files').trim();

    this.supabase = createClient(this.url, this.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  /**
   * Helper to construct direct public URL for a file in the Supabase public bucket
   */
  getPublicFileUrl(fileOrKey: StudentFileRecord | string): string {
    const key = typeof fileOrKey === 'string' ? fileOrKey : fileOrKey.storageKey;
    if (!key) return '';
    const { data } = this.supabase.storage.from(this.bucket).getPublicUrl(key);
    return (
      data?.publicUrl ||
      `${this.url}/storage/v1/object/public/${encodeURIComponent(this.bucket)}/${key}`
    );
  }

  private mapFolder(row: Record<string, unknown>): StudentFolder {
    return {
      id: String(row.id),
      studentName: String(row.student_name ?? row.studentName ?? ''),
      className: String(row.class_name ?? row.className ?? 'Umum'),
      folderAccessCode: String(row.folder_access_code ?? row.folderAccessCode ?? ''),
      folderStatus: (row.folder_status ?? row.folderStatus ?? 'Proses Dokumen') as FolderProcessStatus,
      notes: String(row.notes ?? ''),
      notesUpdatedAt: row.notes_updated_at ? String(row.notes_updated_at) : undefined,
      createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
      updatedAt: String(row.updated_at ?? row.updatedAt ?? new Date().toISOString()),
      provider: 'supabase',
    };
  }

  private mapFile(row: Record<string, unknown>): StudentFileRecord {
    const storageKey = String(row.storage_key ?? row.storageKey ?? '');
    const publicUrl =
      (row.public_url ? String(row.public_url) : '') ||
      (storageKey ? this.getPublicFileUrl(storageKey) : undefined);

    return {
      id: String(row.id),
      folderId: String(row.folder_id ?? row.folderId),
      fileAccessCode: String(row.file_access_code ?? row.fileAccessCode),
      fileName: String(row.file_name ?? row.fileName),
      fileSize: Number(row.file_size ?? row.fileSize ?? 0),
      mimeType: String(row.mime_type ?? row.mimeType ?? 'application/octet-stream'),
      extension: String(row.extension ?? ''),
      category: (row.category as StudentFileRecord['category']) || 'other',
      source: (row.source as StudentFileRecord['source']) || 'general',
      description: row.description ? String(row.description) : undefined,
      uploadedAt: String(row.uploaded_at ?? row.uploadedAt ?? new Date().toISOString()),
      downloadCount: Number(row.download_count ?? row.downloadCount ?? 0),
      storageKey,
      publicUrl,
    };
  }

  private async touchFolder(folderId: string): Promise<void> {
    const now = new Date().toISOString();
    await this.supabase
      .from('student_folders')
      .update({ updated_at: now })
      .eq('id', folderId);
  }

  /**
   * Real-time subscription to database changes across all connected devices
   */
  subscribeToChanges(onChange: () => void): () => void {
    const channelName = `takeo-vault-sync-${Math.random().toString(36).slice(2, 8)}`;
    const channel = this.supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_folders' },
        () => {
          onChange();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_files' },
        () => {
          onChange();
        }
      )
      .subscribe();

    return () => {
      this.supabase.removeChannel(channel);
    };
  }

  async listFoldersWithStats(): Promise<StudentFolderWithStats[]> {
    const [foldersQuery, filesQuery] = await Promise.all([
      this.supabase
        .from('student_folders')
        .select('*')
        .order('updated_at', { ascending: false }),
      this.supabase
        .from('student_files')
        .select('folder_id, file_size, download_count'),
    ]);

    if (foldersQuery.error) {
      throw new Error(`Supabase Database Error: ${foldersQuery.error.message}`);
    }

    const folderRows = (foldersQuery.data || []) as Array<Record<string, unknown>>;
    const fileRows = (filesQuery.data || []) as Array<Record<string, unknown>>;

    return folderRows.map((row) => {
      const folder = this.mapFolder(row);
      const matching = fileRows.filter(
        (f) => String(f.folder_id ?? f.folderId) === folder.id
      );
      return {
        ...folder,
        fileCount: matching.length,
        totalSize: matching.reduce(
          (acc, f) => acc + Number(f.file_size ?? f.fileSize ?? 0),
          0
        ),
        totalDownloads: matching.reduce(
          (acc, f) => acc + Number(f.download_count ?? f.downloadCount ?? 0),
          0
        ),
      };
    });
  }

  async getFolderDetail(
    folderId: string
  ): Promise<{ folder: StudentFolder; files: StudentFileRecord[] } | null> {
    const [folderQuery, filesQuery] = await Promise.all([
      this.supabase.from('student_folders').select('*').eq('id', folderId).single(),
      this.supabase
        .from('student_files')
        .select('*')
        .eq('folder_id', folderId)
        .order('uploaded_at', { ascending: false }),
    ]);

    if (folderQuery.error || !folderQuery.data) {
      return null;
    }

    const fileRows = (filesQuery.data || []) as Array<Record<string, unknown>>;
    return {
      folder: this.mapFolder(folderQuery.data as Record<string, unknown>),
      files: fileRows.map((r) => this.mapFile(r)),
    };
  }

  async isCodeTaken(code: string): Promise<boolean> {
    const clean = normalizeAccessCode(code);
    const [folderRes, fileRes] = await Promise.all([
      this.supabase
        .from('student_folders')
        .select('id')
        .eq('folder_access_code', clean)
        .limit(1),
      this.supabase
        .from('student_files')
        .select('id')
        .eq('file_access_code', clean)
        .limit(1),
    ]);

    const fCount = folderRes.data?.length ?? 0;
    const filCount = fileRes.data?.length ?? 0;
    return fCount > 0 || filCount > 0;
  }

  async createFolder(payload: CreateFolderPayload): Promise<StudentFolder> {
    const name = payload.studentName.trim();
    if (!name) throw new Error('Nama siswa wajib diisi.');

    let folderAccessCode: string;
    if (payload.customFolderCode?.trim()) {
      const clean = normalizeAccessCode(payload.customFolderCode);
      if (!isValidAccessCode(clean)) {
        throw new Error('Kode akses harus 4–24 karakter.');
      }
      if (await this.isCodeTaken(clean)) {
        throw new Error(`Kode "${clean}" sudah terpakai.`);
      }
      folderAccessCode = clean;
    } else {
      const existing = await this.listFoldersWithStats();
      const used = new Set(existing.map((f) => f.folderAccessCode));
      folderAccessCode = generateStudentFolderCode(name, used);
    }

    const now = new Date().toISOString();
    const cleanNotes = (payload.notes || '').trim();
    const id = `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const rowToInsert = {
      id,
      student_name: name,
      class_name: payload.className.trim() || 'Umum',
      folder_access_code: folderAccessCode,
      folder_status: payload.folderStatus || 'Proses Dokumen',
      notes: cleanNotes,
      notes_updated_at: cleanNotes ? now : null,
      created_at: now,
      updated_at: now,
    };

    const { data, error } = await this.supabase
      .from('student_folders')
      .insert([rowToInsert])
      .select();

    if (error) {
      throw new Error(`Gagal membuat folder di Supabase: ${error.message}`);
    }

    const createdRow = (data?.[0] || rowToInsert) as Record<string, unknown>;
    return this.mapFolder(createdRow);
  }

  async updateFolder(
    folderId: string,
    payload: UpdateFolderPayload
  ): Promise<StudentFolder> {
    const name = payload.studentName.trim();
    if (!name) throw new Error('Nama siswa wajib diisi.');

    const cleanCode = normalizeAccessCode(payload.folderAccessCode);
    if (!isValidAccessCode(cleanCode)) {
      throw new Error('Kode akses folder tidak valid.');
    }

    const { data: existing, error: existErr } = await this.supabase
      .from('student_folders')
      .select('*')
      .eq('id', folderId)
      .single();

    if (existErr || !existing) {
      throw new Error('Folder siswa tidak ditemukan di Supabase.');
    }

    const current = this.mapFolder(existing as Record<string, unknown>);
    if (
      cleanCode !== current.folderAccessCode &&
      (await this.isCodeTaken(cleanCode))
    ) {
      throw new Error(`Kode akses "${cleanCode}" sudah digunakan.`);
    }

    const cleanNotes = payload.notes.trim();
    const notesChanged = cleanNotes !== (current.notes || '').trim();
    const now = new Date().toISOString();

    const updatePayload = {
      student_name: name,
      class_name: payload.className.trim() || 'Umum',
      folder_status: payload.folderStatus,
      folder_access_code: cleanCode,
      notes: cleanNotes,
      notes_updated_at: notesChanged ? now : current.notesUpdatedAt ?? null,
      updated_at: now,
    };

    const { data, error } = await this.supabase
      .from('student_folders')
      .update(updatePayload)
      .eq('id', folderId)
      .select();

    if (error) {
      throw new Error(`Gagal memperbarui informasi folder: ${error.message}`);
    }

    const updatedRow = (data?.[0] || { ...current, ...updatePayload }) as Record<
      string,
      unknown
    >;
    return this.mapFolder(updatedRow);
  }

  async updateFolderCode(
    folderId: string,
    newCode: string
  ): Promise<StudentFolder> {
    const clean = normalizeAccessCode(newCode);
    if (!isValidAccessCode(clean)) throw new Error('Kode akses tidak valid.');
    if (await this.isCodeTaken(clean))
      throw new Error('Kode akses sudah digunakan.');

    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('student_folders')
      .update({
        folder_access_code: clean,
        updated_at: now,
      })
      .eq('id', folderId)
      .select();

    if (error) {
      throw new Error(`Gagal memperbarui kode folder: ${error.message}`);
    }

    return this.mapFolder(data[0] as Record<string, unknown>);
  }

  async updateFolderNotes(
    folderId: string,
    notes: string
  ): Promise<StudentFolder> {
    const cleanNotes = notes.trim();
    const now = new Date().toISOString();

    const { data, error } = await this.supabase
      .from('student_folders')
      .update({
        notes: cleanNotes,
        notes_updated_at: now,
        updated_at: now,
      })
      .eq('id', folderId)
      .select();

    if (error) {
      throw new Error(`Gagal menyimpan catatan folder: ${error.message}`);
    }

    return this.mapFolder(data[0] as Record<string, unknown>);
  }

  async deleteFolder(folderId: string): Promise<void> {
    const detail = await this.getFolderDetail(folderId);
    if (detail && detail.files.length > 0) {
      const keysToDelete = detail.files
        .map((f) => f.storageKey)
        .filter(Boolean);
      if (keysToDelete.length > 0) {
        await this.supabase.storage.from(this.bucket).remove(keysToDelete);
      }
    }

    const { error } = await this.supabase
      .from('student_folders')
      .delete()
      .eq('id', folderId);

    if (error) {
      throw new Error(`Gagal menghapus folder dari Supabase: ${error.message}`);
    }
  }

  async uploadFileToFolder(
    payload: UploadToFolderPayload
  ): Promise<StudentFileRecord> {
    const category = classifyFile(payload.file.name, payload.file.type);
    let fileAccessCode: string;
    if (payload.customFileCode?.trim()) {
      const clean = normalizeAccessCode(payload.customFileCode);
      if (!isValidAccessCode(clean)) {
        throw new Error('Kode akses file harus 4–24 karakter.');
      }
      if (await this.isCodeTaken(clean)) {
        throw new Error(`Kode "${clean}" sudah terpakai.`);
      }
      fileAccessCode = clean;
    } else {
      fileAccessCode = generateFileAccessCode(category, new Set());
    }

    const id = `fil_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const safeName = sanitizeStorageFileName(payload.file.name);
    const storageKey = `students/${payload.folderId}/${id}_${safeName}`;

    // Upload to Supabase Public Storage Bucket
    const { error: uploadError } = await this.supabase.storage
      .from(this.bucket)
      .upload(storageKey, payload.file, {
        cacheControl: '3600',
        upsert: true,
        contentType: payload.file.type || 'application/octet-stream',
      });

    if (uploadError) {
      throw new Error(
        `Upload ke Public Storage Supabase gagal: ${uploadError.message}. Pastikan bucket "${this.bucket}" sudah dibuat dan diset Public di Supabase.`
      );
    }

    // Direct Public URL
    const publicUrl = this.getPublicFileUrl(storageKey);
    const now = new Date().toISOString();

    const insertRecord = {
      id,
      folder_id: payload.folderId,
      file_access_code: fileAccessCode,
      file_name: payload.file.name,
      file_size: payload.file.size,
      mime_type: payload.file.type || 'application/octet-stream',
      extension: getFileExtension(payload.file.name),
      category,
      source: payload.source || 'general',
      description: payload.description?.trim() || null,
      uploaded_at: now,
      download_count: 0,
      storage_key: storageKey,
      public_url: publicUrl,
    };

    const { data: dbData, error: dbError } = await this.supabase
      .from('student_files')
      .insert([insertRecord])
      .select();

    if (dbError) {
      // If table lacks public_url column, fallback to standard columns
      const fallbackRecord = {
        id,
        folder_id: payload.folderId,
        file_access_code: fileAccessCode,
        file_name: payload.file.name,
        file_size: payload.file.size,
        mime_type: payload.file.type || 'application/octet-stream',
        extension: getFileExtension(payload.file.name),
        category,
        uploaded_at: now,
        download_count: 0,
        storage_key: storageKey,
      };
      const { data: retryData, error: retryError } = await this.supabase
        .from('student_files')
        .insert([fallbackRecord])
        .select();

      if (retryError) {
        throw new Error(`Gagal menyimpan data berkas ke database: ${retryError.message}`);
      }

      await this.touchFolder(payload.folderId);
      const row = (retryData?.[0] || fallbackRecord) as Record<string, unknown>;
      return this.mapFile({ ...row, public_url: publicUrl });
    }

    await this.touchFolder(payload.folderId);
    const row = (dbData?.[0] || insertRecord) as Record<string, unknown>;
    return this.mapFile(row);
  }

  async uploadRevisedFile(
    fileId: string,
    newFile: File,
    revisionNote?: string
  ): Promise<StudentFileRecord> {
    const { data: existingRow, error: findError } = await this.supabase
      .from('student_files')
      .select('*')
      .eq('id', fileId)
      .single();

    if (findError || !existingRow) {
      throw new Error('Berkas yang akan direvisi tidak ditemukan di Supabase.');
    }

    const existingFile = this.mapFile(existingRow as Record<string, unknown>);
    const category = classifyFile(newFile.name, newFile.type);
    const safeName = sanitizeStorageFileName(newFile.name);
    const newStorageKey = `students/${existingFile.folderId}/${fileId}_rev${Date.now()}_${safeName}`;

    // Upload revised file to Supabase Public Storage Bucket
    const { error: uploadError } = await this.supabase.storage
      .from(this.bucket)
      .upload(newStorageKey, newFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: newFile.type || 'application/octet-stream',
      });

    if (uploadError) {
      throw new Error(
        `Upload berkas revisi ke Public Storage Supabase gagal: ${uploadError.message}`
      );
    }

    const publicUrl = this.getPublicFileUrl(newStorageKey);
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

    const updatePayload = {
      file_name: newFile.name,
      file_size: newFile.size,
      mime_type: newFile.type || 'application/octet-stream',
      extension: getFileExtension(newFile.name),
      category,
      description: updatedDesc,
      uploaded_at: now,
      storage_key: newStorageKey,
      public_url: publicUrl,
    };

    const { data: updatedData, error: updateError } = await this.supabase
      .from('student_files')
      .update(updatePayload)
      .eq('id', fileId)
      .select();

    if (updateError) {
      // Fallback in case public_url column is absent in custom schema
      const fallbackPayload = {
        file_name: newFile.name,
        file_size: newFile.size,
        mime_type: newFile.type || 'application/octet-stream',
        extension: getFileExtension(newFile.name),
        category,
        description: updatedDesc,
        uploaded_at: now,
        storage_key: newStorageKey,
      };

      const { data: retryData, error: retryErr } = await this.supabase
        .from('student_files')
        .update(fallbackPayload)
        .eq('id', fileId)
        .select();

      if (retryErr) {
        throw new Error(`Gagal memperbarui data revisi di database: ${retryErr.message}`);
      }

      // Cleanup old storage file asynchronously if different
      if (existingFile.storageKey && existingFile.storageKey !== newStorageKey) {
        this.supabase.storage.from(this.bucket).remove([existingFile.storageKey]).catch(() => {});
      }

      await this.touchFolder(existingFile.folderId);
      const row = (retryData?.[0] || { ...existingRow, ...fallbackPayload }) as Record<string, unknown>;
      return this.mapFile({ ...row, public_url: publicUrl });
    }

    // Cleanup old storage file asynchronously if different
    if (existingFile.storageKey && existingFile.storageKey !== newStorageKey) {
      this.supabase.storage.from(this.bucket).remove([existingFile.storageKey]).catch(() => {});
    }

    await this.touchFolder(existingFile.folderId);
    const row = (updatedData?.[0] || { ...existingRow, ...updatePayload }) as Record<string, unknown>;
    return this.mapFile(row);
  }

  async deleteFile(fileId: string): Promise<void> {
    const { data: fileRow } = await this.supabase
      .from('student_files')
      .select('folder_id, storage_key')
      .eq('id', fileId)
      .single();

    if (fileRow?.storage_key) {
      await this.supabase.storage
        .from(this.bucket)
        .remove([String(fileRow.storage_key)]);
    }

    const { error } = await this.supabase
      .from('student_files')
      .delete()
      .eq('id', fileId);

    if (error) {
      throw new Error(`Gagal menghapus berkas: ${error.message}`);
    }

    if (fileRow?.folder_id) {
      await this.touchFolder(String(fileRow.folder_id));
    }
  }

  async getFileBlob(file: StudentFileRecord): Promise<Blob> {
    const directUrl = file.publicUrl || this.getPublicFileUrl(file.storageKey);

    // Primary: Direct Public URL fetch (fastest, direct CDN, no auth overhead)
    if (directUrl && directUrl.startsWith('http')) {
      try {
        const response = await fetch(directUrl);
        if (response.ok) {
          return await response.blob();
        }
      } catch {
        // Fallback to storage SDK
      }
    }

    // Secondary: Supabase Storage SDK download
    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .download(file.storageKey);

    if (error || !data) {
      throw new Error(
        `Gagal mengunduh berkas dari Supabase: ${error?.message || 'Berkas tidak ditemukan'}`
      );
    }

    return data;
  }

  async recordDownload(fileId: string): Promise<void> {
    const { data } = await this.supabase
      .from('student_files')
      .select('download_count')
      .eq('id', fileId)
      .single();

    const current = Number(data?.download_count || 0);
    await this.supabase
      .from('student_files')
      .update({ download_count: current + 1 })
      .eq('id', fileId);
  }

  async lookupByAccessCode(code: string): Promise<PortalLookupResult> {
    const clean = normalizeAccessCode(code);

    // 1. Check student folder access code
    const { data: folderRows, error: fErr } = await this.supabase
      .from('student_folders')
      .select('*')
      .eq('folder_access_code', clean)
      .limit(1);

    if (!fErr && folderRows && folderRows.length > 0) {
      const folder = this.mapFolder(folderRows[0] as Record<string, unknown>);
      const detail = await this.getFolderDetail(folder.id);
      return {
        status: 'folder_found',
        folder,
        files: detail?.files || [],
      };
    }

    // 2. Check student file access code
    const { data: fileRows, error: filErr } = await this.supabase
      .from('student_files')
      .select('*')
      .eq('file_access_code', clean)
      .limit(1);

    if (!filErr && fileRows && fileRows.length > 0) {
      const file = this.mapFile(fileRows[0] as Record<string, unknown>);
      const { data: ownerFolder } = await this.supabase
        .from('student_folders')
        .select('*')
        .eq('id', file.folderId)
        .single();

      return {
        status: 'file_found',
        folder: ownerFolder
          ? this.mapFolder(ownerFolder as Record<string, unknown>)
          : undefined,
        file,
      };
    }

    return {
      status: 'not_found',
      message: `Kode akses "${clean}" tidak ditemukan di database online Data Siswa Takeo.`,
    };
  }

  async seedInitialCloudData(): Promise<void> {
    const existing = await this.listFoldersWithStats();
    if (existing.length > 0) return;

    const now = new Date().toISOString();
    const demoFolders = [
      {
        id: 'fld_budi_santoso',
        student_name: 'Budi Santoso',
        class_name: 'XII IPA 1 · Angkatan 2026',
        folder_access_code: 'BUDI-2026',
        folder_status: 'Lengkap',
        notes: 'Berkas pendaftaran Tokutei Ginou lengkap, dokumen paspor dan sertifikat JLPT sudah divalidasi.',
        notes_updated_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'fld_siti_rahma',
        student_name: 'Siti Rahma',
        class_name: 'XII IPS 2 · Angkatan 2026',
        folder_access_code: 'SITI-2026',
        folder_status: 'Proses Dokumen',
        notes: 'Menunggu surat keterangan sehat dan legalisir ijazah dari sekolah asal.',
        notes_updated_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'fld_andi_wijaya',
        student_name: 'Andi Wijaya',
        class_name: 'Alumni · Angkatan 2025',
        folder_access_code: 'ANDI-2025',
        folder_status: 'Menunggu',
        notes: 'Proses verifikasi dokumen kontrak kerja dan sertifikasi keahlian bidang Kaigo.',
        notes_updated_at: now,
        created_at: now,
        updated_at: now,
      },
    ];

    await this.supabase.from('student_folders').upsert(demoFolders);
  }

  async migrateLocalData(
    localFolders: StudentFolder[],
    localFiles: StudentFileRecord[],
    getBlob: (file: StudentFileRecord) => Promise<Blob>
  ): Promise<{ foldersCount: number; filesCount: number }> {
    let foldersCount = 0;
    let filesCount = 0;

    for (const folder of localFolders) {
      const { error } = await this.supabase.from('student_folders').upsert([
        {
          id: folder.id,
          student_name: folder.studentName,
          class_name: folder.className,
          folder_access_code: folder.folderAccessCode,
          folder_status: folder.folderStatus || 'Proses Dokumen',
          notes: folder.notes || '',
          notes_updated_at: folder.notesUpdatedAt || null,
          created_at: folder.createdAt || new Date().toISOString(),
          updated_at: folder.updatedAt || new Date().toISOString(),
        },
      ]);
      if (!error) foldersCount++;
    }

    for (const file of localFiles) {
      try {
        const blob = await getBlob(file);
        const storageKey =
          file.storageKey || `students/${file.folderId}/${file.id}_${file.fileName}`;

        await this.supabase.storage.from(this.bucket).upload(storageKey, blob, {
          upsert: true,
          contentType: file.mimeType || 'application/octet-stream',
        });

        const publicUrl = this.getPublicFileUrl(storageKey);

        const { error: dbErr } = await this.supabase.from('student_files').upsert([
          {
            id: file.id,
            folder_id: file.folderId,
            file_access_code: file.fileAccessCode,
            file_name: file.fileName,
            file_size: file.fileSize,
            mime_type: file.mimeType,
            extension: file.extension,
            category: file.category,
            source: file.source || 'general',
            description: file.description || null,
            uploaded_at: file.uploadedAt,
            download_count: file.downloadCount,
            storage_key: storageKey,
            public_url: publicUrl,
          },
        ]);

        if (!dbErr) filesCount++;
      } catch {
        // Skip file if blob is not available
      }
    }

    return { foldersCount, filesCount };
  }

  async getStatus(): Promise<VaultStatusSummary> {
    try {
      const folders = await this.listFoldersWithStats();
      return {
        provider: 'supabase',
        label: 'Supabase Cloud (Multi-Device Active)',
        description: `Terhubung ke Supabase Project online. Bucket publik "${this.bucket}" aktif untuk sinkronisasi HP, Tablet, & Laptop.`,
        connected: true,
        totalFolders: folders.length,
        totalFiles: folders.reduce((a, b) => a + b.fileCount, 0),
        totalBytes: folders.reduce((a, b) => a + b.totalSize, 0),
      };
    } catch (err) {
      return {
        provider: 'supabase',
        label: 'Supabase Cloud (Perlu Periksa Tabel/Koneksi)',
        description:
          err instanceof Error
            ? err.message
            : 'Gagal terhubung ke database Supabase.',
        connected: false,
        totalFolders: 0,
        totalFiles: 0,
        totalBytes: 0,
      };
    }
  }
}
