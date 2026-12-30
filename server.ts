import crypto from 'crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Private company configuration loaded strictly from .env (never exposed on public customer routes)
const ENV_TECHNICIAN_EMAIL =
  process.env.TECHNICIAN_EMAIL?.trim() || 'marcelomederi11@gmail.com';
const ENV_ADMIN_EMAILS = (
  process.env.ADMIN_EMAILS?.trim() || ENV_TECHNICIAN_EMAIL
)
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
const ENV_CALENDAR_ID = process.env.GOOGLE_CALENDAR_ID?.trim() || 'primary';
const ENV_SERVICE_DURATION = Math.max(
  30,
  Number(process.env.SERVICE_DURATION_MINUTES) || 120
);
const ENV_TRAVEL_BUFFER = Math.min(
  30,
  Math.max(15, Number(process.env.TRAVEL_BUFFER_MINUTES) || 30)
);
const ENV_RETENTION_DAYS = Math.max(
  30,
  Math.min(365, Number(process.env.PENDING_REQUEST_RETENTION_DAYS) || 90)
);
const WORKDAY_START_MINUTES = 8 * 60;
const WORKDAY_END_MINUTES = 18 * 60;
const SLOT_INTERVAL_MINUTES = 30;
const PRIORITY_REVIEW_MINUTES = 15;
const PRIORITY_SIGNAL_MINUTES = 30;
const PRIORITY_TOTAL_AMOUNT = 150;
const PRIORITY_SIGNAL_AMOUNT = 75;
const ENV_BUSINESS_TIMEZONE = process.env.BUSINESS_TIMEZONE?.trim() || 'America/Sao_Paulo';
const GOOGLE_API_TIMEOUT_MS = 10_000;
const ENV_SA_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || '';
const ENV_SA_KEY = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').replace(
  /\\n/g,
  '\n'
);

interface StoredAppointment {
  id: string;
  status: 'pending' | 'contracted' | 'completed' | 'cancelled';
  requestType?: 'standard' | 'priority_quote';
  priorityStatus?: 'requested' | 'awaiting_signal' | 'confirmed' | 'expired';
  priorityConflictAtRequest?: boolean;
  priorityTermsAcceptedAt?: string;
  priorityReviewExpiresAt?: string;
  priorityHoldExpiresAt?: string;
  priorityTotalAmount?: number;
  prioritySignalAmount?: number;
  prioritySignalRequestedAt?: string;
  prioritySignalConfirmedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  statusHistory?: Array<{
    field: 'status' | 'priorityStatus';
    from: string;
    to: string;
    changedAt: string;
    changedBy: string;
  }>;
  privacyConsentAt: string;
  service: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  travelBufferMinutes: number;
  name: string;
  phone: string;
  clientEmail?: string;
  cep: string;
  locationType: 'Casa' | 'Apartamento' | 'Empresa';
  companyName?: string;
  reference?: string;
  apartmentNumber?: string;
  block?: string;
  city: string;
  state: string;
  street: string;
  number: string;
  neighborhood: string;
  notes?: string;
  equipmentModel?: string;
  technicianEmail: string;
  googleEventId?: string;
  googleEventLink?: string;
  emailSentViaGmail?: boolean;
  idempotencyKey?: string;
  createdAt: string;
}

interface BusyInterval {
  startMinutes: number;
  endMinutes: number;
}

interface CalendarEventResource {
  id: string;
  summary?: string;
  htmlLink?: string;
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  location?: string;
  description?: string;
  extendedProperties?: { private?: Record<string, string> };
}

let cachedServiceAccountToken: { token: string; expiresAt: number } | null = null;
let calendarBookingQueue: Promise<void> = Promise.resolve();

async function withCalendarBookingLock<T>(operation: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const previous = calendarBookingQueue;
  calendarBookingQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

function normalizeRequestText(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getServiceAccountAccessToken(): Promise<string | null> {
  if (!ENV_SA_EMAIL || !ENV_SA_KEY) return null;
  if (
    cachedServiceAccountToken &&
    Date.now() < cachedServiceAccountToken.expiresAt - 60_000
  ) {
    return cachedServiceAccountToken.token;
  }

  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claimSet = base64UrlEncode(
      JSON.stringify({
        iss: ENV_SA_EMAIL,
        scope: 'https://www.googleapis.com/auth/calendar.events',
        aud: 'https://oauth2.googleapis.com/token',
        exp: nowSec + 3600,
        iat: nowSec,
      })
    );
    const signatureInput = `${header}.${claimSet}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signatureInput);
    const signature = base64UrlEncode(signer.sign(ENV_SA_KEY));
    const assertion = `${signatureInput}.${signature}`;

    const tokenRes = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });

    if (!tokenRes.ok) return null;
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!tokenData.access_token) return null;

    cachedServiceAccountToken = {
      token: tokenData.access_token,
      expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
    };
    return cachedServiceAccountToken.token;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  input: string | URL | globalThis.Request,
  init?: RequestInit,
  timeoutMs = GOOGLE_API_TIMEOUT_MS
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function getZonedParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function getTimezoneOffsetMinutesForDate(
  dateIso: string,
  timeHHMM: string,
  timeZone: string
): number {
  const [year, month, day] = dateIso.split('-').map(Number);
  const [hour, minute] = timeHHMM.split(':').map(Number);
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  let offsetMinutes = 0;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const zoned = getZonedParts(new Date(naiveUtcMs - offsetMinutes * 60_000), timeZone);
    const zonedAsUtcMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      0
    );
    offsetMinutes = Math.round((zonedAsUtcMs - naiveUtcMs) / 60_000);
  }

  return offsetMinutes;
}

function getBusinessLocalNow(): {
  todayIso: string;
  nowMinutes: number;
} {
  const zoned = getZonedParts(new Date(), ENV_BUSINESS_TIMEZONE);
  return {
    todayIso: `${zoned.year}-${String(zoned.month).padStart(2, '0')}-${String(zoned.day).padStart(2, '0')}`,
    nowMinutes: zoned.hour * 60 + zoned.minute,
  };
}

function getBusinessDayRange(dateIso: string): { startUtcMs: number; endUtcMs: number } {
  const [year, month, day] = dateIso.split('-').map(Number);
  const startOffset = getTimezoneOffsetMinutesForDate(dateIso, '00:00', ENV_BUSINESS_TIMEZONE);
  const nextDate = addDaysISO(dateIso, 1);
  const nextOffset = getTimezoneOffsetMinutesForDate(nextDate, '00:00', ENV_BUSINESS_TIMEZONE);
  return {
    startUtcMs: Date.UTC(year, month - 1, day, 0, 0, 0) - startOffset * 60_000,
    endUtcMs: Date.UTC(
      Number(nextDate.slice(0, 4)),
      Number(nextDate.slice(5, 7)) - 1,
      Number(nextDate.slice(8, 10)),
      0,
      0,
      0
    ) - nextOffset * 60_000,
  };
}

function addDaysISO(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getTimezoneOffsetStringForDate(
  dateIso: string,
  timeHHMM: string,
  timeZone: string
): string {
  const offsetMin = getTimezoneOffsetMinutesForDate(dateIso, timeHHMM, timeZone);
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = String(Math.floor(absMin / 60)).padStart(2, '0');
  const offM = String(absMin % 60).padStart(2, '0');
  return `${dateIso}T${timeHHMM}:00${sign}${offH}:${offM}`;
}

async function fetchGoogleCalendarBusyOnBackend(
  accessToken: string | null,
  calendarId: string,
  dateIso: string,
  ignoreEventId?: string
): Promise<{ synced: boolean; blocks: BusyInterval[] }> {
  if (!accessToken) {
    return { synced: false, blocks: [] };
  }

  const { startUtcMs: dayStartUtcMs, endUtcMs: dayEndUtcMs } = getBusinessDayRange(dateIso);

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: new Date(dayStartUtcMs).toISOString(),
    timeMax: new Date(dayEndUtcMs).toISOString(),
  });

  try {
    const res = await fetchWithTimeout(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        calendarId || 'primary'
      )}/events?${params.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!res.ok) {
      const errorData = (await res.json().catch(() => null)) as {
        error?: { status?: string; message?: string };
      } | null;
      console.warn('Google Calendar events request rejected.', {
        status: res.status,
        reason: errorData?.error?.status,
        message: errorData?.error?.message?.slice(0, 200),
      });
      return { synced: false, blocks: [] };
    }

    const data = (await res.json()) as {
      items?: Array<{
        id?: string;
        status?: string;
        transparency?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
    };

    const blocks: BusyInterval[] = [];
    for (const item of data.items || []) {
      if (item.id === ignoreEventId || item.status === 'cancelled' || item.transparency === 'transparent') {
        continue;
      }

      if (item.start?.dateTime && item.end?.dateTime) {
        const sMs = new Date(item.start.dateTime).getTime();
        const eMs = new Date(item.end.dateTime).getTime();
        const startMinutes = Math.max(0, Math.floor((sMs - dayStartUtcMs) / 60_000));
        const endMinutes = Math.min(1440, Math.ceil((eMs - dayStartUtcMs) / 60_000));
        if (endMinutes > startMinutes) {
          blocks.push({ startMinutes, endMinutes });
        }
      } else if (item.start?.date && item.end?.date) {
        if (dateIso >= item.start.date && dateIso < item.end.date) {
          blocks.push({ startMinutes: 0, endMinutes: 1440 });
        }
      }
    }

    return { synced: true, blocks };
  } catch (error) {
    console.warn(
      'Google Calendar events request failed.',
      error instanceof Error ? error.message : 'Unknown error'
    );
    return { synced: false, blocks: [] };
  }
}

async function listCalendarRequestEvents(
  accessToken: string,
  timeMin: string,
  timeMax: string
): Promise<CalendarEventResource[]> {
  const events: CalendarEventResource[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '2500',
      timeMin,
      timeMax,
      privateExtendedProperty: 'infinityRequest=true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const response = await fetchWithTimeout(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        ENV_CALENDAR_ID
      )}/events?${params.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!response.ok) {
      throw new Error('Falha ao consultar solicitações no Google Agenda.');
    }

    const data = (await response.json()) as {
      items?: CalendarEventResource[];
      nextPageToken?: string;
    };
    events.push(...(data.items || []));
    pageToken = data.nextPageToken;
  } while (pageToken);

  return events;
}

async function releaseExpiredPriorityHolds(): Promise<void> {
  try {
    const accessToken = await getServiceAccountAccessToken();
    if (!accessToken) return;
    const now = Date.now();
    const events = await listCalendarRequestEvents(
      accessToken,
      new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
      new Date(now + 32 * 24 * 60 * 60 * 1000).toISOString()
    );
    for (const event of events) {
      const privateData = event.extendedProperties?.private;
      const deadline = privateData?.priorityStatus === 'requested'
        ? privateData.priorityReviewExpiresAt
        : privateData?.priorityStatus === 'awaiting_signal'
          ? privateData.priorityHoldExpiresAt
          : undefined;
      if (!event.id || privateData?.status === 'cancelled' || privateData?.requestType !== 'priority_quote' || !deadline || Date.parse(deadline) > now) continue;
      await withCalendarBookingLock(async () => {
        const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(ENV_CALENDAR_ID)}/events/${encodeURIComponent(event.id)}`;
        const currentResponse = await fetchWithTimeout(eventUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!currentResponse.ok) return;
        const currentEvent = (await currentResponse.json()) as CalendarEventResource;
        const currentPrivate = currentEvent.extendedProperties?.private;
        const currentDeadline = currentPrivate?.priorityStatus === 'requested'
          ? currentPrivate.priorityReviewExpiresAt
          : currentPrivate?.priorityStatus === 'awaiting_signal'
            ? currentPrivate.priorityHoldExpiresAt
            : undefined;
        if (
          currentPrivate?.requestType !== 'priority_quote' ||
          currentPrivate.status === 'cancelled' ||
          !currentDeadline ||
          Date.parse(currentDeadline) > Date.now()
        ) return;

        const deleteResponse = await fetchWithTimeout(eventUrl, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!deleteResponse.ok && deleteResponse.status !== 404 && deleteResponse.status !== 410) {
          console.warn('Expired priority hold could not be removed from Calendar.', {
            eventId: event.id,
            status: deleteResponse.status,
          });
        }
      });
    }
  } catch {
    console.warn('Priority hold cleanup failed.');
  }
}

async function findCalendarEventByIdempotencyKey(
  accessToken: string,
  idempotencyKey: string,
  dateIso: string
): Promise<CalendarEventResource | null> {
  const { startUtcMs, endUtcMs } = getBusinessDayRange(dateIso);
  const params = new URLSearchParams({
    singleEvents: 'true',
    maxResults: '10',
    timeMin: new Date(startUtcMs).toISOString(),
    timeMax: new Date(endUtcMs).toISOString(),
    privateExtendedProperty: `idempotencyKey=${idempotencyKey}`,
  });
  const response = await fetchWithTimeout(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      ENV_CALENDAR_ID
    )}/events?${params.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!response.ok) {
    throw new Error('Falha ao consultar a idempotência no Google Agenda.');
  }
  const data = (await response.json()) as { items?: CalendarEventResource[] };
  return data.items?.[0] || null;
}

async function purgeExpiredPendingRequests(): Promise<void> {
  try {
    const accessToken = await getServiceAccountAccessToken();
    if (!accessToken) return;

    const cutoff = Date.now() - ENV_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    let pageToken: string | undefined;
    const expiredEventIds: string[] = [];

    do {
      const params = new URLSearchParams({
        singleEvents: 'true',
        maxResults: '2500',
        timeMax: new Date().toISOString(),
        privateExtendedProperty: 'infinityRequest=true',
      });
      if (pageToken) params.set('pageToken', pageToken);

      const listResponse = await fetchWithTimeout(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          ENV_CALENDAR_ID
        )}/events?${params.toString()}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!listResponse.ok) return;

      const data = (await listResponse.json()) as {
        items?: CalendarEventResource[];
        nextPageToken?: string;
      };
      for (const event of data.items || []) {
        const privateData = event.extendedProperties?.private;
        const retentionDate = privateData?.status === 'cancelled'
          ? privateData.cancelledAt || privateData.createdAt
          : privateData?.createdAt;
        if (
          !event.id ||
          (privateData?.status !== 'pending' && privateData?.status !== 'cancelled') ||
          !retentionDate ||
          Date.parse(retentionDate) >= cutoff
        ) {
          continue;
        }

        expiredEventIds.push(event.id);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    for (const eventId of expiredEventIds) {
      const deleteResponse = await fetchWithTimeout(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          ENV_CALENDAR_ID
        )}/events/${encodeURIComponent(eventId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!deleteResponse.ok && deleteResponse.status !== 404 && deleteResponse.status !== 410) {
        console.warn('Pending Calendar request cleanup failed.');
      }
    }
  } catch {
    console.warn('Pending Calendar request cleanup failed.');
  }
}

function calendarEventToAppointment(event: CalendarEventResource): StoredAppointment | null {
  const privateData = event.extendedProperties?.private;
  const start = event.start?.dateTime;
  const end = event.end?.dateTime;
  if (
    privateData?.infinityRequest !== 'true' ||
    !start ||
    !end ||
    !privateData.service ||
    (!privateData.name && privateData.status !== 'cancelled')
  ) {
    return null;
  }

  return {
    id: event.id,
    status: privateData.status === 'contracted' || privateData.status === 'completed' || privateData.status === 'cancelled'
      ? privateData.status
      : 'pending',
    requestType: privateData.requestType === 'priority_quote' ? 'priority_quote' : 'standard',
    priorityStatus:
      privateData.requestType === 'priority_quote'
        ? privateData.priorityStatus === 'confirmed'
          ? 'confirmed'
          : privateData.priorityStatus === 'awaiting_signal'
            ? 'awaiting_signal'
            : privateData.priorityStatus === 'expired'
              ? 'expired'
            : 'requested'
        : undefined,
    priorityConflictAtRequest: privateData.priorityConflictAtRequest === 'true',
    priorityTermsAcceptedAt: privateData.priorityTermsAcceptedAt || undefined,
    priorityReviewExpiresAt: privateData.priorityReviewExpiresAt || undefined,
    priorityHoldExpiresAt: privateData.priorityHoldExpiresAt || undefined,
    priorityTotalAmount: Number(privateData.priorityTotalAmount) || (privateData.requestType === 'priority_quote' ? PRIORITY_TOTAL_AMOUNT : undefined),
    prioritySignalAmount: Number(privateData.prioritySignalAmount) || (privateData.requestType === 'priority_quote' ? PRIORITY_SIGNAL_AMOUNT : undefined),
    prioritySignalRequestedAt: privateData.prioritySignalRequestedAt || undefined,
    prioritySignalConfirmedAt: privateData.prioritySignalConfirmedAt || undefined,
    completedAt: privateData.completedAt || undefined,
    cancelledAt: privateData.cancelledAt || undefined,
    statusHistory: (() => {
      try {
        const history = JSON.parse(privateData.statusHistory || '[]') as unknown;
        return Array.isArray(history) ? history.slice(-5) as StoredAppointment['statusHistory'] : [];
      } catch {
        return [];
      }
    })(),
    privacyConsentAt: privateData.privacyConsentAt || '',
    service: privateData.service,
    date: start.slice(0, 10),
    startTime: start.slice(11, 16),
    endTime: end.slice(11, 16),
    durationMinutes: Number(privateData.durationMinutes) || ENV_SERVICE_DURATION,
    travelBufferMinutes: Number(privateData.travelBufferMinutes) || ENV_TRAVEL_BUFFER,
    name: privateData.name || 'Dados pessoais removidos após cancelamento',
    phone: privateData.phone || '',
    cep: privateData.cep || '',
    locationType: (privateData.locationType as StoredAppointment['locationType']) || 'Casa',
    companyName: privateData.companyName || undefined,
    reference: privateData.reference || undefined,
    apartmentNumber: privateData.apartmentNumber || undefined,
    block: privateData.block || undefined,
    city: privateData.city || '',
    state: privateData.state || 'MG',
    street: privateData.street || '',
    number: privateData.number || '',
    neighborhood: privateData.neighborhood || '',
    notes: privateData.notes || '',
    equipmentModel: privateData.equipmentModel || '',
    technicianEmail: ENV_TECHNICIAN_EMAIL,
    googleEventId: event.id,
    googleEventLink: event.htmlLink || '',
    emailSentViaGmail: privateData.emailSentViaGmail === 'true',
    idempotencyKey: privateData.idempotencyKey || undefined,
    createdAt: privateData.createdAt || '',
  };
}

function recordStatusChange(
  privateData: Record<string, string>,
  field: 'status' | 'priorityStatus',
  from: string,
  to: string,
  changedBy: string
): void {
  let history: NonNullable<StoredAppointment['statusHistory']> = [];
  try {
    const parsed = JSON.parse(privateData.statusHistory || '[]') as unknown;
    if (Array.isArray(parsed)) history = parsed as NonNullable<StoredAppointment['statusHistory']>;
  } catch {
    // Ignore malformed legacy audit metadata and start a clean history.
  }
  history.push({ field, from, to, changedAt: new Date().toISOString(), changedBy });
  privateData.statusHistory = JSON.stringify(history.slice(-5));
}

async function createCalendarEventWithServiceAccount(
  appt: StoredAppointment
): Promise<{ eventId: string; htmlLink: string } | null> {
  const saToken = await getServiceAccountAccessToken();
  if (!saToken) return null;

  const aptPart =
    appt.locationType === 'Apartamento'
      ? ` — Apto ${appt.apartmentNumber}, ${appt.block}`
      : '';
  const fullLocation = `${appt.street}, ${appt.number}${aptPart}, ${appt.neighborhood}, ${appt.city} - ${appt.state}, CEP ${appt.cep}`;
  const calendarTitle = [appt.name, appt.companyName]
    .filter(Boolean)
    .join(' · ');

  const isPriorityQuote = appt.requestType === 'priority_quote';
  const descriptionLines = [
    isPriorityQuote
      ? 'ORÇAMENTO PRIORITÁRIO — horário retido por até 15 minutos para análise do técnico'
      : 'Solicitação de contato técnico — pendente de confirmação',
    isPriorityQuote
      ? `Valor informado: R$ ${PRIORITY_TOTAL_AMOUNT.toFixed(2).replace('.', ',')}; sinal solicitado pelo técnico: R$ ${PRIORITY_SIGNAL_AMOUNT.toFixed(2).replace('.', ',')}. Se solicitado, começa um prazo de ${PRIORITY_SIGNAL_MINUTES} minutos para confirmação manual do pagamento. O sistema não processa nem detecta pagamentos.`
      : '',
    `Serviço: ${appt.service}`,
    `Cliente: ${appt.name}`,
    `WhatsApp: ${appt.phone}`,
    `Tipo de Local: ${appt.locationType}${aptPart}`,
    appt.companyName ? `Empresa: ${appt.companyName}` : '',
    appt.reference ? `Referência: ${appt.reference}` : '',
    `CEP: ${appt.cep}`,
    `Endereço: ${fullLocation}`,
    appt.equipmentModel ? `Equipamento / Modelo: ${appt.equipmentModel}` : '',
    appt.notes ? `Observações: ${appt.notes}` : '',
  ].filter(Boolean);

  try {
    const res = await fetchWithTimeout(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        ENV_CALENDAR_ID
      )}/events`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${saToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: isPriorityQuote
            ? `[PRIORITÁRIO — AGUARDANDO ANÁLISE (15 MIN)] ${appt.service} — ${calendarTitle}`
            : `[PENDENTE] ${appt.service} — ${calendarTitle}`,
          location: fullLocation,
          description: descriptionLines.join('\n'),
          visibility: 'private',
          transparency: 'opaque',
          extendedProperties: {
            private: {
              infinityRequest: 'true',
              status: appt.status,
              requestType: appt.requestType || 'standard',
              priorityStatus: appt.priorityStatus || '',
              priorityConflictAtRequest: String(appt.priorityConflictAtRequest || false),
              priorityTermsAcceptedAt: appt.priorityTermsAcceptedAt || '',
              priorityReviewExpiresAt: appt.priorityReviewExpiresAt || '',
              priorityTotalAmount: isPriorityQuote ? String(PRIORITY_TOTAL_AMOUNT) : '',
              prioritySignalAmount: isPriorityQuote ? String(PRIORITY_SIGNAL_AMOUNT) : '',
              prioritySignalRequestedAt: '',
              prioritySignalConfirmedAt: '',
              completedAt: '',
              privacyConsentAt: appt.privacyConsentAt,
              service: appt.service,
              name: appt.name,
              phone: appt.phone,
              cep: appt.cep,
              locationType: appt.locationType,
              companyName: appt.companyName || '',
              reference: appt.reference || '',
              apartmentNumber: appt.apartmentNumber || '',
              block: appt.block || '',
              city: appt.city,
              state: appt.state,
              street: appt.street,
              number: appt.number,
              neighborhood: appt.neighborhood,
              equipmentModel: appt.equipmentModel || '',
              notes: appt.notes || '',
              durationMinutes: String(appt.durationMinutes),
              travelBufferMinutes: String(appt.travelBufferMinutes),
              idempotencyKey: appt.idempotencyKey || '',
              createdAt: appt.createdAt,
              emailSentViaGmail: 'false',
            },
          },
          start: {
            dateTime: getTimezoneOffsetStringForDate(
              appt.date,
              appt.startTime,
              ENV_BUSINESS_TIMEZONE
            ),
          },
          end: {
            dateTime: getTimezoneOffsetStringForDate(
              appt.date,
              appt.endTime,
              ENV_BUSINESS_TIMEZONE
            ),
          },
        }),
      }
    );

    if (!res.ok) {
      console.warn('Google Calendar event creation rejected.', {
        status: res.status,
        idempotencyKey: appt.idempotencyKey,
      });
      return null;
    }
    const data = (await res.json()) as { id?: string; htmlLink?: string };
    if (!data.id) return null;
    return { eventId: data.id, htmlLink: data.htmlLink || '' };
  } catch (error) {
    console.warn('Google Calendar event creation failed.', {
      reason: error instanceof Error ? error.message : 'Unknown error',
      idempotencyKey: appt.idempotencyKey,
    });
    return null;
  }
}

async function verifyAdminRequest(
  req: Request
): Promise<{ authorized: boolean; email?: string; accessToken?: string; error?: string }> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return { authorized: false, error: 'Autenticação administrativa necessária.' };
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return { authorized: false, error: 'Token de acesso inválido.' };
  }

  try {
    const res = await fetchWithTimeout('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return { authorized: false, error: 'Sessão Google expirada ou inválida.' };
    }
    const userInfo = (await res.json()) as {
      email?: string;
      email_verified?: boolean;
    };
    const email = (userInfo.email || '').toLowerCase();
    if (!email || !userInfo.email_verified) {
      return { authorized: false, error: 'Conta Google sem e-mail verificado.' };
    }
    if (!ENV_ADMIN_EMAILS.includes(email)) {
      return {
        authorized: false,
        email,
        error: 'Esta conta não tem permissão para acessar o painel da Infinity AR.',
      };
    }
    return { authorized: true, email, accessToken: token };
  } catch {
    return { authorized: false, error: 'Falha ao validar acesso com o Google.' };
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '16kb' }));
  // Admin responses contain customer and appointment data; never retain them in HTTP caches.
  app.use('/api/admin', (_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  const publicLookupLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const appointmentLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitas solicitações. Aguarde alguns minutos e tente novamente.' },
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Public CEP lookup
  app.get('/api/cep/:cep', publicLookupLimiter, async (req: Request, res: Response) => {
    const rawCep = String(req.params.cep || '').replace(/\D/g, '');
    if (rawCep.length !== 8) {
      res.status(400).json({ error: 'CEP inválido. Informe exatamente 8 dígitos.' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const response = await fetch(`https://viacep.com.br/ws/${rawCep}/json/`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        res.status(502).json({ error: 'Não foi possível consultar o serviço de CEP.' });
        return;
      }

      const data = (await response.json()) as {
        erro?: boolean;
        cep?: string;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
      };

      if (data.erro) {
        res.status(404).json({ error: 'CEP não encontrado na base dos Correios.' });
        return;
      }

      res.json({
        cep: data.cep || `${rawCep.slice(0, 5)}-${rawCep.slice(5)}`,
        street: data.logradouro || '',
        neighborhood: data.bairro || '',
        city: data.localidade || '',
        state: data.uf || '',
      });
    } catch {
      res.status(504).json({ error: 'Tempo esgotado ao buscar o CEP. Preencha o endereço manualmente.' });
    }
  });

  // Public available slots endpoint: reads schedule + Google Calendar (Service Account or cached company busy intervals)
  // Never exposes company emails, calendar IDs, or client details.
  app.get('/api/available-slots', publicLookupLimiter, async (req: Request, res: Response) => {
    const { todayIso, nowMinutes } = getBusinessLocalNow();
    const maxDate = addDaysISO(todayIso, 30);
    const dateParam = typeof req.query.date === 'string' ? req.query.date : todayIso;

    if (dateParam < todayIso || dateParam > maxDate) {
      res.json({ date: dateParam, slots: [] });
      return;
    }

    const saToken = await getServiceAccountAccessToken();
    if (!saToken) {
      res.status(503).json({ error: 'Agenda Google indisponível. Tente novamente mais tarde.' });
      return;
    }
    const liveGoogle = await fetchGoogleCalendarBusyOnBackend(
      saToken,
      ENV_CALENDAR_ID,
      dateParam
    );
    if (!liveGoogle.synced) {
      res.status(503).json({ error: 'Não foi possível consultar a agenda. Tente novamente.' });
      return;
    }
    const googleBlocks = liveGoogle.blocks;

    const slots: Array<{ time: string; available: boolean }> = [];

    const latestStartMinutes = WORKDAY_END_MINUTES - ENV_SERVICE_DURATION;
    for (
      let startMin = WORKDAY_START_MINUTES;
      startMin <= latestStartMinutes;
      startMin += SLOT_INTERVAL_MINUTES
    ) {
      const hhmm = minutesToTime(startMin);

      if (dateParam === todayIso && startMin <= nowMinutes) {
        slots.push({ time: hhmm, available: false });
        continue;
      }

      const endMin = startMin + ENV_SERVICE_DURATION;
      let hasConflict = false;

      if (googleBlocks.length > 0) {
        for (const gBlock of googleBlocks) {
          if (
            startMin < gBlock.endMinutes + ENV_TRAVEL_BUFFER &&
            endMin + ENV_TRAVEL_BUFFER > gBlock.startMinutes
          ) {
            hasConflict = true;
            break;
          }
        }
      }

      slots.push({
        time: hhmm,
        available: !hasConflict,
      });
    }

    res.json({
      date: dateParam,
      slots,
      serviceDurationMinutes: ENV_SERVICE_DURATION,
      travelBufferMinutes: ENV_TRAVEL_BUFFER,
      workdayStartMinutes: WORKDAY_START_MINUTES,
      workdayEndMinutes: WORKDAY_END_MINUTES,
    });
  });

  // Public booking/quote submission: validates 30-day window, Apt/Block, 2h+travel buffer conflict,
  // and communicates directly with .env Google Service Account / Webhook when configured.
  app.post('/api/appointments', appointmentLimiter, async (req: Request, res: Response) => {
    const body = req.body as Partial<StoredAppointment> & {
      privacyConsent?: boolean;
      priorityTermsAccepted?: boolean;
      website?: string;
    };
    if (body.requestType !== undefined && body.requestType !== 'standard' && body.requestType !== 'priority_quote') {
      res.status(400).json({ error: 'Tipo de solicitação inválido.' });
      return;
    }
    const requestType = body.requestType === 'priority_quote' ? 'priority_quote' : 'standard';
    if (requestType === 'priority_quote' && body.priorityTermsAccepted !== true) {
      res.status(400).json({ error: 'Confirme as condições informadas para o orçamento prioritário.' });
      return;
    }
    if (typeof body.website === 'string' && body.website.trim()) {
      res.status(400).json({ error: 'Não foi possível registrar a solicitação.' });
      return;
    }
    if (body.privacyConsent !== true) {
      res.status(400).json({ error: 'Leia e aceite o aviso de privacidade para continuar.' });
      return;
    }

    const { todayIso, nowMinutes } = getBusinessLocalNow();
    const maxDate = addDaysISO(todayIso, 30);

    if (
      typeof body.service !== 'string' ||
      typeof body.date !== 'string' ||
      typeof body.startTime !== 'string' ||
      typeof body.name !== 'string' ||
      typeof body.phone !== 'string' ||
      typeof body.cep !== 'string' ||
      !body.service.trim() ||
      !body.date.trim() ||
      !body.startTime.trim() ||
      !body.name.trim() ||
      !body.phone.trim() ||
      !body.cep.trim()
    ) {
      res.status(400).json({ error: 'Preencha todos os campos obrigatórios.' });
      return;
    }

    const dateCheck = new Date(`${body.date}T12:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      Number.isNaN(dateCheck.getTime()) ||
      dateCheck.toISOString().slice(0, 10) !== body.date
    ) {
      res.status(400).json({ error: 'Data inválida.' });
      return;
    }

    const boundedFields: Array<[unknown, number]> = [
      [body.service, 100],
      [body.name, 120],
      [body.phone, 24],
      [body.cep, 10],
      [body.companyName, 120],
      [body.reference, 180],
      [body.city, 100],
      [body.state, 2],
      [body.street, 120],
      [body.number, 20],
      [body.neighborhood, 100],
      [body.apartmentNumber, 30],
      [body.block, 40],
      [body.equipmentModel, 120],
      [body.notes, 500],
    ];
    if (boundedFields.some(([value, max]) => value !== undefined && (typeof value !== 'string' || value.length > max))) {
      res.status(400).json({ error: 'Um ou mais campos excedem o tamanho permitido.' });
      return;
    }

    const phoneDigits = body.phone.replace(/\D/g, '');
    const cepDigits = body.cep.replace(/\D/g, '');
    const isValidPhone =
      phoneDigits.length === 11 ||
      (phoneDigits.length === 10 && phoneDigits[2] !== '9');
    if (!isValidPhone || cepDigits.length !== 8) {
      res.status(400).json({
        error: 'Informe um celular com 11 dígitos ou um telefone fixo com 10 dígitos, incluindo o DDD, e um CEP válido.',
      });
      return;
    }
    if (
      body.locationType !== 'Casa' &&
      body.locationType !== 'Apartamento' &&
      body.locationType !== 'Empresa'
    ) {
      res.status(400).json({ error: 'Tipo de local inválido.' });
      return;
    }

    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.startTime)) {
      res.status(400).json({ error: 'Horário inválido.' });
      return;
    }

    if (body.date < todayIso) {
      res.status(400).json({ error: 'Não é permitido agendar em data retroativa.' });
      return;
    }

    if (body.date > maxDate) {
      res.status(400).json({ error: 'O agendamento permite datas de até 30 dias a partir de hoje.' });
      return;
    }

    if (body.locationType === 'Apartamento') {
      if (!body.apartmentNumber?.trim() || !body.block?.trim()) {
        res.status(400).json({
          error: 'Para Apartamento, informe obrigatoriamente o número do apartamento e o bloco.',
        });
        return;
      }
    }

    if (body.locationType === 'Empresa' && !body.companyName?.trim()) {
      res.status(400).json({ error: 'Para Empresa, informe o nome da empresa.' });
      return;
    }

    if (!body.city?.trim() || !body.street?.trim() || !body.number?.trim() || !body.neighborhood?.trim()) {
      res.status(400).json({ error: 'Preencha o endereço completo (cidade, rua, número e bairro).' });
      return;
    }

    const newStart = timeToMinutes(body.startTime);
    const newEnd = newStart + ENV_SERVICE_DURATION;

    if (
      newStart < WORKDAY_START_MINUTES ||
      newEnd > WORKDAY_END_MINUTES ||
      newStart % SLOT_INTERVAL_MINUTES !== 0
    ) {
      res.status(400).json({
        error: `Selecione um horário entre 08:00 e ${minutesToTime(
          WORKDAY_END_MINUTES - ENV_SERVICE_DURATION
        )}.`,
      });
      return;
    }

    if (body.date === todayIso && newStart <= nowMinutes) {
      res.status(400).json({
        error: 'Este horário já passou. Selecione um horário futuro disponível.',
      });
      return;
    }

    const requestedService = body.service;
    const requestedDate = body.date;
    const requestedStartTime = body.startTime;
    const requestedName = body.name;
    const requestedPhone = body.phone;
    const requestHeaderKey = req.headers['idempotency-key'];
    const rawIdempotencyKey =
      typeof requestHeaderKey === 'string'
        ? requestHeaderKey
        : typeof body.idempotencyKey === 'string'
          ? body.idempotencyKey
          : '';
    const idempotencyKey = /^[A-Za-z0-9_-]{16,100}$/.test(rawIdempotencyKey)
      ? rawIdempotencyKey
      : crypto.randomUUID();

    const saToken = await getServiceAccountAccessToken();
    if (!saToken) {
      res.status(503).json({ error: 'Agenda Google indisponível. Sua solicitação não foi registrada.' });
      return;
    }

    try {
      await withCalendarBookingLock(async () => {

      try {
        const existingEvent = await findCalendarEventByIdempotencyKey(
          saToken,
          idempotencyKey,
          requestedDate
        );
        const existingAppointment = existingEvent
          ? calendarEventToAppointment(existingEvent)
          : null;
        if (existingAppointment) {
          res.status(200).json({
            confirmation: {
              id: existingAppointment.id,
              service: existingAppointment.service,
              date: existingAppointment.date,
              startTime: existingAppointment.startTime,
              endTime: existingAppointment.endTime,
              durationMinutes: existingAppointment.durationMinutes,
              travelBufferMinutes: existingAppointment.travelBufferMinutes,
              status: 'pending',
              requestType: existingAppointment.requestType || 'standard',
            },
          });
          return;
        }
      } catch (error) {
        console.warn('Idempotency lookup failed.', {
          reason: error instanceof Error ? error.message : 'Unknown error',
        });
        res.status(503).json({ error: 'Não foi possível confirmar a solicitação. Tente novamente.' });
        return;
      }

      const liveGoogle = await fetchGoogleCalendarBusyOnBackend(
        saToken,
        ENV_CALENDAR_ID,
        requestedDate
      );
      if (!liveGoogle.synced) {
        res.status(503).json({ error: 'Não foi possível consultar a agenda. Sua solicitação não foi registrada.' });
        return;
      }
      const googleBlocks = liveGoogle.blocks;

      const priorityConflictAtRequest = googleBlocks.some((gBlock) =>
        newStart < gBlock.endMinutes + ENV_TRAVEL_BUFFER &&
        newEnd + ENV_TRAVEL_BUFFER > gBlock.startMinutes
      );

      if (priorityConflictAtRequest) {
        res.status(409).json({
          error: 'Este horário não está disponível na agenda. Selecione outro horário.',
        });
        return;
      }

      /* Both request types create an opaque event after the live conflict check. A priority
       * request holds the slot for technician review, then for signal confirmation. */
      const createdAt = new Date().toISOString();
      const created: StoredAppointment = {
        id: crypto.randomUUID(),
        status: 'pending',
        requestType,
        priorityStatus: requestType === 'priority_quote' ? 'requested' : undefined,
        priorityConflictAtRequest: requestType === 'priority_quote' ? priorityConflictAtRequest : false,
        priorityTermsAcceptedAt: requestType === 'priority_quote' ? createdAt : undefined,
        priorityReviewExpiresAt: requestType === 'priority_quote'
          ? new Date(Date.now() + PRIORITY_REVIEW_MINUTES * 60 * 1000).toISOString()
          : undefined,
        privacyConsentAt: createdAt,
        service: normalizeRequestText(requestedService),
        date: requestedDate,
        startTime: requestedStartTime,
        endTime: minutesToTime(newEnd),
        durationMinutes: ENV_SERVICE_DURATION,
        travelBufferMinutes: ENV_TRAVEL_BUFFER,
        name: normalizeRequestText(requestedName),
        phone: requestedPhone.trim(),
        cep: `${cepDigits.slice(0, 5)}-${cepDigits.slice(5)}`,
        locationType: body.locationType || 'Casa',
        companyName: body.locationType === 'Empresa' ? normalizeRequestText(body.companyName || '') : undefined,
        reference: normalizeRequestText(body.reference || ''),
        apartmentNumber: body.locationType === 'Apartamento' ? normalizeRequestText(body.apartmentNumber || '') : undefined,
        block: body.locationType === 'Apartamento' ? normalizeRequestText(body.block || '') : undefined,
        city: normalizeRequestText(body.city || ''),
        state: normalizeRequestText(body.state || 'MG'),
        street: normalizeRequestText(body.street || ''),
        number: normalizeRequestText(body.number || ''),
        neighborhood: normalizeRequestText(body.neighborhood || ''),
        notes: normalizeRequestText(body.notes || ''),
        equipmentModel: normalizeRequestText(body.equipmentModel || ''),
        technicianEmail: ENV_TECHNICIAN_EMAIL,
        emailSentViaGmail: false,
        idempotencyKey,
        createdAt,
      };

      const saEvent = await createCalendarEventWithServiceAccount(created);
      if (!saEvent) {
        try {
          const recoveredEvent = await findCalendarEventByIdempotencyKey(
            saToken,
            idempotencyKey,
            requestedDate
          );
          const recoveredAppointment = recoveredEvent
            ? calendarEventToAppointment(recoveredEvent)
            : null;
          if (recoveredAppointment) {
            res.status(200).json({
              confirmation: {
                id: recoveredAppointment.id,
                service: recoveredAppointment.service,
                date: recoveredAppointment.date,
                startTime: recoveredAppointment.startTime,
                endTime: recoveredAppointment.endTime,
                durationMinutes: recoveredAppointment.durationMinutes,
                travelBufferMinutes: recoveredAppointment.travelBufferMinutes,
                status: 'pending',
                requestType: recoveredAppointment.requestType || 'standard',
              },
            });
            return;
          }
        } catch (error) {
          console.warn('Calendar event recovery failed.', {
            reason: error instanceof Error ? error.message : 'Unknown error',
          });
        }
        res.status(502).json({ error: 'Não foi possível registrar na agenda Google. Tente novamente.' });
        return;
      }

      res.status(201).json({
        confirmation: {
          id: saEvent.eventId,
          service: created.service,
          date: created.date,
          startTime: created.startTime,
          endTime: created.endTime,
          durationMinutes: created.durationMinutes,
          travelBufferMinutes: created.travelBufferMinutes,
          status: 'pending',
          requestType: created.requestType || 'standard',
        },
      });
      });
    } catch (error) {
      console.warn('Distributed booking lock failed.', {
        reason: error instanceof Error ? error.message : 'Unknown error',
      });
      if (!res.headersSent) {
        res.status(503).json({
          error: 'Não foi possível confirmar a disponibilidade agora. Tente novamente em alguns segundos.',
        });
      }
    }
  });

  // ============================================================================
  // Protected Company Admin Routes (/api/admin/*) — Verified via Google Account
  // ============================================================================
  app.get('/api/admin/availability-week', async (req: Request, res: Response) => {
    const auth = await verifyAdminRequest(req);
    if (!auth.authorized || !auth.accessToken) {
      res.status(403).json({ error: auth.error });
      return;
    }

    const weekStart = typeof req.query.from === 'string' ? req.query.from : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
      res.status(400).json({ error: 'Informe a data inicial da semana.' });
      return;
    }
    const [year, month, day] = weekStart.split('-').map(Number);
    const parsedWeekStart = new Date(Date.UTC(year, month - 1, day));
    if (
      parsedWeekStart.getUTCFullYear() !== year ||
      parsedWeekStart.getUTCMonth() !== month - 1 ||
      parsedWeekStart.getUTCDate() !== day
    ) {
      res.status(400).json({ error: 'A data inicial da semana é inválida.' });
      return;
    }

    const dates = Array.from({ length: 7 }, (_, index) => addDaysISO(weekStart, index));
    const today = getBusinessLocalNow().todayIso;
    const maxDate = addDaysISO(today, 30);
    const saToken = await getServiceAccountAccessToken();
    if (!saToken) {
      res.status(503).json({ error: 'Agenda Google indisponível. Verifique as credenciais do servidor.' });
      return;
    }

    try {
      const fromUtc = new Date(getBusinessDayRange(weekStart).startUtcMs).toISOString();
      const toUtc = new Date(getBusinessDayRange(dates[6]).endUtcMs).toISOString();
      const requestEvents = await listCalendarRequestEvents(auth.accessToken, fromUtc, toUtc);
      const appointments = requestEvents
        .map(calendarEventToAppointment)
        .filter((appointment): appointment is StoredAppointment => Boolean(appointment))
        .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
      const { nowMinutes } = getBusinessLocalNow();
      const days = await Promise.all(dates.map(async (date) => {
        if (date < today || date > maxDate) return { date, slots: [] };
        const liveGoogle = await fetchGoogleCalendarBusyOnBackend(saToken, ENV_CALENDAR_ID, date);
        if (!liveGoogle.synced) throw new Error(`Não foi possível consultar a agenda de ${date}.`);
        const slots: Array<{ time: string; available: boolean }> = [];
        const latestStartMinutes = WORKDAY_END_MINUTES - ENV_SERVICE_DURATION;
        for (
          let startMin = WORKDAY_START_MINUTES;
          startMin <= latestStartMinutes;
          startMin += SLOT_INTERVAL_MINUTES
        ) {
          const time = minutesToTime(startMin);
          const isPast = date === today && startMin <= nowMinutes;
          const endMin = startMin + ENV_SERVICE_DURATION;
          const hasConflict = liveGoogle.blocks.some((block) =>
            startMin < block.endMinutes + ENV_TRAVEL_BUFFER &&
            endMin + ENV_TRAVEL_BUFFER > block.startMinutes
          );
          slots.push({ time, available: !isPast && !hasConflict });
        }
        return { date, slots };
      }));

      res.json({ weekStart, appointments, days });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Falha ao consultar a disponibilidade semanal.',
      });
    }
  });

  app.get('/api/admin/overview', async (req: Request, res: Response) => {
    const auth = await verifyAdminRequest(req);
    if (!auth.authorized || !auth.accessToken) {
      res.status(403).json({ error: auth.error });
      return;
    }

    const today = getBusinessLocalNow().todayIso;
    const dateFrom = typeof req.query.from === 'string' ? req.query.from : today;
    const dateTo = typeof req.query.to === 'string' ? req.query.to : addDaysISO(today, 30);
    const validIsoDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    };
    if (
      !validIsoDate(dateFrom) ||
      !validIsoDate(dateTo) ||
      dateFrom > dateTo ||
      Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`) > 366 * 24 * 60 * 60 * 1000
    ) {
      res.status(400).json({ error: 'Informe um período válido de até 367 dias.' });
      return;
    }
    const timeMin = new Date(getBusinessDayRange(dateFrom).startUtcMs).toISOString();
    const timeMax = new Date(getBusinessDayRange(dateTo).endUtcMs).toISOString();
    const operationalEndDate = addDaysISO(today, 30);
    const operationalRangeCovered = dateFrom <= today && dateTo >= operationalEndDate;

    let appointments: StoredAppointment[];
    let todayAppointments: StoredAppointment[];
    let upcomingAppointments: StoredAppointment[];
    let operationalAppointments: StoredAppointment[];
    try {
      const events = await listCalendarRequestEvents(auth.accessToken, timeMin, timeMax);
      appointments = events
        .map(calendarEventToAppointment)
        .filter((appointment): appointment is StoredAppointment => Boolean(appointment))
        .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
      if (operationalRangeCovered) {
        operationalAppointments = appointments;
      } else {
        const todayRange = getBusinessDayRange(today);
        const endRange = getBusinessDayRange(operationalEndDate);
        const operationalEvents = await listCalendarRequestEvents(
          auth.accessToken,
          new Date(todayRange.startUtcMs).toISOString(),
          new Date(endRange.endUtcMs).toISOString()
        );
        operationalAppointments = operationalEvents
          .map(calendarEventToAppointment)
          .filter((appointment): appointment is StoredAppointment => Boolean(appointment))
          .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
      }
      const { nowMinutes } = getBusinessLocalNow();
      todayAppointments = operationalAppointments.filter((appointment) => appointment.date === today);
      upcomingAppointments = operationalAppointments.filter((appointment) =>
        appointment.status !== 'cancelled' &&
        appointment.priorityStatus !== 'expired' &&
        (appointment.date > today || (appointment.date === today && timeToMinutes(appointment.startTime) > nowMinutes))
      ).slice(0, 5);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Falha ao consultar o Google Agenda.',
      });
      return;
    }

    res.json({
      config: {
        technicianEmail: ENV_TECHNICIAN_EMAIL,
        calendarId: ENV_CALENDAR_ID,
        serviceDurationMinutes: ENV_SERVICE_DURATION,
        travelBufferMinutes: ENV_TRAVEL_BUFFER,
        pendingRequestRetentionDays: ENV_RETENTION_DAYS,
        serviceAccountConfigured: Boolean(ENV_SA_EMAIL && ENV_SA_KEY),
      },
      appointments,
      todayAppointments,
      upcomingAppointments,
      operationalAppointments,
    });
  });

  app.patch('/api/admin/appointments/:id', async (req: Request, res: Response) => {
    const auth = await verifyAdminRequest(req);
    if (!auth.authorized || !auth.accessToken) {
      res.status(403).json({ error: auth.error });
      return;
    }

    const body = req.body as {
      emailSentViaGmail?: boolean;
      status?: string;
      expectedStatus?: 'pending' | 'contracted' | 'completed';
      priorityStatus?: 'requested' | 'awaiting_signal' | 'confirmed';
      priorityPreference?: { date?: unknown; startTime?: unknown };
    };
    if (
      typeof body.emailSentViaGmail !== 'boolean' &&
      body.status !== 'pending' &&
      body.status !== 'contracted' &&
      body.status !== 'completed' &&
      body.priorityStatus !== 'requested' &&
      body.priorityStatus !== 'awaiting_signal' &&
      body.priorityStatus !== 'confirmed' &&
      !body.priorityPreference
    ) {
      res.status(400).json({ error: 'Nenhuma alteração válida foi informada.' });
      return;
    }

    const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      ENV_CALENDAR_ID
    )}/events/${encodeURIComponent(req.params.id)}`;
    const eventResponse = await fetchWithTimeout(eventUrl, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    if (!eventResponse.ok) {
      res.status(eventResponse.status === 404 ? 404 : 502).json({
        error: 'Não foi possível localizar a solicitação na agenda.',
      });
      return;
    }
    const event = (await eventResponse.json()) as CalendarEventResource;
    const privateData = event.extendedProperties?.private;
    if (privateData?.infinityRequest !== 'true') {
      res.status(404).json({ error: 'Solicitação não encontrada.' });
      return;
    }

    if ((body.priorityStatus || body.priorityPreference) && privateData.requestType !== 'priority_quote') {
      res.status(400).json({ error: 'Esta solicitação não é um orçamento prioritário.' });
      return;
    }

    if (body.status) {
      if (!body.expectedStatus) {
        res.status(400).json({ error: 'Atualize a lista antes de alterar o status.' });
        return;
      }
      if (privateData.requestType === 'priority_quote' && privateData.priorityStatus !== 'confirmed') {
        res.status(409).json({ error: 'Confirme a reserva prioritária antes de alterar se o serviço foi contratado.' });
        return;
      }
      try {
        const statusEvent = await withCalendarBookingLock(async () => {
          const currentResponse = await fetchWithTimeout(eventUrl, {
            headers: { Authorization: `Bearer ${auth.accessToken}` },
          });
          if (!currentResponse.ok) {
            res.status(502).json({ error: 'Não foi possível verificar o status atual.' });
            return null;
          }
          const currentEvent = (await currentResponse.json()) as CalendarEventResource;
          const currentPrivate = currentEvent.extendedProperties?.private;
          const currentStatus = currentPrivate?.status === 'contracted' || currentPrivate?.status === 'completed'
            ? currentPrivate.status
            : 'pending';
          if (currentPrivate?.infinityRequest !== 'true' || currentPrivate.status === 'cancelled' || currentStatus !== body.expectedStatus) {
            res.status(409).json({ error: 'O status foi alterado em outra sessão. Atualize o painel e tente novamente.' });
            return null;
          }
          if (body.status === 'completed' && currentStatus !== 'contracted') {
            res.status(409).json({ error: 'Marque o atendimento como contratado antes de registrá-lo como realizado.' });
            return null;
          }
          if (body.status === 'completed' && currentEvent.end?.dateTime && Date.parse(currentEvent.end.dateTime) > Date.now()) {
            res.status(409).json({ error: 'O horário do atendimento ainda não terminou. Só é possível registrá-lo como realizado depois da visita.' });
            return null;
          }
          if (currentPrivate.requestType === 'priority_quote' && currentPrivate.priorityStatus !== 'confirmed') {
            res.status(409).json({ error: 'A reserva prioritária não está confirmada. Nenhum status foi alterado.' });
            return null;
          }
          if (currentStatus === body.status) return currentEvent;
          const nextPrivate: Record<string, string> = { ...currentPrivate, status: body.status! };
          recordStatusChange(nextPrivate, 'status', currentStatus, body.status!, auth.email || 'admin');
          if (body.status === 'completed') {
            nextPrivate.completedAt = new Date().toISOString();
            nextPrivate.completedBy = auth.email || 'admin';
          } else {
            delete nextPrivate.completedAt;
            delete nextPrivate.completedBy;
          }
          const statusLabel = body.status === 'completed' ? '[REALIZADO]' : body.status === 'contracted' ? '[CONTRATADO]' : '[PENDENTE]';
          const summary = currentEvent.summary?.replace(/^\[(?:PENDENTE|CONTRATADO|REALIZADO)\]/, statusLabel);
          const updateResponse = await fetchWithTimeout(eventUrl, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ extendedProperties: { private: nextPrivate }, ...(summary ? { summary } : {}) }),
          });
          if (!updateResponse.ok) {
            res.status(502).json({ error: 'Não foi possível salvar o novo status.' });
            return null;
          }
          return (await updateResponse.json()) as CalendarEventResource;
        });
        if (!statusEvent) return;
        res.json({ appointment: calendarEventToAppointment(statusEvent) });
        return;
      } catch {
        res.status(503).json({ error: 'Não foi possível alterar o status. Atualize o painel e tente novamente.' });
        return;
      }
    }

    if (body.priorityPreference) {
      if (privateData.priorityStatus === 'confirmed') {
        res.status(409).json({ error: 'A reserva prioritária já foi confirmada e não pode ser alterada por este fluxo.' });
        return;
      }
      const { date, startTime } = body.priorityPreference;
      if (typeof date !== 'string' || typeof startTime !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
        res.status(400).json({ error: 'Informe uma data e horário válidos para a nova preferência.' });
        return;
      }
      const dateCheck = new Date(`${date}T12:00:00Z`);
      const todayIso = getBusinessLocalNow().todayIso;
      if (Number.isNaN(dateCheck.getTime()) || dateCheck.toISOString().slice(0, 10) !== date || date < todayIso || date > addDaysISO(todayIso, 30)) {
        res.status(400).json({ error: 'A preferência deve estar entre hoje e os próximos 30 dias.' });
        return;
      }
      const startMinutes = timeToMinutes(startTime);
      const durationMinutes = Number(privateData.durationMinutes) || ENV_SERVICE_DURATION;
      const endMinutes = startMinutes + durationMinutes;
      const { nowMinutes } = getBusinessLocalNow();
      if (startMinutes < WORKDAY_START_MINUTES || endMinutes > WORKDAY_END_MINUTES || startMinutes % SLOT_INTERVAL_MINUTES !== 0 || (date === todayIso && startMinutes <= nowMinutes)) {
        res.status(400).json({ error: 'Escolha um horário futuro dentro do período de atendimento.' });
        return;
      }

      try {
        const updatedEvent = await withCalendarBookingLock(async () => {
          const currentResponse = await fetchWithTimeout(eventUrl, {
            headers: { Authorization: `Bearer ${auth.accessToken}` },
          });
          if (!currentResponse.ok) {
            res.status(502).json({ error: 'Não foi possível atualizar a preferência.' });
            return null;
          }
          const currentEvent = (await currentResponse.json()) as CalendarEventResource;
          const currentPrivate = currentEvent.extendedProperties?.private;
          if (currentPrivate?.infinityRequest !== 'true' || currentPrivate.requestType !== 'priority_quote' || currentPrivate.priorityStatus !== 'requested') {
            res.status(409).json({ error: 'A solicitação mudou ou já foi confirmada. Atualize o painel.' });
            return null;
          }
          if (!currentPrivate.priorityReviewExpiresAt || Date.parse(currentPrivate.priorityReviewExpiresAt) <= Date.now()) {
            res.status(409).json({ error: 'O prazo de análise expirou e o horário foi liberado. Peça ao cliente que faça um novo pedido.' });
            return null;
          }
          const liveGoogle = await fetchGoogleCalendarBusyOnBackend(auth.accessToken!, ENV_CALENDAR_ID, date, event.id);
          if (!liveGoogle.synced) {
            res.status(503).json({ error: 'Não foi possível verificar a agenda. A preferência não foi alterada.' });
            return null;
          }
          const travelBuffer = Number(currentPrivate.travelBufferMinutes) || ENV_TRAVEL_BUFFER;
          const hasConflict = liveGoogle.blocks.some((gBlock) =>
            startMinutes < gBlock.endMinutes + travelBuffer &&
            endMinutes + travelBuffer > gBlock.startMinutes
          );
          if (hasConflict) {
            res.status(409).json({ error: 'O horário foi ocupado por outro compromisso. Combine outra opção antes de prosseguir.' });
            return null;
          }
          const nextPrivate: Record<string, string> = { ...currentPrivate,
            priorityStatus: 'requested',
            priorityConflictAtRequest: 'false',
            emailSentViaGmail: 'false',
          };
          delete nextPrivate.prioritySignalConfirmedAt;
          delete nextPrivate.priorityHoldExpiresAt;
          const updateResponse = await fetchWithTimeout(eventUrl, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              extendedProperties: { private: nextPrivate },
              transparency: 'opaque',
              summary: '[PRIORITÁRIO — AGUARDANDO ANÁLISE (15 MIN)] ' +
                (currentEvent.summary || '').replace(/^\[(?:ORÇAMENTO PRIORITÁRIO — NÃO RESERVADO|PRIORITÁRIO — RESERVADO|PRIORITÁRIO — AGUARDANDO SINAL(?: \(30 MIN\))?|PRIORITÁRIO — AGUARDANDO ANÁLISE \(15 MIN\))\]\s*/, ''),
              start: { dateTime: getTimezoneOffsetStringForDate(date, startTime, ENV_BUSINESS_TIMEZONE) },
              end: { dateTime: getTimezoneOffsetStringForDate(date, minutesToTime(endMinutes), ENV_BUSINESS_TIMEZONE) },
            }),
          });
          if (!updateResponse.ok) {
            res.status(502).json({ error: 'Não foi possível salvar a nova preferência.' });
            return null;
          }
          return (await updateResponse.json()) as CalendarEventResource;
        });
        if (!updatedEvent) return;
        res.json({ appointment: calendarEventToAppointment(updatedEvent) });
        return;
      } catch {
        res.status(503).json({ error: 'Não foi possível alterar a preferência. Tente novamente.' });
        return;
      }
    }

    if (body.priorityStatus === 'requested') {
      if (privateData.priorityStatus !== 'awaiting_signal') {
        res.status(409).json({ error: 'Só é possível voltar para análise enquanto a solicitação aguarda o sinal.' });
        return;
      }
      try {
        const reopenedEvent = await withCalendarBookingLock(async () => {
          const currentResponse = await fetchWithTimeout(eventUrl, {
            headers: { Authorization: `Bearer ${auth.accessToken}` },
          });
          if (!currentResponse.ok) {
            res.status(502).json({ error: 'Não foi possível verificar a solicitação prioritária.' });
            return null;
          }
          const currentEvent = (await currentResponse.json()) as CalendarEventResource;
          const currentPrivate = currentEvent.extendedProperties?.private;
          if (currentPrivate?.requestType !== 'priority_quote' || currentPrivate.priorityStatus !== 'awaiting_signal') {
            res.status(409).json({ error: 'A etapa mudou em outra sessão. Atualize o painel antes de tentar novamente.' });
            return null;
          }
          if (!currentPrivate.priorityHoldExpiresAt || Date.parse(currentPrivate.priorityHoldExpiresAt) <= Date.now()) {
            res.status(409).json({ error: 'O prazo do sinal expirou. O pedido precisa ser atualizado antes de voltar à análise.' });
            return null;
          }
          const nextPrivate: Record<string, string> = {
            ...currentPrivate,
            priorityStatus: 'requested',
            priorityReviewExpiresAt: new Date(Date.now() + PRIORITY_REVIEW_MINUTES * 60 * 1000).toISOString(),
            emailSentViaGmail: 'false',
          };
          delete nextPrivate.priorityHoldExpiresAt;
          recordStatusChange(nextPrivate, 'priorityStatus', 'awaiting_signal', 'requested', auth.email || 'admin');
          const updateResponse = await fetchWithTimeout(eventUrl, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              extendedProperties: { private: nextPrivate },
              transparency: 'opaque',
              summary: '[PRIORITÁRIO — AGUARDANDO ANÁLISE (15 MIN)] ' +
                (currentEvent.summary || '').replace(/^\[(?:ORÇAMENTO PRIORITÁRIO — NÃO RESERVADO|PRIORITÁRIO — RESERVADO|PRIORITÁRIO — AGUARDANDO SINAL(?: \(30 MIN\))?|PRIORITÁRIO — AGUARDANDO ANÁLISE \(15 MIN\))\]\s*/, ''),
              description: (currentEvent.description || '').replace(
                'ORÇAMENTO PRIORITÁRIO — horário retido por até 30 minutos enquanto o técnico aguarda a confirmação do sinal',
                'ORÇAMENTO PRIORITÁRIO — horário retido por até 15 minutos para nova análise do técnico'
              ),
            }),
          });
          if (!updateResponse.ok) {
            res.status(502).json({ error: 'Não foi possível voltar a solicitação para análise.' });
            return null;
          }
          return (await updateResponse.json()) as CalendarEventResource;
        });
        if (!reopenedEvent) return;
        res.json({ appointment: calendarEventToAppointment(reopenedEvent) });
        return;
      } catch {
        res.status(503).json({ error: 'Não foi possível voltar a solicitação para análise.' });
        return;
      }
    }

    if (body.priorityStatus === 'awaiting_signal') {
      if (privateData.priorityStatus === 'confirmed') {
        res.status(409).json({ error: 'A reserva prioritária já foi confirmada.' });
        return;
      }
      try {
        const heldEvent = await withCalendarBookingLock(async () => {
          const currentResponse = await fetchWithTimeout(eventUrl, {
            headers: { Authorization: `Bearer ${auth.accessToken}` },
          });
          if (!currentResponse.ok) {
            res.status(502).json({ error: 'Não foi possível verificar a solicitação.' });
            return null;
          }
          const currentEvent = (await currentResponse.json()) as CalendarEventResource;
          const currentPrivate = currentEvent.extendedProperties?.private;
          const start = currentEvent.start?.dateTime;
          const end = currentEvent.end?.dateTime;
          if (currentPrivate?.requestType !== 'priority_quote' || currentPrivate.priorityStatus !== 'requested' || !start || !end) {
            res.status(409).json({ error: 'A solicitação mudou ou já foi confirmada. Atualize o painel.' });
            return null;
          }
          if (!currentPrivate.priorityReviewExpiresAt || Date.parse(currentPrivate.priorityReviewExpiresAt) <= Date.now()) {
            res.status(409).json({ error: 'O prazo de análise expirou e o horário foi liberado. Peça ao cliente que faça um novo pedido.' });
            return null;
          }
          const date = start.slice(0, 10);
          const startMinutes = timeToMinutes(start.slice(11, 16));
          const endMinutes = timeToMinutes(end.slice(11, 16));
          const liveGoogle = await fetchGoogleCalendarBusyOnBackend(auth.accessToken!, ENV_CALENDAR_ID, date, event.id);
          if (!liveGoogle.synced) {
            res.status(503).json({ error: 'Não foi possível verificar a agenda. Nenhuma retenção foi criada.' });
            return null;
          }
          const travelBuffer = Number(currentPrivate.travelBufferMinutes) || ENV_TRAVEL_BUFFER;
          const hasConflict = liveGoogle.blocks.some((gBlock) =>
            startMinutes < gBlock.endMinutes + travelBuffer && endMinutes + travelBuffer > gBlock.startMinutes
          );
          if (hasConflict) {
            res.status(409).json({ error: 'Este horário não está mais disponível. Combine outra opção antes de iniciar a retenção.' });
            return null;
          }
          const nextPrivate: Record<string, string> = { ...currentPrivate,
            priorityStatus: 'awaiting_signal',
            priorityConflictAtRequest: 'false',
            priorityHoldExpiresAt: new Date(Date.now() + PRIORITY_SIGNAL_MINUTES * 60 * 1000).toISOString(),
            prioritySignalRequestedAt: new Date().toISOString(),
            priorityTotalAmount: String(PRIORITY_TOTAL_AMOUNT),
            prioritySignalAmount: String(PRIORITY_SIGNAL_AMOUNT),
          };
          recordStatusChange(nextPrivate, 'priorityStatus', 'requested', 'awaiting_signal', auth.email || 'admin');
          delete nextPrivate.priorityReviewExpiresAt;
          const updateResponse = await fetchWithTimeout(eventUrl, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${auth.accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              extendedProperties: { private: nextPrivate },
              transparency: 'opaque',
              summary: '[PRIORITÁRIO — AGUARDANDO SINAL (30 MIN)] ' +
                (currentEvent.summary || '').replace(/^\[(?:ORÇAMENTO PRIORITÁRIO — NÃO RESERVADO|PRIORITÁRIO — RESERVADO|PRIORITÁRIO — AGUARDANDO SINAL(?: \(30 MIN\))?|PRIORITÁRIO — AGUARDANDO ANÁLISE \(15 MIN\))\]\s*/, ''),
              description: (currentEvent.description || '').replace(
                'ORÇAMENTO PRIORITÁRIO — horário retido por até 15 minutos para análise do técnico',
                'ORÇAMENTO PRIORITÁRIO — horário retido por até 30 minutos enquanto o técnico aguarda a confirmação do sinal'
              ),
            }),
          });
          if (!updateResponse.ok) {
            res.status(502).json({ error: 'Não foi possível reter temporariamente o horário.' });
            return null;
          }
          return (await updateResponse.json()) as CalendarEventResource;
        });
        if (!heldEvent) return;
        res.json({ appointment: calendarEventToAppointment(heldEvent) });
        return;
      } catch {
        res.status(503).json({ error: 'Não foi possível iniciar a retenção. Tente novamente.' });
        return;
      }
    }

    if (body.priorityStatus === 'confirmed') {
      if (privateData.priorityStatus === 'confirmed') {
        res.json({ appointment: calendarEventToAppointment(event) });
        return;
      }
      if (privateData.priorityStatus !== 'awaiting_signal') {
        res.status(409).json({ error: 'Combine o horário e o sinal com o cliente antes de confirmar a reserva.' });
        return;
      }
      if (!privateData.priorityHoldExpiresAt || Date.parse(privateData.priorityHoldExpiresAt) <= Date.now()) {
        res.status(409).json({ error: 'A retenção de 30 minutos expirou. Verifique novamente a agenda e registre o alinhamento para iniciar uma nova retenção.' });
        return;
      }

      const eventStart = event.start?.dateTime;
      const eventEnd = event.end?.dateTime;
      if (!eventStart || !eventEnd) {
        res.status(409).json({ error: 'O horário preferido não está definido corretamente.' });
        return;
      }
      const eventDate = eventStart.slice(0, 10);
      const startMinutes = timeToMinutes(eventStart.slice(11, 16));
      const endMinutes = timeToMinutes(eventEnd.slice(11, 16));

      try {
        const confirmedEvent = await withCalendarBookingLock(async () => {
          const currentResponse = await fetchWithTimeout(eventUrl, {
            headers: { Authorization: `Bearer ${auth.accessToken}` },
          });
          if (!currentResponse.ok) {
            res.status(502).json({ error: 'Não foi possível verificar a retenção.' });
            return null;
          }
          const currentEvent = (await currentResponse.json()) as CalendarEventResource;
          const currentPrivate = currentEvent.extendedProperties?.private;
          if (currentPrivate?.priorityStatus === 'confirmed') return currentEvent;
          if (
            currentPrivate?.priorityStatus !== 'awaiting_signal' ||
            !currentPrivate.priorityHoldExpiresAt ||
            Date.parse(currentPrivate.priorityHoldExpiresAt) <= Date.now()
          ) {
            res.status(409).json({ error: 'A retenção de 30 minutos expirou. Verifique novamente a agenda e registre o alinhamento para iniciar uma nova retenção.' });
            return null;
          }
          const currentStart = currentEvent.start?.dateTime;
          const currentEnd = currentEvent.end?.dateTime;
          if (!currentStart || !currentEnd) {
            res.status(409).json({ error: 'O horário retido não está definido corretamente.' });
            return null;
          }
          const currentDate = currentStart.slice(0, 10);
          const currentStartMinutes = timeToMinutes(currentStart.slice(11, 16));
          const currentEndMinutes = timeToMinutes(currentEnd.slice(11, 16));
          const travelBuffer = Number(currentPrivate.travelBufferMinutes) || ENV_TRAVEL_BUFFER;
          const liveGoogle = await fetchGoogleCalendarBusyOnBackend(
            auth.accessToken!,
            ENV_CALENDAR_ID,
            currentDate,
            event.id
          );
          if (!liveGoogle.synced) {
            res.status(503).json({ error: 'Não foi possível verificar a agenda. A reserva não foi confirmada.' });
            return null;
          }
          const hasConflict = liveGoogle.blocks.some((gBlock) =>
            currentStartMinutes < gBlock.endMinutes + travelBuffer &&
            currentEndMinutes + travelBuffer > gBlock.startMinutes
          );
          if (hasConflict) {
            res.status(409).json({ error: 'Este horário foi ocupado por outro atendimento. Combine outro horário com o cliente antes de confirmar.' });
            return null;
          }

          const confirmedPrivate: Record<string, string> = { ...currentPrivate,
            priorityStatus: 'confirmed',
            prioritySignalConfirmedAt: new Date().toISOString(),
          };
          recordStatusChange(confirmedPrivate, 'priorityStatus', 'awaiting_signal', 'confirmed', auth.email || 'admin');
          const updateResponse = await fetchWithTimeout(eventUrl, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              extendedProperties: { private: confirmedPrivate },
              transparency: 'opaque',
              summary: currentEvent.summary?.replace(
                '[PRIORITÁRIO — AGUARDANDO SINAL (30 MIN)]',
                '[PRIORITÁRIO — RESERVADO]'
              ),
              description: currentEvent.description
                ?.replace(
                  'ORÇAMENTO PRIORITÁRIO — horário retido por até 30 minutos enquanto o técnico aguarda a confirmação do sinal',
                  'ORÇAMENTO PRIORITÁRIO — horário reservado após confirmação do sinal'
                )
                .replace(
                  'O técnico deve verificar disponibilidade e combinar diretamente com o cliente as condições da taxa e do sinal antes de confirmar a reserva.',
                  'Reserva confirmada pelo técnico após verificação de disponibilidade e confirmação do sinal.'
                ),
            }),
          });
          if (!updateResponse.ok) {
            res.status(502).json({ error: 'Não foi possível bloquear o horário na agenda.' });
            return null;
          }
          return (await updateResponse.json()) as CalendarEventResource;
        });
        if (!confirmedEvent) return;
        res.json({ appointment: calendarEventToAppointment(confirmedEvent) });
        return;
      } catch {
        res.status(503).json({ error: 'Não foi possível confirmar a reserva. Tente novamente.' });
        return;
      }
    }

    try {
      const updatedEvent = await withCalendarBookingLock(async () => {
        const currentResponse = await fetchWithTimeout(eventUrl, {
          headers: { Authorization: `Bearer ${auth.accessToken}` },
        });
        if (!currentResponse.ok) {
          res.status(currentResponse.status === 404 ? 404 : 502).json({ error: 'Não foi possível verificar a solicitação atual.' });
          return null;
        }
        const currentEvent = (await currentResponse.json()) as CalendarEventResource;
        const currentPrivate = currentEvent.extendedProperties?.private;
        if (currentPrivate?.infinityRequest !== 'true' || currentPrivate.status === 'cancelled') {
          res.status(409).json({ error: 'A solicitação foi cancelada ou alterada. Atualize o painel.' });
          return null;
        }
        const updatedPrivate = { ...currentPrivate };
        if (typeof body.emailSentViaGmail === 'boolean') {
          updatedPrivate.emailSentViaGmail = String(body.emailSentViaGmail);
        }
        const updateResponse = await fetchWithTimeout(eventUrl, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${auth.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ extendedProperties: { private: updatedPrivate } }),
        });
        if (!updateResponse.ok) {
          res.status(502).json({ error: 'Não foi possível atualizar a solicitação na agenda.' });
          return null;
        }
        return (await updateResponse.json()) as CalendarEventResource;
      });
      if (!updatedEvent) return;
      res.json({ appointment: calendarEventToAppointment(updatedEvent) });
    } catch {
      res.status(503).json({ error: 'Não foi possível atualizar a solicitação. Atualize o painel e tente novamente.' });
    }
  });

  app.delete('/api/admin/appointments/:id', async (req: Request, res: Response) => {
    const auth = await verifyAdminRequest(req);
    if (!auth.authorized || !auth.accessToken) {
      res.status(403).json({ error: auth.error });
      return;
    }

    const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      ENV_CALENDAR_ID
    )}/events/${encodeURIComponent(req.params.id)}`;
    let cancelledEvent: CalendarEventResource | null;
    try {
      cancelledEvent = await withCalendarBookingLock(async () => {
        const eventResponse = await fetchWithTimeout(eventUrl, {
          headers: { Authorization: `Bearer ${auth.accessToken}` },
        });
        if (!eventResponse.ok) {
          res.status(eventResponse.status === 404 ? 404 : 502).json({ error: 'Não foi possível localizar a solicitação na agenda.' });
          return null;
        }
        const event = (await eventResponse.json()) as CalendarEventResource;
        const privateData = event.extendedProperties?.private;
        if (privateData?.infinityRequest !== 'true') {
          res.status(404).json({ error: 'Solicitação não encontrada.' });
          return null;
        }
        if (privateData.status === 'cancelled') return event;
        if (privateData.status === 'completed') {
          res.status(409).json({ error: 'Um atendimento já registrado como realizado não pode ser cancelado. Reabra-o para contratado antes de corrigir o status.' });
          return null;
        }

        const cancelledAt = new Date().toISOString();
        const clearedPrivate = Object.fromEntries(Object.keys(privateData).map((key) => [key, '']));
        const appointmentStatus = privateData.status === 'contracted' ? 'contracted' : 'pending';
        const service = privateData.service || 'Atendimento';
        const cancellationPrivate: Record<string, string> = {
          ...clearedPrivate,
          infinityRequest: 'true',
          status: 'cancelled',
          requestType: privateData.requestType === 'priority_quote' ? 'priority_quote' : 'standard',
          priorityStatus: privateData.priorityStatus || '',
          priorityTotalAmount: privateData.priorityTotalAmount || (privateData.requestType === 'priority_quote' ? String(PRIORITY_TOTAL_AMOUNT) : ''),
          prioritySignalAmount: privateData.prioritySignalAmount || (privateData.requestType === 'priority_quote' ? String(PRIORITY_SIGNAL_AMOUNT) : ''),
          priorityHoldExpiresAt: privateData.priorityHoldExpiresAt || '',
          prioritySignalRequestedAt: privateData.prioritySignalRequestedAt || '',
          prioritySignalConfirmedAt: privateData.prioritySignalConfirmedAt || '',
          service,
          name: '',
          phone: '',
          cancelledAt,
          statusHistory: JSON.stringify([{ field: 'status', from: appointmentStatus, to: 'cancelled', changedAt: cancelledAt, changedBy: 'admin' }]),
        };
        const cancelResponse = await fetchWithTimeout(eventUrl, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${auth.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            summary: `[CANCELADO] ${service}`,
            description: `Solicitação cancelada pelo painel administrativo em ${cancelledAt}. Dados de contato e endereço foram removidos do evento.`,
            location: '',
            transparency: 'transparent',
            visibility: 'private',
            extendedProperties: { private: cancellationPrivate },
          }),
        });
        if (!cancelResponse.ok) {
          res.status(502).json({ error: 'Não foi possível arquivar o cancelamento e liberar o horário.' });
          return null;
        }
        return (await cancelResponse.json()) as CalendarEventResource;
      });
    } catch {
      res.status(503).json({ error: 'Não foi possível cancelar a solicitação com segurança. Atualize a agenda e tente novamente.' });
      return;
    }
    if (!cancelledEvent) return;
    res.json({ cancelled: true, appointment: calendarEventToAppointment(cancelledEvent) });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Infinity AR ready at http://localhost:${port}`);
  });

  const cleanupTimer = setInterval(() => {
    void purgeExpiredPendingRequests();
  }, 6 * 60 * 60 * 1000);
  cleanupTimer.unref();
  const priorityHoldTimer = setInterval(() => {
    void releaseExpiredPriorityHolds();
  }, 60 * 1000);
  priorityHoldTimer.unref();
  void purgeExpiredPendingRequests();
  void releaseExpiredPriorityHolds();
}

startServer();
