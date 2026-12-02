import React, { useState, useRef, useEffect } from 'react';
import { ImagePlus, Trash2, Eye, X, AlertCircle, Download } from 'lucide-react';
import { FotoRegistro } from '../../core/storage/HistoryStorage';
import { PhotoStorage } from '../../core/storage/PhotoStorage';
import { procesarImagenOriginal } from '../../core/utils/imageCompressor';
import { InformesFolderStorage } from '../../core/storage/InformesFolderStorage';

interface FotoCapturaCardProps {
  titulo?: string;
  subtitulo?: string;
  categoriasSugeridas: string[];
  fotos: FotoRegistro[];
  onChange: (fotos: FotoRegistro[]) => void;
  colorTema?: 'sky' | 'teal' | 'orange' | 'amber';
  grupo?: 'moldeo' | 'densidad';
}

export const FotoCapturaCard: React.FC<FotoCapturaCardProps> = ({
  titulo = 'Registro Fotográfico del Ensayo',
  subtitulo = 'Selecciona imágenes guardadas en la memoria de tu dispositivo',
  categoriasSugeridas,
  fotos,
  onChange,
  colorTema = 'teal',
  grupo,
}) => {
  const [etiquetaSeleccionada, setEtiquetaSeleccionada] = useState<string>(
    categoriasSugeridas[0] || ''
  );
  const [descripcionFoto, setDescripcionFoto] = useState<string>('');
  const [procesando, setProcesando] = useState<boolean>(false);
  const [fotoEnZoom, setFotoEnZoom] = useState<FotoRegistro | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [idConfirmandoEliminar, setIdConfirmandoEliminar] = useState<string | null>(null);

  const inputGaleriaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (etiquetaSeleccionada && !categoriasSugeridas.includes(etiquetaSeleccionada)) {
      setEtiquetaSeleccionada(categoriasSugeridas[0] || '');
    }
  }, [categoriasSugeridas, etiquetaSeleccionada]);

  // Auto-hidratar fotos de borradores si fueron restauradas desde localStorage sin dataUrl
  useEffect(() => {
    const necesitaHidratacion = fotos.some((f) => f && f.id && !f.dataUrl);
    if (!necesitaHidratacion) return;
    let cancelled = false;
    void PhotoStorage.hidratarFotos(fotos).then((hidratadas) => {
      if (!cancelled && hidratadas.some((h, idx) => h.dataUrl && !fotos[idx]?.dataUrl)) {
        onChange(hidratadas);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fotos, onChange]);

  const handleArchivosSeleccionados = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setProcesando(true);
    setErrorMsg(null);

    try {
      const nuevasFotos: FotoRegistro[] = [];
      const nowStr = new Date().toLocaleString('es-ES', {
        dateStyle: 'short',
        timeStyle: 'medium',
      });

      const descLimpia = descripcionFoto.trim();
      const etiquetaFinal =
        etiquetaSeleccionada.trim() ||
        descLimpia ||
        categoriasSugeridas[0] ||
        'Foto de Muestra';
      const descripcionFinal =
        etiquetaSeleccionada.trim() && descLimpia ? descLimpia : undefined;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;

        const { blob, dataUrl, width, height } = await procesarImagenOriginal(file);
        const photoId = `foto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        await PhotoStorage.guardarFotoBlob(photoId, blob, dataUrl);

        nuevasFotos.push({
          id: photoId,
          categoria: etiquetaFinal,
          descripcion: descripcionFinal,
          ...(grupo ? { grupo } : {}),
          dataUrl,
          ancho: width,
          alto: height,
          fecha: nowStr,
          tieneFoto: true,
        });
      }

      if (nuevasFotos.length > 0) {
        onChange([...fotos, ...nuevasFotos]);
        setDescripcionFoto('');
      }
    } catch (err) {
      console.error('Error al procesar foto:', err);
      setErrorMsg('No se pudo procesar la foto seleccionada.');
    } finally {
      setProcesando(false);
      e.target.value = '';
    }
  };

  const eliminarFoto = (id: string) => {
    onChange(fotos.filter((f) => f.id !== id));
    if (fotoEnZoom?.id === id) setFotoEnZoom(null);
  };

  const themeClasses = {
    sky: {
      border: 'border-sky-300',
      badge: 'bg-sky-100 text-sky-800 border-sky-300',
      btnPrimary: 'bg-sky-600 hover:bg-sky-700 text-white',
      accent: 'text-sky-700',
    },
    teal: {
      border: 'border-teal-300',
      badge: 'bg-teal-100 text-teal-800 border-teal-300',
      btnPrimary: 'bg-teal-700 hover:bg-teal-800 text-white',
      accent: 'text-teal-700',
    },
    orange: {
      border: 'border-orange-300',
      badge: 'bg-orange-100 text-orange-800 border-orange-300',
      btnPrimary: 'bg-orange-700 hover:bg-orange-800 text-white',
      accent: 'text-orange-700',
    },
    amber: {
      border: 'border-amber-300',
      badge: 'bg-amber-100 text-amber-800 border-amber-300',
      btnPrimary: 'bg-amber-600 hover:bg-amber-700 text-white',
      accent: 'text-amber-700',
    },
  }[colorTema];

  const etiquetaBoton =
    etiquetaSeleccionada.trim() ||
    (descripcionFoto.trim() ? descripcionFoto.trim() : 'Galería');

  return (
    <div className={`bg-white rounded-xl border ${themeClasses.border} p-4 sm:p-5 shadow-xs space-y-3.5`}>
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700">
            <ImagePlus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              {titulo}
            </h3>
            <p className="text-[11px] text-slate-500">{subtitulo}</p>
          </div>
        </div>

        <div className="flex items-center space-x-1.5">
          <span className="text-[11px] font-mono text-slate-500 font-semibold">
            {fotos.length} {fotos.length === 1 ? 'foto' : 'fotos'}
          </span>
        </div>
      </div>

      {/* Selector de Etiqueta y Descripción opcional de la foto */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
            Etiqueta de la foto:
          </label>
          {etiquetaSeleccionada && (
            <span className="text-[10px] text-slate-400">
              Toca la etiqueta activa si la foto es de otro detalle y solo usarás descripción
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {categoriasSugeridas.map((cat) => {
            const isSelected = etiquetaSeleccionada === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setEtiquetaSeleccionada(isSelected ? '' : cat)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                  isSelected
                    ? `${themeClasses.badge} shadow-xs font-bold`
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Campo independiente para ingresar una descripción / texto de la foto */}
        <div className="relative">
          <input
            type="text"
            value={descripcionFoto}
            onChange={(e) => setDescripcionFoto(e.target.value)}
            placeholder="✍️ Descripción o texto adicional de la foto (opcional)..."
            className="w-full px-3 py-2 text-xs bg-white border-2 border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-400 font-medium text-slate-800 placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Acción única: Cargar fotos desde almacenamiento del dispositivo */}
      <div className="flex flex-wrap gap-2.5 pt-1">
        <input
          ref={inputGaleriaRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleArchivosSeleccionados}
          className="hidden"
        />

        <button
          type="button"
          disabled={procesando}
          onClick={() => inputGaleriaRef.current?.click()}
          className={`py-2 px-4 rounded-lg font-bold text-xs flex items-center space-x-2 shadow-sm transition-all active:scale-95 cursor-pointer ${themeClasses.btnPrimary} ${
            procesando ? 'opacity-60 cursor-not-allowed' : ''
          }`}
        >
          <ImagePlus className="w-4 h-4" />
          <span>
            {procesando ? 'Procesando imagen...' : `Cargar Fotos (${etiquetaBoton})`}
          </span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Cuadrícula de fotos registradas */}
      {fotos.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 pt-2">
          {fotos.map((foto) => (
            <div
              key={foto.id}
              className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shadow-2xs group flex flex-col"
            >
              <div
                className="relative aspect-4/3 bg-slate-100 overflow-hidden cursor-pointer flex items-center justify-center"
                onClick={() => setFotoEnZoom(foto)}
              >
                <img
                  src={foto.dataUrl}
                  alt={foto.categoria}
                  className="w-full h-full object-contain transition-transform group-hover:scale-105"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFotoEnZoom(foto);
                  }}
                  className="absolute inset-0 bg-slate-900/40 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-1 text-xs font-semibold"
                >
                  <Eye className="w-4 h-4" />
                  <span>Ampliar</span>
                </button>
              </div>

              <div className="p-2 flex items-center justify-between bg-white border-t border-slate-100">
                <div className="min-w-0 pr-1">
                  <span className="block text-[11px] font-bold text-slate-800 truncate" title={foto.categoria}>
                    {foto.categoria}
                  </span>
                  {foto.descripcion && (
                    <span className="block text-[10px] text-slate-600 truncate" title={foto.descripcion}>
                      {foto.descripcion}
                    </span>
                  )}
                  <span className="block text-[9px] text-slate-400 font-mono truncate">
                    {foto.fecha}
                  </span>
                </div>

                <div className="flex items-center space-x-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      InformesFolderStorage.descargarImagenEnDescargas(
                        foto.dataUrl,
                        `CivilLab_${foto.categoria.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.jpg`
                      );
                    }}
                    className="p-1 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded transition-colors"
                    title="Guardar imagen automáticamente en Descargas"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>

                  {idConfirmandoEliminar === foto.id ? (
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => {
                          eliminarFoto(foto.id);
                          setIdConfirmandoEliminar(null);
                        }}
                        className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 transition-colors"
                        title="Confirmar eliminación"
                      >
                        Sí
                      </button>
                      <button
                        type="button"
                        onClick={() => setIdConfirmandoEliminar(null)}
                        className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold hover:bg-slate-300 transition-colors"
                        title="Cancelar"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIdConfirmandoEliminar(foto.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                      title="Eliminar foto (solicita confirmación)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-3 px-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-center text-slate-400 text-xs">
          Sin fotos cargadas aún. Presiona &quot;Cargar Fotos&quot; para seleccionar imágenes desde tu dispositivo.
        </div>
      )}

      {/* Modal visor de foto en pantalla completa */}
      {fotoEnZoom && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-700 flex flex-col max-h-[90vh]">
            <div className="p-3 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-white">{fotoEnZoom.categoria}</h4>
                {fotoEnZoom.descripcion && (
                  <p className="text-xs text-slate-200 mt-0.5">{fotoEnZoom.descripcion}</p>
                )}
                <p className="text-[10px] text-slate-400 font-mono">{fotoEnZoom.fecha}</p>
              </div>
              <button
                type="button"
                onClick={() => setFotoEnZoom(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-2 bg-slate-950 flex items-center justify-center">
              <img
                src={fotoEnZoom.dataUrl}
                alt={fotoEnZoom.categoria}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-md"
              />
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 font-medium">Registro fotográfico CivilLab</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() =>
                    InformesFolderStorage.descargarImagenEnDescargas(
                      fotoEnZoom.dataUrl,
                      `CivilLab_${fotoEnZoom.categoria.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.jpg`
                    )
                  }
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center space-x-1.5 transition-colors shadow-xs cursor-pointer"
                  title="Las imágenes se guardan automáticamente en tu carpeta de Descargas"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Guardar en Descargas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFotoEnZoom(null)}
                  className="px-3 py-1.5 bg-slate-800 text-white font-bold rounded-lg hover:bg-slate-700 text-xs cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
