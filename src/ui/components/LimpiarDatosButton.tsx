import React from 'react';
import { Trash2 } from 'lucide-react';

interface LimpiarDatosButtonProps {
  onClick: () => void;
}

export const LimpiarDatosButton: React.FC<LimpiarDatosButtonProps> = ({ onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-3.5 py-2 rounded-xl border-2 border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs uppercase tracking-wider transition-colors inline-flex items-center justify-center space-x-1.5 cursor-pointer shadow-2xs shrink-0 whitespace-nowrap"
      title="Limpiar los campos del formulario sin borrar el historial guardado"
    >
      <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
      <span>Limpiar / Borrar datos</span>
    </button>
  );
};
