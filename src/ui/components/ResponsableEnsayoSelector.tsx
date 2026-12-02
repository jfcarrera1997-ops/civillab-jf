import React from 'react';
import { UserCheck, Building2, User } from 'lucide-react';

interface ResponsableEnsayoSelectorProps {
  elaboradorTipo: 'Ing. Juan F. Carrera' | 'otro';
  setElaboradorTipo: (val: 'Ing. Juan F. Carrera' | 'otro') => void;
  elaboradorPersonalizado: string;
  setElaboradorPersonalizado: (val: string) => void;
  empresa?: string;
  className?: string;
}

export const ResponsableEnsayoSelector: React.FC<ResponsableEnsayoSelectorProps> = ({
  elaboradorTipo,
  setElaboradorTipo,
  elaboradorPersonalizado,
  setElaboradorPersonalizado,
  empresa = 'Hormiloja',
  className = '',
}) => {
  return (
    <div className={`p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 ${className}`}>
      {/* Empresa y Título */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
        <div className="flex items-center space-x-1.5">
          <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="text-xs font-bold text-slate-800">
            Empresa Elaboradora:
          </span>
          <span className="text-xs font-black text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-md">
            {empresa}
          </span>
        </div>

        <div className="flex items-center space-x-1 text-[11px] text-slate-500 font-medium">
          <UserCheck className="w-3.5 h-3.5 text-blue-600" />
          <span>Control de Calidad</span>
        </div>
      </div>

      {/* Selector de Responsable */}
      <div className="space-y-1.5">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
          ¿Quién elabora el ensayo? <span className="text-rose-500">*</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* Opción 1: Ing. Juan F. Carrera */}
          <button
            type="button"
            onClick={() => setElaboradorTipo('Ing. Juan F. Carrera')}
            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border flex items-center justify-center space-x-2 cursor-pointer ${
              elaboradorTipo === 'Ing. Juan F. Carrera'
                ? 'bg-blue-700 text-white border-blue-800 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Ing. Juan F. Carrera</span>
          </button>

          {/* Opción 2: Personalizado */}
          <button
            type="button"
            onClick={() => setElaboradorTipo('otro')}
            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border flex items-center justify-center space-x-2 cursor-pointer ${
              elaboradorTipo === 'otro'
                ? 'bg-blue-700 text-white border-blue-800 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Personalizado...</span>
          </button>
        </div>

        {/* Input si es personalizado */}
        {elaboradorTipo === 'otro' && (
          <div className="pt-1.5 animate-in fade-in">
            <input
              type="text"
              value={elaboradorPersonalizado}
              onChange={(e) => setElaboradorPersonalizado(e.target.value)}
              placeholder="Escribe el nombre y título del técnico o ingeniero responsable"
              className="w-full px-3 py-2 text-xs bg-white border border-blue-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
              autoFocus
            />
          </div>
        )}
      </div>
    </div>
  );
};
