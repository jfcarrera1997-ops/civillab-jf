import React, { useState, useEffect } from 'react';
import {
  Download,
  CheckCircle2,
  X,
  HardHat,
  Copy,
  Check,
  Smartphone,
  MoreVertical,
  Share2,
  PlusSquare,
  Globe,
  AlertCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({ isOpen, onClose }) => {
  const { isInstalled, isIOS, install } = usePWAInstall();

  const [instalando, setInstalando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [mensajeEstado, setMensajeEstado] = useState<string | null>(null);

  // Link exacto de la aplicación
  const appLink =
    typeof window !== 'undefined' && window.location.href
      ? window.location.href.split('#')[0]
      : 'https://ais-dev-gvio35ziyg3wt3erk5cmjw-909730582749.us-east1.run.app';

  useEffect(() => {
    if (isOpen && appLink) {
      QRCode.toDataURL(appLink, {
        width: 170,
        margin: 1.5,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      })
        .then((url) => setQrCodeDataUrl(url))
        .catch((err) => console.warn('Error generando QR:', err));
    }
  }, [isOpen, appLink]);

  if (!isOpen) return null;

  const handleCopiarEnlace = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(appLink);
      } else {
        const input = document.createElement('textarea');
        input.value = appLink;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    }
  };

  const handleInstallClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    setInstalando(true);
    setMensajeEstado(null);

    try {
      const outcome = await install();
      setInstalando(false);

      if (outcome === 'accepted') {
        setMensajeEstado('¡Excelente! CivilLab JF se instaló en tu dispositivo.');
        setTimeout(() => onClose(), 1500);
      } else if (outcome === 'dismissed') {
        setMensajeEstado('Instalación cancelada en el navegador.');
      } else {
        // En navegadores como Brave donde se bloquea el prompt automático
        if (isIOS) {
          setMensajeEstado(
            'En iPhone: Toca el botón Compartir (⎋) abajo en Safari y pulsa "Agregar a inicio".'
          );
        } else {
          setMensajeEstado(
            'En Brave o Chrome: Toca los tres puntos (⋮) arriba a la derecha y selecciona "Agregar a la pantalla principal" o "Instalar aplicación".'
          );
        }
      }
    } catch {
      setInstalando(false);
      setMensajeEstado(
        'Toca los tres puntos (⋮) arriba a la derecha en tu navegador y selecciona "Agregar a la pantalla principal".'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-300 my-auto text-slate-800 max-h-[92vh] flex flex-col">
        {/* Cabecera */}
        <div className="bg-slate-900 text-white p-4 text-center relative border-b border-slate-800 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
            className="absolute right-3 top-3 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 mx-auto flex items-center justify-center text-white shadow-lg mb-2">
            <HardHat className="w-6 h-6" />
          </div>

          <h3 className="font-extrabold text-base sm:text-lg text-white">
            Instalar CivilLab JF
          </h3>
          <p className="text-xs text-slate-300">
            Control de Calidad • Hormiloja
          </p>
        </div>

        {/* Cuerpo */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {isInstalled ? (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <h4 className="text-sm font-bold text-emerald-950">
                ¡CivilLab JF ya está instalada!
              </h4>
              <p className="text-xs text-emerald-800">
                La aplicación ya está guardada en tu dispositivo y funciona con o sin internet.
              </p>
            </div>
          ) : (
            <>
              {/* BOTÓN 2 DE INSTALACIÓN DIRECTA */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={handleInstallClick}
                  disabled={instalando}
                  className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-extrabold text-base rounded-xl shadow-lg shadow-emerald-900/25 flex items-center justify-center space-x-2 transition-all cursor-pointer"
                >
                  <Download className="w-5 h-5" />
                  <span>{instalando ? 'Instalando...' : 'Instalar Aplicación'}</span>
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  Presiona para abrir la ventana de instalación del navegador
                </p>
              </div>

              {/* CAJA CON EL LINK PARA COPIAR Y PEGAR */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Link para copiar y pegar en tu navegador:</span>
                  </span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={appLink}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-800 font-mono w-full select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopiarEnlace}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white rounded-lg text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                    title="Copiar link"
                  >
                    {copiado ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>{copiado ? '¡Copiado!' : 'Copiar Link'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Pega este link en tu navegador Brave o Chrome en el celular.
                </p>
              </div>

              {/* CÓDIGO QR */}
              {qrCodeDataUrl && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-1.5">
                  <p className="text-xs font-bold text-slate-800 flex items-center justify-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>O escanea con la cámara de tu celular:</span>
                  </p>
                  <div className="bg-white p-2 rounded-xl inline-block shadow-2xs border border-slate-200">
                    <img
                      src={qrCodeDataUrl}
                      alt="Código QR de CivilLab JF"
                      className="w-28 h-28 mx-auto"
                    />
                  </div>
                </div>
              )}

              {/* PASOS DE INSTALACIÓN EN CASO DE USAR BRAVE / CHROME */}
              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5 text-xs text-slate-800">
                <p className="font-bold text-emerald-950 flex items-center gap-1">
                  <span>En tu celular (Brave o Chrome):</span>
                </p>
                <div className="space-y-1 text-[11px] text-slate-700">
                  <p>
                    <strong>1.</strong> Pega el enlace en tu navegador.
                  </p>
                  <p>
                    <strong>2.</strong> Toca los <strong>tres puntos (⋮)</strong> arriba a la derecha.
                  </p>
                  <p>
                    <strong>3.</strong> Selecciona <strong>&quot;Agregar a la pantalla principal&quot;</strong> (o <em>&quot;Instalar aplicación&quot;</em>).
                  </p>
                </div>
              </div>

              {mensajeEstado && (
                <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-lg text-center font-medium">
                  {mensajeEstado}
                </div>
              )}
            </>
          )}

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onClose();
              }}
              className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer py-1.5 px-4 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
