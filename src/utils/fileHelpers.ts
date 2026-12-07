import { FileCategory } from '../types/studentVault';

export function getFileExtension(fileName: string): string {
  const parts = fileName.trim().split('.');
  if (parts.length < 2) return '';
  return parts[parts.length - 1].toLowerCase();
}

export function classifyFile(fileName: string, mimeType: string): FileCategory {
  const ext = getFileExtension(fileName);
  const mime = (mimeType || '').toLowerCase();

  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (
    ['doc', 'docx', 'odt', 'rtf'].includes(ext) ||
    mime.includes('wordprocessingml') ||
    mime === 'application/msword'
  ) {
    return 'word';
  }
  if (
    ['xls', 'xlsx', 'csv', 'ods'].includes(ext) ||
    mime.includes('spreadsheetml') ||
    mime.includes('ms-excel')
  ) {
    return 'excel';
  }
  if (
    ['ppt', 'pptx', 'odp'].includes(ext) ||
    mime.includes('presentationml') ||
    mime.includes('ms-powerpoint')
  ) {
    return 'powerpoint';
  }
  if (
    [
      'txt',
      'md',
      'json',
      'xml',
      'log',
      'yaml',
      'yml',
      'ts',
      'tsx',
      'js',
      'jsx',
      'py',
      'html',
      'css',
      'sql',
    ].includes(ext) ||
    mime.startsWith('text/')
  ) {
    return 'text';
  }
  if (
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'bmp', 'avif'].includes(ext) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  if (
    ['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'].includes(ext) ||
    mime.startsWith('video/')
  ) {
    return 'video';
  }
  if (
    ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext) ||
    mime.startsWith('audio/')
  ) {
    return 'audio';
  }
  if (
    ['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(ext) ||
    mime.includes('zip') ||
    mime.includes('compressed') ||
    mime.includes('archive')
  ) {
    return 'archive';
  }
  return 'other';
}

export function getCategoryLabel(category: FileCategory): string {
  switch (category) {
    case 'pdf':
      return 'Dokumen PDF';
    case 'word':
      return 'Dokumen Word';
    case 'excel':
      return 'Spreadsheet / Excel';
    case 'powerpoint':
      return 'Presentasi';
    case 'text':
      return 'Berkas Teks / Kode';
    case 'image':
      return 'Gambar';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Audio';
    case 'archive':
      return 'Arsip Kompresi';
    default:
      return 'Berkas Umum';
  }
}

export function isPreviewableCategory(category: FileCategory, mimeType: string): boolean {
  if (
    category === 'image' ||
    category === 'pdf' ||
    category === 'video' ||
    category === 'audio' ||
    category === 'text'
  ) {
    return true;
  }
  const m = (mimeType || '').toLowerCase();
  return m.startsWith('image/') || m === 'application/pdf' || m.startsWith('text/');
}

export function parseCsvRows(rawText: string, maxRows = 200): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
      if (rows.length >= maxRows) break;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      if (rows.length >= maxRows) break;
    } else {
      currentCell += ch;
    }
  }

  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== '')) rows.push(currentRow);
  }
  return rows;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function normalizeAccessCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function isValidAccessCode(code: string): boolean {
  const clean = normalizeAccessCode(code);
  return clean.length >= 4 && clean.length <= 24;
}

export function generateStudentFolderCode(
  studentName: string,
  existingCodes: Set<string>
): string {
  const firstWord = studentName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)[0];
  const prefix = (firstWord && firstWord.slice(0, 4)) || 'SSW';

  for (let attempt = 0; attempt < 25; attempt++) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const num = String(1000 + (arr[0] % 9000));
    const candidate = `${prefix}-${num}`;
    if (!existingCodes.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}-${Date.now().toString().slice(-4)}`;
}

export function generateFileAccessCode(
  category: FileCategory,
  existingCodes: Set<string>
): string {
  const prefixMap: Record<FileCategory, string> = {
    pdf: 'DOC',
    word: 'DOC',
    excel: 'XLS',
    powerpoint: 'PPT',
    text: 'TXT',
    image: 'IMG',
    video: 'VID',
    audio: 'AUD',
    archive: 'ZIP',
    other: 'FIL',
  };
  const prefix = prefixMap[category] || 'FIL';

  for (let attempt = 0; attempt < 25; attempt++) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const num = String(1000 + (arr[0] % 9000));
    const candidate = `${prefix}-${num}`;
    if (!existingCodes.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}-${Date.now().toString().slice(-4)}`;
}

export function sanitizeStorageFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}
