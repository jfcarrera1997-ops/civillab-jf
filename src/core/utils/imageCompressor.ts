/**
 * CivilLab - Utilidad de procesamiento de imágenes
 * Preserva resolución original como Blob binario en CivilLabPhotosDB + respaldo físico Capacitor
 */

export interface ImagenComprimida {
  dataUrl: string;
  width: number;
  height: number;
}

export interface ImagenOriginalProcesada {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Procesa una imagen seleccionada manteniendo su resolución original completa como Blob binario.
 * Si ya es JPEG conserva los bytes originales; si es otro formato (PNG/WEBP) lo convierte
 * sin reducir resolución (naturalWidth x naturalHeight) para garantizar compatibilidad PDF y .jpg.
 */
export async function procesarImagenOriginal(file: File): Promise<ImagenOriginalProcesada> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const rawDataUrl = String(readerEvent.target?.result || '');
      const img = new Image();
      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;

        const isJpeg =
          file.type === 'image/jpeg' ||
          file.type === 'image/jpg' ||
          rawDataUrl.startsWith('data:image/jpeg');

        if (isJpeg && file instanceof Blob) {
          resolve({
            blob: file,
            dataUrl: rawDataUrl,
            width,
            height,
          });
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ blob: file, dataUrl: rawDataUrl, width, height });
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
        canvas.toBlob(
          (blobOut) => {
            resolve({
              blob: blobOut || file,
              dataUrl,
              width,
              height,
            });
          },
          'image/jpeg',
          0.94
        );
      };

      img.onerror = (e) => reject(e);
      img.src = rawDataUrl;
    };

    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(file);
  });
}

export async function comprimirImagen(
  file: File,
  maxDim = 1600,
  calidad = 0.86
): Promise<ImagenComprimida> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const img = new Image();
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width >= height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const rawUrl = readerEvent.target?.result as string;
          resolve({ dataUrl: rawUrl, width, height });
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', calidad);
        resolve({ dataUrl, width, height });
      };

      img.onerror = (e) => reject(e);
      img.src = readerEvent.target?.result as string;
    };

    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(file);
  });
}

/**
 * Genera una miniatura ligera conservando proporción exacta
 */
export async function generarMiniatura(
  dataUrl: string,
  maxDim = 320,
  calidad = 0.72
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width >= height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', calidad));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
