import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { GoogleBusyBlock } from '../types/hvac';

const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.send',
] as const;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'consent' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initWorkspaceAuth(
  onAuthSuccess: (user: User, accessToken: string) => void,
  onAuthCleared: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) {
        cachedAccessToken = null;
      }
      onAuthCleared();
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Não foi possível obter o token de acesso do Google Calendar e Gmail.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutWorkspace(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export async function fetchGoogleCalendarDayBusy(
  accessToken: string,
  dateIso: string
): Promise<GoogleBusyBlock[]> {
  const [y, m, d] = dateIso.split('-').map(Number);
  const startOfDay = new Date(y, m - 1, d, 0, 0, 0);
  const endOfDay = new Date(y, m - 1, d, 23, 59, 59);

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: startOfDay.toISOString(),
    timeMax: endOfDay.toISOString(),
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    throw new Error('Falha ao consultar eventos do Google Agenda.');
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      status?: string;
      transparency?: string;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
    }>;
  };

  const blocks: GoogleBusyBlock[] = [];
  for (const item of data.items || []) {
    if (item.status === 'cancelled' || item.transparency === 'transparent') continue;
    if (!item.start?.dateTime || !item.end?.dateTime) continue;

    const s = new Date(item.start.dateTime);
    const e = new Date(item.end.dateTime);
    const startMinutes = s.getHours() * 60 + s.getMinutes();
    const endMinutes = e.getHours() * 60 + e.getMinutes();

    if (endMinutes > startMinutes) {
      blocks.push({
        id: item.id,
        summary: item.summary || 'Compromisso no Google Agenda',
        startMinutes,
        endMinutes,
      });
    }
  }

  return blocks;
}

function encodeBase64UrlUTF8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUTF8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export async function sendTechnicianEmailViaGmail(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    bodyText: string;
    replyTo?: string;
  }
): Promise<void> {
  const headers = [
    `To: ${params.to}`,
    `Subject: ${encodeMimeHeaderUTF8(params.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    ...(params.replyTo ? [`Reply-To: ${params.replyTo}`] : []),
  ];

  const bytes = new TextEncoder().encode(params.bodyText);
  let binaryBody = '';
  bytes.forEach((b) => {
    binaryBody += String.fromCharCode(b);
  });
  const base64Body = btoa(binaryBody);

  const rawMime = `${headers.join('\r\n')}\r\n\r\n${base64Body}`;
  const raw = encodeBase64UrlUTF8(rawMime);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erro ao enviar e-mail via Gmail: ${errText}`);
  }
}
