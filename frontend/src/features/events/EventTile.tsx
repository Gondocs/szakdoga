import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Skeleton, Stack, Typography } from '@mui/material';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import type { EvacuationEvent } from '../../types';
import {
  RecordCard,
  RecordCardActions,
  RecordCardDetails,
  RecordCardFigure,
  RecordCardFigures,
  RecordCardHeader,
  RecordCardSection,
} from '../../components/ui/RecordCard';
import { FAINT, INK, INK_MUTED, MUTED, WARNING_TEXT } from '../../components/ui/recordCardStyles';
import type { EventSnapshot } from './eventTileShared';

const DAY_MS = 86_400_000;
const numberFormat = new Intl.NumberFormat('hu-HU');

/** Számok · befogadóhelyek; a befogadóhely-lista kapja a maradék helyet, hogy a nevek kiférjenek. */
const EVENT_DETAILS_COLUMNS = { xs: '1fr', md: '300px minmax(0, 1fr)' };

/** Hányadik napja tart (a kezdés napja az 1. nap). */
function runningDay(startIso: string | null): number | null {
  if (!startIso) return null;
  const diff = Math.floor((Date.now() - new Date(startIso).getTime()) / DAY_MS);
  return diff < 0 ? null : diff + 1;
}

function ActionButton({ to, icon, children, tone }: { to: string; icon: ReactNode; children: ReactNode; tone?: string }) {
  return (
    <Button
      component={RouterLink}
      to={to}
      startIcon={icon}
      sx={{
        minHeight: 44,
        px: 1.5,
        borderRadius: '8px',
        fontSize: '0.92rem',
        fontWeight: 600,
        color: tone ?? INK,
        '& .MuiButton-startIcon': { color: tone ?? MUTED },
        '&:hover': { bgcolor: 'rgba(29, 23, 24, 0.05)' },
      }}
    >
      {children}
    </Button>
  );
}

/**
 * Folyamatban lévő esemény sora (események oldal, kezdőlap): fejléc,
 * kulcsszámok, a legtelítettebb befogadóhelyek összesített telítettséggel,
 * alul vízszintes gombsáv.
 */
export function OngoingEventRow({
  event,
  snapshot,
  canOperate,
  menu,
}: {
  event: EvacuationEvent;
  /** `undefined` = még tölt. */
  snapshot: EventSnapshot | undefined;
  /** Regisztrálhat / érkeztethet-e (pl. az auditor nem). */
  canOperate: boolean;
  menu?: ReactNode;
}) {
  const paused = event.status === 'paused';
  const day = paused ? null : runningDay(event.starts_at);
  const base = `/esemenyek/${event.id}`;
  const dash = snapshot?.dashboard;
  const loading = snapshot === undefined;
  const ink = paused ? INK_MUTED : INK;

  const figure = (n: number | undefined) =>
    loading ? <Skeleton width={36} /> : n === undefined ? '–' : numberFormat.format(n);

  const shelters = [...(dash?.shelters ?? [])].sort((a, b) => b.utilization - a.utilization);
  const shownShelters = shelters.slice(0, 3);
  const totalIn = shelters.reduce((sum, s) => sum + s.checked_in_count, 0);
  const totalCapacity = shelters.reduce((sum, s) => sum + s.capacity_limit, 0);
  const totalPct = totalCapacity > 0 ? Math.round((totalIn / totalCapacity) * 100) : null;
  const incidents = snapshot?.openIncidents;

  const sheltersLabel = (
    <>
      Befogadóhelyek
      {totalPct !== null && (
        <Box component="span" sx={{ color: totalPct >= 90 ? WARNING_TEXT : MUTED, fontWeight: 600 }}>
          {' '}
          · {numberFormat.format(totalIn)} / {numberFormat.format(totalCapacity)} fő ({totalPct}%)
        </Box>
      )}
    </>
  );

  return (
    <RecordCard muted={paused} interactive menu={menu}>
      <RecordCardHeader
        status={paused ? { label: 'Szüneteltetve', color: WARNING_TEXT } : undefined}
        title={event.name}
        subtitle={[
          event.code,
          event.starts_at ? `kezdés ${new Date(event.starts_at).toLocaleDateString('hu-HU')}` : null,
          day ? `${day}. nap` : null,
        ]}
        muted={paused}
        hasMenu={!!menu}
        href={`${base}/attekintes`}
      />

      <RecordCardDetails columns={EVENT_DETAILS_COLUMNS}>
        <RecordCardFigures>
          <RecordCardFigure label="Regisztrált" value={figure(dash?.registered_count)} unit={dash ? 'fő' : undefined} color={ink} />
          <RecordCardFigure label="Család" value={figure(dash?.families_count)} color={ink} />
          <RecordCardFigure label="Befogadva" value={figure(dash?.arrived_count)} unit={dash ? 'fő' : undefined} color={ink} />
        </RecordCardFigures>

        <RecordCardSection label={sheltersLabel}>
          {loading ? (
            <>
              <Skeleton width="70%" height={22} />
              <Skeleton width="55%" height={22} />
            </>
          ) : shelters.length === 0 ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs hozzárendelt befogadóhely</Typography>
          ) : (
            <Stack spacing={0.5}>
              {shownShelters.map((s) => {
                const full = s.checked_in_count >= s.capacity_limit;
                return (
                  <Stack key={s.shelter_id} direction="row" spacing={2} alignItems="baseline" justifyContent="space-between">
                    <Typography sx={{ fontSize: '0.95rem', fontWeight: 600, color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.shelter_name}
                    </Typography>
                    <Typography sx={{ fontSize: '0.9rem', color: full ? WARNING_TEXT : MUTED, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      <Box component="span" sx={{ fontWeight: 700, color: full ? WARNING_TEXT : ink }}>
                        {numberFormat.format(s.checked_in_count)}
                      </Box>{' '}
                      / {numberFormat.format(s.capacity_limit)} fő
                    </Typography>
                  </Stack>
                );
              })}
              {shelters.length > shownShelters.length && (
                <Typography sx={{ fontSize: '0.85rem', color: MUTED }}>és még {shelters.length - shownShelters.length}</Typography>
              )}
            </Stack>
          )}
        </RecordCardSection>
      </RecordCardDetails>

      <RecordCardActions>
        <Button
          component={RouterLink}
          to={`${base}/attekintes`}
          variant="contained"
          disableElevation
          endIcon={<ArrowForwardIcon />}
          sx={{ minHeight: 44, px: 2, mr: 1, borderRadius: '8px', fontSize: '0.92rem' }}
        >
          Áttekintés
        </Button>
        {canOperate && !paused && (
          <>
            <ActionButton to={`${base}/uj-regisztracio`} icon={<PersonAddAlt1OutlinedIcon />}>
              Új regisztráció
            </ActionButton>
            <ActionButton to={`${base}/erkeztetes`} icon={<QrCodeScannerIcon />}>
              QR érkeztetés
            </ActionButton>
          </>
        )}
        <ActionButton to={`${base}/terkep`} icon={<MapOutlinedIcon />}>
          Térkép
        </ActionButton>
        <ActionButton
          to={`${base}/rendkivuli-esemenyek`}
          icon={<ReportProblemOutlinedIcon />}
          tone={incidents ? 'primary.main' : undefined}
        >
          Rendkívüli események{incidents ? ` (${incidents} nyitott)` : ''}
        </ActionButton>
      </RecordCardActions>
    </RecordCard>
  );
}

/** Lista-sor csontváza (tervezet / lezárt fülek alatt). */
export function EventRowSkeleton() {
  return (
    <Box aria-hidden="true" sx={{ display: 'flex', alignItems: 'center', gap: 3, minHeight: 64, px: 1, borderBottom: '1px solid #ece7e6' }}>
      <Skeleton sx={{ flex: 1, maxWidth: 420 }} height={24} />
      <Skeleton width={160} height={20} sx={{ display: { xs: 'none', md: 'block' } }} />
      <Skeleton width={180} height={20} sx={{ display: { xs: 'none', md: 'block' }, ml: 'auto' }} />
    </Box>
  );
}
