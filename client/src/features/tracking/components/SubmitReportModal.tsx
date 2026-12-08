import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { trackingService } from '../services/trackingService';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/feedback/Alert';
import { Camera, X, UploadCloud, CheckCircle2 } from 'lucide-react';
import { useModalBehavior } from '@/hooks/useModalBehavior';
import { cn } from '@/utils/cn';

const MAX_REPORT_IMAGE_BYTES = 15 * 1024 * 1024;
const VALID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface SubmitReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  followUpId: string;
  monthNumber: number;
  animalName: string;
  onSuccess: () => void;
}

export const SubmitReportModal: React.FC<SubmitReportModalProps> = ({
  isOpen,
  onClose,
  followUpId,
  monthNumber,
  animalName,
  onSuccess,
}) => {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  useModalBehavior(isOpen, onClose, !isSubmitting);

  if (!isOpen) return null;

  const processFile = (file: File | undefined) => {
    if (!file) return;
    if (!VALID_IMAGE_TYPES.includes(file.type)) {
      setError('Solo se permiten imágenes en formato JPG, PNG o WebP.');
      return;
    }
    if (file.size > MAX_REPORT_IMAGE_BYTES) {
      setError('La imagen no puede superar los 15MB.');
      return;
    }
    setImageFile(file);
    setError(null);
    const reader = new FileReader();
    reader.onloadend = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    processFile(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (!isSubmitting) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isSubmitting) processFile(e.dataTransfer.files?.[0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageFile) {
      setError('Debes adjuntar una fotografía actual del animal.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await trackingService.submitMonthlyReport(
        followUpId,
        monthNumber,
        imageFile,
        notes.trim() || undefined
      );
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const apiError = err as Error;
      setError(apiError.message || 'Error al subir el reporte mensual.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Entrega de reporte mensual" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-xl border border-slate-100 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-700 flex items-center justify-center">
            <Camera className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
            Seguimiento Mes {monthNumber}
          </span>
        </div>

        <h3 className="text-xl font-bold text-slate-900 mb-1">
          Cargar Reporte Fotográfico de {animalName}
        </h3>
        <p className="text-xs text-slate-500 mb-6">
          Sube una foto reciente donde se observe el estado de salud y bienestar del animal adoptado.
        </p>

        {error && (
          <div className="mb-4">
            <Alert variant="error" title="Error en la carga" onClose={() => setError(null)}>
              {error}
            </Alert>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Fotografía Obligatoria (JPG / PNG / WebP, máx 15MB) *
            </label>

            {imagePreview ? (
              <div className="relative aspect-video rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 group">
                <img
                  src={imagePreview}
                  alt="Vista previa del reporte"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreview(null);
                  }}
                  className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-900/70 text-white hover:bg-slate-900 transition"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <label
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  'flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 transition cursor-pointer text-center',
                  isDragging
                    ? 'border-brand-600 bg-brand-50/50 scale-[1.01]'
                    : 'border-slate-200 hover:border-brand-500 hover:bg-brand-50/20'
                )}
              >
                <UploadCloud className={cn('w-10 h-10 mb-2', isDragging ? 'text-brand-600' : 'text-slate-400')} />
                <span className="text-sm font-semibold text-slate-700">
                  Arrastra y suelta una foto aquí, o{' '}
                  <span className="text-brand-700 hover:underline">haz clic para seleccionarla</span>
                </span>
                <span className="text-xs text-slate-400 mt-1">Formatos permitidos: JPG, PNG o WebP</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Seleccionar fotografía del reporte"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Comentarios sobre su adaptación y bienestar (Opcional)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="¿Cómo se encuentra? ¿Realizó alguna visita al veterinario o vacuna?"
              className="w-full text-xs rounded-xl border border-slate-200 p-3 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSubmitting}
              leftIcon={<CheckCircle2 className="w-4 h-4" />}
            >
              Confirmar y Entregar Reporte
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default SubmitReportModal;

