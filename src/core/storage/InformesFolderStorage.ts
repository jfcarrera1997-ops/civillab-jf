import jsPDF from 'jspdf';
import { formatearFechaHoraDMY } from '../utils/dateFormatter';
import { compartirPdfNativoCapacitor, compartirArchivoNativoCapacitor } from '../utils/shareReport';

export interface InformeGuardado {
  id: string;
  nombreArchivo: string;
  modulo: string;
  codigoMuestra?: string;
  cliente?: string;
  fechaIso: string;
  fechaTexto: string;
  sizeBytes: number;
  blob: Blob;
  carpetaDestino?: string;
}

interface ConfigCarpetaRecord {
  key: string;
  handle: FileSystemDirectoryHandle;
  nombreCarpeta: string;
}

const DB_NAME = 'civillab_informes_db';
const DB_VERSION = 1;
const STORE_INFORMES = 'informes';
const STORE_CONFIG = 'config';
const FOLDER_FLAG_KEY = 'civillab_has_folder_handle';

function setFolderFlag(has: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FOLDER_FLAG_KEY, has ? '1' : '0');
    }
  } catch {
    // ignore
  }
}

function hasFolderFlagSync(): boolean {
  try {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(FOLDER_FLAG_KEY) === '1';
    }
  } catch {
    // ignore
  }
  return false;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_INFORMES)) {
        const store = db.createObjectStore(STORE_INFORMES, { keyPath: 'id' });
        store.createIndex('fechaIso', 'fechaIso', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CONFIG)) {
        db.createObjectStore(STORE_CONFIG, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
  });
}

async function getSavedDirectoryConfig(): Promise<ConfigCarpetaRecord | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_CONFIG, 'readonly');
      const store = tx.objectStore(STORE_CONFIG);
      const req = store.get('directoryHandle');
      req.onsuccess = () => resolve((req.result as ConfigCarpetaRecord) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export class InformesFolderStorage {
  static isFileSystemAccessSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof (window as any).showDirectoryPicker === 'function'
    );
  }

  static isSavePickerSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof (window as any).showSaveFilePicker === 'function'
    );
  }

  /**
   * Permite al usuario elegir o crear una carpeta dedicada (ej: "Informes CivilLab" en Documentos)
   * para guardar los PDFs fuera de la carpeta Descargas.
   */
  static async seleccionarCarpetaInformes(): Promise<{
    ok: boolean;
    nombre?: string;
    error?: string;
  }> {
    if (!this.isFileSystemAccessSupported()) {
      return {
        ok: false,
        error:
          'Tu navegador actual no permite vincular carpetas externas directamente. Los informes se guardan de forma segura en el Archivo Interno de la app.',
      };
    }

    try {
      let handle: FileSystemDirectoryHandle;
      try {
        handle = await (window as any).showDirectoryPicker({
          id: 'civillab-informes',
          mode: 'readwrite',
          startIn: 'documents',
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { ok: false, error: 'Selección cancelada.' };
        }
        handle = await (window as any).showDirectoryPicker({
          mode: 'readwrite',
        });
      }

      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_CONFIG, 'readwrite');
        const store = tx.objectStore(STORE_CONFIG);
        const req = store.put({
          key: 'directoryHandle',
          handle,
          nombreCarpeta: handle.name,
        } satisfies ConfigCarpetaRecord);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });

      setFolderFlag(true);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_informes_updated'));
      }

      return { ok: true, nombre: handle.name };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { ok: false, error: 'Selección cancelada.' };
      }
      if (err?.name === 'SecurityError') {
        return {
          ok: false,
          error:
            'El acceso directo a carpetas del sistema está restringido en esta vista previa embebida. Abre la app instalada (PWA) o en una pestaña independiente para vincular tu carpeta de Informes. Mientras tanto, tus PDFs se respaldan en el Archivo Interno de la app.',
        };
      }
      return {
        ok: false,
        error: err?.message || 'No se pudo seleccionar la carpeta de informes.',
      };
    }
  }

  static async obtenerCarpetaConfigurada(): Promise<{
    nombre: string;
    permiso: 'granted' | 'prompt' | 'denied';
  } | null> {
    const cfg = await getSavedDirectoryConfig();
    if (!cfg || !cfg.handle) {
      setFolderFlag(false);
      return null;
    }
    setFolderFlag(true);
    try {
      const perm = await (cfg.handle as any).queryPermission({ mode: 'readwrite' });
      return {
        nombre: cfg.nombreCarpeta || cfg.handle.name,
        permiso: perm || 'prompt',
      };
    } catch {
      return {
        nombre: cfg.nombreCarpeta || 'Carpeta de Informes',
        permiso: 'prompt',
      };
    }
  }

  static async desvincularCarpeta(): Promise<void> {
    setFolderFlag(false);
    try {
      const db = await openDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_CONFIG, 'readwrite');
        const store = tx.objectStore(STORE_CONFIG);
        store.delete('directoryHandle');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_informes_updated'));
      }
    } catch {
      // ignore
    }
  }

  private static async escribirEnCarpetaConfigurada(
    nombreArchivo: string,
    blob: Blob
  ): Promise<{ ok: boolean; carpetaNombre?: string }> {
    const cfg = await getSavedDirectoryConfig();
    if (!cfg || !cfg.handle) {
      setFolderFlag(false);
      return { ok: false };
    }

    try {
      const handleAny = cfg.handle as any;
      let perm = await handleAny.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        perm = await handleAny.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') {
        return { ok: false };
      }

      const fileHandle = await cfg.handle.getFileHandle(nombreArchivo, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();

      return { ok: true, carpetaNombre: cfg.nombreCarpeta || cfg.handle.name };
    } catch (e) {
      console.warn('No se pudo escribir en la carpeta configurada:', e);
      return { ok: false };
    }
  }

  /**
   * Guarda un PDF generado por jsPDF en:
   * 1) Si no hay carpeta vinculada, abre INMEDIATAMENTE el selector "Dónde guardar" (showSaveFilePicker)
   *    antes de cualquier operación async para conservar el gesto del usuario y evitar Descargas.
   * 2) Si hay carpeta dedicada vinculada, guarda directamente allí.
   * 3) Siempre archiva una copia en el Archivo Interno de Informes (IndexedDB).
   */
  static async guardarPdf(
    doc: jsPDF,
    nombreArchivo: string,
    meta: { modulo: string; codigoMuestra?: string; cliente?: string; soloArchivar?: boolean }
  ): Promise<{
    guardadoEnApp: boolean;
    guardadoEnCarpeta: boolean;
    carpetaNombre?: string;
    fallbackDescarga: boolean;
  }> {
    const pdfBlob = doc.output('blob');
    const now = new Date();
    const id = `inf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const isNative =
      typeof window !== 'undefined' &&
      (window as any).Capacitor?.isNativePlatform?.();

    let guardadoEnCarpeta = false;
    let carpetaNombre: string | undefined;
    let canceladoPorUsuario = false;

    if (!isNative && !meta.soloArchivar) {
      // 1. En PC o navegadores con soporte de File System Access (showSaveFilePicker):
      //    Abre el diálogo nativo "Guardar como" para que el usuario navegue y elija cualquier carpeta.
      if (this.isSavePickerSupported()) {
        try {
          const fileHandle = await (window as any).showSaveFilePicker({
            suggestedName: nombreArchivo,
            startIn: 'documents',
            types: [
              {
                description: 'Documento PDF CivilLab',
                accept: { 'application/pdf': ['.pdf'] },
              },
            ],
          });
          const writable = await fileHandle.createWritable();
          await writable.write(pdfBlob);
          await writable.close();
          guardadoEnCarpeta = true;
          carpetaNombre = 'Carpeta seleccionada';
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            canceladoPorUsuario = true;
          }
        }
      }

      // 2. Si había una carpeta vinculada permanente en la app (vía showDirectoryPicker)
      if (!guardadoEnCarpeta && !canceladoPorUsuario && hasFolderFlagSync()) {
        const resCarpeta = await this.escribirEnCarpetaConfigurada(nombreArchivo, pdfBlob);
        if (resCarpeta.ok) {
          guardadoEnCarpeta = true;
          carpetaNombre = resCarpeta.carpetaNombre;
        }
      }
    }

    // 4. Guardar SIEMPRE una copia de respaldo en el Archivo Interno de Informes (IndexedDB)
    let guardadoEnApp = false;
    try {
      const db = await openDb();
      const registro: InformeGuardado = {
        id,
        nombreArchivo,
        modulo: meta.modulo,
        codigoMuestra: meta.codigoMuestra,
        cliente: meta.cliente,
        fechaIso: now.toISOString(),
        fechaTexto: formatearFechaHoraDMY(now),
        sizeBytes: pdfBlob.size,
        blob: pdfBlob,
        carpetaDestino: carpetaNombre || 'Archivo Interno CivilLab',
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_INFORMES, 'readwrite');
        const store = tx.objectStore(STORE_INFORMES);
        const req = store.put(registro);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      guardadoEnApp = true;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_informes_updated'));
      }
    } catch (e) {
      console.warn('Error guardando informe en IndexedDB:', e);
    }

    if (isNative) {
      if (!meta.soloArchivar) {
        await compartirPdfNativoCapacitor(pdfBlob, nombreArchivo);
      }
      return {
        guardadoEnApp,
        guardadoEnCarpeta: false,
        fallbackDescarga: false,
      };
    }

    if (guardadoEnCarpeta || canceladoPorUsuario || meta.soloArchivar) {
      return {
        guardadoEnApp,
        guardadoEnCarpeta,
        carpetaNombre,
        fallbackDescarga: false,
      };
    }

    // 5. Último recurso sólo si el navegador bloquea tanto el selector como share
    try {
      doc.save(nombreArchivo);
    } catch (e) {
      console.warn('Error en descarga fallback:', e);
    }

    return {
      guardadoEnApp,
      guardadoEnCarpeta: false,
      fallbackDescarga: true,
    };
  }

  static async listarInformes(): Promise<InformeGuardado[]> {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_INFORMES, 'readonly');
        const store = tx.objectStore(STORE_INFORMES);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = (req.result as InformeGuardado[]) || [];
          items.sort((a, b) => b.fechaIso.localeCompare(a.fechaIso));
          resolve(items);
        };
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  static async eliminarInforme(id: string): Promise<void> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_INFORMES, 'readwrite');
        const store = tx.objectStore(STORE_INFORMES);
        store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_informes_updated'));
      }
    } catch {
      // ignore
    }
  }

  /**
   * Guarda un informe ya archivado en la carpeta elegida o lo descarga/comparte
   */
  static async exportarInformeDesdeArchivo(
    informe: InformeGuardado
  ): Promise<{ ok: boolean; mensaje: string }> {
    const isNative =
      typeof window !== 'undefined' &&
      (window as any).Capacitor?.isNativePlatform?.();

    if (isNative) {
      const resNativo = await compartirPdfNativoCapacitor(informe.blob, informe.nombreArchivo);
      return {
        ok: resNativo.ok,
        mensaje: resNativo.ok
          ? 'Menú nativo de compartir abierto.'
          : resNativo.error || 'No se pudo compartir el informe.',
      };
    }

    // 1. Selector de ubicación en PC (showSaveFilePicker)
    if (this.isSavePickerSupported()) {
      try {
        const fileHandle = await (window as any).showSaveFilePicker({
          suggestedName: informe.nombreArchivo,
          startIn: 'documents',
          types: [
            {
              description: 'Documento PDF CivilLab',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        const writable = await fileHandle.createWritable();
        await writable.write(informe.blob);
        await writable.close();
        return {
          ok: true,
          mensaje: 'Informe guardado en la carpeta seleccionada.',
        };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { ok: false, mensaje: 'Guardado cancelado.' };
        }
      }
    }

    // 2. Intentar carpeta permanente vinculada si existe
    const resCarpeta = await this.escribirEnCarpetaConfigurada(
      informe.nombreArchivo,
      informe.blob
    );
    if (resCarpeta.ok) {
      return {
        ok: true,
        mensaje: `Guardado en carpeta "${resCarpeta.carpetaNombre}".`,
      };
    }

    // 3. Descarga directa en el almacenamiento del dispositivo (sin apps externas)
    const url = URL.createObjectURL(informe.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = informe.nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return {
      ok: true,
      mensaje: 'Archivo guardado en el almacenamiento del dispositivo.',
    };
  }

  /**
   * Guarda cualquier archivo de informe (ej: Excel / CSV) en la memoria interna
   * mediante el selector nativo del sistema si está soportado, o descarga directa al almacenamiento.
   */
  static async guardarArchivoGenerico(
    blob: Blob,
    nombreArchivo: string,
    mimeType: string = 'text/csv'
  ): Promise<{ ok: boolean; mensaje: string }> {
    const isNative =
      typeof window !== 'undefined' &&
      (window as any).Capacitor?.isNativePlatform?.();

    if (isNative) {
      const resNativo = await compartirArchivoNativoCapacitor(blob, nombreArchivo);
      return {
        ok: resNativo.ok,
        mensaje: resNativo.ok
          ? 'Menú nativo de compartir abierto.'
          : resNativo.error || 'No se pudo compartir el archivo.',
      };
    }

    // 1. Selector en PC / Chromium (showSaveFilePicker)
    if (this.isSavePickerSupported()) {
      try {
        const ext = `.${nombreArchivo.split('.').pop() || 'csv'}`;
        const fileHandle = await (window as any).showSaveFilePicker({
          suggestedName: nombreArchivo,
          startIn: 'documents',
          types: [
            {
              description: 'Archivo de Informe',
              accept: { [mimeType]: [ext] },
            },
          ],
        });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return { ok: true, mensaje: 'Guardado en la carpeta seleccionada.' };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return { ok: false, mensaje: 'Guardado cancelado.' };
        }
      }
    }

    // 2. Descarga directa en el almacenamiento del dispositivo (sin apps externas)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { ok: true, mensaje: 'Archivo guardado en el almacenamiento del dispositivo.' };
  }

  /**
   * Guarda o descarga imágenes DIRECTA Y AUTOMÁTICAMENTE en la carpeta Descargas.
   * Sin abrir selector de carpetas ni pedir ubicación, tal como se especificó.
   */
  static descargarImagenEnDescargas(dataUrl: string, nombreArchivo?: string): void {
    const nombre = nombreArchivo || `Foto_CivilLab_${Date.now()}.jpg`;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  /**
   * Comparte el PDF usando Web Share API si el dispositivo lo soporta
   */
  static async compartirInformePdf(
    informe: InformeGuardado
  ): Promise<{ ok: boolean; mensaje: string }> {
    const isNative =
      typeof window !== 'undefined' &&
      (window as any).Capacitor?.isNativePlatform?.();

    if (isNative) {
      const resNativo = await compartirPdfNativoCapacitor(informe.blob, informe.nombreArchivo);
      return {
        ok: resNativo.ok,
        mensaje: resNativo.ok
          ? 'Informe compartido.'
          : resNativo.error || 'No se pudo compartir el informe.',
      };
    }

    try {
      const file = new File([informe.blob], informe.nombreArchivo, {
        type: 'application/pdf',
      });
      if (
        typeof navigator !== 'undefined' &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: informe.nombreArchivo,
          text: `Informe técnico CivilLab JF (${informe.modulo})`,
          files: [file],
        });
        return { ok: true, mensaje: 'Informe compartido.' };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { ok: false, mensaje: 'Compartido cancelado.' };
      }
    }
    return this.exportarInformeDesdeArchivo(informe);
  }
}
