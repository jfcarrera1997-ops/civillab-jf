/**
 * CivilLab - Utilidad de Compartir para todas las hojas de ensayo
 * Soporta Web Share API nativa (WhatsApp, Gmail, Telegram) y portapapeles con feedback
 */

import { InformesFolderStorage } from '../storage/InformesFolderStorage';

export interface ShareReportField {
  etiqueta: string;
  valor: string;
}

export interface ShareReportStructuredPayload {
  titulo: string;
  modulo: string;
  muestraId: string;
  detalles: ShareReportField[];
  resumenResultado: string;
  url?: string;
}

export interface ShareDataLegacyPayload {
  title: string;
  text: string;
  url?: string;
}

export type ShareDataPayload = ShareReportStructuredPayload | ShareDataLegacyPayload;

export interface ShareReportResponse {
  compartido: boolean;
  metodo: 'nativo' | 'portapapeles';
  mensaje: string;
}

export function parsearCsvAFilas(csvContent: string): string[][] {
  const clean = csvContent.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export async function exportarExcelDesdeCsv(
  csvContent: string,
  baseFileName: string
): Promise<void> {
  const isNative =
    typeof window !== 'undefined' &&
    Boolean((window as any).Capacitor?.isNativePlatform?.());

  const cleanBase = baseFileName
    .replace(/\.(csv|xlsx)$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_');

  if (isNative) {
    try {
      const XLSX = await import('xlsx');
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');

      const rows = parsearCsvAFilas(csvContent);
      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Reporte');

      const rawBase64 = XLSX.write(workbook, {
        bookType: 'xlsx',
        type: 'base64',
      }) as string;
      const base64Data = rawBase64.replace(/^data:[^;]+;base64,/, '');
      const fileName = `${cleanBase}.xlsx`;

      await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache,
      });

      const uriResult = await Filesystem.getUri({
        path: fileName,
        directory: Directory.Cache,
      });

      await Share.share({
        title: fileName,
        url: uriResult.uri,
        dialogTitle: 'Exportar reporte Excel',
      });
      return;
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (err?.name === 'AbortError' || msg.toLowerCase().includes('cancel')) {
        return;
      }
      console.warn('Error al exportar Excel nativo con Capacitor:', err);
    }
  }

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  await InformesFolderStorage.guardarArchivoGenerico(blob, `${cleanBase}.csv`, 'text/csv');
}

export async function convertirArchivoABase64Limpio(fileData: Blob | ArrayBuffer): Promise<string> {
  const buffer = fileData instanceof Blob ? await fileData.arrayBuffer() : fileData;
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

export async function convertirPdfABase64Limpio(pdfData: Blob | ArrayBuffer): Promise<string> {
  return convertirArchivoABase64Limpio(pdfData);
}

export async function compartirArchivoNativoCapacitor(
  fileData: Blob | ArrayBuffer,
  fileName: string
): Promise<{ ok: boolean; cancelado?: boolean; error?: string }> {
  const isNative =
    typeof window !== 'undefined' &&
    Boolean((window as any).Capacitor?.isNativePlatform?.());

  if (!isNative) {
    return { ok: false };
  }

  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');

    const base64Data = await convertirArchivoABase64Limpio(fileData);

    await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
    });

    const uriResult = await Filesystem.getUri({
      path: fileName,
      directory: Directory.Cache,
    });

    await Share.share({
      title: fileName,
      url: uriResult.uri,
      dialogTitle: 'Compartir reporte',
    });

    return { ok: true };
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (err?.name === 'AbortError' || msg.toLowerCase().includes('cancel')) {
      return { ok: false, cancelado: true, error: 'Compartido cancelado.' };
    }
    console.warn('Error al compartir archivo nativo con Capacitor:', err);
    return { ok: false, error: msg || 'No se pudo compartir el archivo.' };
  }
}

export async function compartirPdfNativoCapacitor(
  pdfData: Blob | ArrayBuffer,
  fileName: string
): Promise<{ ok: boolean; cancelado?: boolean; error?: string }> {
  return compartirArchivoNativoCapacitor(pdfData, fileName);
}

export async function compartirReporte(payload: ShareDataPayload): Promise<ShareReportResponse> {
  let title = '';
  let text = '';
  const url = payload.url || (typeof window !== 'undefined' ? window.location.href : '');

  if ('titulo' in payload) {
    title = `CivilLab: ${payload.titulo} (${payload.muestraId})`;
    const lineasDetalles = payload.detalles.map((d) => `• ${d.etiqueta}: ${d.valor}`).join('\n');
    text = [
      `CIVILLAB - ${payload.modulo.toUpperCase()}`,
      `Código de Muestra: ${payload.muestraId}`,
      `Fecha: ${new Date().toLocaleString('es-ES')}`,
      '',
      lineasDetalles,
      '',
      `Resultado: ${payload.resumenResultado}`,
      'Control de Calidad de Hormigón ASTM / ACI',
    ].join('\n');
  } else {
    title = payload.title;
    text = payload.text;
  }

  const isNative =
    typeof window !== 'undefined' &&
    Boolean((window as any).Capacitor?.isNativePlatform?.());

  if (isNative) {
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title,
        text,
        url,
      });
      return {
        compartido: true,
        metodo: 'nativo',
        mensaje: '¡Compartido!',
      };
    } catch (e: any) {
      const msg = String(e?.message || e || '');
      if (e?.name === 'AbortError' || msg.toLowerCase().includes('cancel')) {
        return {
          compartido: false,
          metodo: 'nativo',
          mensaje: 'Cancelado',
        };
      }
      console.warn('Error en Capacitor Share, usando fallback web:', e);
    }
  }

  // Intentar compartir con la API nativa de Android / navegador (WhatsApp, correo, etc.)
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title,
        text,
        url,
      });
      return {
        compartido: true,
        metodo: 'nativo',
        mensaje: '¡Compartido!',
      };
    } catch (e: any) {
      if (e.name === 'AbortError') {
        return {
          compartido: false,
          metodo: 'nativo',
          mensaje: 'Cancelado',
        };
      }
      console.warn('Error en navigator.share, usando fallback de portapapeles:', e);
    }
  }

  // Fallback: copiar resumen formateado al portapapeles
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${text}`);
      return {
        compartido: true,
        metodo: 'portapapeles',
        mensaje: '¡Copiado al portapapeles!',
      };
    } catch (err) {
      console.error('Error al copiar al portapapeles:', err);
    }
  }

  return {
    compartido: false,
    metodo: 'portapapeles',
    mensaje: 'No se pudo compartir',
  };
}
