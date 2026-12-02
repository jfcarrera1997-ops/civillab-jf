import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { PWAInstallModal } from './PWAInstallModal';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'compact' | 'drawer';
  className?: string;
  onBeforeOpen?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
  onBeforeOpen,
}) => {
  const { isInstalled } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  // Si ya está instalada como PWA standalone en el dispositivo, no mostrar botón
  if (isInstalled) {
    return null;
  }

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onBeforeOpen) {
      onBeforeOpen();
    }
    setShowModal(true);
  };

  return (
    <>
      {variant === 'header' && (
        <button
          type="button"
          onClick={handleClick}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-emerald-900/30 ${className}`}
          title="Instalar CivilLab JF"
        >
          <Download className="w-3.5 h-3.5 animate-bounce shrink-0" />
          <span className="hidden sm:inline">Instalar App</span>
          <span className="sm:hidden">Instalar</span>
        </button>
      )}

      {variant === 'drawer' && (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-left font-semibold text-sm transition-all cursor-pointer bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md hover:from-emerald-500 hover:to-teal-500 active:scale-98 ${className}`}
        >
          <div className="flex items-center space-x-2.5">
            <Smartphone className="w-4 h-4 text-emerald-200 shrink-0" />
            <div className="text-left">
              <span className="block font-bold leading-tight">Instalar en el Celular</span>
              <span className="block text-[11px] text-emerald-100 font-normal">
                Para uso offline en obra
              </span>
            </div>
          </div>
          <Download className="w-4 h-4 text-white shrink-0" />
        </button>
      )}

      {variant === 'compact' && (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white ${className}`}
        >
          <Smartphone className="w-3 h-3" />
          <span>Instalar</span>
        </button>
      )}

      {/* Ventana modal con el 2do botón de instalación y la caja para copiar el link */}
      <PWAInstallModal isOpen={showModal} onClose={() => setShowModal(false)} />
    </>
  );
};
