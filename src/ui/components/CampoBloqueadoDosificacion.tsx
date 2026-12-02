import React from 'react';
import { Lock } from 'lucide-react';

interface CampoBloqueadoDosificacionProps {
  label: string;
  required?: boolean;
  value?: string | number | null;
  suffix?: string;
  className?: string;
}

export const CampoBloqueadoDosificacion: React.FC<CampoBloqueadoDosificacionProps> = ({
  label,
  required = false,
  value,
  suffix,
  className = '',
}) => {
  const textoLimpio =
    value !== undefined && value !== null ? String(value).trim() : '';
  const valorMostrado = textoLimpio
    ? suffix
      ? `${textoLimpio} ${suffix}`
      : textoLimpio
    : '—';

  return (
    <div className={className}>
      <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center justify-between gap-2">
        <span>
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </span>
        <span className="text-[10px] text-slate-600 bg-slate-100 font-semibold px-2 py-0.5 rounded-md border border-slate-200 flex items-center gap-1 shrink-0">
          <Lock className="w-3 h-3 text-slate-500" /> Bloqueado (Desde Dosificación)
        </span>
      </label>
      <div
        aria-readonly="true"
        className="w-full min-h-[42px] px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-medium bg-slate-200/70 border border-slate-300 text-slate-900 flex items-center select-none cursor-default"
      >
        <span className="break-words w-full">{valorMostrado}</span>
      </div>
    </div>
  );
};
