import { useEffect, useRef, useState } from 'react';
import { CameraOff, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';

import { resolveBackendAssetUrl } from '../constants/config';
import { BTN_SECONDARY_CLASS, PANEL_CLASS } from '../constants/incident-styles';
import { useDialogDismiss } from '../hooks/use-dialog-dismiss';
import type { CreatedIncidentImage } from '../types/incident';

interface IncidentGalleryProps {
  title: string;
  images: CreatedIncidentImage[];
  onRefreshImages?: () => void;
  embedded?: boolean;
}

export function IncidentGallery({ title, images, onRefreshImages, embedded = false }: IncidentGalleryProps) {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const safeIndex = images.length > 0 ? Math.min(selectedImageIndex, images.length - 1) : 0;
  const currentImage = images[safeIndex];
  const currentImageUrl = currentImage ? resolveBackendAssetUrl(currentImage.url) : null;
  const imageFailed = Boolean(currentImageUrl && failedUrl === currentImageUrl);
  const lightboxOpen = isZoomed && Boolean(currentImageUrl) && !imageFailed;
  const hasMultipleImages = images.length > 1;

  useDialogDismiss(lightboxOpen, () => setIsZoomed(false), {
    containerRef: dialogRef,
    initialFocusRef: closeButtonRef,
  });

  useEffect(() => {
    if (!lightboxOpen || images.length <= 1 || typeof document === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setSelectedImageIndex((prev) => (Math.min(prev, images.length - 1) - 1 + images.length) % images.length);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setSelectedImageIndex((prev) => (Math.min(prev, images.length - 1) + 1) % images.length);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, images.length]);

  const handleImageError = () => {
    setFailedUrl(currentImageUrl);
    setIsZoomed(false);
  };

  const showPrevious = () => {
    if (!hasMultipleImages) return;
    setSelectedImageIndex((prev) => (Math.min(prev, images.length - 1) - 1 + images.length) % images.length);
  };

  const showNext = () => {
    if (!hasMultipleImages) return;
    setSelectedImageIndex((prev) => (Math.min(prev, images.length - 1) + 1) % images.length);
  };

  const wrapperClass = embedded
    ? 'flex flex-col'
    : `${PANEL_CLASS} flex flex-col overflow-hidden`;

  return (
    <>
      <div className={wrapperClass}>
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3 dark:border-zinc-800">
          <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Evidencia fotográfica{' '}
            {images.length > 0 && (
              <span className="font-normal tabular-nums text-zinc-500 dark:text-zinc-400">({images.length})</span>
            )}
          </h3>
          {currentImageUrl && !imageFailed && (
            <button
              type="button"
              onClick={() => setIsZoomed(true)}
              className={`${BTN_SECONDARY_CLASS} h-7 px-2.5 text-xs`}
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agrandar</span>
            </button>
          )}
        </div>

        {imageFailed ? (
          <div role="alert" className="flex flex-col items-center gap-2 p-6 text-sm text-zinc-600 dark:text-zinc-400">
            <p>No se pudo cargar la imagen.</p>
            {onRefreshImages && <button type="button" className={`${BTN_SECONDARY_CLASS} px-3 py-1`} onClick={onRefreshImages}>Renovar enlace de la imagen</button>}
          </div>
        ) : currentImageUrl ? (
          <div className="up-img-outline relative h-64 w-full bg-zinc-100 dark:bg-zinc-950 sm:h-72">
            <img
              src={currentImageUrl}
              alt={`Evidencia de la incidencia ${title}`}
              onError={handleImageError}
              className="absolute inset-0 h-full w-full object-contain p-2.5"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2.5 bg-zinc-50/70 px-5 py-6 text-xs font-medium text-zinc-500 dark:bg-zinc-950/50 dark:text-zinc-400">
            <CameraOff className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
            <span>La incidencia no incluye imágenes adjuntas.</span>
          </div>
        )}

        {hasMultipleImages && (
          <div className="flex gap-2 overflow-x-auto border-t border-zinc-200/80 px-5 py-3 dark:border-zinc-800">
            {images.map((image, index) => (
              <button
                key={image.id}
                type="button"
                onClick={() => setSelectedImageIndex(index)}
                className={`up-pressable relative h-12 w-12 shrink-0 overflow-hidden rounded-md border-2 ${
                  index === safeIndex
                    ? 'border-zinc-900 dark:border-zinc-100'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
                title={`Imagen ${index + 1} de ${images.length}`}
              >
                <img
                  src={resolveBackendAssetUrl(image.url)}
                  alt={`Miniatura ${index + 1}`}
                  className="h-full w-full object-cover"
                />
                <span aria-hidden="true" className="up-img-outline pointer-events-none absolute inset-0 rounded" />
              </button>
            ))}
          </div>
        )}
      </div>

      {lightboxOpen && currentImageUrl && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada de evidencia"
          tabIndex={-1}
          onClick={(event) => {
            if (event.target === event.currentTarget) setIsZoomed(false);
          }}
          className="up-modal-backdrop fixed inset-0 z-50 flex flex-col bg-zinc-950/95 backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-3 p-4 sm:px-6 sm:py-4">
            <span className="inline-flex h-8 items-center rounded-md border border-zinc-800 bg-zinc-900/90 px-2.5 text-xs font-medium tabular-nums text-zinc-200">
              {safeIndex + 1} / {images.length}
            </span>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setIsZoomed(false)}
              aria-label="Cerrar vista ampliada"
              title="Cerrar vista ampliada"
              className="up-pressable inline-flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-100 hover:bg-zinc-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="up-modal-panel relative flex flex-1 items-center justify-center overflow-hidden px-4 pb-6 md:px-14">
            {hasMultipleImages && (
              <button
                type="button"
                onClick={showPrevious}
                aria-label="Imagen anterior"
                title="Imagen anterior"
                className="up-pressable absolute left-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/90 text-zinc-100 hover:bg-zinc-800 sm:left-5"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            <img
              src={currentImageUrl}
              alt="Evidencia ampliada"
              onError={handleImageError}
              className="h-full w-full object-contain drop-shadow-2xl"
            />
            {hasMultipleImages && (
              <button
                type="button"
                onClick={showNext}
                aria-label="Imagen siguiente"
                title="Imagen siguiente"
                className="up-pressable absolute right-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/90 text-zinc-100 hover:bg-zinc-800 sm:right-5"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
