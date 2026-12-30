import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Download,
  Loader2,
  MessageSquare,
  Search,
} from 'lucide-react';
import { motion } from 'motion/react';
import { BUSINESS_INFO, SERVICE_OPTIONS } from '../data/catalog';
import {
  addDaysISO,
  buildIcsContent,
  buildWhatsAppLink,
  formatCepMask,
  formatDateBR,
  formatPhoneMask,
  getTodayLocalISO,
  timeToMinutes,
} from '../lib/scheduleUtils';
import type { Appointment, LocationType } from '../types/hvac';
import { MonthDatePicker } from './MonthDatePicker';

export interface SchedulingPrefill {
  service?: string;
  equipmentModel?: string;
  btuEstimate?: number;
  notes?: string;
  nonce: number;
}

interface SchedulingWorkspaceProps {
  prefill: SchedulingPrefill | null;
}

interface BackendSlotItem {
  time: string;
  available: boolean;
}

interface PublicScheduleConfig {
  serviceDurationMinutes: number;
  travelBufferMinutes: number;
  workdayStartMinutes: number;
  workdayEndMinutes: number;
}

interface BackendAvailabilityResponse extends Partial<PublicScheduleConfig> {
  slots?: BackendSlotItem[];
  error?: string;
}

interface PublicConfirmation {
  id: string;
  service: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  travelBufferMinutes: number;
  status: 'pending';
  requestType?: 'standard' | 'priority_quote';
}

export const SchedulingWorkspace: React.FC<SchedulingWorkspaceProps> = ({ prefill }) => {
  const todayIso = getTodayLocalISO();
  const maxIso = addDaysISO(todayIso, 30);

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [showDatePicker, setShowDatePicker] = useState(true);
  const [slots, setSlots] = useState<BackendSlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);

  const [service, setService] = useState<string>(SERVICE_OPTIONS[0]);
  const [requestType, setRequestType] = useState<'standard' | 'priority_quote'>('standard');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [cep, setCep] = useState<string>('');
  const [cepLoading, setCepLoading] = useState(false);
  const [cepStatus, setCepStatus] = useState<string | null>(null);
  const [locationType, setLocationType] = useState<LocationType>('Casa');
  const [companyName, setCompanyName] = useState<string>('');
  const [reference, setReference] = useState<string>('');
  const [apartmentNumber, setApartmentNumber] = useState<string>('');
  const [block, setBlock] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [stateUF, setStateUF] = useState<string>('MG');
  const [street, setStreet] = useState<string>('');
  const [number, setNumber] = useState<string>('');
  const [neighborhood, setNeighborhood] = useState<string>('');
  const [equipmentModel, setEquipmentModel] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PublicConfirmation | null>(null);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [priorityTermsAccepted, setPriorityTermsAccepted] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const availabilityRequestVersionRef = useRef(0);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.service) setService(prefill.service);
    if (prefill.equipmentModel !== undefined) setEquipmentModel(prefill.equipmentModel);
    if (prefill.notes !== undefined) setNotes(prefill.notes);
    setFormError(null);
  }, [prefill]);

  const loadAvailableSlots = useCallback(async (dateIso: string) => {
    if (!dateIso) return;
    const requestVersion = ++availabilityRequestVersionRef.current;
    setLoadingSlots(true);
    try {
      const params = new URLSearchParams({
        date: dateIso,
      });
      const res = await fetch(`/api/available-slots?${params.toString()}`);
      const data = (await res.json()) as BackendAvailabilityResponse;
      if (requestVersion !== availabilityRequestVersionRef.current) return;
      if (!res.ok) {
        setSlots([]);
        setSlotError(data.error || 'Não foi possível consultar a agenda.');
        return;
      }
      setSlotError(null);
      setSlots(data.slots || []);
    } catch {
      if (requestVersion !== availabilityRequestVersionRef.current) return;
      setSlots([]);
      setSlotError('Não foi possível consultar a agenda.');
    } finally {
      if (requestVersion === availabilityRequestVersionRef.current) {
        setLoadingSlots(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedDate) return;
    void loadAvailableSlots(selectedDate);
    const interval = setInterval(() => {
      void loadAvailableSlots(selectedDate);
    }, 60_000);
    return () => clearInterval(interval);
  }, [selectedDate, loadAvailableSlots]);

  const availableOnly = useMemo(
    () => slots.filter((s) => s.available),
    [slots]
  );

  useEffect(() => {
    const selectableSlots = requestType === 'priority_quote' ? slots : availableOnly;
    const isSelectable = selectableSlots.some((s) => s.time === selectedTime);
    if (!isSelectable) {
      setSelectedTime(availableOnly[0]?.time || (requestType === 'priority_quote' ? slots[0]?.time : '') || '');
    }
  }, [availableOnly, requestType, selectedTime, slots]);

  const lookupCep = useCallback(async (rawValue: string) => {
    const clean = rawValue.replace(/\D/g, '');
    if (clean.length !== 8) {
      setCepStatus(null);
      return;
    }
    setCepLoading(true);
    setCepStatus('Buscando endereço...');
    try {
      const res = await fetch(`/api/cep/${clean}`);
      const data = (await res.json()) as {
        street?: string;
        neighborhood?: string;
        city?: string;
        state?: string;
        error?: string;
      };

      if (!res.ok) {
        setCepStatus(data.error || 'CEP não encontrado. Preencha manualmente.');
        return;
      }

      if (data.city) setCity(data.city);
      if (data.state) setStateUF(data.state);
      if (data.street) setStreet(data.street);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      setCepStatus(
        data.city
          ? `Endereço encontrado: ${data.city}/${data.state || 'MG'}`
          : 'CEP validado.'
      );
    } catch {
      setCepStatus('Não foi possível consultar o CEP. Preencha manualmente.');
    } finally {
      setCepLoading(false);
    }
  }, []);

  const handleCepChange = (val: string) => {
    const masked = formatCepMask(val);
    setCep(masked);
    const digits = masked.replace(/\D/g, '');
    if (digits.length === 8) {
      void lookupCep(digits);
    } else {
      setCepStatus(null);
    }
  };

  const formatAddressLine = () => {
    const apt =
      locationType === 'Apartamento'
        ? `, Apto ${apartmentNumber} (${block})`
        : '';
    const referencePart = reference.trim() ? ` · Ref.: ${reference.trim()}` : '';
    const companyPart = locationType === 'Empresa' && companyName.trim()
      ? `${companyName.trim()} — `
      : '';
    return `${companyPart}${street}, ${number}${apt} — ${neighborhood}, ${city}/${stateUF} (CEP ${cep})${referencePart}`;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setFormError(null);

    if (!service) {
      setFormError('Selecione o serviço desejado.');
      return;
    }
    if (!selectedDate || selectedDate < todayIso || selectedDate > maxIso) {
      setFormError('Selecione uma data válida entre hoje e os próximos 30 dias.');
      return;
    }
    const selectedSlot = slots.find((slot) => slot.time === selectedTime);
    if (!selectedTime || !selectedSlot || (requestType === 'standard' && !selectedSlot.available)) {
      setFormError(requestType === 'priority_quote'
        ? 'Selecione a data e o horário de preferência para o técnico avaliar.'
        : 'Não há horário disponível selecionado. Escolha outra data ou horário.');
      return;
    }
    if (requestType === 'priority_quote' && !priorityTermsAccepted) {
      setFormError('Confirme que está ciente das condições do pedido prioritário.');
      return;
    }
    if (!privacyConsent) {
      setFormError('Confirme a leitura do aviso de privacidade para continuar.');
      return;
    }
    if (!name.trim()) {
      setFormError('Informe seu nome.');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    const isValidPhone =
      phoneDigits.length === 11 ||
      (phoneDigits.length === 10 && phoneDigits[2] !== '9');
    if (!isValidPhone) {
      setFormError('Informe um celular com 11 dígitos ou um telefone fixo com 10 dígitos, incluindo o DDD.');
      return;
    }
    if (cep.replace(/\D/g, '').length !== 8) {
      setFormError('Informe um CEP válido com 8 dígitos.');
      return;
    }
    if (locationType === 'Apartamento') {
      if (!apartmentNumber.trim() || !block.trim()) {
        setFormError(
          'Para Apartamento, informe o número do apartamento e o bloco.'
        );
        return;
      }
    }
    if (locationType === 'Empresa' && !companyName.trim()) {
      setFormError('Informe o nome da empresa.');
      return;
    }
    if (!city.trim() || !street.trim() || !number.trim() || !neighborhood.trim()) {
      setFormError('Preencha o endereço completo (cidade, rua/avenida, número e bairro).');
      return;
    }

    setSubmitting(true);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }
    const idempotencyKey = idempotencyKeyRef.current;
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          requestType,
          priorityTermsAccepted: requestType === 'priority_quote' && priorityTermsAccepted,
          service,
          date: selectedDate,
          startTime: selectedTime,
          idempotencyKey,
          name,
          phone,
          cep,
          locationType,
          companyName: locationType === 'Empresa' ? companyName : undefined,
          reference,
          apartmentNumber: locationType === 'Apartamento' ? apartmentNumber : undefined,
          block: locationType === 'Apartamento' ? block : undefined,
          city,
          state: stateUF,
          street,
          number,
          neighborhood,
          equipmentModel,
          notes,
          privacyConsent: true,
          website: String(formData.get('website') || ''),
        }),
      });

      const data = (await res.json()) as {
        confirmation?: PublicConfirmation;
        error?: string;
      };
      if (!res.ok || !data.confirmation) {
        idempotencyKeyRef.current = null;
        setFormError(data.error || 'Não foi possível concluir sua solicitação.');
        await loadAvailableSlots(selectedDate);
        return;
      }

      idempotencyKeyRef.current = null;
      setConfirmation(data.confirmation);
      await loadAvailableSlots(selectedDate);
    } catch {
      setFormError('Erro de comunicação ao enviar a solicitação. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadIcs = (conf: PublicConfirmation) => {
    const apptLike: Appointment = {
      ...conf,
      name,
      phone,
      cep,
      locationType,
      companyName: locationType === 'Empresa' ? companyName : undefined,
      reference,
      apartmentNumber: locationType === 'Apartamento' ? apartmentNumber : undefined,
      block: locationType === 'Apartamento' ? block : undefined,
      city,
      state: stateUF,
      street,
      number,
      neighborhood,
      equipmentModel,
      notes,
      durationMinutes: conf.durationMinutes,
      travelBufferMinutes: conf.travelBufferMinutes,
      technicianEmail: '',
      createdAt: '',
    };
    const content = buildIcsContent(apptLike);
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `infinity-ar-${conf.date}-${conf.startTime.replace(':', '')}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section
      id="agendamento"
      className="py-16 lg:py-22 bg-gradient-to-b from-slate-50 via-sky-50/45 to-slate-100"
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="text-center mb-9"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0284C7] mb-2">
            Solicitação de contato técnico
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[#0B172A] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Agende o contato com um técnico
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-2.5 max-w-xl mx-auto">
            Escolha um dia para consultar os horários e preencher seus dados. A solicitação
            ficará pendente até o técnico confirmar o contato.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.98 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.58, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white border border-slate-200 border-t-4 border-t-[#0B3B75] rounded-xl p-4 sm:p-8 shadow-xl shadow-[#0B3B75]/8"
        >
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="absolute -left-[10000px]" aria-hidden="true">
              <label htmlFor="field-website">Website</label>
              <input id="field-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>

            {showDatePicker ? (
              <MonthDatePicker
                minDate={todayIso}
                maxDate={maxIso}
                value={selectedDate}
                onSelect={(date) => {
                  availabilityRequestVersionRef.current += 1;
                  setSlots([]);
                  setSelectedTime('');
                  setFormError(null);
                  setSelectedDate(date);
                  setShowDatePicker(false);
                  if (date === selectedDate) void loadAvailableSlots(date);
                }}
              />
            ) : selectedDate ? (
              <>
                <fieldset className="space-y-2">
                  <legend className="block text-sm font-semibold text-slate-800 mb-2">Tipo de solicitação</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={requestType === 'standard'}
                      onClick={() => { setRequestType('standard'); setPriorityTermsAccepted(false); }}
                      className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold ${requestType === 'standard' ? 'border-[#0B3B75] bg-sky-50 text-[#0B3B75]' : 'border-slate-300 text-slate-700'}`}
                    >Agendamento normal</button>
                    <button
                      type="button"
                      aria-pressed={requestType === 'priority_quote'}
                      onClick={() => setRequestType('priority_quote')}
                      className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold ${requestType === 'priority_quote' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-300 text-slate-700'}`}
                    >Orçamento prioritário</button>
                  </div>
                  {requestType === 'priority_quote' && (
                    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-sm leading-5 text-amber-950">
                      <p><strong>Taxa de urgência: R$ 150,00.</strong> São R$ 75,00 de sinal, solicitado pelo técnico após analisar o pedido, e R$ 75,00 na visita. Se contratar o serviço, o total será abatido do orçamento; se não contratar, remunera o atendimento prioritário.</p>
                      <p>Ao enviar, o horário livre fica bloqueado por até 15 minutos para análise do técnico. Se ele solicitar o sinal, começa um novo prazo de 30 minutos para você pagar e enviar o comprovante pelo canal combinado. Sem ação do técnico nos primeiros 15 minutos ou sem confirmação do sinal nos 30 minutos seguintes, o pedido é cancelado e o horário liberado. Agendamentos existentes não são alterados.</p>
                      <label className="flex items-start gap-2.5 text-xs sm:text-sm">
                        <input type="checkbox" checked={priorityTermsAccepted} onChange={(event) => setPriorityTermsAccepted(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-700" />
                        <span>Entendi que o horário ficará bloqueado por até 15 minutos para análise e, se o técnico solicitar o sinal, por mais 30 minutos para confirmação. Se os prazos expirarem, o pedido será cancelado e o horário liberado.</span>
                      </label>
                    </div>
                  )}
                </fieldset>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <CalendarDays className="h-5 w-5 shrink-0 text-[#0B3B75]" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-medium text-slate-600">Data escolhida</p>
                      <p className="font-semibold text-[#0B172A]">{formatDateBR(selectedDate)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setShowDatePicker(true);
                    }}
                    className="min-h-11 rounded-lg px-3 text-sm font-semibold text-[#0B3B75] hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-sky-600"
                  >
                    Trocar data
                  </button>
                </div>

                <div className="space-y-4">
            {/* Serviço */}
            <div>
              <label
                htmlFor="field-service"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Serviço
              </label>
              <select
                id="field-service"
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
              >
                {SERVICE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {/* Horários do dia selecionado */}
            <div>
                <label
                  htmlFor="field-time"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Horário
                </label>
                <select
                  id="field-time"
                  value={selectedTime}
                  onChange={(e) => setSelectedTime(e.target.value)}
                  disabled={loadingSlots || (requestType === 'priority_quote' ? slots.length : availableOnly.length) === 0}
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7] disabled:bg-slate-100"
                >
                  {loadingSlots ? (
                    <option value="">Consultando horários...</option>
                  ) : slotError ? (
                    <option value="">Agenda temporariamente indisponível</option>
                  ) : (requestType === 'priority_quote' ? slots.length : availableOnly.length) === 0 ? (
                    <option value="">Sem horários nesta data</option>
                  ) : (
                    slots.map((slot) => {
                      const now = new Date();
                      const isPast = selectedDate < getTodayLocalISO() || (
                        selectedDate === getTodayLocalISO() &&
                        timeToMinutes(slot.time) <= now.getHours() * 60 + now.getMinutes()
                      );
                      return (
                        <option
                          key={slot.time}
                          value={slot.time}
                          disabled={!slot.available && (requestType !== 'priority_quote' || !isPast)}
                        >
                          {slot.available ? slot.time : requestType === 'priority_quote'
                            ? `${slot.time} — ${isPast ? 'Já passou (não agendável)' : 'Ocupado (indisponível)'}`
                            : `${slot.time} — Indisponível`}
                        </option>
                      );
                    })
                  )}
                </select>
                {!loadingSlots && slotError && (
                  <p role="alert" className="text-xs text-red-700 mt-1">{slotError}</p>
                )}
                {!loadingSlots && !slotError && (requestType === 'priority_quote' ? slots.length : availableOnly.length) === 0 && (
                  <p className="text-xs text-amber-700 mt-1">
                    Não há horários nesta data. Selecione outra data.
                  </p>
                )}
                {requestType === 'priority_quote' && !loadingSlots && !slotError && slots.length > 0 && (
                  <p className="text-xs text-amber-800 mt-1">O pedido prioritário bloqueia somente um horário livre por até 15 minutos para análise. Horários ocupados não podem ser selecionados; nenhum compromisso existente será alterado.</p>
                )}
            </div>

            {/* Nome */}
            <div>
              <label
                htmlFor="field-name"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Nome
              </label>
              <input
                id="field-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: José Henrique Borges"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            {/* Telefone (WhatsApp) */}
            <div>
              <label
                htmlFor="field-phone"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Telefone (WhatsApp)
              </label>
              <input
                id="field-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(formatPhoneMask(e.target.value))}
                placeholder="(34) 99171-0923"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            {/* CEP */}
            <div>
              <label
                htmlFor="field-cep"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                CEP
              </label>
              <div className="flex gap-2">
                <input
                  id="field-cep"
                  type="text"
                  inputMode="numeric"
                  required
                  value={cep}
                  onChange={(e) => handleCepChange(e.target.value)}
                  placeholder="Preencha o CEP (apenas números)"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="button"
                  onClick={() => void lookupCep(cep)}
                  disabled={cepLoading}
                  aria-label="Buscar CEP"
                  className="h-11 px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {cepLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                </button>
              </div>
              {cepStatus && (
                <p className="text-xs text-sky-700 mt-1">{cepStatus}</p>
              )}
            </div>

            {/* Tipo de Local */}
            <div>
              <span className="block text-sm font-semibold text-slate-800 mb-1.5">
                Tipo de Local
              </span>
              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2">
                {(['Casa', 'Apartamento', 'Empresa'] as LocationType[]).map((type) => {
                  const active = locationType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setLocationType(type)}
                      aria-pressed={active}
                      className={`h-11 px-3 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0B3B75] border-[#0B3B75] text-white'
                          : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Campos condicionais de Apartamento */}
            {locationType === 'Apartamento' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-sky-50/70 border border-sky-200 rounded-lg">
                <div>
                  <label
                    htmlFor="field-apt-number"
                    className="block text-sm font-semibold text-[#0B3B75] mb-1.5"
                  >
                    Número do Apartamento
                  </label>
                  <input
                    id="field-apt-number"
                    type="text"
                    required
                    value={apartmentNumber}
                    onChange={(e) => setApartmentNumber(e.target.value)}
                    placeholder="Ex: 402"
                    className="w-full h-11 px-3.5 rounded-lg border border-sky-300 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="field-apt-block"
                    className="block text-sm font-semibold text-[#0B3B75] mb-1.5"
                  >
                    Bloco
                  </label>
                  <input
                    id="field-apt-block"
                    type="text"
                    required
                    value={block}
                    onChange={(e) => setBlock(e.target.value)}
                    placeholder="Ex: Bloco B"
                    className="w-full h-11 px-3.5 rounded-lg border border-sky-300 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
              </div>
            )}

            {locationType === 'Empresa' && (
              <div className="p-4 bg-sky-50/70 border border-sky-200 rounded-lg">
                <label
                  htmlFor="field-company-name"
                  className="block text-sm font-semibold text-[#0B3B75] mb-1.5"
                >
                  Nome da Empresa
                </label>
                <input
                  id="field-company-name"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex: Clínica Integrada Triângulo"
                  className="w-full h-11 px-3.5 rounded-lg border border-sky-300 bg-white text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="field-reference"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Referência ou instruções de acesso <span className="font-normal text-slate-500">(opcional)</span>
              </label>
              <input
                id="field-reference"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder={
                  locationType === 'Empresa'
                    ? 'Ex: Recepção, sala 204 ou entrada pela doca'
                    : locationType === 'Apartamento'
                      ? 'Ex: Portaria, torre 2 ou interfone 204'
                      : 'Ex: Portão azul, casa ao lado da praça'
                }
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            {/* Cidade */}
            <div>
              <label
                htmlFor="field-city"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Cidade
              </label>
              <input
                id="field-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex: Uberlândia"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            {/* Rua/Avenida */}
            <div>
              <label
                htmlFor="field-street"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Rua/Avenida
              </label>
              <input
                id="field-street"
                type="text"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Ex: Av. Floriano Peixoto"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            {/* Número e Bairro */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="field-number"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Número
                </label>
                <input
                  id="field-number"
                  type="text"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  placeholder="Ex: 150"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>
              <div>
                <label
                  htmlFor="field-neighborhood"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Bairro
                </label>
                <input
                  id="field-neighborhood"
                  type="text"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex: Centro"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            </div>

            {(equipmentModel || notes) && (
              <div className="space-y-3 pt-1">
                {equipmentModel && (
                  <div>
                    <label
                      htmlFor="field-model"
                      className="block text-sm font-semibold text-slate-800 mb-1.5"
                    >
                      Modelo selecionado
                    </label>
                    <input
                      id="field-model"
                      type="text"
                      value={equipmentModel}
                      onChange={(e) => setEquipmentModel(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                )}
                <div>
                  <label
                    htmlFor="field-notes"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Observações para o técnico
                  </label>
                  <textarea
                    id="field-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full p-3 rounded-lg border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
              </div>
            )}

                </div>

            <label className="flex items-start gap-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
              <input
                type="checkbox"
                checked={privacyConsent}
                onChange={(event) => setPrivacyConsent(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#0B3B75]"
              />
              <span>
                Li o <a href="/privacidade" target="_blank" rel="noreferrer" className="font-semibold text-[#0B3B75] underline underline-offset-2">Aviso de Privacidade</a> e estou ciente do uso dos dados para analisar esta solicitação e entrar em contato.
              </span>
            </label>

            {formError && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 px-6 text-sm sm:text-base font-semibold text-white bg-[#0B3B75] hover:bg-[#092E5C] rounded-lg transition-colors cursor-pointer disabled:opacity-60 mt-2"
            >
              {submitting ? 'Enviando...' : 'Solicitar contato do técnico'}
            </button>
              </>
            ) : null}
          </form>

          {/* Clean Customer Confirmation (no internal company/Google admin controls) */}
          {confirmation && (
            <div className="mt-6 p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  {confirmation.requestType === 'priority_quote'
                    ? 'Prioritário recebido · horário bloqueado por até 15 min'
                    : 'Solicitação recebida · aguardando confirmação'}
                </p>
                <h3 className="font-display text-base font-bold text-[#0B172A] mt-0.5">
                  {confirmation.service} — {formatDateBR(confirmation.date)} às{' '}
                  {confirmation.startTime}
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {confirmation.requestType === 'priority_quote'
                    ? 'O técnico tem até 15 minutos para analisar o pedido. Se solicitar o sinal de R$ 75,00, você terá um novo prazo de 30 minutos para confirmar o pagamento pelo canal combinado. Se qualquer prazo vencer, o pedido será cancelado e o horário liberado.'
                    : 'O técnico entrará em contato pelo telefone informado para confirmar o atendimento.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {confirmation.requestType !== 'priority_quote' && <button
                  type="button"
                  onClick={() => handleDownloadIcs(confirmation)}
                  className="inline-flex items-center gap-2 h-[42px] px-4 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Salvar na Minha Agenda (.ics)</span>
                </button>}

                <a
                  href={buildWhatsAppLink(
                    BUSINESS_INFO.whatsappRaw,
                    `Olá ${BUSINESS_INFO.brandName}! Solicitei ${confirmation.requestType === 'priority_quote' ? 'um orçamento prioritário' : 'contato técnico'} para ${confirmation.service} no dia ${formatDateBR(
                      confirmation.date
                    )} às ${confirmation.startTime}. Endereço: ${formatAddressLine()}. Nome: ${name}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 h-[42px] px-4 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Enviar no WhatsApp</span>
                </a>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
};
