import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Camera,
  MessageSquare,
  ShieldCheck,
  Check,
} from 'lucide-react';
import {
  REPORT_SUBMISSION_WINDOW_DAYS,
  type FollowUpItem,
  type FollowUpReport,
} from '../types/tracking.types';
import { SubmitReportModal } from './SubmitReportModal';
import { trackingService } from '../services/trackingService';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/feedback/Alert';

interface TrackingTimelineProps {
  followUp: FollowUpItem;
  isAdopter?: boolean;
  onRefresh?: () => void;
}

export const TrackingTimeline: React.FC<TrackingTimelineProps> = ({
  followUp,
  isAdopter = false,
  onRefresh,
}) => {
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    monthNumber: number;
  }>({
    isOpen: false,
    monthNumber: 1,
  });

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [feedbackByReport, setFeedbackByReport] = useState<Record<string, string>>({});

  const getStatusBadge = (status: FollowUpReport['status']) => {
    switch (status) {
      case 'CUMPLIDO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" /> Cumplido
          </span>
        );
      case 'ATRASADO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
            <AlertTriangle className="w-3.5 h-3.5" /> En Mora
          </span>
        );
      case 'INCUMPLIDO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
            <AlertTriangle className="w-3.5 h-3.5" /> Incumplido
          </span>
        );
      case 'PENDIENTE':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            <Clock className="w-3.5 h-3.5" /> Pendiente
          </span>
        );
    }
  };

  const handleReview = async (reportId: string) => {
    setReviewingId(reportId);
    setReviewError(null);
    const customFeedback = feedbackByReport[reportId]?.trim();
    try {
      await trackingService.reviewReport(
        reportId,
        true,
        customFeedback || 'Reporte evaluado y aprobado en conformidad con el bienestar del animal.'
      );
      setFeedbackByReport((prev) => ({ ...prev, [reportId]: '' }));
      if (onRefresh) onRefresh();
    } catch (err: unknown) {
      const apiError = err as Error;
      setReviewError(apiError.message || 'No se pudo registrar la conformidad del reporte.');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-100 shadow-soft space-y-6">
      {/* Encabezado del Expediente */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center text-xl font-bold overflow-hidden shadow-xs shrink-0">
            {followUp.animal.mainImage ? (
              <img
                src={followUp.animal.mainImage}
                alt={followUp.animal.name}
                className="w-full h-full object-cover"
              />
            ) : (
              '🐾'
            )}
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 leading-tight">
              Seguimiento de {followUp.animal.name}
            </h3>
            <p className="text-xs text-slate-500">
              {isAdopter ? (
                <>
                  Tutor Rescatista:{' '}
                  <strong className="text-slate-700">{followUp.guardian?.name || 'Tutor Cumpa'}</strong> &bull;
                  Contacto: {followUp.guardian?.email || 'Registrado'}
                </>
              ) : (
                <>
                  Adoptante:{' '}
                  <strong className="text-slate-700">{followUp.adopter?.name || 'Adoptante'}</strong> &bull; Tel:{' '}
                  {followUp.adopter?.phone || 'No provisto'}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">Estado del Caso:</span>
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              followUp.status === 'COMPLETADO'
                ? 'bg-purple-100 text-purple-800'
                : followUp.status === 'ACTIVO'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-rose-100 text-rose-800'
            }`}
          >
            {followUp.status}
          </span>
        </div>
      </div>

      {reviewError && (
        <Alert variant="error" title="Error de revisión" onClose={() => setReviewError(null)}>
          {reviewError}
        </Alert>
      )}

      {/* LÍNEA DE TIEMPO INTERACTIVA DE LOS 6 MESES */}
      <div className="relative pl-6 sm:pl-8 space-y-8 before:absolute before:left-3 sm:before:left-4 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
        {followUp.reports.map((report) => {
          const isCompleted = report.status === 'CUMPLIDO';
          const isOverdue = report.status === 'ATRASADO' || report.status === 'INCUMPLIDO';

          const formattedDueDate = new Date(report.dueDate).toLocaleDateString('es-AR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });

          return (
            <div key={report.id || report.monthNumber} className="relative group">
              {/* Nodo Circular en la Línea */}
              <div
                className={`absolute -left-6 sm:-left-8 top-1 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                  isCompleted
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : isOverdue
                    ? 'border-rose-500 bg-rose-500 text-white'
                    : 'border-slate-300 bg-white text-slate-400'
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="w-3.5 h-3.5 stroke-[3]" />
                ) : (
                  <span className="text-[10px] font-bold">{report.monthNumber}</span>
                )}
              </div>

              {/* Tarjeta del Reporte */}
              <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      Mes {report.monthNumber} de 6
                    </h4>
                    {getStatusBadge(report.status)}
                  </div>

                  <span className="text-xs text-slate-500 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> Límite: {formattedDueDate}
                  </span>
                </div>

                {/* Si el reporte fue presentado */}
                {isCompleted ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-2">
                    {/* Foto enviada por el adoptante */}
                    {report.imageUrl && (
                      <div className="sm:col-span-4 aspect-[4/3] rounded-xl overflow-hidden bg-slate-200 shadow-xs border border-slate-200">
                        <img
                          src={report.imageUrl}
                          alt={`Reporte fotográfico mes ${report.monthNumber}`}
                          className="w-full h-full object-cover object-[50%_25%]"
                        />
                      </div>
                    )}

                    {/* Comentarios del adoptante y revisión */}
                    <div className="sm:col-span-8 space-y-2 text-xs">
                      {report.notes && (
                        <div className="p-3 rounded-xl bg-white border border-slate-100 text-slate-700 leading-relaxed">
                          <span className="font-semibold block text-slate-800 mb-1 flex items-center gap-1">
                            <MessageSquare className="w-3.5 h-3.5 text-brand-600" /> Notas del Adoptante:
                          </span>
                          "{report.notes}"
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 text-slate-500">
                        <Camera className="w-3.5 h-3.5" />
                        <span>
                          Enviado el:{' '}
                          {report.submittedAt
                            ? new Date(report.submittedAt).toLocaleDateString('es-AR')
                            : 'Fecha no registrada'}
                        </span>
                      </div>

                      {report.reviewedByGuardian ? (
                        <div className="space-y-2">
                          <div className="inline-flex items-center gap-1 text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-lg">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Auditado y Aprobado por el Tutor</span>
                          </div>
                          {report.guardianFeedback && (
                            <p className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100 text-emerald-900">
                              <strong className="font-semibold">Devolución del tutor:</strong>{' '}
                              {report.guardianFeedback}
                            </p>
                          )}
                        </div>
                      ) : !isAdopter ? (
                        <div className="pt-2 space-y-2">
                          <input
                            type="text"
                            value={feedbackByReport[report.id] || ''}
                            onChange={(e) =>
                              setFeedbackByReport((prev) => ({
                                ...prev,
                                [report.id]: e.target.value,
                              }))
                            }
                            placeholder="Comentario opcional para el adoptante..."
                            aria-label={`Devolución del tutor para el mes ${report.monthNumber}`}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            isLoading={reviewingId === report.id}
                            onClick={() => handleReview(report.id)}
                            leftIcon={<Check className="w-3.5 h-3.5" />}
                          >
                            Dar Conformidad de Tutor
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic block">
                          Pendiente de revisión por el tutor rescatista.
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Reporte pendiente o atrasado */
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                    <p className="text-xs text-slate-500">
                      {isOverdue
                        ? '⚠️ La fecha límite ha vencido. Regulariza la situación cargando la fotografía.'
                        : 'El adoptante debe cargar la fotografía mensual antes de la fecha límite.'}
                    </p>

                    {isAdopter && (() => {
                      const dueTime = new Date(report.dueDate).getTime();
                      const opensAtMs =
                        dueTime - REPORT_SUBMISSION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
                      const isWindowOpen = isOverdue || Date.now() >= opensAtMs;
                      const formattedOpensAt = new Date(opensAtMs).toLocaleDateString('es-AR', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      });

                      if (!isWindowOpen) {
                        return (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Disponible desde {formattedOpensAt}
                          </span>
                        );
                      }

                      return (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            setModalState({ isOpen: true, monthNumber: report.monthNumber })
                          }
                          leftIcon={<Camera className="w-3.5 h-3.5" />}
                        >
                          Subir Reporte Mes {report.monthNumber}
                        </Button>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal de Carga de Reporte */}
      <SubmitReportModal
        key={modalState.isOpen ? `open-${modalState.monthNumber}` : 'closed'}
        isOpen={modalState.isOpen}
        onClose={() => setModalState({ isOpen: false, monthNumber: 1 })}
        followUpId={followUp.id}
        monthNumber={modalState.monthNumber}
        animalName={followUp.animal.name}
        onSuccess={() => {
          if (onRefresh) onRefresh();
        }}
      />
    </div>
  );
};

export default TrackingTimeline;
