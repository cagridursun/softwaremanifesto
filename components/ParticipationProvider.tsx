'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ClientDictionary } from '@/lib/i18n';
import { type Locale, routePath } from '@/lib/i18n/locales';
import type { Purpose, NoticeSummary } from '@/lib/data-processing';

type ParticipationState = {
  loaded: boolean;
  participant: boolean;
  signatures: string[];
  reactions: string[];
  /** Ids of this browser's own comments. */
  comments: string[];
  consents: { purpose: string; textVersion: string }[];
};

type ApiResult = { ok: boolean; status: number; data: Record<string, any> };

type Context = {
  locale: Locale;
  s: ClientDictionary;
  /** Locale-prefixed public URL for an internal path. */
  y: (address: string) => string;
  status: ParticipationState;
  notice: NoticeSummary;
  /** Is an explicit consent choice still needed for this purpose? */
  consentRequired: (purpose: Purpose) => boolean;
  api: (address: string, method: 'POST' | 'DELETE' | 'PATCH', body?: unknown) => Promise<ApiResult>;
  updateState: (updater: (previous: ParticipationState) => ParticipationState) => void;
  refresh: () => Promise<void>;
};

const EMPTY: ParticipationState = { loaded: false, participant: false, signatures: [], reactions: [], comments: [], consents: [] };
const MARKER = 'slm-participation';

const ParticipationContext = createContext<Context | null>(null);

export function useParticipation(): Context {
  const context = useContext(ParticipationContext);
  if (!context) throw new Error('ParticipationProvider is missing');
  return context;
}

function readMarker(): boolean {
  try {
    return window.localStorage.getItem(MARKER) === '1';
  } catch {
    return true;
  }
}

function writeMarker(present: boolean) {
  try {
    if (present) window.localStorage.setItem(MARKER, '1');
    else window.localStorage.removeItem(MARKER);
  } catch {
    /* with storage disabled only one extra status request is made */
  }
}

type Props = { locale: Locale; dictionary: ClientDictionary; notice: NoticeSummary; children: React.ReactNode };

export function ParticipationProvider({ locale, dictionary: s, notice, children }: Props) {
  const [status, setState] = useState<ParticipationState>(EMPTY);

  const refresh = useCallback(async () => {
    try {
      const reply = await fetch('/api/status', { cache: 'no-store', credentials: 'same-origin', headers: { 'X-Locale': locale } });
      const data = await reply.json();
      if (reply.ok) {
        setState({ loaded: true, participant: !!data.participant, signatures: data.signatures ?? [], reactions: data.reactions ?? [], comments: data.comments ?? [], consents: data.consents ?? [] });
        writeMarker(!!data.participant);
        return;
      }
    } catch {
      /* offline: buttons keep their default state */
    }
    setState((previous) => ({ ...previous, loaded: true }));
  }, [locale]);

  useEffect(() => {
    // No status request is made for visitors who never took part; the cookie is only created on participation.
    if (readMarker()) void refresh();
    else setState((previous) => ({ ...previous, loaded: true }));
  }, [refresh]);

  const api = useCallback<Context['api']>(
    async (address, method, body) => {
      let reply: Response;
      try {
        reply = await fetch(address, {
          method: method,
          // The server produces its error messages in this locale.
          headers: { 'Content-Type': 'application/json', 'X-Locale': locale },
          body: JSON.stringify(body ?? {}),
          cache: 'no-store',
          credentials: 'same-origin',
        });
      } catch {
        return { ok: false, status: 0, data: { error: s.error.network } };
      }
      let data: Record<string, any> = {};
      try {
        data = await reply.json();
      } catch {
        data = {};
      }
      if (reply.ok) {
        if (data.identityDeleted) {
          writeMarker(false);
          setState({ ...EMPTY, loaded: true });
        } else {
          writeMarker(true);
          // When the last record of a purpose goes, its consent goes too and is asked again next time.
          setState((previous) => ({
            ...previous,
            participant: true,
            consents: data.consentWithdrawn ? previous.consents.filter((c) => c.purpose !== data.consentWithdrawn) : previous.consents,
          }));
        }
      } else if (!data.error) {
        data.error = s.error.generic;
      }
      return { ok: reply.ok, status: reply.status, data };
    },
    [locale, s],
  );

  const consentRequired = useCallback(
    (purpose: Purpose) => {
      const a = notice?.purposes[purpose];
      if (!a || !a.consentRequired) return false;
      return !status.consents.some((r) => r.purpose === purpose && r.textVersion === a.consentTextVersion);
    },
    [notice, status.consents],
  );

  const y = useCallback((address: string) => routePath(locale, address), [locale]);

  const value = useMemo<Context>(
    () => ({ locale, s, y, status, notice, consentRequired, api, updateState: setState, refresh }),
    [locale, s, y, status, notice, consentRequired, api, refresh],
  );

  return (
    <ParticipationContext.Provider value={value}>
      {children}
    </ParticipationContext.Provider>
  );
}
