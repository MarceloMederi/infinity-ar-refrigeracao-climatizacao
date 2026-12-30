import React from 'react';
import { CalendarCheck, Mail, Trash2, X } from 'lucide-react';

export interface WorkspaceConfirmAction {
  type: 'sync_visit' | 'send_quote_email' | 'delete_visit' | 'mark_contracted';
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
  confirmLabel: string;
  cancelLabel: string;
  isDestructive?: boolean;
}

interface WorkspaceConfirmModalProps {
  action: WorkspaceConfirmAction | null;
  isProcessing: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const WorkspaceConfirmModal: React.FC<WorkspaceConfirmModalProps> = ({
  action,
  isProcessing,
  onConfirm,
  onCancel,
}) => {
  if (!action) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-confirm-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            {action.isDestructive ? (
              <Trash2 className="w-5 h-5 text-red-600 shrink-0" />
            ) : action.type === 'send_quote_email' ? (
              <Mail className="w-5 h-5 text-[#0B3B75] shrink-0" />
            ) : (
              <CalendarCheck className="w-5 h-5 text-[#0B3B75] shrink-0" />
            )}
            <h3
              id="workspace-confirm-title"
              className="font-display text-base sm:text-lg font-bold text-[#0B172A]"
            >
              {action.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            aria-label="Fechar confirmação"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/60 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">{action.description}</p>

          <dl className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs sm:text-sm">
            {action.details.map((item) => (
              <div key={item.label} className="flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-slate-500 font-medium shrink-0">{item.label}</dt>
                <dd className="text-slate-900 font-semibold sm:text-right break-words">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isProcessing}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              {action.cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isProcessing}
              className={`px-5 py-2.5 text-sm font-semibold text-white rounded-lg cursor-pointer disabled:opacity-60 ${
                action.isDestructive
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#0B3B75] hover:bg-[#092E5C]'
              }`}
            >
              {isProcessing ? 'Processando...' : action.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
