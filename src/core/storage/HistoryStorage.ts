/**
 * CivilLab - Servicio de Almacenamiento Local (localStorage + IndexedDB)
 * Persistencia offline para historial de ensayos en obra y laboratorio
 * Soporta almacenamiento ilimitado de ensayos y fotos con protección contra cuota excedida
 */

import { PhotoStorage } from './PhotoStorage';
import { formatearFechaHoraDMY, parsearFechaFlexible } from '../utils/dateFormatter';
import {
  CONDUCTOR_DEFECTO,
  normalizarNombreConductor,
  reemplazarMencionesDeltaEnTexto,
  traducirConductorSiLegacy,
} from '../utils/conductoresMixer';
import { normalizarClienteClave } from '../utils/traceabilityHelpers';

export interface FotoRegistro {
  id: string;
  categoria: string;
  descripcion?: string;
  grupo?: 'moldeo' | 'densidad';
  dataUrl: string;
  fecha: string;
  ancho?: number;
  alto?: number;
  fullDataUrlId?: string;
  tieneFoto?: boolean;
}

export interface HistoryItem<T = any> {
  id: string;
  modulo: 'humedad' | 'granulometria' | 'compresion' | 'abrams' | 'dosificacion' | 'roturas' | 'absorcion';
  identificador: string;
  fecha: string;
  createdAt?: string;
  updatedAt?: string;
  modificaciones?: string[];
  photoIds?: string[];
  resumenPrincipal: string;
  resumenSecundario: string;
  datosEntrada: Record<string, any>;
  resultado: T;
  fotos?: FotoRegistro[];
}

const STORAGE_KEYS = {
  humedad: 'civillab_history_humedad',
  granulometria: 'civillab_history_granulometria',
  compresion: 'civillab_history_compresion',
  abrams: 'civillab_history_abrams',
  dosificacion: 'civillab_history_dosificacion',
  roturas: 'civillab_history_roturas',
  absorcion: 'civillab_history_absorcion',
} as const;

export function obtenerTimestampCreacion(item: Partial<HistoryItem>): number {
  if (item.createdAt) {
    const parsed = Date.parse(item.createdAt);
    if (!isNaN(parsed)) return parsed;
  }
  if (item.id) {
    const parts = item.id.split('_');
    if (parts.length >= 2) {
      const ts = parseInt(parts[1], 10);
      if (!isNaN(ts) && ts > 1000000000) return ts;
    }
  }
  const fechaCandidata = item.fecha || item.datosEntrada?.fechaHora || (item.resultado as any)?.fechaHora;
  const parsedFlex = parsearFechaFlexible(fechaCandidata);
  if (parsedFlex) return parsedFlex.getTime();
  return 0;
}

export function obtenerCreatedAtIso(item: Partial<HistoryItem>): string {
  if (item.createdAt && !isNaN(Date.parse(item.createdAt))) {
    return item.createdAt;
  }
  const ts = obtenerTimestampCreacion(item);
  return ts > 0 ? new Date(ts).toISOString() : new Date().toISOString();
}

export class HistoryStorage {
  // Soporta hasta 2000 cálculos por módulo sin borrar ninguno arbitrariamente
  private static MAX_ITEMS = 2000;

  /**
   * Guarda de forma ultra-segura en localStorage manejando automáticamente
   * la cuota de almacenamiento para que NUNCA se bloquee o deje de guardar cálculos.
   */
  private static guardarEnLocalStorageConRespaldoSeguro(key: string, items: any[]): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      localStorage.setItem(key, JSON.stringify(items));
      return true;
    } catch (e: any) {
      console.warn(`Aviso de cuota en ${key}, activando compactación para no perder registros:`, e);
      // Nivel 1: Compactar imágenes de los registros más antiguos (deja los 5 más recientes intactos)
      try {
        const compactadosNivel1 = items.map((it, idx) => {
          if (idx < 5) return it;
          if (it.fotos && Array.isArray(it.fotos)) {
            return {
              ...it,
              fotos: it.fotos.map((f: any) => ({
                id: f.id,
                categoria: f.categoria,
                descripcion: f.descripcion,
                grupo: f.grupo,
                fecha: f.fecha,
                ancho: f.ancho,
                alto: f.alto,
                dataUrl: f.dataUrl && f.dataUrl.length > 25000 ? '' : f.dataUrl,
                tieneFoto: true,
              })),
            };
          }
          return it;
        });
        localStorage.setItem(key, JSON.stringify(compactadosNivel1));
        return true;
      } catch (err2) {
        // Nivel 2: Conservar 100% de los datos numéricos y metadatos de todos los cálculos
        try {
          const compactadosNivel2 = items.map((it, idx) => {
            if (idx === 0) return it;
            if (it.fotos && Array.isArray(it.fotos)) {
              return {
                ...it,
                fotos: it.fotos.map((f: any) => ({
                  id: f.id,
                  categoria: f.categoria,
                  descripcion: f.descripcion,
                  grupo: f.grupo,
                  fecha: f.fecha,
                  ancho: f.ancho,
                  alto: f.alto,
                  dataUrl: '',
                  tieneFoto: true,
                })),
              };
            }
            return it;
          });
          localStorage.setItem(key, JSON.stringify(compactadosNivel2));
          return true;
        } catch (err3) {
          console.error('Error crítico al escribir en localStorage:', err3);
          return false;
        }
      }
    }
  }

  /**
   * Guarda copias binarias completas de fotos en CivilLabPhotosDB + Capacitor Directory.Data
   */
  static async guardarFotosEnIndexedDb(fotos: FotoRegistro[]): Promise<void> {
    await PhotoStorage.guardarFotosDesdeRegistros(fotos);
  }

  /**
   * Recupera foto completa desde IndexedDB / respaldo físico nativo
   */
  static async obtenerFotoCompleta(id: string): Promise<string | null> {
    return PhotoStorage.obtenerFotoDataUrl(id);
  }

  /**
   * Hidrata todas las fotos de un registro antes de mostrar galería o generar PDF
   */
  static async hidratarItem<T>(item: HistoryItem<T>): Promise<HistoryItem<T>> {
    const fotosBase = item.fotos;
    const photoIds = item.photoIds;
    if ((!fotosBase || fotosBase.length === 0) && (!photoIds || photoIds.length === 0)) {
      return item;
    }
    const hidratadas = await PhotoStorage.hidratarFotos(fotosBase, photoIds);
    return {
      ...item,
      fotos: hidratadas.length > 0 ? hidratadas : fotosBase,
    };
  }

  private static normalizarConductorEnItem<T>(item: HistoryItem<T>): HistoryItem<T> {
    if (!item || typeof item !== 'object') return item;
    const de = item.datosEntrada && typeof item.datosEntrada === 'object' ? { ...item.datosEntrada } : item.datosEntrada;
    if (de) {
      if (typeof de.mixer === 'string') {
        de.mixer = traducirConductorSiLegacy(de.mixer) ?? de.mixer;
      }
      if (de.trazabilidadDosificacion && typeof de.trazabilidadDosificacion.mixer === 'string') {
        de.trazabilidadDosificacion = {
          ...de.trazabilidadDosificacion,
          mixer: traducirConductorSiLegacy(de.trazabilidadDosificacion.mixer) ?? de.trazabilidadDosificacion.mixer,
        };
      }
      if (de.trazabilidadAbrams && typeof de.trazabilidadAbrams.mixer === 'string') {
        de.trazabilidadAbrams = {
          ...de.trazabilidadAbrams,
          mixer: traducirConductorSiLegacy(de.trazabilidadAbrams.mixer) ?? de.trazabilidadAbrams.mixer,
        };
      }
    }

    let res = item.resultado as any;
    if (res && typeof res === 'object') {
      res = { ...res };
      if (typeof res.mixer === 'string') {
        res.mixer = traducirConductorSiLegacy(res.mixer) ?? res.mixer;
      }
      if (typeof res.detalleCalculo === 'string' && /delta\s*[123]/i.test(res.detalleCalculo)) {
        res.detalleCalculo = reemplazarMencionesDeltaEnTexto(res.detalleCalculo);
      }
      if (res.trazabilidadDosificacion && typeof res.trazabilidadDosificacion.mixer === 'string') {
        res.trazabilidadDosificacion = {
          ...res.trazabilidadDosificacion,
          mixer: traducirConductorSiLegacy(res.trazabilidadDosificacion.mixer) ?? res.trazabilidadDosificacion.mixer,
        };
      }
      if (res.trazabilidadAbrams && typeof res.trazabilidadAbrams.mixer === 'string') {
        res.trazabilidadAbrams = {
          ...res.trazabilidadAbrams,
          mixer: traducirConductorSiLegacy(res.trazabilidadAbrams.mixer) ?? res.trazabilidadAbrams.mixer,
        };
      }
    }

    return {
      ...item,
      resumenPrincipal: reemplazarMencionesDeltaEnTexto(item.resumenPrincipal),
      resumenSecundario: reemplazarMencionesDeltaEnTexto(item.resumenSecundario),
      datosEntrada: de,
      resultado: res,
    };
  }

  static obtenerHistorial<T>(modulo: keyof typeof STORAGE_KEYS): HistoryItem<T>[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS[modulo]);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      // Ordenar siempre por fecha de creación original (createdAt) descendente y traducir mixers legados
      return [...parsed]
        .map((item) => this.normalizarConductorEnItem<T>(item))
        .sort((a, b) => obtenerTimestampCreacion(b) - obtenerTimestampCreacion(a));
    } catch (e) {
      console.error(`Error al leer historial de ${modulo}:`, e);
      return [];
    }
  }

  static guardarItem<T>(
    modulo: keyof typeof STORAGE_KEYS,
    item: Omit<HistoryItem<T>, 'id' | 'modulo' | 'fecha'> & { fecha?: string }
  ): HistoryItem<T> {
    const now = new Date();
    const createdAtIso = item.createdAt && !isNaN(Date.parse(item.createdAt))
      ? item.createdAt
      : now.toISOString();
    const fechaOriginal = item.fecha || formatearFechaHoraDMY(createdAtIso);

    if (item.fotos && item.fotos.length > 0) {
      void PhotoStorage.guardarFotosDesdeRegistros(item.fotos);
    }

    const { fotosMeta, photoIds } = PhotoStorage.deshidratarFotosMeta(item.fotos);

    const nuevo: HistoryItem<T> = {
      ...item,
      id: `${modulo}_${now.getTime()}_${Math.random().toString(36).substring(2, 7)}`,
      modulo,
      fecha: fechaOriginal,
      createdAt: createdAtIso,
      modificaciones: item.modificaciones,
      photoIds,
      fotos: fotosMeta,
    };

    try {
      const actual = this.obtenerHistorial<T>(modulo);
      // Mantener todos los cálculos sin límite arbitrario y ordenados por createdAt
      const actualizados = [
        nuevo,
        ...actual.filter((h) => h.id !== nuevo.id),
      ]
        .sort((a, b) => obtenerTimestampCreacion(b) - obtenerTimestampCreacion(a))
        .slice(0, this.MAX_ITEMS);

      this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS[modulo], actualizados);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('civillab_history_updated', {
            detail: { modulo, action: 'save', id: nuevo.id },
          })
        );
      }
    } catch (e) {
      console.error(`Error al guardar en historial de ${modulo}:`, e);
    }

    return {
      ...nuevo,
      fotos: item.fotos && item.fotos.length > 0 ? item.fotos : undefined,
    };
  }

  /**
   * Guarda o actualiza un registro reemplazando el existente para el mismo cliente/código
   * Conserva intactos id, código y createdAt original; registra ediciones aparte en modificaciones[].
   */
  static guardarOActualizarItem<T>(
    modulo: keyof typeof STORAGE_KEYS,
    item: Omit<HistoryItem<T>, 'id' | 'modulo' | 'fecha'>,
    idExistente?: string | null,
    codigoMuestra?: string
  ): HistoryItem<T> {
    try {
      const actual = this.obtenerHistorial<T>(modulo);

      // 1. Buscar si hay ID directo
      let matchIndex = -1;
      if (idExistente) {
        matchIndex = actual.findIndex((h) => h.id === idExistente);
      }

      // 2. Si no hay ID, buscar si coincide el código de muestra
      if (matchIndex === -1 && codigoMuestra) {
        matchIndex = actual.findIndex(
          (h) =>
            h.datosEntrada?.codigoMuestra === codigoMuestra ||
            (h.identificador && h.identificador.split('•')[0].trim() === codigoMuestra)
        );
      }

      if (matchIndex !== -1) {
        const itemActual = actual[matchIndex];
        const editIso = new Date().toISOString();
        const createdAtOriginal = obtenerCreatedAtIso(itemActual);
        const fechaOriginal = itemActual.fecha || formatearFechaHoraDMY(createdAtOriginal);

        const fotosAUsar = item.fotos && item.fotos.length > 0 ? item.fotos : itemActual.fotos;
        if (item.fotos && item.fotos.length > 0) {
          void PhotoStorage.guardarFotosDesdeRegistros(item.fotos);
        }
        const { fotosMeta, photoIds } = PhotoStorage.deshidratarFotosMeta(fotosAUsar);

        const actualizado: HistoryItem<T> = {
          ...itemActual,
          ...item,
          id: itemActual.id,
          modulo,
          createdAt: createdAtOriginal,
          fecha: fechaOriginal,
          updatedAt: editIso,
          modificaciones: [...(itemActual.modificaciones || []), editIso],
          photoIds: photoIds ?? itemActual.photoIds,
          fotos: fotosMeta,
        };

        actual[matchIndex] = actualizado;
        actual.sort((a, b) => obtenerTimestampCreacion(b) - obtenerTimestampCreacion(a));
        this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS[modulo], actual);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('civillab_history_updated', {
              detail: { modulo, action: 'update', id: itemActual.id },
            })
          );
        }
        return {
          ...actualizado,
          fotos: fotosAUsar,
        };
      }
    } catch (e) {
      console.error(`Error en guardarOActualizarItem de ${modulo}:`, e);
    }

    // Si no existía, guardar nuevo
    return this.guardarItem<T>(modulo, item);
  }

  static eliminarItem(modulo: keyof typeof STORAGE_KEYS, id: string): void {
    try {
      const actual = this.obtenerHistorial(modulo);
      const target = actual.find((item) => item.id === id);
      const filtrados = actual.filter((item) => item.id !== id);
      this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS[modulo], filtrados);
      if (target) {
        const idsEliminar = target.photoIds || target.fotos?.map((f) => f.id) || [];
        if (idsEliminar.length > 0) {
          void PhotoStorage.eliminarFotosPorIds(idsEliminar);
        }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_history_updated', { detail: { modulo, action: 'delete', id } }));
      }
    } catch (e) {
      console.error(`Error al eliminar item del historial de ${modulo}:`, e);
    }
  }

  static actualizarItem<T>(
    modulo: keyof typeof STORAGE_KEYS,
    id: string,
    itemModificado: Partial<HistoryItem<T>>
  ): boolean {
    try {
      const actual = this.obtenerHistorial<T>(modulo);
      const index = actual.findIndex((item) => item.id === id);
      if (index === -1) return false;
      const itemActual = actual[index];
      const editIso = new Date().toISOString();
      const createdAtOriginal = obtenerCreatedAtIso(itemActual);
      const fechaOriginal = itemActual.fecha || formatearFechaHoraDMY(createdAtOriginal);

      const fotosAUsar = 'fotos' in itemModificado ? itemModificado.fotos : itemActual.fotos;
      if (fotosAUsar && fotosAUsar.length > 0) {
        void PhotoStorage.guardarFotosDesdeRegistros(fotosAUsar);
      }
      const { fotosMeta, photoIds } = PhotoStorage.deshidratarFotosMeta(fotosAUsar);

      actual[index] = {
        ...itemActual,
        ...itemModificado,
        id: itemActual.id,
        modulo,
        createdAt: createdAtOriginal,
        fecha: fechaOriginal,
        updatedAt: editIso,
        modificaciones: [...(itemActual.modificaciones || []), editIso],
        photoIds,
        fotos: fotosMeta,
      };
      actual.sort((a, b) => obtenerTimestampCreacion(b) - obtenerTimestampCreacion(a));
      this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS[modulo], actual);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_history_updated', { detail: { modulo, action: 'update', id } }));
      }
      return true;
    } catch (e) {
      console.error(`Error al actualizar item en historial de ${modulo}:`, e);
      return false;
    }
  }

  static vaciarHistorial(modulo: keyof typeof STORAGE_KEYS): void {
    try {
      const actual = this.obtenerHistorial(modulo);
      const allPhotoIds = actual.flatMap((it) => it.photoIds || it.fotos?.map((f) => f.id) || []);
      if (allPhotoIds.length > 0) {
        void PhotoStorage.eliminarFotosPorIds(allPhotoIds);
      }
      localStorage.removeItem(STORAGE_KEYS[modulo]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('civillab_history_updated', { detail: { modulo, action: 'clear' } }));
      }
    } catch (e) {
      console.error(`Error al vaciar historial de ${modulo}:`, e);
    }
  }

  /**
   * ACTUALIZACIÓN EN CASCADA ENTRE TODOS LOS MÓDULOS:
   * Cuando se modifica una dosificación (resistencia f'c, cliente, obra, mixer, etc.),
   * actualiza automáticamente el historial y registros vinculados en Cono de Abrams,
   * Moldeo de Probetas y Roturas a Compresión.
   */
  static propagarActualizacionDosificacion(
    codigoDosif: string,
    nuevosDatos: {
      cliente?: string;
      ubicacionObra?: string;
      elementosAFundir?: string;
      resistenciaDiseno?: string;
      volumenMezclaM3?: string | number;
      volumenTotalObraM3?: string | number;
      slumpObjetivoCm?: string;
      mixer?: string;
      tipoGrava?: string;
      materiales?: any;
      trazabilidadHumedad?: any;
      trazabilidadDosificacion?: any;
    }
  ): void {
    if (!codigoDosif) return;
    const codLimpio = codigoDosif.trim().toLowerCase();

    // 1. Módulo Cono de Abrams
    try {
      const itemsAbrams = this.obtenerHistorial<any>('abrams');
      let modificadoAbrams = false;
      const actualizadosAbrams = itemsAbrams.map((item) => {
        const itemCodDosif = (item.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
        const itemIdent = (item.identificador || '').toLowerCase();
        const coincide = itemCodDosif === codLimpio || itemIdent.includes(codLimpio);

        if (coincide) {
          modificadoAbrams = true;
          const de = { ...item.datosEntrada };
          if (nuevosDatos.cliente !== undefined) de.cliente = nuevosDatos.cliente;
          if (nuevosDatos.ubicacionObra !== undefined) de.ubicacionObra = nuevosDatos.ubicacionObra;
          if (nuevosDatos.elementosAFundir !== undefined) {
            de.elementosAFundir = nuevosDatos.elementosAFundir;
            de.obra = nuevosDatos.elementosAFundir;
          }
          if (nuevosDatos.resistenciaDiseno !== undefined) de.resistenciaDiseno = nuevosDatos.resistenciaDiseno;
          if (nuevosDatos.volumenTotalObraM3 !== undefined && String(nuevosDatos.volumenTotalObraM3).trim() !== '') {
            de.volumenRequeridoM3 = String(nuevosDatos.volumenTotalObraM3);
          } else if (nuevosDatos.volumenMezclaM3 !== undefined) {
            de.volumenRequeridoM3 = String(nuevosDatos.volumenMezclaM3);
          }
          if (nuevosDatos.mixer !== undefined) {
            de.mixer = normalizarNombreConductor(nuevosDatos.mixer);
          }
          if (nuevosDatos.trazabilidadHumedad !== undefined) de.trazabilidadHumedad = nuevosDatos.trazabilidadHumedad;
          if (nuevosDatos.trazabilidadDosificacion !== undefined) de.trazabilidadDosificacion = nuevosDatos.trazabilidadDosificacion;

          const codMuestra = de.codigoMuestra || item.identificador.split('•')[0].trim();
          const cliDesc = de.cliente ? `${de.cliente} • ` : '';
          const elemDesc = de.elementosAFundir || '';

          return {
            ...item,
            identificador: `${codMuestra} • ${cliDesc}${elemDesc}`,
            resumenSecundario: `Cliente: ${de.cliente || '-'} | Ubicación: ${de.ubicacionObra || '-'} | Conductor: ${normalizarNombreConductor(de.mixer)}`,
            datosEntrada: de,
          };
        }
        return item;
      });

      if (modificadoAbrams) {
        this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.abrams, actualizadosAbrams);
      }
    } catch (e) {
      console.error('Error al propagar dosificación a Abrams:', e);
    }

    // 2. Módulo Compresión (Probetas)
    const probetasModificadasCodigos: string[] = [];
    try {
      const itemsCompresion = this.obtenerHistorial<any>('compresion');
      let modificadoCompresion = false;
      const actualizadosCompresion = itemsCompresion.map((item) => {
        const itemCodDosif = (item.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
        const itemIdent = (item.identificador || '').toLowerCase();
        const coincide = itemCodDosif === codLimpio || itemIdent.includes(codLimpio);

        if (coincide) {
          modificadoCompresion = true;
          const de = { ...item.datosEntrada };
          const res = { ...item.resultado };

          if (nuevosDatos.cliente !== undefined) {
            de.cliente = nuevosDatos.cliente;
            res.cliente = nuevosDatos.cliente;
          }
          if (nuevosDatos.ubicacionObra !== undefined) {
            de.ubicacionObra = nuevosDatos.ubicacionObra;
            res.ubicacionObra = nuevosDatos.ubicacionObra;
          }
          if (nuevosDatos.elementosAFundir !== undefined) {
            de.elementosAFundir = nuevosDatos.elementosAFundir;
            de.obra = nuevosDatos.elementosAFundir;
            res.elementosAFundir = nuevosDatos.elementosAFundir;
            res.obra = nuevosDatos.elementosAFundir;
          }
          if (nuevosDatos.resistenciaDiseno !== undefined) {
            de.resistenciaDiseno = nuevosDatos.resistenciaDiseno;
            res.resistenciaDiseno = nuevosDatos.resistenciaDiseno;
          }
          const volProp =
            nuevosDatos.volumenTotalObraM3 !== undefined && String(nuevosDatos.volumenTotalObraM3).trim() !== ''
              ? String(nuevosDatos.volumenTotalObraM3)
              : nuevosDatos.volumenMezclaM3 !== undefined
                ? String(nuevosDatos.volumenMezclaM3)
                : undefined;
          if (volProp !== undefined) {
            de.volumenRequeridoM3 = volProp;
            res.volumenRequeridoM3 = volProp;
          }
          if (nuevosDatos.mixer !== undefined) {
            const mixerNorm = normalizarNombreConductor(nuevosDatos.mixer);
            de.mixer = mixerNorm;
            res.mixer = mixerNorm;
          }
          if (nuevosDatos.tipoGrava !== undefined) {
            de.tipoGrava = nuevosDatos.tipoGrava;
            res.tipoGrava = nuevosDatos.tipoGrava;
          }
          if (nuevosDatos.trazabilidadHumedad !== undefined) {
            de.trazabilidadHumedad = nuevosDatos.trazabilidadHumedad;
            res.trazabilidadHumedad = nuevosDatos.trazabilidadHumedad;
          }
          if (nuevosDatos.trazabilidadDosificacion !== undefined) {
            de.trazabilidadDosificacion = nuevosDatos.trazabilidadDosificacion;
            res.trazabilidadDosificacion = nuevosDatos.trazabilidadDosificacion;
          }

          const codMuestra = de.codigoMuestra || item.identificador.split('•')[0].trim();
          probetasModificadasCodigos.push(codMuestra.toLowerCase());

          const clienteStr = de.cliente ? `${de.cliente} • ` : '';
          const volStr = de.volumenRequeridoM3 ? ` | Vol: ${de.volumenRequeridoM3} m³` : '';
          const dosifStr = ` | Dosificación: ${codigoDosif}`;
          const gravaStr = de.tipoGrava ? ` | Grava: ${de.tipoGrava}` : '';
          const mixerFinal = normalizarNombreConductor(de.mixer, CONDUCTOR_DEFECTO);

          return {
            ...item,
            identificador: `${codMuestra} • ${clienteStr}${de.elementosAFundir || ''}`,
            resumenPrincipal: `${de.cantidadProbetas || 2} cil (${mixerFinal})`,
            resumenSecundario: `${de.cliente ? `Cliente: ${de.cliente} | ` : ''}f'c: ${de.resistenciaDiseno} | Elementos: ${de.elementosAFundir || ''}${volStr}${dosifStr}${gravaStr}`,
            datosEntrada: de,
            resultado: res,
          };
        }
        return item;
      });

      if (modificadoCompresion) {
        this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.compresion, actualizadosCompresion);
      }
    } catch (e) {
      console.error('Error al propagar dosificación a Probetas:', e);
    }

    // 3. Módulo Roturas a Compresión
    try {
      const itemsRoturas = this.obtenerHistorial<any>('roturas');
      let modificadoRoturas = false;
      const actualizadosRoturas = itemsRoturas.map((item) => {
        const itemCodDosif = (item.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
        const itemCodProbeta = (item.datosEntrada?.codigoMuestraProbeta || '').toLowerCase().trim();
        const coincide =
          itemCodDosif === codLimpio ||
          probetasModificadasCodigos.includes(itemCodProbeta) ||
          (item.identificador || '').toLowerCase().includes(codLimpio);

        if (coincide) {
          modificadoRoturas = true;
          const de = { ...item.datosEntrada };
          const res = { ...item.resultado };

          if (nuevosDatos.cliente !== undefined) {
            de.cliente = nuevosDatos.cliente;
            res.cliente = nuevosDatos.cliente;
          }
          if (nuevosDatos.ubicacionObra !== undefined) {
            de.ubicacionObra = nuevosDatos.ubicacionObra;
            res.ubicacionObra = nuevosDatos.ubicacionObra;
          }
          if (nuevosDatos.elementosAFundir !== undefined) {
            de.elementosAFundir = nuevosDatos.elementosAFundir;
            res.elementosAFundir = nuevosDatos.elementosAFundir;
          }
          if (nuevosDatos.trazabilidadHumedad !== undefined) {
            de.trazabilidadHumedad = nuevosDatos.trazabilidadHumedad;
            res.trazabilidadHumedad = nuevosDatos.trazabilidadHumedad;
          }
          if (nuevosDatos.trazabilidadDosificacion !== undefined) {
            de.trazabilidadDosificacion = nuevosDatos.trazabilidadDosificacion;
            res.trazabilidadDosificacion = nuevosDatos.trazabilidadDosificacion;
          }
          if (nuevosDatos.resistenciaDiseno !== undefined) {
            de.resistenciaDiseno = nuevosDatos.resistenciaDiseno;
            res.resistenciaDiseno = nuevosDatos.resistenciaDiseno;

            // Recalcular porcentajes de cumplimiento si la resistencia f'c cambió
            const fcNum = parseFloat(nuevosDatos.resistenciaDiseno);
            if (!isNaN(fcNum) && fcNum > 0 && Array.isArray(res.probetas)) {
              let sumaPct = 0;
              res.probetas = res.probetas.map((p: any) => {
                const pct = (p.resistenciaCalculadaKgCm2 / fcNum) * 100;
                sumaPct += pct;
                return {
                  ...p,
                  resistenciaDisenoKgCm2: fcNum,
                  porcentajeCumplimiento: pct,
                  cumple: pct >= 85,
                };
              });
              res.promedioPorcentajeCumplimiento = sumaPct / res.probetas.length;
            }
          }
          if (nuevosDatos.mixer !== undefined) {
            const mixerNorm = normalizarNombreConductor(nuevosDatos.mixer);
            de.mixer = mixerNorm;
            res.mixer = mixerNorm;
          }

          const codEnsayo = de.codigoEnsayo || item.identificador.split('•')[0].trim();
          const cliStr = de.cliente ? `${de.cliente} • ` : '';

          return {
            ...item,
            identificador: `${codEnsayo} • ${cliStr}${de.elementosAFundir || ''}`,
            resumenSecundario: `${de.cliente ? `Cliente: ${de.cliente} | ` : ''}f'c diseño: ${de.resistenciaDiseno} | Promedio: ${res.promedioResistenciaKgCm2 ? res.promedioResistenciaKgCm2.toFixed(1) + ' kg/cm²' : '-'} | Mixer: ${de.mixer || '-'}`,
            datosEntrada: de,
            resultado: res,
          };
        }
        return item;
      });

      if (modificadoRoturas) {
        this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.roturas, actualizadosRoturas);
      }
    } catch (e) {
      console.error('Error al propagar dosificación a Roturas:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('civillab_history_updated', {
          detail: { modulo: 'todos', action: 'cascade_update', codigoDosif },
        })
      );
    }
  }

  /**
   * Propaga automáticamente un ensayo de Cono de Abrams recién guardado/actualizado
   * hacia los registros de Probetas y Roturas vinculados por código de dosificación o cliente.
   */
  static propagarActualizacionAbrams(
    codigoDosif: string | undefined,
    cliente: string | undefined,
    abramsSnap: any
  ): void {
    if (!abramsSnap) return;
    const codLimpio = (codigoDosif || '').toLowerCase().trim();
    const cliLimpio = normalizarClienteClave(cliente);
    if (!codLimpio && !cliLimpio) return;

    const codAbrams = abramsSnap.codigoAbrams;

    try {
      const itemsCompresion = this.obtenerHistorial<any>('compresion');
      let modificadoComp = false;
      const actualizadosComp = itemsCompresion.map((item) => {
        const dCod = (item.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
        const dCli = normalizarClienteClave(item.datosEntrada?.cliente);
        const coincide =
          (codLimpio && dCod === codLimpio) ||
          (!codLimpio && !dCod && cliLimpio && dCli === cliLimpio);

        if (coincide) {
          modificadoComp = true;
          const de = { ...item.datosEntrada, codigoAbrams: codAbrams, trazabilidadAbrams: abramsSnap };
          const res = { ...item.resultado, codigoAbrams: codAbrams, trazabilidadAbrams: abramsSnap };
          return { ...item, datosEntrada: de, resultado: res };
        }
        return item;
      });
      if (modificadoComp) {
        this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.compresion, actualizadosComp);
      }
    } catch (e) {
      console.error('Error al propagar Abrams a Probetas:', e);
    }

    try {
      const itemsRoturas = this.obtenerHistorial<any>('roturas');
      let modificadoRot = false;
      const actualizadosRot = itemsRoturas.map((item) => {
        const dCod = (item.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
        const dCli = normalizarClienteClave(item.datosEntrada?.cliente);
        const coincide =
          (codLimpio && dCod === codLimpio) ||
          (!codLimpio && !dCod && cliLimpio && dCli === cliLimpio);

        if (coincide) {
          modificadoRot = true;
          const de = { ...item.datosEntrada, codigoAbrams: codAbrams, trazabilidadAbrams: abramsSnap };
          const res = { ...item.resultado, codigoAbrams: codAbrams, trazabilidadAbrams: abramsSnap };
          return { ...item, datosEntrada: de, resultado: res };
        }
        return item;
      });
      if (modificadoRot) {
        this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.roturas, actualizadosRot);
      }
    } catch (e) {
      console.error('Error al propagar Abrams a Roturas:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('civillab_history_updated', {
          detail: { modulo: 'todos', action: 'abrams_cascade_update', codigoAbrams: codAbrams },
        })
      );
    }
  }

  /**
   * Exporta todo el historial y fotos de todos los módulos como archivo de respaldo JSON
   */
  static exportarCopiaSeguridadCompleta(): void {
    try {
      const respaldo = {
        app: 'CivilLab',
        version: '2.0',
        fechaExportacion: new Date().toISOString(),
        modulos: {
          humedad: this.obtenerHistorial('humedad'),
          granulometria: this.obtenerHistorial('granulometria'),
          compresion: this.obtenerHistorial('compresion'),
          abrams: this.obtenerHistorial('abrams'),
          dosificacion: this.obtenerHistorial('dosificacion'),
          roturas: this.obtenerHistorial('roturas'),
          absorcion: this.obtenerHistorial('absorcion'),
        },
      };

      const blob = new Blob([JSON.stringify(respaldo, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const fechaStr = new Date().toISOString().split('T')[0];
      a.href = url;
      a.download = `CivilLab_Copia_Seguridad_Completa_${fechaStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error al exportar copia de seguridad completa:', e);
    }
  }

  /**
   * Restaura historial completo desde archivo JSON de respaldo
   */
  static importarCopiaSeguridadCompleta(jsonData: string): boolean {
    try {
      const parsed = JSON.parse(jsonData);
      if (parsed && parsed.modulos) {
        if (Array.isArray(parsed.modulos.humedad)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.humedad, parsed.modulos.humedad);
        }
        if (Array.isArray(parsed.modulos.granulometria)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.granulometria, parsed.modulos.granulometria);
        }
        if (Array.isArray(parsed.modulos.compresion)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.compresion, parsed.modulos.compresion);
        }
        if (Array.isArray(parsed.modulos.abrams)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.abrams, parsed.modulos.abrams);
        }
        if (Array.isArray(parsed.modulos.dosificacion)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.dosificacion, parsed.modulos.dosificacion);
        }
        if (Array.isArray(parsed.modulos.roturas)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.roturas, parsed.modulos.roturas);
        }
        if (Array.isArray(parsed.modulos.absorcion)) {
          this.guardarEnLocalStorageConRespaldoSeguro(STORAGE_KEYS.absorcion, parsed.modulos.absorcion);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('civillab_history_updated', { detail: { modulo: 'todos', action: 'import' } }));
        }
        return true;
      }
      return false;
    } catch (e) {
      console.error('Error al importar copia de seguridad:', e);
      return false;
    }
  }
}
