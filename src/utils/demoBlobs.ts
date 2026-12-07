import * as XLSX from 'xlsx';

/**
 * Minimal standard PKZIP (Store / method 0) builder to generate a genuine, valid .docx
 * OOXML archive in-browser so Mammoth.js and Microsoft Word open it cleanly.
 */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZipBlob(
  entries: Array<{ name: string; content: string }>,
  mimeType: string
): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // method 0 = store
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => new Uint8Array(u)),
    ...centralParts.map((u) => new Uint8Array(u)),
    new Uint8Array(eocd),
  ];
  return new Blob(blobParts, { type: mimeType });
}

export function createDemoStudentDocxBlob(
  studentName: string,
  className: string
): Blob {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>SURAT REKOMENDASI SISWA</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Dokumen ini menerangkan bahwa siswa berikut telah menyelesaikan program pembelajaran dan praktik industri dengan predikat sangat baik:</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Nama Lengkap</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${studentName}</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Kelas / Angkatan</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${className}</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Status Evaluasi</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Lulus Uji Kompetensi &amp; Direkomendasikan</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading2"/></w:pPr>
      <w:r><w:t>Catatan Kompetensi Utama</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>1. Disiplin kehadiran mencapai 98% selama semester berjalan.</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>2. Mampu bekerja secara mandiri maupun dalam tim lintas divisi.</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>3. Seluruh berkas portofolio telah diverifikasi dan diarsipkan di Data Siswa Takeo.</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`;

  return createStoredZipBlob(
    [
      { name: '[Content_Types].xml', content: contentTypes },
      { name: '_rels/.rels', content: rootRels },
      { name: 'word/document.xml', content: documentXml },
    ],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function createDemoStudentWorkbookXlsxBlob(
  studentName: string,
  className: string
): Blob {
  const wb = XLSX.utils.book_new();

  const sheet1Data = [
    ['REKAP NILAI AKADEMIK & KEJURUAN'],
    ['Nama Siswa', studentName, 'Kelas', className],
    [],
    ['Kode Mapel', 'Mata Pelajaran', 'Nilai UTS', 'Nilai UAS', 'Nilai Akhir', 'Predikat'],
    ['MAT-01', 'Matematika Terapan', 88, 92, 90, 'A'],
    ['IND-02', 'Bahasa Indonesia', 86, 89, 88, 'A'],
    ['ENG-03', 'Bahasa Inggris Teknis', 90, 94, 92, 'A'],
    ['PRK-04', 'Kompetensi Kejuruan', 92, 96, 94, 'A'],
    ['PKK-05', 'Kewirausahaan & Proyek', 87, 91, 89, 'A'],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  XLSX.utils.book_append_sheet(wb, ws1, 'Nilai Semester 6');

  const sheet2Data = [
    ['REKAP KEHADIRAN & SIKAP'],
    ['Bulan', 'Hadir', 'Izin', 'Sakit', 'Tanpa Keterangan', 'Catatan Wali Kelas'],
    ['Juli 2026', 22, 0, 0, 0, 'Sangat baik'],
    ['Agustus 2026', 21, 1, 0, 0, 'Aktif di kegiatan praktik'],
    ['September 2026', 22, 0, 0, 0, 'Disiplin tinggi'],
    ['Oktober 2026', 23, 0, 0, 0, 'Siap uji kompetensi'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Data);
  XLSX.utils.book_append_sheet(wb, ws2, 'Kehadiran & Sikap');

  const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function createDemoStudentPdfBlob(studentName: string, docTitle: string): Blob {
  const safeName = studentName.replace(/[()\\]/g, '');
  const safeTitle = docTitle.replace(/[()\\]/g, '');
  const contentStream = [
    'BT',
    '/F1 17 Tf',
    '54 745 Td',
    `(${safeTitle}) Tj`,
    '/F1 11 Tf',
    '0 -28 Td',
    `(Nama Siswa: ${safeName}) Tj`,
    '0 -20 Td',
    '(Status Berkas: Tersimpan di Folder Cloud Data Siswa Takeo) Tj',
    '0 -26 Td',
    '(Dokumen PDF ini dapat dipratinjau secara langsung dan diunduh) Tj',
    '0 -16 Td',
    '(melalui folder siswa maupun Portal Kode Akses.) Tj',
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export async function createDemoStudentCardPngBlob(
  studentName: string,
  className: string
): Promise<Blob> {
  if (typeof document === 'undefined') {
    return new Blob(['PNG_PLACEHOLDER'], { type: 'image/png' });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new Blob(['PNG_PLACEHOLDER'], { type: 'image/png' });
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 900, 540);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, 816, 456);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(80, 92, 64, 6);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px monospace';
  ctx.fillText('ARSIP DOKUMEN DIGITAL SISWA', 80, 140);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(studentName, 80, 200);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '24px sans-serif';
  ctx.fillText(className, 80, 246);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(80, 310, 740, 130);
  ctx.strokeStyle = '#475569';
  ctx.strokeRect(80, 310, 740, 130);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Lampiran Portofolio & Sertifikat Siswa', 110, 362);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '16px monospace';
  ctx.fillText('Data Siswa Takeo Cloud Storage · Dapat Dipratinjau & Diunduh', 110, 402);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(blob || new Blob(['PNG'], { type: 'image/png' }));
    }, 'image/png');
  });
}
