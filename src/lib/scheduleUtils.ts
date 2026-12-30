import type { Appointment, GoogleBusyBlock, TimeSlotOption } from '../types/hvac';

export function getTodayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatCepMask(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function formatPhoneMask(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

/**
 * Generates candidate 30-min start times inside the configured workday.
 * Enforces:
 * - Configured execution duration per service
 * - 15 to 30 minutes travel buffer before & after existing visits / Google Calendar busy events
 * - Minimum lead time for today so past hours on the current day cannot be booked
 */
export function computeDaySlots(
  dateIso: string,
  dayAppointments: Appointment[],
  googleBusyBlocks: GoogleBusyBlock[],
  travelBufferMinutes: number,
  durationMinutes: number,
  workdayStartMinutes = 8 * 60,
  workdayEndMinutes = 18 * 60
): TimeSlotOption[] {
  const safeBuffer = Math.min(30, Math.max(15, travelBufferMinutes));
  const todayIso = getTodayLocalISO();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const slots: TimeSlotOption[] = [];

  const latestStartMinutes = workdayEndMinutes - durationMinutes;
  for (let startMin = workdayStartMinutes; startMin <= latestStartMinutes; startMin += 30) {
    const endMin = startMin + durationMinutes;
    const startTime = minutesToTime(startMin);
    const endTime = minutesToTime(endMin);

    if (dateIso === todayIso && startMin <= nowMinutes + 30) {
      slots.push({
        startTime,
        endTime,
        available: false,
        reason: 'Horário já encerrado para hoje',
      });
      continue;
    }

    let conflictReason: string | undefined;

    for (const appt of dayAppointments) {
      const exStart = timeToMinutes(appt.startTime);
      const exEnd = exStart + appt.durationMinutes;
      const effectiveBuffer = Math.max(safeBuffer, appt.travelBufferMinutes);

      if (startMin < exEnd + effectiveBuffer && endMin + effectiveBuffer > exStart) {
        if (startMin < exEnd && endMin > exStart) {
          conflictReason = `Ocupado (${appt.startTime}–${appt.endTime})`;
        } else {
          conflictReason = `Deslocamento técnico (${effectiveBuffer} min)`;
        }
        break;
      }
    }

    if (!conflictReason) {
      for (const gBlock of googleBusyBlocks) {
        if (startMin < gBlock.endMinutes + safeBuffer && endMin + safeBuffer > gBlock.startMinutes) {
          if (startMin < gBlock.endMinutes && endMin > gBlock.startMinutes) {
            conflictReason = `Google Agenda ocupado (${minutesToTime(gBlock.startMinutes)}–${minutesToTime(gBlock.endMinutes)})`;
          } else {
            conflictReason = `Deslocamento pós Google Agenda (${safeBuffer} min)`;
          }
          break;
        }
      }
    }

    slots.push({
      startTime,
      endTime,
      available: !conflictReason,
      reason: conflictReason,
    });
  }

  return slots;
}

export function buildIcsContent(appt: Appointment): string {
  const dateCompact = appt.date.replace(/-/g, '');
  const startCompact = `${appt.startTime.replace(':', '')}00`;
  const endCompact = `${appt.endTime.replace(':', '')}00`;
  const aptInfo =
    appt.locationType === 'Apartamento'
      ? ` - Apto ${appt.apartmentNumber} / ${appt.block}`
      : '';
  const location = `${appt.street}, ${appt.number}${aptInfo} - ${appt.neighborhood}, ${appt.city}/${appt.state} - CEP ${appt.cep}`;
  const description = [
    `Serviço: ${appt.service}`,
    `Cliente: ${appt.name} (${appt.phone})`,
    appt.equipmentModel ? `Equipamento: ${appt.equipmentModel}` : '',
    `Duração prevista: 2h (+${appt.travelBufferMinutes} min deslocamento)`,
    appt.notes ? `Observações: ${appt.notes}` : '',
  ]
    .filter(Boolean)
    .join('\\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Infinity AR//Agendamento//PT-BR',
    'BEGIN:VEVENT',
    `UID:${appt.id}@infinityar.com.br`,
    `DTSTART:${dateCompact}T${startCompact}`,
    `DTEND:${dateCompact}T${endCompact}`,
    `SUMMARY:${appt.service} - ${appt.name}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function buildWhatsAppLink(whatsappRaw: string, message: string): string {
  return `https://wa.me/${whatsappRaw}?text=${encodeURIComponent(message)}`;
}
