import { useSyncExternalStore } from 'react';
import { savedUser } from '../../utils/session';
export interface TrackedShare { runId: string; id: string; expiresAt: string; revokedAt?: string; }
const EVENT = 'ratecap-share-state';
const key = () => 'ratecap_shares_' + (savedUser()?.id ?? 'anonymous');
const read = () => { try { return sessionStorage.getItem(key()) || '[]'; } catch { return '[]'; } };
const subscribe = (callback:()=>void) => { window.addEventListener(EVENT, callback); return () => window.removeEventListener(EVENT, callback); };
export function trackShare(share: TrackedShare) {
  try { const current = JSON.parse(read()) as TrackedShare[]; sessionStorage.setItem(key(), JSON.stringify([...current.filter(s=>s.id!==share.id),share])); window.dispatchEvent(new Event(EVENT)); } catch { /* Optional display metadata; never stores the share token. */ }
}
export function useTrackedShares(): TrackedShare[] { const raw = useSyncExternalStore(subscribe,read); try { return JSON.parse(raw); } catch { return []; } }
export function shareStatus(shares: TrackedShare[], runId: string, now: number) {
  const matches = shares.filter(s=>s.runId===runId);
  if (!matches.length) return 'Not tracked';
  if (matches.some(s=>!s.revokedAt && Date.parse(s.expiresAt)-now>86400000)) return 'Active';
  if (matches.some(s=>!s.revokedAt && Date.parse(s.expiresAt)>now)) return 'Expiring';
  return matches.every(s=>s.revokedAt) ? 'Revoked' : 'Expired';
}
