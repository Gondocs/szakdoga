import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Typography, ButtonBase, Skeleton } from '@mui/material';
import LocationCityOutlinedIcon from '@mui/icons-material/LocationCityOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import RuleIcon from '@mui/icons-material/Rule';
import BlockIcon from '@mui/icons-material/Block';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import { toast } from 'react-toastify';
import type { RepatriationAuthorization, RepatriationStatus } from '../../types';
import { fetchRepatriationAuthorizations, upsertRepatriationAuthorization } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { FigureGrid } from '../../components/ui/Panel';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import {
  RecordCard,
  RecordCardDetails,
  RecordCardFigure,
  RecordCardFigures,
  RecordCardHeader,
  RecordCardSection,
  RecordCardSkeleton,
} from '../../components/ui/RecordCard';
import { INK, LINE, MUTED, SUCCESS_TEXT, WARNING_TEXT, recordListSx } from '../../components/ui/recordCardStyles';

const STATUSES: { key: RepatriationStatus; label: string; color: string }[] = [
  { key: 'not_permitted', label: 'Nem engedélyezett', color: '#6b5e5f' },
  { key: 'conditional', label: 'Feltételes', color: WARNING_TEXT },
  { key: 'permitted', label: 'Engedélyezett', color: SUCCESS_TEXT },
];

const statusMeta = Object.fromEntries(STATUSES.map((s) => [s.key, s])) as Record<RepatriationStatus, (typeof STATUSES)[number]>;

const numberFormat = new Intl.NumberFormat('hu-HU');
const DETAILS_COLUMNS = { xs: '1fr', md: '330px minmax(0, 1fr)' };

type FilterKey = 'all' | RepatriationStatus;

/** Három nagy, egymás melletti választógomb az engedélyezési állapothoz. */
function StatusSwitch({ value, onChange, disabled }: { value: RepatriationStatus; onChange: (s: RepatriationStatus) => void; disabled?: boolean }) {
  return (
    <Box
      role="radiogroup"
      aria-label="Visszatelepítési engedély"
      sx={{ position: 'relative', zIndex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', border: `1px solid ${LINE}`, borderRadius: '10px', overflow: 'hidden' }}
    >
      {STATUSES.map((s, i) => {
        const selected = value === s.key;
        return (
          <ButtonBase
            key={s.key}
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => !selected && onChange(s.key)}
            sx={{
              minHeight: 48,
              px: 1,
              fontSize: '0.88rem',
              fontWeight: selected ? 700 : 500,
              lineHeight: 1.25,
              textAlign: 'center',
              color: selected ? '#fff' : INK,
              bgcolor: selected ? (s.key === 'not_permitted' ? '#4a3f40' : s.color) : 'background.paper',
              borderLeft: i > 0 ? `1px solid ${LINE}` : 'none',
              transition: 'background-color 0.15s, color 0.15s',
              '&:hover': selected ? undefined : { bgcolor: '#faf8f7' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
            }}
          >
            {s.label}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

export function RepatriationPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = user?.role?.code === 'admin' || user?.role?.code === 'manager';

  const [rows, setRows] = useState<RepatriationAuthorization[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<FilterKey>('all');

  function load() {
    if (!eventId) return;
    fetchRepatriationAuthorizations(eventId)
      .then(setRows)
      .finally(() => setIsLoading(false));
  }

  useEffect(load, [eventId]);

  async function handleStatusChange(municipalityId: number, status: RepatriationStatus) {
    if (!eventId) return;
    setSavingId(municipalityId);
    // Azonnali visszajelzés: a választás rögtön látszik, hiba esetén újratöltjük.
    setRows((prev) => prev.map((r) => (r.municipality_id === municipalityId ? { ...r, status } : r)));
    try {
      await upsertRepatriationAuthorization(eventId, { municipality_id: municipalityId, status });
      toast.success('Visszatelepítési engedély frissítve.');
    } catch {
      toast.error('A frissítés nem sikerült.');
    } finally {
      setSavingId(null);
      load();
    }
  }

  const summary = useMemo(() => {
    const totalPersons = rows.reduce((sum, r) => sum + r.person_count, 0);
    const totalReturned = rows.reduce((sum, r) => sum + r.returned_count, 0);
    return {
      permitted: rows.filter((r) => r.status === 'permitted').length,
      conditional: rows.filter((r) => r.status === 'conditional').length,
      notPermitted: rows.filter((r) => r.status === 'not_permitted').length,
      totalPersons,
      totalReturned,
    };
  }, [rows]);

  const visible = (filter === 'all' ? rows : rows.filter((r) => r.status === filter)).sort((a, b) => a.municipality_name.localeCompare(b.municipality_name, 'hu'));

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ mb: 4, maxWidth: 820 }}>
        <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
          Visszatelepítés
        </Typography>
        <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>
          Településenként dönthető el, hogy a lakosok hazatérhetnek-e. Csak engedélyezett vagy feltételes településhez tartozó lakos erősítheti meg önkiszolgálóan a visszatérését.
        </Typography>
      </Box>

      {isLoading ? (
        <>
          <Skeleton variant="rounded" height={96} sx={{ borderRadius: '12px', mb: 3 }} />
          <Box sx={recordListSx}>
            {[0, 1].map((i) => (
              <RecordCardSkeleton key={i} />
            ))}
          </Box>
        </>
      ) : rows.length === 0 ? (
        <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
          <Typography sx={{ fontWeight: 600 }}>Még nincs regisztrált személyekhez tartozó település.</Typography>
          <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>A települések a regisztrált személyek lakóhelye alapján jelennek meg itt.</Typography>
        </Box>
      ) : (
        <>
          <Box sx={{ mb: 3 }}>
            <FigureGrid
              min={160}
              items={[
                { label: 'Érintett település', value: rows.length, icon: <LocationCityOutlinedIcon /> },
                { label: 'Engedélyezett', value: summary.permitted, icon: <CheckCircleOutlineIcon />, color: summary.permitted ? SUCCESS_TEXT : undefined },
                { label: 'Feltételes', value: summary.conditional, icon: <RuleIcon />, color: summary.conditional ? WARNING_TEXT : undefined },
                { label: 'Nem engedélyezett', value: summary.notPermitted, icon: <BlockIcon /> },
                {
                  label: 'Hazatért',
                  value: `${numberFormat.format(summary.totalReturned)} / ${numberFormat.format(summary.totalPersons)}`,
                  unit: 'fő',
                  icon: <HomeOutlinedIcon />,
                  onClick: () => navigate(`/esemenyek/${eventId}/szemelyek?status=returned_home`),
                },
              ]}
            />
          </Box>

          <Box sx={{ mb: 3 }}>
            <UnderlineTabs<FilterKey>
              ariaLabel="Szűrés engedély szerint"
              value={filter}
              onChange={setFilter}
              tabs={[
                { key: 'all', label: 'Mind', count: rows.length },
                { key: 'permitted', label: 'Engedélyezett', count: summary.permitted },
                { key: 'conditional', label: 'Feltételes', count: summary.conditional },
                { key: 'not_permitted', label: 'Nem engedélyezett', count: summary.notPermitted },
              ]}
            />
          </Box>

          {visible.length === 0 ? (
            <Typography sx={{ color: MUTED }}>Ebben a kategóriában nincs település.</Typography>
          ) : (
            <Box key={filter} sx={recordListSx} className="stagger-in">
              {visible.map((r) => {
                const remaining = Math.max(0, r.person_count - r.returned_count);
                const meta = statusMeta[r.status];
                return (
                  <RecordCard key={r.municipality_id} interactive>
                    <RecordCardHeader
                      status={{ label: meta.label, color: meta.color }}
                      title={r.municipality_name}
                      subtitle={[
                        r.window_starts_at ? `hazatérés ${new Date(r.window_starts_at).toLocaleDateString('hu-HU')}-tól` : null,
                        r.conditions_note,
                      ]}
                      href={`/esemenyek/${eventId}/szemelyek?municipality_id=${r.municipality_id}`}
                      openLabel={`${r.municipality_name} – regisztráltak listája`}
                    />
                    <RecordCardDetails columns={DETAILS_COLUMNS}>
                      <RecordCardFigures>
                        <RecordCardFigure label="Érintett" value={numberFormat.format(r.person_count)} unit="fő" />
                        <RecordCardFigure label="Hazatért" value={numberFormat.format(r.returned_count)} unit="fő" color={r.returned_count > 0 ? SUCCESS_TEXT : undefined} />
                        <RecordCardFigure label="Még kint" value={numberFormat.format(remaining)} unit="fő" />
                      </RecordCardFigures>
                      <RecordCardSection label="Engedély">
                        {canManage ? (
                          <StatusSwitch value={r.status} disabled={savingId === r.municipality_id} onChange={(s) => handleStatusChange(r.municipality_id, s)} />
                        ) : (
                          <Typography sx={{ fontSize: '1rem', fontWeight: 650, color: meta.color }}>{meta.label}</Typography>
                        )}
                      </RecordCardSection>
                    </RecordCardDetails>
                  </RecordCard>
                );
              })}
            </Box>
          )}
        </>
      )}
    </Box>
  );
}
