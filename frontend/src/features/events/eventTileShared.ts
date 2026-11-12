import { useEffect, useState } from 'react';
import type { DashboardData, EvacuationEvent } from '../../types';
import { fetchDashboard, fetchIncidents } from '../../lib/api/endpoints';

export const INK = '#1d1718';
export const MUTED = '#6b5e5f';
export const FAINT = '#8a7d7e';
export const LINE = '#e3dddc';

/* A név linkjének ::after rétege az egész sort kattinthatóvá teszi;
   a soron lévő külön gombok (pl. ⋯ menü) e fölé kerülnek. */
export const stretchedLinkSx = {
  color: 'inherit',
  textDecoration: 'none',
  '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit' },
  '&:focus-visible': { outline: 'none' },
  '&:focus-visible::after': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
} as const;

/** Egy folyamatban lévő esemény élő adatai a listasorhoz. `null` mező = nem sikerült betölteni. */
export interface EventSnapshot {
  dashboard: DashboardData | null;
  openIncidents: number | null;
}

/**
 * A folyamatban lévő események áttekintő adatai (dashboard + nyitott
 * rendkívüli események száma), eseményenként. Hiányzó kulcs = még tölt.
 */
export function useEventSnapshots(events: EvacuationEvent[]): Record<string, EventSnapshot> {
  const [snapshots, setSnapshots] = useState<Record<string, EventSnapshot>>({});
  const ids = events
    .filter((e) => e.status === 'active' || e.status === 'paused')
    .map((e) => e.id)
    .join(',');

  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    ids.split(',').forEach((id) => {
      Promise.allSettled([fetchDashboard(id), fetchIncidents(id, 'open')]).then(([dash, inc]) => {
        if (cancelled) return;
        setSnapshots((prev) => ({
          ...prev,
          [id]: {
            dashboard: dash.status === 'fulfilled' ? dash.value : null,
            openIncidents: inc.status === 'fulfilled' ? inc.value.length : null,
          },
        }));
      });
    });
    return () => {
      cancelled = true;
    };
  }, [ids]);

  return snapshots;
}
