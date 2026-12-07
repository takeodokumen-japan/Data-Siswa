import React, { useEffect, useState } from 'react';
import { X, AlertCircle, Save, Clock, ShieldCheck } from 'lucide-react';
import {
  FolderProcessStatus,
  StudentFolder,
  UpdateFolderPayload,
} from '../types/studentVault';
import { isValidAccessCode, normalizeAccessCode } from '../utils/fileHelpers';

interface EditFolderModalProps {
  folder: StudentFolder | null;
  onClose: () => void;
  onSave: (folderId: string, payload: UpdateFolderPayload) => Promise<void>;
  onCheckCodeTaken: (code: string) => Promise<boolean>;
}

const FOLDER_STATUS_OPTIONS: FolderProcessStatus[] = [
  'Proses Dokumen',
  'Lengkap',
  'Menunggu',
];

export const EditFolderModal: React.FC<EditFolderModalProps> = ({
  folder,
  onClose,
  onSave,
  onCheckCodeTaken,
}) => {
  const [studentName, setStudentName] = useState('');
  const [className, setClassName] = useState('');
  const [folderStatus, setFolderStatus] =
    useState<FolderProcessStatus>('Proses Dokumen');
  const [folderAccessCode, setFolderAccessCode] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!folder) return;
    setStudentName(folder.studentName);
    setClassName(folder.className === 'Umum' ? '' : folder.className);
    setFolderStatus(folder.folderStatus || 'Proses Dokumen');
    setFolderAccessCode(folder.folderAccessCode);
    setNotes(folder.notes || '');
    setError('');
  }, [folder]);

  useEffect(() => {
    if (!folder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [folder, isSaving, onClose]);

  if (!folder) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = studentName.trim();
    if (!cleanName) {
      setError('Nama siswa (nama folder) wajib diisi.');
      return;
    }

    const cleanCode = normalizeAccessCode(folderAccessCode);
    if (!isValidAccessCode(cleanCode)) {
      setError(
        'Kode akses folder harus 4–24 karakter huruf, angka, atau tanda hubung (-).'
      );
      return;
    }

    if (cleanCode !== folder.folderAccessCode) {
      const taken = await onCheckCodeTaken(cleanCode);
      if (taken) {
        setError(`Kode "${cleanCode}" sudah dipakai folder atau berkas lain.`);
        return;
      }
    }

    setIsSaving(true);
    try {
      await onSave(folder.id, {
        studentName: cleanName,
        className: className.trim(),
        folderStatus,
        folderAccessCode: cleanCode,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui informasi folder siswa.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-folder-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2
              id="edit-folder-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              Edit Informasi Folder Siswa
            </h2>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Terakhir diperbarui:{' '}
                {new Date(folder.updatedAt).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
            aria-label="Tutup modal edit folder"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label
              htmlFor="edit-student-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nama Siswa (Nama Folder)
            </label>
            <input
              id="edit-student-name"
              type="text"
              required
              placeholder="Contoh: Budi Santoso"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-class-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kelas / Angkatan / Batch
              </label>
              <input
                id="edit-class-name"
                type="text"
                placeholder="Contoh: XII RPL 1 · Angkatan 2026"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="edit-folder-status"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Status Berkas / Proses
              </label>
              <select
                id="edit-folder-status"
                value={folderStatus}
                onChange={(e) =>
                  setFolderStatus(e.target.value as FolderProcessStatus)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {FOLDER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-folder-code"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Kode Akses Folder
            </label>
            <input
              id="edit-folder-code"
              type="text"
              required
              value={folderAccessCode}
              onChange={(e) =>
                setFolderAccessCode(normalizeAccessCode(e.target.value))
              }
              maxLength={24}
              placeholder="Contoh: BUDI-2026"
              className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              4–24 karakter huruf, angka, atau tanda hubung (-).
            </p>
          </div>

          <div>
            <label
              htmlFor="edit-folder-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Keterangan / Catatan Ringkas Folder
            </label>
            <textarea
              id="edit-folder-notes"
              rows={3}
              placeholder="Keterangan kelengkapan berkas, progres administrasi, atau pengingat..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 leading-relaxed"
            />
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2 text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Seluruh berkas yang sudah terunggah di dalam folder ini tetap aman dan
              tidak akan terhapus saat nama atau informasi folder diperbarui.
            </span>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
