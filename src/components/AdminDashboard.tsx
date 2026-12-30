import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  Clock3,
  Download,
  FileDown,
  ExternalLink,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  initWorkspaceAuth,
  sendTechnicianEmailViaGmail,
  signInWithGoogleWorkspace,
  signOutWorkspace,
} from '../lib/firebaseWorkspace';
import { addDaysISO, formatDateBR, getTodayLocalISO } from '../lib/scheduleUtils';
import { BUSINESS_INFO } from '../data/catalog';
import type { Appointment } from '../types/hvac';
import { BrandMark, GoogleSignInButton } from './BrandMark';
import {
  WorkspaceConfirmModal,
  type WorkspaceConfirmAction,
} from './WorkspaceConfirmModal';

interface AdminConfigInfo {
  technicianEmail: string;
  calendarId: string;
  serviceDurationMinutes: number;
  travelBufferMinutes: number;
  pendingRequestRetentionDays: number;
  serviceAccountConfigured: boolean;
}

type ReportPeriod = 'day' | 'week' | 'month';
type RequestTypeFilter = 'all' | 'standard' | 'priority';
type RequestStatusFilter = 'all' | 'pending' | 'contracted' | 'completed' | 'cancelled' | 'priority_review' | 'awaiting_signal' | 'priority_confirmed';
type AdminSection = 'overview' | 'calendar' | 'requests' | 'reports';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface AdminAvailabilityWeek {
  appointments: Appointment[];
  days: Array<{ date: string; slots: Array<{ time: string; available: boolean }> }>;
}

function getWeekStartISO(dateIso: string) {
  const [year, month, day] = dateIso.split('-').map(Number);
  const selected = new Date(Date.UTC(year, month - 1, day));
  const mondayOffset = (selected.getUTCDay() + 6) % 7;
  selected.setUTCDate(selected.getUTCDate() - mondayOffset);
  return selected.toISOString().slice(0, 10);
}

function formatStatusHistoryValue(field: 'status' | 'priorityStatus', value: string) {
  if (field === 'status') return ({
    pending: 'Pendente',
    contracted: 'Contratado',
    completed: 'Realizado',
    cancelled: 'Cancelado',
  } as Record<string, string>)[value] || value;
  return ({
    requested: 'Análise do técnico',
    awaiting_signal: 'Aguardando sinal',
    confirmed: 'Sinal confirmado / reserva',
    expired: 'Expirado',
  } as Record<string, string>)[value] || value;
}

function formatCurrency(value?: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value ?? 0);
}

function getAppointmentStatusLabel(status?: Appointment['status']) {
  return ({
    pending: 'Pendente',
    contracted: 'Contratado',
    completed: 'Realizado',
    cancelled: 'Cancelado',
  } as Record<string, string>)[status || 'pending'];
}

function getReportDateRange(period: ReportPeriod, dateIso: string) {
  if (period === 'day') return { from: dateIso, to: dateIso };
  const [year, month, day] = dateIso.split('-').map(Number);
  if (period === 'month') {
    return {
      from: `${year}-${String(month).padStart(2, '0')}-01`,
      to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
    };
  }
  const selected = new Date(Date.UTC(year, month - 1, day));
  const mondayOffset = (selected.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(year, month - 1, day - mondayOffset));
  const sunday = new Date(Date.UTC(year, month - 1, day - mondayOffset + 6));
  return {
    from: monday.toISOString().slice(0, 10),
    to: sunday.toISOString().slice(0, 10),
  };
}

function downloadAppointmentsCsv(appointments: Appointment[]) {
  const escapeCsv = (value: string) => {
    const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safeValue.replace(/"/g, '""')}"`;
  };
  const rows = [
    ['Data', 'Início', 'Fim', 'Cliente', 'Telefone', 'Serviço', 'Tipo', 'Situação', 'Valor prioridade', 'Sinal', 'Situação do sinal', 'Pedido do sinal em', 'Sinal confirmado em', 'Realizado em', 'Cancelado em'],
    ...appointments.map((appt) => [
      formatDateBR(appt.date),
      appt.startTime,
      appt.endTime,
      appt.status === 'cancelled' ? 'Dados removidos' : appt.name,
      appt.status === 'cancelled' ? '' : appt.phone,
      appt.service,
      appt.requestType === 'priority_quote' ? 'Prioritário' : 'Normal',
      getAppointmentStatusLabel(appt.status),
      appt.requestType === 'priority_quote' ? formatCurrency(appt.priorityTotalAmount ?? 150) : '',
      appt.requestType === 'priority_quote' ? formatCurrency(appt.prioritySignalAmount ?? 75) : '',
      appt.requestType !== 'priority_quote' ? '' : appt.priorityStatus === 'confirmed' ? 'Confirmado manualmente pelo técnico' : appt.priorityStatus === 'awaiting_signal' ? 'Aguardando confirmação manual' : 'Não solicitado',
      appt.prioritySignalRequestedAt || '',
      appt.prioritySignalConfirmedAt || '',
      appt.completedAt || '',
      appt.cancelledAt || '',
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(escapeCsv).join(';')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'relatorio-agendamentos.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export const AdminDashboard: React.FC = () => {
  const [adminTheme, setAdminTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('infinity-admin-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [config, setConfig] = useState<AdminConfigInfo | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [todayAppointments, setTodayAppointments] = useState<Appointment[]>([]);
  const [upcomingAppointments, setUpcomingAppointments] = useState<Appointment[]>([]);
  const [operationalAppointments, setOperationalAppointments] = useState<Appointment[]>([]);
  const [alertClock, setAlertClock] = useState(Date.now());
  const [calendarWeekReference, setCalendarWeekReference] = useState(getTodayLocalISO());
  const [availabilityWeek, setAvailabilityWeek] = useState<AdminAvailabilityWeek | null>(null);
  const [availabilityWeekLoading, setAvailabilityWeekLoading] = useState(false);
  const [availabilityWeekError, setAvailabilityWeekError] = useState<string | null>(null);
  const [availabilityWeekRefresh, setAvailabilityWeekRefresh] = useState(0);
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('week');
  const [reportDate, setReportDate] = useState(getTodayLocalISO());
  const [appointmentSearch, setAppointmentSearch] = useState('');
  const [requestTypeFilter, setRequestTypeFilter] = useState<RequestTypeFilter>('all');
  const [requestStatusFilter, setRequestStatusFilter] = useState<RequestStatusFilter>('all');
  const [editingPriorityId, setEditingPriorityId] = useState<string | null>(null);
  const [priorityPreference, setPriorityPreference] = useState<{ date: string; startTime: string } | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<{
    action: WorkspaceConfirmAction;
    execute: () => Promise<void>;
  } | null>(null);
  const [confirmProcessing, setConfirmProcessing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('infinity-admin-theme', adminTheme);
    } catch {
      // A preferência é opcional; o painel permanece utilizável sem armazenamento local.
    }
  }, [adminTheme]);

  useEffect(() => {
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/admin/manifest.webmanifest';
    manifest.dataset.adminPwa = 'true';
    document.head.append(manifest);

    const themeColor = document.createElement('meta');
    themeColor.name = 'theme-color';
    themeColor.content = '#0B3B75';
    themeColor.dataset.adminPwa = 'true';
    document.head.append(themeColor);

    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/admin/sw.js', {
        scope: '/admin/',
        updateViaCache: 'none',
      }).catch(() => {
        // O painel continua funcional mesmo quando o navegador não permite PWA.
      });
    }

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
      document.head.querySelectorAll('[data-admin-pwa="true"]').forEach((element) => element.remove());
    };
  }, []);

  useEffect(() => {
    const unsubscribe = initWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setConfig(null);
        setAppointments([]);
        setTodayAppointments([]);
        setUpcomingAppointments([]);
        setOperationalAppointments([]);
      }
    );
    return () => unsubscribe();
  }, []);

  const reportRange = getReportDateRange(reportPeriod, reportDate);
  const calendarWeekStart = getWeekStartISO(calendarWeekReference);
  const calendarWeekDates = Array.from({ length: 7 }, (_, index) => addDaysISO(calendarWeekStart, index));

  const loadAdminOverview = useCallback(async (
    token: string,
    from = reportRange.from,
    to = reportRange.to
  ) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ from, to });
      const res = await fetch(`/api/admin/overview?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        config?: AdminConfigInfo;
        appointments?: Appointment[];
        todayAppointments?: Appointment[];
        upcomingAppointments?: Appointment[];
        operationalAppointments?: Appointment[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Acesso negado ao painel administrativo.');
        setConfig(null);
        setAppointments([]);
        setTodayAppointments([]);
        setUpcomingAppointments([]);
        setOperationalAppointments([]);
        return;
      }
      setConfig(data.config || null);
      const reportAppointments = data.appointments || [];
      setAppointments(reportAppointments);
      setTodayAppointments(data.todayAppointments || reportAppointments.filter(
        (appointment) => appointment.date === getTodayLocalISO()
      ));
      const now = new Date();
      const today = getTodayLocalISO();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      setUpcomingAppointments(data.upcomingAppointments || reportAppointments.filter((appointment) => {
        const [hour, minute] = appointment.startTime.split(':').map(Number);
        return appointment.priorityStatus !== 'expired' && (
          appointment.date > today ||
          (appointment.date === today && hour * 60 + minute > nowMinutes)
        );
      }).slice(0, 5));
      setOperationalAppointments(data.operationalAppointments || data.todayAppointments || []);
    } catch {
      setErrorMsg('Erro ao carregar dados do servidor.');
    } finally {
      setLoading(false);
    }
  }, [reportRange.from, reportRange.to]);

  useEffect(() => {
    if (accessToken) {
      void loadAdminOverview(accessToken);
    }
  }, [accessToken, loadAdminOverview]);

  useEffect(() => {
    if (!accessToken) {
      setAvailabilityWeek(null);
      return;
    }
    const controller = new AbortController();
    const loadAvailabilityWeek = async () => {
      setAvailabilityWeekLoading(true);
      setAvailabilityWeekError(null);
      try {
        const response = await fetch(`/api/admin/availability-week?from=${encodeURIComponent(calendarWeekStart)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        });
        const data = (await response.json()) as AdminAvailabilityWeek & { error?: string };
        if (!response.ok) throw new Error(data.error || 'Não foi possível carregar a agenda semanal.');
        setAvailabilityWeek(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        setAvailabilityWeekError(error instanceof Error ? error.message : 'Erro ao consultar a agenda semanal.');
        setAvailabilityWeek(null);
      } finally {
        if (!controller.signal.aborted) setAvailabilityWeekLoading(false);
      }
    };
    void loadAvailabilityWeek();
    return () => controller.abort();
  }, [accessToken, calendarWeekStart, availabilityWeekRefresh]);

  useEffect(() => {
    const timer = window.setInterval(() => setAlertClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setErrorMsg(null);
    try {
      const res = await signInWithGoogleWorkspace();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Falha ao autenticar com o Google.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await signOutWorkspace();
    setGoogleUser(null);
    setAccessToken(null);
    setConfig(null);
    setAppointments([]);
    setTodayAppointments([]);
    setUpcomingAppointments([]);
    setOperationalAppointments([]);
    setStatusMsg(null);
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    if (choice.outcome === 'accepted') setStatusMsg('Painel instalado neste dispositivo.');
  };

  const formatAddressLine = (appt: Appointment) => {
    const apt =
      appt.locationType === 'Apartamento'
        ? `, Apto ${appt.apartmentNumber} (${appt.block})`
        : '';
    const company = appt.locationType === 'Empresa' && appt.companyName
      ? `${appt.companyName} — `
      : '';
    const reference = appt.reference ? ` · Ref.: ${appt.reference}` : '';
    return `${company}${appt.street}, ${appt.number}${apt} — ${appt.neighborhood}, ${appt.city}/${appt.state} (CEP ${appt.cep})${reference}`;
  };

  const buildTechnicianEmailBody = (appt: Appointment) => {
    return [
      appt.requestType === 'priority_quote'
        ? 'NOVO ORÇAMENTO PRIORITÁRIO — horário bloqueado por até 15 minutos para análise'
        : `Nova solicitação de contato técnico — ${BUSINESS_INFO.brandName}`,
      `Serviço: ${appt.service}`,
      `Data: ${formatDateBR(appt.date)}`,
      `Horário: ${appt.startTime} às ${appt.endTime}`,
      appt.requestType === 'priority_quote' ? `Condição informada: ${formatCurrency(appt.priorityTotalAmount ?? 150)} total; sinal de ${formatCurrency(appt.prioritySignalAmount ?? 75)}. Situação: ${appt.priorityStatus === 'confirmed' ? 'confirmação manual do técnico registrada' : appt.priorityStatus === 'awaiting_signal' ? 'aguardando confirmação manual' : 'sinal ainda não solicitado'}.` : '',
      'Os dados do cliente estão disponíveis no evento privado do Google Calendar.',
      appt.googleEventLink ? `Abrir evento: ${appt.googleEventLink}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleRequestSyncAppointment = (appt: Appointment) => {
    if (!accessToken || !config) return;
    setPendingConfirm({
      action: {
        type: 'send_quote_email',
        title: appt.emailSentViaGmail ? 'Reenviar solicitação ao técnico' : 'Enviar solicitação ao técnico',
        description: appt.emailSentViaGmail
          ? 'Esta solicitação já foi enviada anteriormente. Confirme apenas se deseja encaminhar os detalhes novamente.'
          : appt.requestType === 'priority_quote'
            ? 'Este pedido prioritário bloqueia temporariamente o horário pelo prazo indicado. Confirme para encaminhar os dados ao técnico por Gmail; o prazo não será reiniciado.'
            : 'O horário está reservado como pendente no Google Agenda. Confirme para encaminhar os dados ao técnico por Gmail.',
        details: [
          { label: 'Serviço', value: appt.service },
          {
            label: 'Data e Horário',
            value: `${formatDateBR(appt.date)} · ${appt.startTime}–${appt.endTime}`,
          },
          { label: 'Cliente', value: `${appt.name} · ${appt.phone}` },
          { label: 'Endereço', value: formatAddressLine(appt) },
          { label: 'Técnico (.env)', value: config.technicianEmail },
        ],
        confirmLabel: appt.emailSentViaGmail ? 'Confirmar reenvio' : 'Confirmar e enviar',
        cancelLabel: 'Cancelar',
      },
      execute: async () => {
        await sendTechnicianEmailViaGmail(accessToken, {
          to: config.technicianEmail,
          subject: `[${BUSINESS_INFO.brandName}] ${appt.requestType === 'priority_quote' ? 'ORÇAMENTO PRIORITÁRIO — ' : 'Solicitação pendente — '}${formatDateBR(
            appt.date
          )} às ${appt.startTime}`,
          bodyText: buildTechnicianEmailBody(appt),
        });

        const updateRes = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            emailSentViaGmail: true,
          }),
        });
        if (!updateRes.ok) {
          throw new Error('E-mail enviado, mas não foi possível atualizar o evento no Google Agenda.');
        }

        await loadAdminOverview(accessToken);
        setStatusMsg(
          `Solicitação de ${appt.name} enviada para ${config.technicianEmail}.`
        );
      },
    });
  };

  const handleRequestPriorityUpdate = (
    appt: Appointment,
    priorityStatus: 'awaiting_signal' | 'confirmed'
  ) => {
    if (!accessToken) return;
    const confirmingReservation = priorityStatus === 'confirmed';
    const totalAmount = appt.priorityTotalAmount ?? 150;
    const signalAmount = appt.prioritySignalAmount ?? 75;
    setPendingConfirm({
      action: {
        type: 'mark_contracted',
        title: confirmingReservation ? 'Registrar confirmação manual do sinal' : 'Registrar pedido do sinal',
        description: confirmingReservation
          ? `Confirme somente depois de verificar manualmente que recebeu o sinal de ${formatCurrency(signalAmount)}. Esta ação registra a confirmação informada pelo técnico e converte a retenção temporária em reserva; o saldo informado de ${formatCurrency(Math.max(0, totalAmount - signalAmount))} fica para a visita. O sistema não recebe nem verifica o pagamento.`
          : `Faça isso dentro dos 15 minutos de análise, depois de solicitar ao cliente o sinal de ${formatCurrency(signalAmount)} e informar como pagar/enviar o comprovante. Esta ação inicia um novo prazo de 30 minutos para o técnico confirmar manualmente o pagamento; sem confirmação, o sistema cancela e libera o horário.`,
        details: [
          { label: 'Cliente', value: `${appt.name} · ${appt.phone}` },
          { label: 'Preferência', value: `${formatDateBR(appt.date)} · ${appt.startTime}–${appt.endTime}` },
          { label: 'Condição informada', value: `${formatCurrency(totalAmount)} total; sinal de ${formatCurrency(signalAmount)} e saldo de ${formatCurrency(Math.max(0, totalAmount - signalAmount))} na visita.` },
          { label: 'Reserva', value: confirmingReservation ? 'O horário ficará reservado após confirmar o recebimento do sinal.' : 'O prazo de análise é de 15 minutos; ao registrar o pedido do sinal, começa um novo prazo de 30 minutos.' },
        ],
        confirmLabel: confirmingReservation ? 'Registrar confirmação manual' : 'Registrar pedido do sinal · iniciar 30 min',
        cancelLabel: 'Voltar',
      },
      execute: async () => {
        const response = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ priorityStatus }),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) {
          throw new Error(result.error || 'Não foi possível atualizar a solicitação prioritária.');
        }
        await loadAdminOverview(accessToken);
        setStatusMsg(confirmingReservation
          ? `Confirmação manual do sinal registrada; reserva prioritária de ${appt.name} confirmada.`
          : `Pedido do sinal registrado. Começou o prazo de 30 minutos para confirmar o pagamento de ${appt.name}.`);
      },
    });
  };

  const handleReopenPriorityForReview = (appt: Appointment) => {
    if (!accessToken) return;
    setPendingConfirm({
      action: {
        type: 'mark_contracted',
        title: 'Voltar para análise do técnico',
        description: 'O sinal ainda não foi confirmado no sistema. Esta ação encerra a etapa de 30 minutos e inicia uma nova janela de análise de 15 minutos. O mesmo horário continuará bloqueado; nenhum pagamento será estornado nem presumido.',
        details: [
          { label: 'Cliente', value: appt.name },
          { label: 'Horário', value: `${formatDateBR(appt.date)} · ${appt.startTime}–${appt.endTime}` },
          { label: 'Etapa atual', value: 'Aguardando sinal (30 minutos)' },
          { label: 'Nova etapa', value: 'Análise do técnico (15 minutos)' },
        ],
        confirmLabel: 'Voltar para análise · iniciar 15 min',
        cancelLabel: 'Manter como está',
      },
      execute: async () => {
        const response = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ priorityStatus: 'requested' }),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(result.error || 'Não foi possível voltar para análise.');
        await loadAdminOverview(accessToken);
        setStatusMsg(`Solicitação prioritária de ${appt.name} voltou para análise por 15 minutos.`);
      },
    });
  };

  const handleSavePriorityPreference = async (appt: Appointment) => {
    if (!accessToken || !priorityPreference) return;
    setErrorMsg(null);
    try {
      const response = await fetch(`/api/admin/appointments/${appt.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ priorityPreference }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || 'Não foi possível alterar o horário preferido.');
      }
      await loadAdminOverview(accessToken);
      setEditingPriorityId(null);
      setPriorityPreference(null);
      setStatusMsg(`Horário prioritário de ${appt.name} atualizado. O bloqueio continua ativo e o prazo original de análise não foi reiniciado.`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Não foi possível alterar o horário preferido.');
    }
  };

  const handleRequestMarkContracted = (appt: Appointment) => {
    if (!accessToken) return;
    const nextStatus: NonNullable<Appointment['status']> = appt.status === 'contracted'
      ? 'pending'
      : appt.status === 'completed' ? 'contracted' : 'contracted';
    const returningToPrevious = nextStatus !== 'contracted';
    const returningCompletedToContracted = appt.status === 'completed';
    setPendingConfirm({
      action: {
        type: 'mark_contracted',
        title: returningCompletedToContracted ? 'Reabrir atendimento contratado' : returningToPrevious ? 'Voltar para pendente' : 'Marcar como contratado',
        description: returningCompletedToContracted
          ? 'O registro voltará para contratado; o histórico mostrará a alteração. Nenhum pagamento ou horário será alterado.'
          : returningToPrevious
            ? 'O status comercial voltará para pendente. O evento e o horário continuarão na agenda; a confirmação do sinal prioritário permanece intacta.'
            : 'A solicitação será marcada como contratada e continuará na agenda. O status poderá ser corrigido depois.',
        details: [
          { label: 'Cliente', value: appt.name },
          { label: 'Serviço', value: appt.service },
          { label: 'Data', value: formatDateBR(appt.date) },
        ],
        confirmLabel: returningCompletedToContracted ? 'Voltar para contratado' : returningToPrevious ? 'Confirmar retorno para pendente' : 'Marcar como contratado',
        cancelLabel: 'Cancelar',
      },
      execute: async () => {
        const response = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ status: nextStatus, expectedStatus: appt.status || 'pending' }),
        });
        if (!response.ok) {
          throw new Error('Não foi possível atualizar o status na agenda Google.');
        }
        await loadAdminOverview(accessToken);
        setStatusMsg(returningCompletedToContracted
          ? `Atendimento de ${appt.name} voltou para contratado.`
          : returningToPrevious
            ? `Solicitação de ${appt.name} voltou para pendente. O horário continua na agenda.`
            : `Solicitação de ${appt.name} marcada como contratada.`);
      },
    });
  };

  const handleRequestMarkCompleted = (appt: Appointment) => {
    if (!accessToken) return;
    setPendingConfirm({
      action: {
        type: 'mark_contracted',
        title: 'Registrar atendimento realizado',
        description: 'Use esta ação somente depois que o técnico concluir a visita. O sistema registra a conclusão operacional; não confirma recebimento de valores.',
        details: [
          { label: 'Cliente', value: appt.name },
          { label: 'Serviço', value: appt.service },
          { label: 'Data e horário', value: `${formatDateBR(appt.date)} · ${appt.startTime}–${appt.endTime}` },
        ],
        confirmLabel: 'Confirmar como realizado',
        cancelLabel: 'Voltar',
      },
      execute: async () => {
        const response = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'completed', expectedStatus: 'contracted' }),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(result.error || 'Não foi possível registrar o atendimento como realizado.');
        await loadAdminOverview(accessToken);
        setStatusMsg(`Atendimento de ${appt.name} registrado como realizado.`);
      },
    });
  };

  const handleRequestCancel = (appt: Appointment) => {
    if (!accessToken || !config) return;
    setPendingConfirm({
      action: {
        type: 'delete_visit',
        title: 'Cancelar Atendimento',
        description: appt.priorityStatus === 'confirmed'
          ? 'O cancelamento será registrado no histórico sem nome, telefone ou endereço, e o evento ficará transparente para liberar o horário. O painel apenas registra a confirmação manual do sinal; não processa estorno. Combine diretamente com o cliente qualquer devolução antes de confirmar.'
          : 'O cancelamento será mantido no histórico para relatórios, mas nome, telefone e endereço serão removidos e o horário será liberado na agenda.',
        details: [
          { label: 'Cliente', value: appt.name },
          { label: 'Serviço', value: appt.service },
          {
            label: 'Data e Horário',
            value: `${formatDateBR(appt.date)} às ${appt.startTime}`,
          },
        ],
        confirmLabel: 'Confirmar Cancelamento',
        cancelLabel: 'Voltar',
        isDestructive: true,
      },
      execute: async () => {
        const response = await fetch(`/api/admin/appointments/${appt.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!response.ok) {
          throw new Error('Não foi possível cancelar a solicitação na agenda Google.');
        }
        await loadAdminOverview(accessToken);
        setStatusMsg(`Atendimento de ${appt.name} cancelado. O registro foi anonimizado e mantido no histórico.`);
      },
    });
  };

  const handleExecuteConfirmation = async () => {
    if (!pendingConfirm) return;
    setConfirmProcessing(true);
    try {
      await pendingConfirm.execute();
      setPendingConfirm(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao executar operação administrativa.'
      );
      setPendingConfirm(null);
    } finally {
      setConfirmProcessing(false);
    }
  };

  const visibleAppointments = appointments.filter((appt) => {
    if (requestTypeFilter === 'standard' && appt.requestType === 'priority_quote') return false;
    if (requestTypeFilter === 'priority' && appt.requestType !== 'priority_quote') return false;
    if (requestStatusFilter === 'pending' && appt.status !== 'pending') return false;
    if (requestStatusFilter === 'contracted' && appt.status !== 'contracted') return false;
    if (requestStatusFilter === 'completed' && appt.status !== 'completed') return false;
    if (requestStatusFilter === 'cancelled' && appt.status !== 'cancelled') return false;
    if (requestStatusFilter === 'priority_review' && !(appt.requestType === 'priority_quote' && appt.priorityStatus === 'requested')) return false;
    if (requestStatusFilter === 'awaiting_signal' && !(appt.requestType === 'priority_quote' && appt.priorityStatus === 'awaiting_signal')) return false;
    if (requestStatusFilter === 'priority_confirmed' && !(appt.requestType === 'priority_quote' && appt.priorityStatus === 'confirmed')) return false;
    const normalizedQuery = appointmentSearch.trim().toLocaleLowerCase('pt-BR');
    if (normalizedQuery) {
      const searchableText = `${appt.name} ${appt.phone} ${appt.service}`.toLocaleLowerCase('pt-BR');
      const queryDigits = normalizedQuery.replace(/\D/g, '');
      const phoneDigits = appt.phone.replace(/\D/g, '');
      if (!searchableText.includes(normalizedQuery) && !(queryDigits && phoneDigits.includes(queryDigits))) return false;
    }
    return true;
  });
  const hasActiveFilters = Boolean(appointmentSearch.trim()) || requestTypeFilter !== 'all' || requestStatusFilter !== 'all';
  const resetAppointmentFilters = () => {
    setAppointmentSearch('');
    setRequestTypeFilter('all');
    setRequestStatusFilter('all');
  };
  const openAppointmentFromAlert = (appt: Appointment) => {
    setReportPeriod('day');
    setReportDate(appt.date);
    setRequestTypeFilter('priority');
    setRequestStatusFilter(appt.priorityStatus === 'awaiting_signal' ? 'awaiting_signal' : 'priority_review');
    setAppointmentSearch('');
    setActiveSection('requests');
  };
  const standardCount = appointments.filter((appt) => appt.requestType !== 'priority_quote').length;
  const priorityCount = appointments.length - standardCount;
  const pendingCount = appointments.filter((appt) => appt.status === 'pending').length;
  const contractedCount = appointments.filter((appt) => appt.status === 'contracted').length;
  const completedCount = appointments.filter((appt) => appt.status === 'completed').length;
  const cancelledCount = appointments.filter((appt) => appt.status === 'cancelled').length;
  const activeRequestCount = appointments.length - cancelledCount;
  const priorityShare = appointments.length ? Math.round((priorityCount / appointments.length) * 100) : 0;
  const conversionRate = activeRequestCount
    ? Math.round(((contractedCount + completedCount) / activeRequestCount) * 100)
    : 0;
  const topServices = Array.from(appointments.reduce((counts, appt) => {
    if (appt.status !== 'cancelled') counts.set(appt.service, (counts.get(appt.service) || 0) + 1);
    return counts;
  }, new Map<string, number>()).entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
    .slice(0, 3);
  const todayStandardCount = todayAppointments.filter((appt) => appt.requestType !== 'priority_quote').length;
  const todayPriorityCount = todayAppointments.length - todayStandardCount;
  const todayPendingCount = todayAppointments.filter((appt) => appt.status === 'pending').length;
  const todayContractedCount = todayAppointments.filter((appt) => appt.status === 'contracted').length;
  const todayCompletedCount = todayAppointments.filter((appt) => appt.status === 'completed').length;
  const todayCancelledCount = todayAppointments.filter((appt) => appt.status === 'cancelled').length;
  const priorityActionAlerts = operationalAppointments
    .filter((appt) => appt.status !== 'cancelled' && appt.requestType === 'priority_quote' && (appt.priorityStatus === 'requested' || appt.priorityStatus === 'awaiting_signal'))
    .map((appt) => {
      const deadline = appt.priorityStatus === 'requested' ? appt.priorityReviewExpiresAt : appt.priorityHoldExpiresAt;
      const minutesLeft = deadline ? Math.ceil((Date.parse(deadline) - alertClock) / 60_000) : null;
      const nearExpiry = appt.priorityStatus === 'awaiting_signal' && minutesLeft !== null && minutesLeft > 0 && minutesLeft <= 5;
      const overdue = minutesLeft !== null && minutesLeft <= 0;
      return { appt, minutesLeft, nearExpiry, overdue };
    })
    .sort((a, b) => (a.minutesLeft ?? Number.MAX_SAFE_INTEGER) - (b.minutesLeft ?? Number.MAX_SAFE_INTEGER));
  const conflictAlerts: Array<{ first: Appointment; second: Appointment }> = [];
  const activeOperationalAppointments = operationalAppointments
    .filter((appt) => appt.status !== 'cancelled' && appt.priorityStatus !== 'expired')
    .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  for (let i = 0; i < activeOperationalAppointments.length; i += 1) {
    const first = activeOperationalAppointments[i];
    const firstStart = Number(first.startTime.slice(0, 2)) * 60 + Number(first.startTime.slice(3, 5));
    const firstEnd = Number(first.endTime.slice(0, 2)) * 60 + Number(first.endTime.slice(3, 5));
    for (let j = i + 1; j < activeOperationalAppointments.length; j += 1) {
      const second = activeOperationalAppointments[j];
      if (second.date !== first.date) break;
      const secondStart = Number(second.startTime.slice(0, 2)) * 60 + Number(second.startTime.slice(3, 5));
      const secondEnd = Number(second.endTime.slice(0, 2)) * 60 + Number(second.endTime.slice(3, 5));
      const firstBuffer = first.travelBufferMinutes || 0;
      const secondBuffer = second.travelBufferMinutes || 0;
      if (firstStart < secondEnd + secondBuffer && firstEnd + firstBuffer > secondStart) {
        conflictAlerts.push({ first, second });
      }
    }
  }
  const runPrimaryAppointmentAction = (appt: Appointment) => {
    if (appt.requestType === 'priority_quote' && appt.priorityStatus === 'requested') {
      handleRequestPriorityUpdate(appt, 'awaiting_signal');
    } else if (appt.requestType === 'priority_quote' && appt.priorityStatus === 'awaiting_signal') {
      handleRequestPriorityUpdate(appt, 'confirmed');
    } else if (appt.status === 'contracted') {
      handleRequestMarkCompleted(appt);
    } else {
      handleRequestMarkContracted(appt);
    }
  };
  const getPrimaryActionLabel = (appt: Appointment) => {
    if (appt.requestType === 'priority_quote' && appt.priorityStatus === 'requested') return 'Pedir sinal e iniciar prazo';
    if (appt.requestType === 'priority_quote' && appt.priorityStatus === 'awaiting_signal') return 'Registrar recebimento informado';
    if (appt.status === 'contracted') return 'Marcar atendimento realizado';
    if (appt.status === 'completed') return 'Reabrir como contratado';
    return 'Marcar como contratado';
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-admin-theme={adminTheme}>
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-[#0B3B75]">
            <BrandMark className="w-8 h-8 shrink-0" />
            <span className="font-display font-bold text-base sm:text-lg whitespace-nowrap">
              {BUSINESS_INFO.fullName} · Painel Interno
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAdminTheme((current) => current === 'light' ? 'dark' : 'light')}
              aria-label={adminTheme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
              title={adminTheme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {adminTheme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <a
              href="/"
              className="text-sm font-medium text-slate-600 hover:text-[#0B3B75] whitespace-nowrap"
            >
              Voltar ao site público
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        {!googleUser || !accessToken ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto text-center space-y-5">
            <ShieldCheck className="w-10 h-10 text-[#0B3B75] mx-auto" />
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0B172A]">
                Acesso Restrito à Empresa
              </h1>
              <p className="text-sm text-slate-600 mt-2">
                Entre com a conta Google autorizada no servidor (<code>.env</code>) para
                sincronizar a agenda da {BUSINESS_INFO.brandName} e gerenciar solicitações.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                {errorMsg}
              </div>
            )}

            <div className="flex justify-center">
              <GoogleSignInButton
                onClick={handleLogin}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Autenticando...' : 'Entrar com Google'}
              />
            </div>
          </div>
        ) : errorMsg && !config ? (
          <div className="bg-white border border-red-200 rounded-xl p-8 max-w-lg mx-auto text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="font-display text-xl font-bold text-[#0B172A]">
              Conta sem Permissão Administrativa
            </h1>
            <p className="text-sm text-slate-600">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B3B75] rounded-lg cursor-pointer"
            >
              Sair desta conta
            </button>
          </div>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-sky-700">
                  Conectado como {googleUser.email}
                </p>
                <h1 className="font-display text-2xl font-bold text-[#0B172A] mt-0.5">
                  Central de Solicitações e Agenda
                </h1>
                {config && <p className="text-xs text-slate-500 mt-1">Agenda conectada · duração padrão {config.serviceDurationMinutes} min + deslocamento de {config.travelBufferMinutes} min</p>}
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {installPrompt && (
                  <button
                    type="button"
                    onClick={() => void handleInstall()}
                    aria-label="Instalar painel administrativo neste dispositivo"
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-[#0B3B75] border border-sky-200 hover:bg-sky-50 rounded-lg cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>Instalar app</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!accessToken) return;
                    void loadAdminOverview(accessToken);
                    setAvailabilityWeekRefresh((current) => current + 1);
                  }}
                  disabled={loading || availabilityWeekLoading}
                  aria-label="Atualizar informações do painel"
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-[#0B3B75] border border-sky-200 hover:bg-sky-50 disabled:cursor-wait disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${loading || availabilityWeekLoading ? 'animate-spin' : ''}`} />
                  <span>{loading || availabilityWeekLoading ? 'Atualizando...' : 'Atualizar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sair</span>
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 text-sm text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>{statusMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-800">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <nav aria-label="Seções do painel" className="sticky top-0 z-20 -mx-4 border-y border-slate-200 bg-white/95 px-4 py-2 backdrop-blur sm:static sm:mx-0 sm:rounded-xl sm:border sm:px-3">
              <div className="flex gap-2 overflow-x-auto" aria-label="Navegação do painel">
                {([
                  ['overview', 'Visão geral'],
                  ['calendar', 'Agenda'],
                  ['requests', 'Solicitações'],
                  ['reports', 'Relatórios'],
                ] as const).map(([section, label]) => (
                  <button
                    key={section}
                    type="button"
                    aria-current={activeSection === section ? 'page' : undefined}
                    onClick={() => setActiveSection(section)}
                    className={`min-h-10 shrink-0 rounded-lg px-4 text-sm font-semibold transition-colors ${activeSection === section ? 'bg-[#0B3B75] text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
                  >{label}</button>
                ))}
              </div>
            </nav>

            {(priorityActionAlerts.length > 0 || conflictAlerts.length > 0) && (
              <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-5 sm:p-6" aria-labelledby="action-alerts-title" aria-live="polite">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-5 w-5 text-amber-700" />
                    <h2 id="action-alerts-title" className="font-display text-lg font-bold text-[#0B172A]">Alertas de ação</h2>
                  </div>
                  <span className="rounded-full bg-amber-200 px-2.5 py-1 text-xs font-bold text-amber-950">
                    {priorityActionAlerts.length + conflictAlerts.length} {priorityActionAlerts.length + conflictAlerts.length === 1 ? 'atenção' : 'atenções'}
                  </span>
                </div>
                <ul className="space-y-2">
                  {priorityActionAlerts.map(({ appt, minutesLeft, nearExpiry, overdue }) => {
                    const deadlineText = minutesLeft === null
                      ? 'Prazo não informado'
                      : overdue
                        ? 'Prazo encerrado · confira a situação da reserva'
                        : minutesLeft === 1
                          ? 'Restam cerca de 1 minuto'
                          : `Restam cerca de ${minutesLeft} minutos`;
                    const title = nearExpiry
                      ? 'Reserva prestes a expirar'
                      : overdue
                        ? 'Prazo de prioridade encerrado'
                        : appt.priorityStatus === 'requested'
                          ? 'Prioridade aguardando análise do técnico'
                          : 'Sinal aguardado para confirmar a reserva';
                    return (
                      <li key={`priority-alert-${appt.id}`} className={`flex items-start gap-3 rounded-lg border bg-white p-3 ${nearExpiry || overdue ? 'border-red-200' : 'border-amber-200'}`}>
                        {nearExpiry || overdue
                          ? <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                          : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />}
                        <div className="min-w-0 text-sm">
                          <p className={`font-semibold ${nearExpiry || overdue ? 'text-red-800' : 'text-amber-950'}`}>{title}</p>
                          <p className="mt-0.5 text-slate-700">
                            {appt.name} · {formatDateBR(appt.date)} às {appt.startTime}–{appt.endTime} · {deadlineText}
                          </p>
                        </div>
                        <button type="button" onClick={() => openAppointmentFromAlert(appt)} className="ml-auto shrink-0 rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-50">Abrir pedido</button>
                      </li>
                    );
                  })}
                  {conflictAlerts.map(({ first, second }) => (
                    <li key={`conflict-${first.id}-${second.id}`} className="flex items-start gap-3 rounded-lg border border-red-200 bg-white p-3">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <div className="min-w-0 text-sm">
                        <p className="font-semibold text-red-800">Conflito de horário · verifique a agenda</p>
                        <p className="mt-0.5 text-slate-700">
                          {formatDateBR(first.date)}: {first.startTime}–{first.endTime} ({first.name}) e {second.startTime}–{second.endTime} ({second.name}) se sobrepõem considerando o deslocamento configurado.
                        </p>
                      </div>
                      <button type="button" onClick={() => { setCalendarWeekReference(first.date); setActiveSection('calendar'); }} className="ml-auto shrink-0 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-50">Abrir agenda</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {activeSection === 'calendar' && <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="weekly-calendar-title">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 id="weekly-calendar-title" className="font-display text-lg font-bold text-[#0B172A]">Calendário semanal</h2>
                  <p className="text-sm text-slate-500">Ocupação e horários livres consultados na agenda Google. Esta visão não substitui o Google Agenda.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setCalendarWeekReference(addDaysISO(calendarWeekReference, -7))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" aria-label="Semana anterior">← Anterior</button>
                  <button type="button" onClick={() => setCalendarWeekReference(getTodayLocalISO())} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Esta semana</button>
                  <button type="button" onClick={() => setCalendarWeekReference(addDaysISO(calendarWeekReference, 7))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" aria-label="Próxima semana">Próxima →</button>
                </div>
              </div>
              <p className="mb-3 text-xs font-medium text-slate-500">
                {formatDateBR(calendarWeekDates[0])} a {formatDateBR(calendarWeekDates[6])}
              </p>
              {availabilityWeekLoading ? (
                <p className="rounded-lg bg-slate-50 py-6 text-center text-sm text-slate-500">Consultando disponibilidade no Google Agenda…</p>
              ) : availabilityWeekError ? (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 py-4 px-3 text-center text-sm text-red-800">{availabilityWeekError}</p>
              ) : (
                <div className="pb-2">
                  <div className="hidden grid-cols-7 gap-2 md:grid">
                    {calendarWeekDates.map((date) => {
                      const dayData = availabilityWeek?.days.find((day) => day.date === date);
                      const dayAppointments = (availabilityWeek?.appointments || [])
                        .filter((appt) => appt.date === date && appt.status !== 'cancelled' && appt.priorityStatus !== 'expired');
                      const freeTimes = dayData?.slots.filter((slot) => slot.available) || [];
                      const dateObj = new Date(`${date}T12:00:00Z`);
                      const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' }).format(dateObj);
                      const inBookingWindow = date >= getTodayLocalISO() && date <= addDaysISO(getTodayLocalISO(), 30);
                      return (
                        <article key={date} className="min-h-48 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                          <header className="mb-2 border-b border-slate-200 pb-2">
                            <p className="text-xs font-semibold capitalize text-slate-600">{weekday}</p>
                            <p className="font-mono text-sm font-bold tabular-nums text-[#0B3B75]">{date.slice(8, 10)}/{date.slice(5, 7)}</p>
                          </header>
                          {dayAppointments.length > 0 ? (
                            <ul className="mb-2 space-y-1.5">
                              {dayAppointments.map((appt) => (
                                <li key={appt.id} className={`rounded-md border p-1.5 text-[11px] leading-snug ${appt.requestType === 'priority_quote' ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-sky-200 bg-sky-50 text-sky-950'}`}>
                                  <p className="font-bold tabular-nums">{appt.startTime}–{appt.endTime}</p>
                                  <p className="truncate" title={appt.name}>{appt.name}</p>
                                  <p className="truncate text-slate-600">{appt.requestType === 'priority_quote' ? 'Prioritário' : 'Normal'} · {getAppointmentStatusLabel(appt.status)}</p>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mb-2 text-[11px] text-slate-500">Sem solicitações registradas</p>
                          )}
                          {inBookingWindow ? (
                            <div className="border-t border-slate-200 pt-2">
                              <p className="mb-1 text-[11px] font-semibold text-emerald-800">{freeTimes.length} horário(s) livre(s)</p>
                              {freeTimes.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {freeTimes.slice(0, 5).map((slot) => (
                                    <span key={slot.time} className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] text-emerald-900">{slot.time}</span>
                                  ))}
                                  {freeTimes.length > 5 && <span className="px-1 py-0.5 text-[10px] text-slate-500">+{freeTimes.length - 5}</span>}
                                </div>
                              ) : (
                                <p className="text-[10px] text-slate-500">Sem horários livres</p>
                              )}
                            </div>
                          ) : (
                            <p className="border-t border-slate-200 pt-2 text-[10px] text-slate-500">Fora da janela de agendamento</p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                  <div className="space-y-3 md:hidden">
                    {calendarWeekDates.map((date) => {
                      const dayData = availabilityWeek?.days.find((day) => day.date === date);
                      const dayAppointments = (availabilityWeek?.appointments || [])
                        .filter((appt) => appt.date === date && appt.status !== 'cancelled' && appt.priorityStatus !== 'expired');
                      const freeTimes = dayData?.slots.filter((slot) => slot.available) || [];
                      const dateObj = new Date(`${date}T12:00:00Z`);
                      const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(dateObj);
                      const inBookingWindow = date >= getTodayLocalISO() && date <= addDaysISO(getTodayLocalISO(), 30);
                      return <article key={`mobile-${date}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-semibold capitalize text-slate-900">{weekday}, {date.slice(8, 10)}/{date.slice(5, 7)}</h3>
                          {inBookingWindow && <span className="text-xs font-medium text-emerald-800">{freeTimes.length} livre(s)</span>}
                        </div>
                        {dayAppointments.length ? <ul className="mt-2 space-y-2">{dayAppointments.map((appt) => <li key={appt.id} className={`rounded-lg border p-2.5 text-sm ${appt.requestType === 'priority_quote' ? 'border-amber-200 bg-amber-50' : 'border-sky-200 bg-sky-50'}`}>
                          <p className="font-mono font-bold tabular-nums">{appt.startTime}–{appt.endTime}</p>
                          <p className="font-medium">{appt.name} · {appt.service}</p>
                          <p className="text-xs text-slate-600">{appt.requestType === 'priority_quote' ? 'Prioritário' : 'Normal'} · {getAppointmentStatusLabel(appt.status)}</p>
                        </li>)}</ul> : <p className="mt-2 text-sm text-slate-500">{inBookingWindow ? 'Sem atendimentos registrados.' : 'Fora da janela de agendamento; disponibilidade não exibida.'}</p>}
                        {inBookingWindow && freeTimes.length > 0 && <details className="mt-2 border-t border-slate-200 pt-2 text-xs">
                          <summary className="cursor-pointer font-semibold text-emerald-800">Ver horários livres</summary>
                          <div className="mt-2 flex flex-wrap gap-1.5">{freeTimes.map((slot) => <span key={slot.time} className="rounded bg-emerald-100 px-2 py-1 font-mono text-emerald-950">{slot.time}</span>)}</div>
                        </details>}
                      </article>;
                    })}
                  </div>
                </div>
              )}
            </section>}

            {activeSection === 'overview' && <>
            {priorityActionAlerts.length === 0 && conflictAlerts.length === 0 && <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" /><span><strong>Tudo em dia.</strong> Não há prioridades aguardando ação nem conflitos detectados.</span></div>}
            <section className="rounded-xl border border-sky-200 bg-gradient-to-r from-sky-50 to-white p-5 sm:p-6" aria-labelledby="today-summary-title">
              <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 id="today-summary-title" className="font-display text-lg font-bold text-[#0B172A]">Resumo de hoje</h2>
                  <p className="text-sm text-slate-500">{formatDateBR(getTodayLocalISO())} · visão geral da agenda</p>
                </div>
                <span className="text-xs font-medium text-slate-500">Independente do período selecionado no relatório</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                {[
                  { label: 'Solicitações de hoje', value: todayAppointments.length, style: 'text-slate-900' },
                  { label: 'Normais', value: todayStandardCount, style: 'text-sky-700' },
                  { label: 'Prioritários', value: todayPriorityCount, style: 'text-amber-700' },
                  { label: 'Pendentes', value: todayPendingCount, style: 'text-orange-700' },
                  { label: 'Contratados', value: todayContractedCount, style: 'text-emerald-700' },
                  { label: 'Realizados', value: todayCompletedCount, style: 'text-indigo-700' },
                  { label: 'Cancelados', value: todayCancelledCount, style: 'text-red-700' },
                ].map((metric) => (
                  <div key={metric.label} className="rounded-lg border border-white bg-white/90 p-3 shadow-sm">
                    <p className="text-xs text-slate-500">{metric.label}</p>
                    <p className={`mt-1 text-2xl font-bold tabular-nums ${metric.style}`}>{metric.value}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="upcoming-title">
              <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 id="upcoming-title" className="font-display text-lg font-bold text-[#0B172A]">Próximos atendimentos</h2>
                  <p className="text-sm text-slate-500">Até os cinco compromissos futuros mais próximos, nos próximos 30 dias.</p>
                </div>
                <span className="text-xs font-medium text-slate-500">Em ordem cronológica</span>
              </div>
              {upcomingAppointments.length === 0 ? (
                <p className="rounded-lg bg-slate-50 py-6 text-center text-sm text-slate-500">
                  Nenhum atendimento futuro encontrado nos próximos 30 dias.
                </p>
              ) : (
                <ol className="space-y-3">
                  {upcomingAppointments.map((appt) => (
                    <li key={appt.id} className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-[150px_minmax(0,1fr)] sm:items-start">
                      <div>
                        <p className="font-mono text-sm font-bold tabular-nums text-[#0B3B75]">{formatDateBR(appt.date)}</p>
                        <p className="text-sm font-semibold tabular-nums text-slate-800">{appt.startTime}–{appt.endTime}</p>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900">{appt.name}</p>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${appt.requestType === 'priority_quote' ? 'bg-amber-100 text-amber-900' : 'bg-sky-100 text-sky-900'}`}>
                            {appt.requestType === 'priority_quote' ? 'Prioritário' : 'Normal'}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{getAppointmentStatusLabel(appt.status)}</span>
                        </div>
                        <p className="mt-0.5 text-sm text-slate-700">{appt.service}</p>
                        <p className="mt-1 break-words text-xs text-slate-500">{formatAddressLine(appt)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            </>}

            {activeSection === 'overview' && config && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-slate-500">Google Calendar no servidor</p>
                  <p className="font-semibold text-slate-900 mt-1">
                    {config.serviceAccountConfigured
                      ? 'Conectado para receber solicitações'
                      : 'Credenciais obrigatórias ainda não configuradas'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-slate-500">Fonte oficial dos pedidos</p>
                  <p className="font-semibold text-slate-900 mt-1">Google Calendar · pedidos pendentes por {config.pendingRequestRetentionDays} dias</p>
                </div>
              </div>
            )}

            {activeSection === 'reports' && <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5" aria-labelledby="report-title">
              <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
                <div>
                  <h2 id="report-title" className="font-display text-lg font-bold text-[#0B172A]">Relatórios de agendamentos</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {reportRange.from === reportRange.to
                      ? formatDateBR(reportRange.from)
                      : `${formatDateBR(reportRange.from)} a ${formatDateBR(reportRange.to)}`}
                    {' · pedidos normais e prioritários'}
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="text-xs font-medium text-slate-600">
                    Período do relatório
                    <select
                      value={reportPeriod}
                      onChange={(event) => setReportPeriod(event.target.value as ReportPeriod)}
                      className="mt-1 block h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                    >
                      <option value="day">Diário</option>
                      <option value="week">Semanal</option>
                      <option value="month">Mensal</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Data de referência
                    <input
                      type="date"
                      value={reportDate}
                      onChange={(event) => setReportDate(event.target.value || getTodayLocalISO())}
                      className="mt-1 block h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => downloadAppointmentsCsv(appointments)}
                    disabled={appointments.length === 0}
                    title="Exporta todos os agendamentos do período selecionado, sem aplicar os filtros da lista."
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FileDown className="h-4 w-4" /> Exportar período
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {[
                  { label: 'Total no período', value: appointments.length, style: 'text-slate-900' },
                  { label: 'Normais', value: standardCount, style: 'text-sky-700' },
                  { label: 'Prioritários', value: priorityCount, style: 'text-amber-700' },
                  { label: 'Pendentes', value: pendingCount, style: 'text-orange-700' },
                  { label: 'Contratados', value: contractedCount, style: 'text-emerald-700' },
                  { label: 'Realizados', value: completedCount, style: 'text-indigo-700' },
                  { label: 'Cancelados', value: cancelledCount, style: 'text-red-700' },
                ].map((metric) => (
                  <div key={metric.label} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs text-slate-500">{metric.label}</p>
                    <p className={`mt-1 text-2xl font-bold tabular-nums ${metric.style}`}>{metric.value}</p>
                  </div>
                ))}
              </div>

              <section className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3" aria-label="Indicadores do período">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs text-slate-500" title="Solicitações prioritárias divididas pelo total de solicitações no período.">Pedidos prioritários · proporção</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">{priorityShare}%</p>
                  <p className="text-xs text-slate-500">{priorityCount} de {appointments.length} solicitações no período</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs text-slate-500" title="Solicitações contratadas ou realizadas divididas pelo total de solicitações não canceladas.">Conversão em contratação</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">{conversionRate}%</p>
                  <p className="text-xs text-slate-500">Contratados ou realizados ÷ solicitações não canceladas ({activeRequestCount})</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs text-slate-500" title="Contagem por tipo de serviço; solicitações canceladas não entram no ranking.">Serviços mais solicitados · exceto cancelados</p>
                  {topServices.length ? (
                    <ol className="mt-2 space-y-1 text-sm text-slate-800">
                      {topServices.map(([service, count]) => <li key={service} className="flex justify-between gap-2"><span className="truncate">{service}</span><span className="font-semibold tabular-nums">{count}</span></li>)}
                    </ol>
                  ) : <p className="mt-2 text-sm text-slate-500">Sem solicitações no período.</p>}
                </div>
              </section>
              <p className="-mt-3 text-xs text-slate-500">Os indicadores consideram todo o período selecionado. A exportação também inclui todo o período e não depende dos filtros da lista.</p>
            </section>}

            {activeSection === 'requests' && <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="request-filters-title">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="request-filters-title" className="font-display text-lg font-bold text-[#0B172A]">Solicitações</h2>
                  <p className="mt-1 text-sm text-slate-500">Período: {formatDateBR(reportRange.from)} a {formatDateBR(reportRange.to)}. Ajuste em Relatórios.</p>
                </div>
                {hasActiveFilters && <button type="button" onClick={resetAppointmentFilters} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Limpar filtros</button>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label className="text-xs font-medium text-slate-600 xl:col-span-2">
                  Buscar cliente, telefone ou serviço
                  <input
                    type="search"
                    value={appointmentSearch}
                    onChange={(event) => setAppointmentSearch(event.target.value)}
                    placeholder="Nome, telefone ou serviço"
                    className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Tipo de solicitação
                  <select
                    value={requestTypeFilter}
                    onChange={(event) => setRequestTypeFilter(event.target.value as RequestTypeFilter)}
                    className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="all">Todos os tipos</option>
                    <option value="standard">Normal</option>
                    <option value="priority">Orçamento prioritário</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Situação
                  <select
                    value={requestStatusFilter}
                    onChange={(event) => setRequestStatusFilter(event.target.value as RequestStatusFilter)}
                    className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="all">Todas as situações</option>
                    <option value="pending">Pendente</option>
                    <option value="contracted">Contratado</option>
                    <option value="completed">Realizado</option>
                    <option value="cancelled">Cancelado</option>
                    <option value="priority_review">Aguardando análise</option>
                    <option value="awaiting_signal">Aguardando sinal</option>
                    <option value="priority_confirmed">Sinal confirmado / reserva</option>
                  </select>
                </label>
              </div>
            </section>}

            {activeSection === 'requests' && <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <h2 className="font-display text-lg font-bold text-[#0B172A]">
                  Resultados ({visibleAppointments.length} de {appointments.length})
                </h2>
              </div>

              {visibleAppointments.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  {appointments.length === 0
                    ? 'Nenhum agendamento encontrado neste período.'
                    : 'Nenhum agendamento corresponde à busca e aos filtros selecionados.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {[...visibleAppointments]
                    .sort((a, b) => {
                      const aNeedsAction = a.requestType === 'priority_quote' && a.priorityStatus !== 'confirmed';
                      const bNeedsAction = b.requestType === 'priority_quote' && b.priorityStatus !== 'confirmed';
                      return Number(bNeedsAction) - Number(aNeedsAction) ||
                        `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`);
                    })
                    .map((appt) => (
                    <div
                      key={appt.id}
                      className={`p-4 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${appt.status === 'cancelled' ? 'border-slate-300 bg-slate-100/80' : appt.requestType === 'priority_quote' ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-slate-50/70'}`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${appt.requestType === 'priority_quote' ? 'bg-amber-200 text-amber-950' : 'bg-sky-100 text-sky-900'}`}>{appt.requestType === 'priority_quote' ? 'Orçamento prioritário' : 'Agendamento normal'}</span>
                          {appt.requestType === 'priority_quote' && <span className="text-xs font-semibold text-amber-900">
                            {appt.status === 'cancelled' ? 'Cancelado · horário liberado' : appt.priorityStatus === 'confirmed' ? 'Sinal confirmado manualmente · horário reservado' : appt.priorityStatus === 'awaiting_signal' ? 'Aguardando confirmação manual do sinal · retenção 30 min' : appt.priorityStatus === 'expired' ? 'Prazo encerrado · horário liberado' : 'Aguardando análise do técnico · retenção 15 min'}
                          </span>}
                        </div>
                        <p className="font-mono text-xs font-semibold text-[#0B3B75] tabular-nums">
                          {formatDateBR(appt.date)} · {appt.startTime}–
                          {appt.endTime}
                        </p>
                        <p className="text-sm font-semibold text-slate-900">
                          {appt.status === 'cancelled' ? `${appt.service} — dados pessoais removidos` : `${appt.name} (${appt.phone}) — ${appt.service}`}
                        </p>
                        <details className="pt-1 text-xs text-slate-600">
                          <summary className="w-fit cursor-pointer font-semibold text-[#0B3B75]">Detalhes do atendimento</summary>
                          <div className="mt-2 space-y-2">
                            {appt.status !== 'cancelled' && <p>{formatAddressLine(appt)}</p>}
                            {appt.completedAt && <p className="text-indigo-700">Atendimento realizado em {new Date(appt.completedAt).toLocaleString('pt-BR')}.</p>}
                            {appt.cancelledAt && <p>Cancelado em {new Date(appt.cancelledAt).toLocaleString('pt-BR')} · dados pessoais removidos.</p>}
                            {appt.requestType === 'priority_quote' && <div className="rounded-md border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-slate-700">
                            <p><span className="font-semibold">Condição informada:</span> {formatCurrency(appt.priorityTotalAmount ?? 150)} no total · sinal {formatCurrency(appt.prioritySignalAmount ?? 75)}.</p>
                            <p className="mt-0.5"><span className="font-semibold">Sinal:</span> {appt.priorityStatus === 'confirmed' ? 'recebimento informado e confirmado manualmente pelo técnico' : appt.priorityStatus === 'awaiting_signal' ? 'solicitado; aguardando confirmação manual do técnico' : appt.priorityStatus === 'expired' ? 'prazo encerrado; horário liberado' : 'ainda não solicitado'}.</p>
                            {appt.prioritySignalRequestedAt && <p className="mt-0.5">Prazo iniciado: {new Date(appt.prioritySignalRequestedAt).toLocaleString('pt-BR')}{appt.priorityHoldExpiresAt ? ` · limite ${new Date(appt.priorityHoldExpiresAt).toLocaleString('pt-BR')}` : ''}.</p>}
                            {appt.prioritySignalConfirmedAt && <p className="mt-0.5">Confirmação manual registrada em {new Date(appt.prioritySignalConfirmedAt).toLocaleString('pt-BR')}. O sistema não recebe nem verifica pagamentos.</p>}
                            </div>}
                            {appt.statusHistory && appt.statusHistory.length > 0 && <ol className="space-y-1 border-l border-slate-200 pl-3">
                              {[...appt.statusHistory].reverse().map((change, index) => <li key={`${change.changedAt}-${index}`}>
                                {change.field === 'status' ? 'Situação' : 'Prioridade'}: {formatStatusHistoryValue(change.field, change.from)} → {formatStatusHistoryValue(change.field, change.to)} · {new Date(change.changedAt).toLocaleString('pt-BR')} · {change.changedBy}
                              </li>)}
                            </ol>}
                            {appt.equipmentModel && <p>Modelo: {appt.equipmentModel}</p>}
                          </div>
                        </details>
                        {appt.requestType === 'priority_quote' && appt.priorityConflictAtRequest && (
                          <p className="text-xs font-semibold text-red-700">Este horário ficou indisponível. Combine outra opção e atualize a reserva temporária antes de solicitar o sinal.</p>
                        )}
                        {appt.requestType === 'priority_quote' && appt.priorityStatus === 'requested' && (
                          <div className="pt-2">
                            {editingPriorityId === appt.id && priorityPreference ? (
                              <div className="flex flex-wrap items-end gap-2">
                                <label className="text-xs font-medium text-slate-700">
                                  Data
                                  <input
                                    type="date"
                                    min={getTodayLocalISO()}
                                    max={addDaysISO(getTodayLocalISO(), 30)}
                                    value={priorityPreference.date}
                                    onChange={(event) => setPriorityPreference({ ...priorityPreference, date: event.target.value })}
                                    className="mt-1 block h-10 rounded-md border border-slate-300 bg-white px-2"
                                  />
                                </label>
                                <label className="text-xs font-medium text-slate-700">
                                  Horário
                                  <input
                                    type="time"
                                    step={1800}
                                    value={priorityPreference.startTime}
                                    onChange={(event) => setPriorityPreference({ ...priorityPreference, startTime: event.target.value })}
                                    className="mt-1 block h-10 rounded-md border border-slate-300 bg-white px-2"
                                  />
                                </label>
                                <button type="button" onClick={() => void handleSavePriorityPreference(appt)} className="h-10 rounded-md bg-[#0B3B75] px-3 text-xs font-semibold text-white">Salvar preferência</button>
                                <button type="button" onClick={() => { setEditingPriorityId(null); setPriorityPreference(null); }} className="h-10 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700">Cancelar</button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPriorityId(appt.id);
                                  setPriorityPreference({ date: appt.date, startTime: appt.startTime });
                                }}
                                className="text-xs font-semibold text-[#0B3B75] underline underline-offset-2"
                              >Alterar preferência de horário</button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${appt.status === 'completed' ? 'bg-indigo-100 text-indigo-900' : appt.status === 'contracted' ? 'bg-emerald-100 text-emerald-900' : appt.status === 'cancelled' ? 'bg-slate-200 text-slate-700' : 'bg-orange-100 text-orange-900'}`}><CalendarCheck className="h-4 w-4" />{getAppointmentStatusLabel(appt.status)}</span>
                        {appt.status !== 'cancelled' && <button
                          type="button"
                          onClick={() => runPrimaryAppointmentAction(appt)}
                          disabled={appt.requestType === 'priority_quote' && appt.priorityStatus !== 'confirmed' && appt.priorityStatus !== 'requested' && appt.priorityStatus !== 'awaiting_signal' || appt.status === 'contracted' && new Date(`${appt.date}T${appt.endTime}:00`).getTime() > Date.now()}
                          title={appt.status === 'contracted' && new Date(`${appt.date}T${appt.endTime}:00`).getTime() > Date.now() ? 'Só é possível marcar como realizado após o horário do atendimento.' : undefined}
                          className="min-h-10 rounded-lg bg-[#0B3B75] px-3 py-2 text-xs font-semibold text-white hover:bg-[#082d59] disabled:cursor-not-allowed disabled:opacity-50"
                        >{getPrimaryActionLabel(appt)}</button>}
                        <details className="relative">
                          <summary className="flex min-h-10 cursor-pointer list-none items-center rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-white">Mais ações</summary>
                          <div className="absolute right-0 z-10 mt-1 flex min-w-52 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                            {appt.googleEventLink && <a href={appt.googleEventLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"><ExternalLink className="h-4 w-4" /> Abrir no Google Agenda</a>}
                            {appt.status !== 'cancelled' && appt.status !== 'completed' && <button type="button" onClick={() => handleRequestSyncAppointment(appt)} className="rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50">{appt.emailSentViaGmail ? 'Reenviar detalhes ao técnico' : 'Enviar detalhes ao técnico'}</button>}
                            {appt.status !== 'cancelled' && appt.requestType === 'priority_quote' && appt.priorityStatus === 'awaiting_signal' && <button type="button" onClick={() => handleReopenPriorityForReview(appt)} className="rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50">Voltar prioridade para análise</button>}
                            {appt.status !== 'cancelled' && appt.status !== 'completed' && (appt.requestType !== 'priority_quote' || appt.priorityStatus === 'confirmed') && <button type="button" onClick={() => handleRequestMarkContracted(appt)} className="rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50">{appt.status === 'contracted' ? 'Voltar para pendente' : 'Marcar como contratado'}</button>}
                            {appt.status !== 'cancelled' && appt.status !== 'completed' && <button type="button" onClick={() => handleRequestCancel(appt)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Cancelar solicitação</button>}
                          </div>
                        </details>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>}
          </>
        )}
      </main>

      <WorkspaceConfirmModal
        action={pendingConfirm?.action || null}
        isProcessing={confirmProcessing}
        onConfirm={handleExecuteConfirmation}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
};
