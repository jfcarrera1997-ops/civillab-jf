import { useState, useEffect, useRef, useCallback, Dispatch, SetStateAction } from 'react';

const DRAFT_PREFIX = 'civillab_draft_v1:';

function sanitizeDraftValue(fullKey: string, value: unknown): unknown {
  if ((fullKey.endsWith(':fotos') || fullKey.endsWith(':fotosDensidad')) && Array.isArray(value)) {
    return value.map((f: any) =>
      f && typeof f === 'object'
        ? {
            id: f.id,
            categoria: f.categoria,
            descripcion: f.descripcion,
            grupo: f.grupo,
            fecha: f.fecha,
            ancho: f.ancho,
            alto: f.alto,
            dataUrl: '',
            tieneFoto: true,
          }
        : f
    );
  }
  return value;
}

function writeDraft(fullKey: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    const safeValue = sanitizeDraftValue(fullKey, value);
    window.localStorage.setItem(fullKey, JSON.stringify(safeValue));
  } catch (e) {
    console.warn(`No se pudo guardar el borrador "${fullKey}":`, e);
  }
}

/**
 * Hook que funciona igual que useState, pero persiste automáticamente
 * el valor en localStorage de forma síncrona al cambiar y al pasar a segundo plano,
 * para que no se pierda al salir de la app, cambiar de pestaña o recargar.
 */
export function useDraftState<T>(
  draftKey: string,
  initialValue: T | (() => T)
): [T, Dispatch<SetStateAction<T>>] {
  const fullKey = `${DRAFT_PREFIX}${draftKey}`;

  const [state, setState] = useState<T>(() => {
    if (typeof window === 'undefined') {
      return typeof initialValue === 'function'
        ? (initialValue as () => T)()
        : initialValue;
    }
    try {
      const saved = window.localStorage.getItem(fullKey);
      if (saved !== null) {
        return JSON.parse(saved) as T;
      }
    } catch (e) {
      console.warn(`No se pudo leer el borrador "${draftKey}":`, e);
    }
    return typeof initialValue === 'function'
      ? (initialValue as () => T)()
      : initialValue;
  });

  const latestRef = useRef<T>(state);
  latestRef.current = state;

  const setDraftState: Dispatch<SetStateAction<T>> = useCallback(
    (action) => {
      setState((prev) => {
        const next =
          typeof action === 'function'
            ? (action as (prevState: T) => T)(prev)
            : action;
        latestRef.current = next;
        return next;
      });
    },
    []
  );

  useEffect(() => {
    writeDraft(fullKey, state);
  }, [fullKey, state]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flush = () => {
      writeDraft(fullKey, latestRef.current);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fullKey]);

  return [state, setDraftState];
}
