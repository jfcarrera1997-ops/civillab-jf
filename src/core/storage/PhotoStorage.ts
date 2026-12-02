/**
 * CivilLab JF - Almacenamiento Fotográfico Indestructible (Doble Respaldo)
 * 1. IndexedDB (`CivilLabPhotosDB`) guardando cada foto como Blob binario en resolución original
 * 2. Respaldo físico en Capacitor Filesystem (`Directory.Data/CivilLab_Fotos/${photoId}.jpg`) en Android
 * 3. Recuperación automática (self-healing) entre ambas capas y migración automática legacy
 */

import { FotoRegistro } from './HistoryStorage';
import { convertirArchivoABase64Limpio } from '../utils/shareReport';

const PHOTOS_DB_NAME = 'CivilLabPhotosDB';
const PHOTOS_DB_VERSION = 1;
const PHOTOS_STORE_NAME = 'photos';
const NATIVE_PHOTOS_FOLDER = 'CivilLab_Fotos';

// Legacy DB para migración automática sin pérdida de fotos previas
const LEGACY_DB_NAME = 'civillab_photos_db';
const LEGACY_STORE_NAME = 'photos';

interface StoredPhotoRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  createdAt: string;
}

// Caché en memoria de DataURLs hidratados (nunca persiste en localStorage)
const memoryDataUrlCache = new Map<string, string>();
let migrationPromise: Promise<void> | null = null;

function isNativePlatform(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as any).Capacitor?.isNativePlatform?.())
  );
}

function openPhotoDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(PHOTOS_DB_NAME, PHOTOS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTOS_STORE_NAME)) {
        db.createObjectStore(PHOTOS_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo CivilLabPhotosDB'));
  });
}

function openLegacyPhotoDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(LEGACY_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
          db.createObjectStore(LEGACY_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binaryStr = atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Error leyendo Blob'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64Raw: string, mimeType = 'image/jpeg'): Blob {
  const clean = base64Raw.replace(/^data:[^;]+;base64,/, '');
  const binaryStr = atob(clean);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export class PhotoStorage {
  private static async writeNativeBackup(photoId: string, blob: Blob): Promise<void> {
    if (!isNativePlatform()) return;
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const base64Data = await convertirArchivoABase64Limpio(blob);
      await Filesystem.writeFile({
        path: `${NATIVE_PHOTOS_FOLDER}/${photoId}.jpg`,
        data: base64Data,
        directory: Directory.Data,
        recursive: true,
      });
    } catch (e) {
      console.warn(`Aviso respaldo físico foto ${photoId}:`, e);
    }
  }

  private static async readNativeBackup(photoId: string): Promise<Blob | null> {
    if (!isNativePlatform()) return null;
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const res = await Filesystem.readFile({
        path: `${NATIVE_PHOTOS_FOLDER}/${photoId}.jpg`,
        directory: Directory.Data,
      });
      if (typeof res.data === 'string' && res.data.length > 0) {
        return base64ToBlob(res.data, 'image/jpeg');
      }
      if (res.data instanceof Blob) {
        return res.data;
      }
      return null;
    } catch {
      return null;
    }
  }

  private static async deleteNativeBackup(photoId: string): Promise<void> {
    if (!isNativePlatform()) return;
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      await Filesystem.deleteFile({
        path: `${NATIVE_PHOTOS_FOLDER}/${photoId}.jpg`,
        directory: Directory.Data,
      });
    } catch {
      // ignore if file does not exist
    }
  }

  private static async saveToIndexedDb(photoId: string, blob: Blob): Promise<void> {
    try {
      const db = await openPhotoDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PHOTOS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(PHOTOS_STORE_NAME);
        const record: StoredPhotoRecord = {
          id: photoId,
          blob,
          mimeType: blob.type || 'image/jpeg',
          createdAt: new Date().toISOString(),
        };
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn(`Error guardando foto ${photoId} en CivilLabPhotosDB:`, e);
    }
  }

  private static async readFromIndexedDb(photoId: string): Promise<Blob | null> {
    try {
      const db = await openPhotoDatabase();
      return await new Promise<Blob | null>((resolve) => {
        const tx = db.transaction(PHOTOS_STORE_NAME, 'readonly');
        const store = tx.objectStore(PHOTOS_STORE_NAME);
        const req = store.get(photoId);
        req.onsuccess = () => {
          const rec = req.result as StoredPhotoRecord | undefined;
          if (rec?.blob instanceof Blob) {
            resolve(rec.blob);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  private static async readFromLegacyDb(photoId: string): Promise<Blob | null> {
    try {
      const db = await openLegacyPhotoDatabase();
      if (!db) return null;
      return await new Promise<Blob | null>((resolve) => {
        const tx = db.transaction(LEGACY_STORE_NAME, 'readonly');
        const store = tx.objectStore(LEGACY_STORE_NAME);
        const req = store.get(photoId);
        req.onsuccess = () => {
          const rec = req.result as { id: string; dataUrl?: string; blob?: Blob } | undefined;
          if (rec?.blob instanceof Blob) {
            resolve(rec.blob);
          } else if (rec?.dataUrl && rec.dataUrl.startsWith('data:image/')) {
            resolve(dataUrlToBlob(rec.dataUrl));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  /**
   * Guarda una foto como Blob binario completo en CivilLabPhotosDB + respaldo físico en Directory.Data
   */
  static async guardarFotoBlob(photoId: string, blob: Blob, dataUrlOpcional?: string): Promise<void> {
    if (!photoId || !(blob instanceof Blob)) return;
    if (dataUrlOpcional && dataUrlOpcional.startsWith('data:image/')) {
      memoryDataUrlCache.set(photoId, dataUrlOpcional);
    }
    await Promise.all([
      this.saveToIndexedDb(photoId, blob),
      this.writeNativeBackup(photoId, blob),
    ]);
  }

  /**
   * Persiste todas las fotos que contengan dataUrl en su almacenamiento binario doble
   */
  static async guardarFotosDesdeRegistros(fotos?: FotoRegistro[]): Promise<void> {
    if (!fotos || fotos.length === 0) return;
    await Promise.all(
      fotos.map(async (foto) => {
        if (!foto?.id) return;
        if (foto.dataUrl && foto.dataUrl.startsWith('data:image/')) {
          memoryDataUrlCache.set(foto.id, foto.dataUrl);
          const existente = await this.readFromIndexedDb(foto.id);
          if (!existente) {
            const blob = dataUrlToBlob(foto.dataUrl);
            await this.guardarFotoBlob(foto.id, blob, foto.dataUrl);
          } else {
            // Asegurar respaldo físico si estamos en plataforma nativa
            await this.writeNativeBackup(foto.id, existente);
          }
        }
      })
    );
  }

  /**
   * Recupera el Blob de la foto desde IndexedDB, o auto-recupera desde Directory.Data / Legacy DB
   */
  static async obtenerFotoBlob(photoId: string): Promise<Blob | null> {
    if (!photoId) return null;

    // 1. Capa primaria: CivilLabPhotosDB
    const blobIdb = await this.readFromIndexedDb(photoId);
    if (blobIdb) return blobIdb;

    // 2. Capa secundaria nativa: Directory.Data/CivilLab_Fotos/${photoId}.jpg (Auto-recuperación)
    const blobNativo = await this.readNativeBackup(photoId);
    if (blobNativo) {
      await this.saveToIndexedDb(photoId, blobNativo);
      return blobNativo;
    }

    // 3. Fallback legacy IndexedDB
    const blobLegacy = await this.readFromLegacyDb(photoId);
    if (blobLegacy) {
      await this.guardarFotoBlob(photoId, blobLegacy);
      return blobLegacy;
    }

    return null;
  }

  /**
   * Devuelve un DataURL base64 hidratado listo para <img> y jsPDF (nunca blob: URL)
   */
  static async obtenerFotoDataUrl(photoId: string): Promise<string | null> {
    if (!photoId) return null;
    const cached = memoryDataUrlCache.get(photoId);
    if (cached) return cached;

    const blob = await this.obtenerFotoBlob(photoId);
    if (!blob) return null;

    const dataUrl = await blobToDataUrl(blob);
    if (dataUrl && dataUrl.startsWith('data:image/')) {
      memoryDataUrlCache.set(photoId, dataUrl);
      return dataUrl;
    }
    return null;
  }

  /**
   * Hidrata de forma asíncrona (Promise.all) el 100% de las fotos de un registro antes de mostrar o exportar PDF
   */
  static async hidratarFotos(
    fotos?: FotoRegistro[],
    photoIds?: string[]
  ): Promise<FotoRegistro[]> {
    const listaBase: FotoRegistro[] =
      fotos && fotos.length > 0
        ? fotos
        : (photoIds || []).map((id) => ({
            id,
            categoria: 'Registro Fotográfico',
            dataUrl: '',
            fecha: '',
            tieneFoto: true,
          }));

    if (listaBase.length === 0) return [];

    const hidratadas = await Promise.all(
      listaBase.map(async (f) => {
        if (f.dataUrl && f.dataUrl.startsWith('data:image/')) {
          memoryDataUrlCache.set(f.id, f.dataUrl);
          return f;
        }
        const recovered = await this.obtenerFotoDataUrl(f.id);
        return {
          ...f,
          dataUrl: recovered || '',
          tieneFoto: Boolean(recovered || f.tieneFoto),
        };
      })
    );

    return hidratadas;
  }

  /**
   * Devuelve copia limpia sin base64 para almacenar en localStorage (sólo metadatos + IDs)
   */
  static deshidratarFotosMeta(fotos?: FotoRegistro[]): {
    fotosMeta?: FotoRegistro[];
    photoIds?: string[];
  } {
    if (!fotos || fotos.length === 0) {
      return { fotosMeta: undefined, photoIds: undefined };
    }
    const photoIds = fotos.map((f) => f.id).filter(Boolean);
    const fotosMeta: FotoRegistro[] = fotos.map((f) => ({
      id: f.id,
      categoria: f.categoria,
      descripcion: f.descripcion,
      grupo: f.grupo,
      fecha: f.fecha,
      ancho: f.ancho,
      alto: f.alto,
      dataUrl: '',
      tieneFoto: true,
    }));
    return { fotosMeta, photoIds };
  }

  static async eliminarFotosPorIds(photoIds?: string[]): Promise<void> {
    if (!photoIds || photoIds.length === 0) return;
    await Promise.all(
      photoIds.map(async (id) => {
        memoryDataUrlCache.delete(id);
        await this.deleteNativeBackup(id);
        try {
          const db = await openPhotoDatabase();
          await new Promise<void>((resolve) => {
            const tx = db.transaction(PHOTOS_STORE_NAME, 'readwrite');
            tx.objectStore(PHOTOS_STORE_NAME).delete(id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        } catch {
          // ignore
        }
      })
    );
  }

  /**
   * Migración automática al iniciar la app:
   * Extrae todas las fotos base64 guardadas anteriormente en localStorage e IndexedDB legacy,
   * las guarda en CivilLabPhotosDB + Directory.Data/CivilLab_Fotos/, y deja localStorage ultraligero.
   */
  static async migrarFotosLegacy(): Promise<void> {
    if (migrationPromise) return migrationPromise;

    migrationPromise = (async () => {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;

      // 1. Migrar entradas de IndexedDB legacy (`civillab_photos_db`) a `CivilLabPhotosDB` + FS nativo
      try {
        const legacyDb = await openLegacyPhotoDatabase();
        if (legacyDb) {
          const legacyRecords = await new Promise<any[]>((resolve) => {
            const tx = legacyDb.transaction(LEGACY_STORE_NAME, 'readonly');
            const req = tx.objectStore(LEGACY_STORE_NAME).getAll();
            req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
            req.onerror = () => resolve([]);
          });

          for (const rec of legacyRecords) {
            if (!rec?.id) continue;
            const yaEnNuevo = await this.readFromIndexedDb(rec.id);
            if (!yaEnNuevo) {
              if (rec.blob instanceof Blob) {
                await this.guardarFotoBlob(rec.id, rec.blob);
              } else if (typeof rec.dataUrl === 'string' && rec.dataUrl.startsWith('data:image/')) {
                await this.guardarFotoBlob(rec.id, dataUrlToBlob(rec.dataUrl), rec.dataUrl);
              }
            }
          }
        }
      } catch (e) {
        console.warn('Aviso migrando IndexedDB legacy de fotos:', e);
      }

      // 2. Migrar historial en localStorage (`civillab_history_*`)
      const historyPrefixes = [
        'civillab_history_humedad',
        'civillab_history_granulometria',
        'civillab_history_compresion',
        'civillab_history_abrams',
        'civillab_history_dosificacion',
        'civillab_history_roturas',
        'civillab_history_absorcion',
      ];

      for (const key of historyPrefixes) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) continue;
          const items = JSON.parse(raw);
          if (!Array.isArray(items)) continue;

          let changed = false;
          for (const item of items) {
            if (Array.isArray(item?.fotos) && item.fotos.length > 0) {
              const ids: string[] = Array.isArray(item.photoIds) ? [...item.photoIds] : [];
              for (const foto of item.fotos) {
                if (!foto?.id) continue;
                if (!ids.includes(foto.id)) ids.push(foto.id);
                if (typeof foto.dataUrl === 'string' && foto.dataUrl.startsWith('data:image/')) {
                  await this.guardarFotoBlob(foto.id, dataUrlToBlob(foto.dataUrl), foto.dataUrl);
                  foto.dataUrl = '';
                  foto.tieneFoto = true;
                  changed = true;
                }
              }
              if (!Array.isArray(item.photoIds) || item.photoIds.length !== ids.length) {
                item.photoIds = ids;
                changed = true;
              }
            }
          }

          if (changed) {
            localStorage.setItem(key, JSON.stringify(items));
          }
        } catch (e) {
          console.warn(`Aviso migrando fotos de ${key}:`, e);
        }
      }

      // 3. Migrar borradores en localStorage (`civillab_draft_v1:*:fotos`)
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith('civillab_draft_v1:') || (!k.endsWith(':fotos') && !k.endsWith(':fotosDensidad'))) continue;
          const raw = localStorage.getItem(k);
          if (!raw) continue;
          const fotos = JSON.parse(raw);
          if (!Array.isArray(fotos)) continue;

          let changed = false;
          for (const foto of fotos) {
            if (foto?.id && typeof foto.dataUrl === 'string' && foto.dataUrl.startsWith('data:image/')) {
              await this.guardarFotoBlob(foto.id, dataUrlToBlob(foto.dataUrl), foto.dataUrl);
              foto.dataUrl = '';
              foto.tieneFoto = true;
              changed = true;
            }
          }
          if (changed) {
            localStorage.setItem(k, JSON.stringify(fotos));
          }
        }
      } catch (e) {
        console.warn('Aviso migrando borradores de fotos:', e);
      }
    })();

    return migrationPromise;
  }
}
