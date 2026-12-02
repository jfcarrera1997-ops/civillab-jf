import { useEffect, useRef } from 'react';
import { codigoCorrespondeAHoy } from '../../core/utils/codeGenerator';

interface UseAutoDateRefreshOptions {
  codigoActual: string;
  isEditing: boolean;
  onDayChanged: () => void;
}

/**
 * Detector automático de cambio de día por módulo (Fase 1):
 * Verifica al montar el módulo, al volver de segundo plano (`visibilitychange`),
 * al recuperar el foco (`focus`) y cuando `App.tsx` emite `civillab_date_rollover_check`
 * (incluyendo `appStateChange` de `@capacitor/app`).
 * Si NO se está editando un registro histórico (`!isEditing`) y el prefijo DD/MM/AA
 * ya no coincide con hoy, dispara `onDayChanged()` para regenerar código y limpiar borradores.
 */
export function useAutoDateRefresh({
  codigoActual,
  isEditing,
  onDayChanged,
}: UseAutoDateRefreshOptions): void {
  const latestRef = useRef({ codigoActual, isEditing, onDayChanged });
  latestRef.current = { codigoActual, isEditing, onDayChanged };

  useEffect(() => {
    const verificarFecha = () => {
      const { codigoActual: cod, isEditing: editando, onDayChanged: cb } = latestRef.current;
      if (editando) return;
      if (!codigoCorrespondeAHoy(cod, new Date())) {
        cb();
      }
    };

    // Verificar inmediatamente al entrar al módulo
    verificarFecha();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        verificarFecha();
      }
    };

    const handleFocus = () => {
      verificarFecha();
    };

    const handleGlobalCheck = () => {
      verificarFecha();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('civillab_date_rollover_check', handleGlobalCheck);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('civillab_date_rollover_check', handleGlobalCheck);
    };
  }, []);
}
