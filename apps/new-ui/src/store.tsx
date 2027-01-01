import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { APPS, PROJECTS, RULES, type Page } from './data';

// One store for the whole UI. Swap the mock actions for real service calls later.

export type Dialog =
  | null
  | { kind: 'credits' }
  | { kind: 'cover'; projectId: string }
  | { kind: 'switch'; appId: string; projectId: string | null }
  | { kind: 'lowcredit'; appId: string }
  | { kind: 'stopped'; appId: string; reason: StopReason; cost: number }
  | { kind: 'search' };

/** Why a session ended on its own. */
export type StopReason = 'credit' | 'idle' | 'limit' | 'offline';

export interface Session {
  appId: string;
  projectId: string | null;
  seconds: number;
  cost: number; // ₹ billed so far in this session
  offlineSeconds: number; // consecutive seconds without a connection
}

export interface State {
  page: Page;
  projectId: string;
  tab: string;
  balance: number;
  monthSpent: number; // ₹ spent this month, counts toward the spending limit
  session: Session | null;
  covers: Record<string, number | null>;
  dialog: Dialog;
  selectedApp: string;
  filter: 'All' | 'Blender' | 'Resolve';
  driveFolder: number;
  settingsSection: string;
  toggles: Record<string, boolean>;
}

type Action =
  | { type: 'go'; page: Page }
  | { type: 'openProject'; id: string }
  | { type: 'tab'; tab: string }
  | { type: 'dialog'; dialog: Dialog }
  | { type: 'start'; appId: string; projectId: string | null }
  | { type: 'stop' }
  | { type: 'tick'; idleSeconds: number; online: boolean }
  | { type: 'setCover'; projectId: string; cover: number | null }
  | { type: 'selectApp'; id: string }
  | { type: 'filter'; filter: State['filter'] }
  | { type: 'driveFolder'; index: number }
  | { type: 'settingsSection'; name: string }
  | { type: 'toggle'; key: string };

const initial: State = {
  page: 'home',
  projectId: 'ravel',
  tab: 'Overview',
  balance: 1240.5,
  monthSpent: RULES.monthSpentStart,
  session: null, // nothing runs (or bills) until the user launches an app
  covers: Object.fromEntries(PROJECTS.map((p) => [p.id, p.cover])),
  dialog: null,
  selectedApp: 'blender',
  filter: 'All',
  driveFolder: 0,
  settingsSection: 'General',
  toggles: { intro: true, sound: true, boot: true, tray: true, overlay: false, idle: true, warn: true, sync: true, offline: false, n1: true, n2: true, n3: true, n4: false }
};

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'go': return { ...s, page: a.page, dialog: null };
    case 'openProject': return { ...s, page: 'project', projectId: a.id, tab: 'Overview', dialog: null };
    case 'tab': return { ...s, tab: a.tab };
    case 'dialog': return { ...s, dialog: a.dialog };
    case 'start': return { ...s, session: { appId: a.appId, projectId: a.projectId, seconds: 0, cost: 0, offlineSeconds: 0 }, dialog: null };
    case 'stop': return { ...s, session: null };
    case 'tick': return tick(s, a.idleSeconds, a.online);
    case 'setCover': return { ...s, covers: { ...s.covers, [a.projectId]: a.cover }, dialog: null };
    case 'selectApp': return { ...s, selectedApp: a.id };
    case 'filter': return { ...s, filter: a.filter };
    case 'driveFolder': return { ...s, driveFolder: a.index };
    case 'settingsSection': return { ...s, settingsSection: a.name };
    case 'toggle': return { ...s, toggles: { ...s.toggles, [a.key]: !s.toggles[a.key] } };
  }
}

/**
 * One second of a running session (simulated meter). Bills per second at the app's
 * hourly rate and applies the automatic stops. In the real app the control plane meters
 * and stops sessions; this mirrors those rules so the UI behaves the same.
 */
export function tick(s: State, idleSeconds: number, online: boolean): State {
  const ses = s.session;
  if (!ses) return s;
  const rate = APPS.find((x) => x.id === ses.appId)?.rate ?? 0;
  const charge = Math.min(rate / 3600, s.balance); // never below ₹0
  const balance = Math.max(0, s.balance - charge);
  const monthSpent = s.monthSpent + charge;
  const session = { ...ses, seconds: ses.seconds + 1, cost: ses.cost + charge, offlineSeconds: online ? 0 : ses.offlineSeconds + 1 };
  let reason: StopReason | null = null;
  if (balance <= 0) reason = 'credit';
  else if (monthSpent >= RULES.monthlyLimit) reason = 'limit';
  else if (s.toggles.idle && idleSeconds >= RULES.idleStopMinutes * 60) reason = 'idle';
  else if (session.offlineSeconds >= RULES.offlineStopMinutes * 60) reason = 'offline';
  if (reason) return { ...s, balance, monthSpent, session: null, dialog: { kind: 'stopped', appId: ses.appId, reason, cost: session.cost } };
  return { ...s, balance, monthSpent, session };
}

/** Seconds since the last keyboard or mouse input on this PC (from Electron), 0 in a browser. */
const idleSeconds = () => (window as unknown as { crean?: { idleSeconds?: () => number } }).crean?.idleSeconds?.() ?? 0;

/** Minutes of credit left at the running app's rate. */
export const minutesLeft = (s: State) => {
  const rate = s.session ? APPS.find((x) => x.id === s.session!.appId)?.rate ?? 0 : 0;
  return rate ? Math.floor((s.balance / rate) * 60) : Infinity;
};

interface Ctx {
  s: State;
  go: (page: Page) => void;
  openProject: (id: string) => void;
  setTab: (tab: string) => void;
  openDialog: (d: Dialog) => void;
  closeDialog: () => void;
  /** Launch an app. Enforces the 15-minute credit rule and one-app-at-a-time. */
  launch: (appId: string, projectId?: string | null) => void;
  forceStart: (appId: string, projectId: string | null) => void;
  stop: () => void;
  setCover: (projectId: string, cover: number | null) => void;
  dispatch: React.Dispatch<Action>;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, dispatch] = useReducer(reducer, initial);

  // Session timer (simulated). Real app: read elapsed time and cost from the session service.
  const running = s.session !== null;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => dispatch({ type: 'tick', idleSeconds: idleSeconds(), online: navigator.onLine }), 1000);
    return () => clearInterval(t);
  }, [running]);

  const value = useMemo<Ctx>(() => ({
    s,
    dispatch,
    go: (page) => dispatch({ type: 'go', page }),
    openProject: (id) => dispatch({ type: 'openProject', id }),
    setTab: (tab) => dispatch({ type: 'tab', tab }),
    openDialog: (dialog) => dispatch({ type: 'dialog', dialog }),
    closeDialog: () => dispatch({ type: 'dialog', dialog: null }),
    stop: () => dispatch({ type: 'stop' }),
    setCover: (projectId, cover) => dispatch({ type: 'setCover', projectId, cover }),
    forceStart: (appId, projectId) => dispatch({ type: 'start', appId, projectId }),
    launch: (appId, projectId = null) => {
      const app = APPS.find((x) => x.id === appId);
      if (!app || app.rate == null) return;
      if (s.session && s.session.appId === appId) return; // already running: the caller shows its window
      const needed = (app.rate * RULES.minCreditMinutes) / 60;
      if (s.balance < needed) { dispatch({ type: 'dialog', dialog: { kind: 'lowcredit', appId } }); return; }
      if (s.session) { dispatch({ type: 'dialog', dialog: { kind: 'switch', appId, projectId } }); return; }
      dispatch({ type: 'start', appId, projectId });
    }
  }), [s]);

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore must be used inside StoreProvider');
  return c;
}

export const clock = (sec: number) => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
