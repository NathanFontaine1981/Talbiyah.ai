import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
// The official CMA / Cheadle Masjid "Certificate of Embracing Islam" master PDF.
// We overlay the declarer's details onto it rather than recreating the design,
// so the branding, Arabic shahada and charity details stay exactly as issued.
import masterUrl from '../assets/certificates/shahada-master.pdf?url';

export interface ShahadaCertificateData {
  fullName: string;
  dateOfBirth?: string | null; // ISO date (yyyy-mm-dd) or null
  declarationDate?: string | null; // ISO date/timestamp (the shahada date) or null
  authenticator?: string | null;
  witness1?: string | null;
  witness2?: string | null;
}

// Page 1 is A4 landscape: 841.92 x 595.32 pt. pdf-lib origin is bottom-left.
// Coordinates were derived from the master's printed labels.
const PAGE_H = 595.32;
const NAME_Y = PAGE_H - 430; // baseline just above the "Full Name / Authenticator / Witness" labels
const NAME_SIZE = 13;
const NAME_COLS = {
  fullName: 139.8,
  authenticator: 345.1,
  witness1: 569.3,
  witness2: 715.0,
} as const;

function formatDate(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Helvetica (WinAnsi) can't encode characters outside Latin-1; strip the rest so a
// name in another script can never crash generation (admin can transliterate).
function sanitize(text?: string | null): string {
  return (text || '').normalize('NFC').replace(/[^\x20-\xFF]/g, '').trim();
}

let cachedMaster: ArrayBuffer | null = null;
async function loadMasterBytes(): Promise<ArrayBuffer> {
  if (cachedMaster) return cachedMaster;
  const res = await fetch(masterUrl);
  if (!res.ok) throw new Error('Could not load the certificate template');
  cachedMaster = await res.arrayBuffer();
  return cachedMaster;
}

export async function generateShahadaCertificate(data: ShahadaCertificateData): Promise<Uint8Array> {
  const master = await loadMasterBytes();
  const pdf = await PDFDocument.load(master);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.getPages()[0];
  const ink = rgb(0.1, 0.1, 0.1);

  const centered = (raw: string | null | undefined, cx: number, y: number, size = NAME_SIZE) => {
    const text = sanitize(raw);
    if (!text) return;
    const w = font.widthOfTextAtSize(text, size);
    page.drawText(text, { x: cx - w / 2, y, size, font, color: ink });
  };
  const at = (raw: string, x: number, y: number, size = 12) => {
    const text = sanitize(raw);
    if (!text) return;
    page.drawText(text, { x, y, size, font, color: ink });
  };

  at(formatDate(data.dateOfBirth), 460, PAGE_H - 239, 12); // after "Date of Birth:"
  at(formatDate(data.declarationDate), 585, PAGE_H - 295, 12); // after "...free will on:"
  centered(data.fullName, NAME_COLS.fullName, NAME_Y);
  centered(data.authenticator, NAME_COLS.authenticator, NAME_Y);
  centered(data.witness1, NAME_COLS.witness1, NAME_Y);
  centered(data.witness2, NAME_COLS.witness2, NAME_Y);

  return pdf.save();
}

export async function downloadShahadaCertificate(data: ShahadaCertificateData): Promise<void> {
  const bytes = await generateShahadaCertificate(data);
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = (data.fullName || 'Certificate').replace(/[^\w\s-]/g, '').trim() || 'Certificate';
  a.download = `Certificate of Embracing Islam - ${safeName}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
