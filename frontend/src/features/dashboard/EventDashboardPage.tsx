import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Stack,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  Button,
  ButtonBase,
  Skeleton,
  TextField,
  InputAdornment,
  IconButton,
  MenuItem,
} from '@mui/material';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import DirectionsBusOutlinedIcon from '@mui/icons-material/DirectionsBusOutlined';
import HotelOutlinedIcon from '@mui/icons-material/HotelOutlined';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import AddIcon from '@mui/icons-material/Add';
import DownloadIcon from '@mui/icons-material/Download';
import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined';
import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import NoMealsOutlinedIcon from '@mui/icons-material/NoMealsOutlined';
import BedOutlinedIcon from '@mui/icons-material/BedOutlined';
import MedicationOutlinedIcon from '@mui/icons-material/MedicationOutlined';
import { toast } from 'react-toastify';
import type { DashboardData, EvacuationEvent, RiskLevel, Shelter, SpecialNeedCategory } from '../../types';
import {
  fetchAllShelters,
  fetchDashboard,
  fetchEvent,
  fetchStockForecast,
  summaryReportExportUrl,
  updateEvent,
  type StockForecastData,
} from '../../lib/api/endpoints';
import { ErrorState } from '../../components/ui/ErrorState';
import { RiskBadge } from '../../components/ui/RiskBadge';
import { HelpTip } from '../../components/ui/HelpTip';
import { Panel, FigureGrid } from '../../components/ui/Panel';
import { RecordCardMenu } from '../../components/ui/RecordCard';
import { FormDialog, FormSection } from '../../components/ui/FormDialog';
import { DIVIDER, FAINT, INK, LINE, MUTED, WARNING_TEXT } from '../../components/ui/recordCardStyles';
import { GettingStartedCard } from './GettingStartedCard';
import { EventStatusBadge } from '../events/EventStatusBadge';
import { useAuth } from '../auth/AuthContext';
import { specialNeedCategoryLabels } from '../../constants/specialNeeds';
import { SpecialNeedIcon } from '../../components/ui/SpecialNeedIcon';
import { DashboardCharts } from './DashboardCharts';
import { connectEcho } from '../../lib/echo';

const numberFormat = new Intl.NumberFormat('hu-HU');

const riskTextColor: Record<RiskLevel, string> = {
  low: INK,
  medium: WARNING_TEXT,
  high: '#a3172b',
  critical: '#a3172b',
};

const DAY_MS = 86_400_000;

/** Kattintható szám a táblázatban (a pontozott aláhúzás helyett rendes link-stílus). */
function NumberLink({ value, onClick }: { value: number; onClick: () => void }) {
  if (value === 0) return <>{value}</>;
  return (
    <ButtonBase
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      sx={{
        font: 'inherit',
        fontWeight: 700,
        color: 'primary.main',
        borderRadius: '4px',
        px: 0.5,
        mx: -0.5,
        '&:hover': { textDecoration: 'underline' },
        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
      }}
    >
      {value}
    </ButtonBase>
  );
}

function DashboardSkeleton() {
  return (
    <Box aria-hidden="true">
      <Skeleton width="45%" height={44} />
      <Skeleton width="25%" height={24} sx={{ mb: 3 }} />
      <Skeleton variant="rounded" height={200} sx={{ borderRadius: '12px', mb: 3 }} />
      <Skeleton variant="rounded" height={280} sx={{ borderRadius: '14px' }} />
    </Box>
  );
}

export function EventDashboardPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [event, setEvent] = useState<EvacuationEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [stockForecast, setStockForecast] = useState<StockForecastData | null>(null);

  const canEditEvent = user?.role?.code === 'admin' || user?.role?.code === 'manager';
  const canOperate = user?.role?.code !== 'auditor';

  function reload() {
    if (!eventId) return;
    fetchDashboard(eventId).then(setData).catch(() => setError('A dashboard adatok betöltése nem sikerült (lehet, hogy nincs jogosultsága).'));
    fetchEvent(eventId).then(setEvent).catch(() => setEvent(null));
    fetchStockForecast(eventId).then(setStockForecast).catch(() => setStockForecast(null));
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // A 30s pollozás helyett a befogadóhelyi kapacitás/kockázat WebSocketen
  // (Reverb) érkező változására reagálunk. Szándékosan nem az egyedi
  // eseménymezőkből rakjuk össze a frissített state-et (pl. overall_risk,
  // arrived_count), mert azok kiszámítása a backend CapacityRiskService-ben
  // több, egymással összefüggő tényezőt kombinál — a duplikált
  // kliensoldali logika könnyen szinkronizálatlanná válna. Ehelyett a
  // push-esemény csak triggerként szolgál egy azonnali, célzott
  // frissítéshez.
  //
  // A csatornát magát NEM hagyjuk el (leaveChannel) ennek a komponensnek a
  // cleanupjában: az EventSubNav (EventLayout.tsx) ugyanezen a csatornán,
  // de a teljes esemény-munkamenet alatt állandóan feliratkozva van.
  useEffect(() => {
    if (!eventId) return;

    const channel = connectEcho().private(`event.${eventId}.updates`);
    channel.listen('.shelter.capacity.updated', () => {
      fetchDashboard(eventId).then(setData).catch(() => {});
    });

    return () => {
      channel.stopListening('.shelter.capacity.updated');
    };
  }, [eventId]);

  const selfRegisterUrl = event ? `${window.location.origin}/onkiszolgalo/${event.code}` : '';

  function handleCopyLink() {
    if (!selfRegisterUrl) return;
    navigator.clipboard.writeText(selfRegisterUrl);
    toast.info('Előregisztrációs link a vágólapra másolva.');
  }

  if (error) return <ErrorState message={error} />;
  if (!data || !eventId) return <DashboardSkeleton />;

  const go = (path: string) => () => navigate(`/esemenyek/${eventId}/${path}`);
  const day = event?.starts_at && event.status === 'active' ? Math.floor((Date.now() - new Date(event.starts_at).getTime()) / DAY_MS) + 1 : null;
  const subtitle = [
    event?.code,
    event?.starts_at ? `kezdés ${new Date(event.starts_at).toLocaleDateString('hu-HU')}` : null,
    day && day > 0 ? `${day}. nap` : null,
  ].filter(Boolean);

  const shelterTotals = data.shelters.reduce(
    (acc, s) => ({ in: acc.in + s.checked_in_count, cap: acc.cap + s.capacity_limit }),
    { in: 0, cap: 0 },
  );

  const menuActions = [
    ...(canEditEvent ? [{ label: 'Esemény szerkesztése', icon: <EditOutlinedIcon fontSize="small" />, onClick: () => setEditOpen(true) }] : []),
    ...(canEditEvent
      ? [{ label: 'Összesítő jelentés letöltése', icon: <DownloadIcon fontSize="small" />, onClick: () => window.open(summaryReportExportUrl(eventId), '_blank', 'noopener') }]
      : []),
  ];

  return (
    <Box sx={{ color: INK }}>
      {/* Fejléc */}
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 2.5, mb: 3 }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" alignItems="baseline" spacing={1.5} flexWrap="wrap" useFlexGap>
            <Typography component="h1" sx={{ fontSize: { xs: '1.7rem', sm: '2rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
              {event ? event.name : <Skeleton width={320} />}
            </Typography>
            {event && <EventStatusBadge status={event.status} />}
          </Stack>
          {subtitle.length > 0 && <Typography sx={{ mt: 0.75, fontSize: '0.95rem', color: MUTED }}>{subtitle.join(' · ')}</Typography>}
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {canOperate && (
            <>
              <Button variant="outlined" startIcon={<AddIcon />} onClick={go('uj-regisztracio')} sx={{ height: 48, borderRadius: '8px', borderColor: LINE, color: INK }}>
                Új regisztráció
              </Button>
              <Button variant="contained" disableElevation startIcon={<QrCodeScannerIcon />} onClick={go('erkeztetes')} sx={{ height: 48, borderRadius: '8px' }}>
                QR érkeztetés
              </Button>
            </>
          )}
          {menuActions.length > 0 && <RecordCardMenu label="További műveletek" actions={menuActions} />}
        </Stack>
      </Box>

      <GettingStartedCard eventId={eventId} sheltersAssigned={data.shelters.length > 0} hasRegistrations={data.registered_count > 0} />

      {/* Fő számok */}
      <Box sx={{ mb: 3 }}>
        <FigureGrid
          items={[
            { label: 'Regisztrált', value: numberFormat.format(data.registered_count), unit: 'fő', icon: <PeopleAltOutlinedIcon />, onClick: go('szemelyek') },
            { label: 'Család', value: numberFormat.format(data.families_count), icon: <GroupsOutlinedIcon />, onClick: go('csaladok') },
            { label: 'Befogadóhelyre érkezett', value: numberFormat.format(data.arrived_count), unit: 'fő', icon: <HomeOutlinedIcon />, onClick: go('szemelyek?status=arrived_shelter') },
            {
              label: 'Központi szállítást igényel',
              value: numberFormat.format(data.central_transport_required_count),
              unit: 'fő',
              icon: <DirectionsBusOutlinedIcon />,
              onClick: go('szemelyek?central_transport_required=1'),
            },
            {
              label: 'Elszállásolást igényel',
              value: numberFormat.format(data.central_accommodation_required_count),
              unit: 'fő',
              icon: <HotelOutlinedIcon />,
              onClick: go('szemelyek?central_accommodation_required=1'),
            },
            {
              label: 'Hiányzó',
              value: numberFormat.format(data.status_breakdown.missing ?? 0),
              unit: 'fő',
              icon: <PersonSearchOutlinedIcon />,
              onClick: go('szemelyek?status=missing'),
              color: (data.status_breakdown.missing ?? 0) > 0 ? '#a3172b' : undefined,
            },
          ]}
        />
      </Box>

      {/* Befogadóhelyi kapacitások */}
      <Panel
        title="Befogadóhelyi kapacitások"
        help={
          <HelpTip text="A kockázati szint egy számított pontszám: a telítettség 70%, az egyedi igényű személyek aránya 20%, a még szállításra váró (nem érkeztetett) regisztráltak aránya 10% súllyal számít bele. 51 pont alatt alacsony, 51–70 közepes, 71–90 magas, 91 felett kritikus." />
        }
        hint={
          data.shelters.length > 0
            ? `Összesen ${numberFormat.format(shelterTotals.in)} / ${numberFormat.format(shelterTotals.cap)} fő. Koppintson egy befogadóhelyre az ott tartózkodók listájáért.`
            : undefined
        }
        flush
      >
        {data.shelters.length === 0 ? (
          <Typography sx={{ px: 3, pb: 3, color: FAINT }}>Még nincs befogadóhely rendelve az eseményhez.</Typography>
        ) : (
          <Box role="table" aria-label="Befogadóhelyi kapacitások">
            <Box
              role="row"
              sx={{
                display: { xs: 'none', sm: 'grid' },
                gridTemplateColumns: 'minmax(0, 1fr) 130px 90px 110px 100px',
                columnGap: 2,
                px: 3,
                py: 1,
                borderTop: `1px solid ${DIVIDER}`,
                fontSize: '0.8rem',
                color: FAINT,
                '& > *:not(:first-of-type)': { textAlign: 'right' },
              }}
            >
              <span role="columnheader">Befogadóhely</span>
              <span role="columnheader">Bent / kapacitás</span>
              <span role="columnheader">Szabad</span>
              <span role="columnheader">Telítettség</span>
              <span role="columnheader">Kockázat</span>
            </Box>
            {[...data.shelters]
              .sort((a, b) => b.utilization - a.utilization)
              .map((s) => {
                const pct = Math.round(s.utilization * 100);
                const free = Math.max(0, s.capacity_limit - s.checked_in_count);
                return (
                  <ButtonBase
                    key={s.shelter_id}
                    role="row"
                    onClick={go(`szemelyek?shelter_id=${s.shelter_id}`)}
                    sx={{
                      display: 'grid',
                      width: '100%',
                      textAlign: 'left',
                      gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', sm: 'minmax(0, 1fr) 130px 90px 110px 100px' },
                      columnGap: 2,
                      rowGap: 0.25,
                      alignItems: 'center',
                      minHeight: 60,
                      px: 3,
                      py: 1.25,
                      borderTop: `1px solid ${DIVIDER}`,
                      fontVariantNumeric: 'tabular-nums',
                      '&:hover': { bgcolor: '#faf8f7' },
                      '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
                      '& > *:not(:first-of-type)': { textAlign: { sm: 'right' } },
                    }}
                  >
                    <Typography role="cell" sx={{ fontWeight: 650, fontSize: '0.98rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.shelter_name}
                    </Typography>
                    <Typography role="cell" sx={{ fontSize: '0.95rem', display: { xs: 'none', sm: 'block' } }}>
                      <b>{numberFormat.format(s.checked_in_count)}</b> <Box component="span" sx={{ color: MUTED }}>/ {numberFormat.format(s.capacity_limit)}</Box>
                    </Typography>
                    <Typography role="cell" sx={{ fontSize: '0.95rem', color: free === 0 ? '#a3172b' : INK, fontWeight: free === 0 ? 700 : 400, display: { xs: 'none', sm: 'block' } }}>
                      {free === 0 ? 'nincs' : numberFormat.format(free)}
                    </Typography>
                    <Typography role="cell" sx={{ fontSize: '1.05rem', fontWeight: 700, color: riskTextColor[s.risk_level] }}>
                      {pct}%
                      <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' }, fontSize: '0.85rem', fontWeight: 400, color: MUTED }}>
                        {' '}
                        · {s.checked_in_count}/{s.capacity_limit}
                      </Box>
                    </Typography>
                    <Box role="cell" sx={{ display: { xs: 'none', sm: 'block' } }}>
                      <RiskBadge level={s.risk_level} />
                    </Box>
                  </ButtonBase>
                );
              })}
          </Box>
        )}
      </Panel>

      <DashboardCharts data={data} eventId={eventId} />

      {/* Napi készletigény */}
      {stockForecast && (
        <Panel
          title="Napi készletigény"
          hint="A befogadóhelyeken tartózkodók száma és egyedi igényei alapján becsült napi szükséglet. A kiemelt számokra koppintva az érintettek listája nyílik meg."
        >
          <Box sx={{ mb: 2.5 }}>
            <FigureGrid
              min={150}
              items={[
                { label: 'Étkezési adag / nap', value: numberFormat.format(stockForecast.totals.meal_portions_per_day), icon: <RestaurantOutlinedIcon />, onClick: go('szemelyek?status=arrived_shelter') },
                { label: 'Ebből speciális diéta', value: numberFormat.format(stockForecast.totals.special_diet_portions_per_day), icon: <NoMealsOutlinedIcon />, onClick: go('szemelyek?special_need_category=diet') },
                { label: 'Takaró', value: numberFormat.format(stockForecast.totals.blankets_needed), unit: 'db', icon: <BedOutlinedIcon />, onClick: go('szemelyek?status=arrived_shelter') },
                { label: 'Matrac', value: numberFormat.format(stockForecast.totals.mattresses_needed), unit: 'db', icon: <BedOutlinedIcon />, onClick: go('szemelyek?status=arrived_shelter') },
                { label: 'Gyógyszerre szoruló', value: numberFormat.format(stockForecast.totals.medicine_needed_count), unit: 'fő', icon: <MedicationOutlinedIcon />, onClick: go('szemelyek?special_need_category=medical') },
              ]}
            />
          </Box>
          <TableContainer sx={{ border: `1px solid ${LINE}`, borderRadius: '12px' }}>
            <Table sx={{ '& td, & th': { fontVariantNumeric: 'tabular-nums' }, '& tbody tr:last-of-type td': { borderBottom: 0 } }}>
              <TableHead>
                <TableRow>
                  <TableCell>Befogadóhely</TableCell>
                  <TableCell align="right">Létszám</TableCell>
                  <TableCell align="right">Étkezés / nap</TableCell>
                  <TableCell align="right">Diéta / nap</TableCell>
                  <TableCell align="right">Takaró</TableCell>
                  <TableCell align="right">Matrac</TableCell>
                  <TableCell align="right">Gyógyszer</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {stockForecast.by_shelter.map((row) => (
                  <TableRow
                    key={row.shelter_id}
                    hover
                    sx={{ cursor: 'pointer', height: 56 }}
                    onClick={go(`szemelyek?shelter_id=${row.shelter_id}`)}
                  >
                    <TableCell sx={{ fontWeight: 600 }}>{row.shelter_name}</TableCell>
                    <TableCell align="right">{row.checked_in_count}</TableCell>
                    <TableCell align="right">{row.meal_portions_per_day}</TableCell>
                    <TableCell align="right">
                      <NumberLink
                        value={row.special_diet_portions_per_day}
                        onClick={go(`szemelyek?shelter_id=${row.shelter_id}&special_need_category=diet`)}
                      />
                    </TableCell>
                    <TableCell align="right">{row.blankets_needed}</TableCell>
                    <TableCell align="right">{row.mattresses_needed}</TableCell>
                    <TableCell align="right">
                      <NumberLink
                        value={row.medicine_needed_count}
                        onClick={go(`szemelyek?shelter_id=${row.shelter_id}&special_need_category=medical`)}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Panel>
      )}

      {/* Speciális igények */}
      <Panel title="Speciális igények" hint="Koppintson egy kategóriára az érintettek listájáért.">
        <FigureGrid
          min={170}
          items={Object.entries(data.special_needs_by_category).map(([category, count]) => ({
            label: specialNeedCategoryLabels[category as SpecialNeedCategory] ?? category,
            value: numberFormat.format(count),
            unit: 'fő',
            icon: <SpecialNeedIcon category={category as SpecialNeedCategory} fontSize="small" />,
            onClick: go(`szemelyek?special_need_category=${category}`),
          }))}
        />
      </Panel>

      {/* Önkiszolgáló link */}
      {event && (
        <Panel
          title="Lakossági előregisztrációs link"
          hint="Ossza meg a lakossággal (pl. közlemény, önkormányzati honlap), hogy a helyszíni kitelepítés előtt regisztrálhassanak és QR-kódot kapjanak."
        >
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField
              value={selfRegisterUrl}
              fullWidth
              sx={{ '& .MuiOutlinedInput-root': { height: 48, bgcolor: '#faf8f7', borderRadius: '8px' } }}
              slotProps={{
                input: {
                  readOnly: true,
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={handleCopyLink} edge="end" aria-label="Link másolása">
                        <ContentCopyIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ),
                },
                htmlInput: { 'aria-label': 'Előregisztrációs link' },
              }}
            />
            <Button variant="outlined" onClick={handleCopyLink} startIcon={<ContentCopyIcon />} sx={{ height: 48, flexShrink: 0, borderRadius: '8px', borderColor: LINE, color: INK }}>
              Link másolása
            </Button>
          </Stack>
        </Panel>
      )}

      {editOpen && event && (
        <EditEventDialog
          event={event}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            reload();
          }}
        />
      )}
    </Box>
  );
}

const eventStatusOptions: { key: EvacuationEvent['status']; label: string; hint: string }[] = [
  { key: 'draft', label: 'Tervezet', hint: 'Előkészítés, még nem lehet regisztrálni' },
  { key: 'active', label: 'Aktív', hint: 'Folyik a kitelepítés' },
  { key: 'paused', label: 'Szüneteltetve', hint: 'Átmenetileg leállítva' },
  { key: 'closed', label: 'Lezárva', hint: 'Befejeződött, csak olvasható' },
];

function StatusChoice({ value, onChange }: { value: EvacuationEvent['status']; onChange: (v: EvacuationEvent['status']) => void }): ReactNode {
  return (
    <Box role="radiogroup" aria-label="Állapot" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1.25 }}>
      {eventStatusOptions.map((o) => {
        const selected = value === o.key;
        return (
          <ButtonBase
            key={o.key}
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.key)}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 0.5,
              minHeight: 72,
              px: 1.75,
              py: 1.5,
              textAlign: 'left',
              borderRadius: '10px',
              border: '1.5px solid',
              borderColor: selected ? INK : LINE,
              '&:hover': { borderColor: selected ? INK : '#b9b0af' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            <Typography component="span" sx={{ fontSize: '0.95rem', fontWeight: selected ? 700 : 600 }}>
              {o.label}
            </Typography>
            <Typography component="span" sx={{ fontSize: '0.8rem', color: MUTED, lineHeight: 1.35 }}>
              {o.hint}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
}

function EditEventDialog({ event, onClose, onSaved }: { event: EvacuationEvent; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(event.name);
  const [status, setStatus] = useState<EvacuationEvent['status']>(event.status);
  const [shelterRows, setShelterRows] = useState(
    (event.shelters ?? []).map((s) => ({ shelter_id: s.shelter_id, name: s.shelter_name, capacity_limit: s.capacity_limit })),
  );
  const [allShelters, setAllShelters] = useState<Shelter[]>([]);
  const [newShelterId, setNewShelterId] = useState('');
  const [newCapacity, setNewCapacity] = useState(50);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchAllShelters().then(setAllShelters).catch(() => setAllShelters([]));
  }, []);

  function handleSelectNewShelter(shelterId: string) {
    setNewShelterId(shelterId);
    const shelter = allShelters.find((s) => s.id === shelterId);
    if (shelter) setNewCapacity(shelter.capacity_total);
  }

  function addShelterRow() {
    if (!newShelterId) return;
    const shelter = allShelters.find((s) => s.id === newShelterId);
    if (!shelter) return;
    if (shelterRows.some((r) => r.shelter_id === newShelterId)) {
      toast.warning('Ez a befogadóhely már hozzá van rendelve.');
      return;
    }
    setShelterRows((rows) => [...rows, { shelter_id: shelter.id, name: shelter.name, capacity_limit: newCapacity }]);
    setNewShelterId('');
    setNewCapacity(50);
  }

  function removeShelterRow(shelterId: string) {
    setShelterRows((rows) => rows.filter((r) => r.shelter_id !== shelterId));
  }

  function updateCapacity(shelterId: string, capacity: number) {
    setShelterRows((rows) => rows.map((r) => (r.shelter_id === shelterId ? { ...r, capacity_limit: capacity } : r)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await updateEvent(event.id, {
        name,
        status,
        shelters: shelterRows.map((r) => ({ shelter_id: r.shelter_id, capacity_limit: r.capacity_limit })),
      });
      toast.success('Esemény frissítve.');
      onSaved();
    } catch {
      toast.error('A mentés nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const availableShelters = allShelters.filter((s) => !shelterRows.some((r) => r.shelter_id === s.id));

  return (
    <FormDialog title="Esemény szerkesztése" subtitle={event.code} onClose={onClose} onSubmit={handleSubmit} submitLabel="Változások mentése" isSubmitting={isSubmitting}>
      <FormSection title="Alapadatok">
        <TextField label="Esemény neve" required fullWidth value={name} onChange={(e) => setName(e.target.value)} />
      </FormSection>

      <FormSection title="Állapot">
        <StatusChoice value={status} onChange={setStatus} />
      </FormSection>

      <FormSection title="Befogadóhelyek és kapacitás" hint="Az itt megadott kapacitás csak erre az eseményre érvényes.">
        <Stack spacing={1}>
          {shelterRows.length === 0 && <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Még nincs hozzárendelt befogadóhely.</Typography>}
          {shelterRows.map((row) => (
            <Stack
              key={row.shelter_id}
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ px: 1.5, py: 1, border: `1px solid ${LINE}`, borderRadius: '10px' }}
            >
              <Typography sx={{ flex: 1, fontWeight: 600, minWidth: 0 }}>{row.name}</Typography>
              <TextField
                type="number"
                size="small"
                value={row.capacity_limit}
                onChange={(e) => updateCapacity(row.shelter_id, Number(e.target.value))}
                sx={{ width: 120 }}
                slotProps={{ input: { endAdornment: <InputAdornment position="end">fő</InputAdornment> }, htmlInput: { 'aria-label': `${row.name} kapacitása` } }}
              />
              <IconButton aria-label={`${row.name} eltávolítása`} onClick={() => removeShelterRow(row.shelter_id)} sx={{ color: MUTED }}>
                <DeleteOutlineIcon />
              </IconButton>
            </Stack>
          ))}
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 140px auto' }, gap: 1.5, mt: 2, alignItems: 'center' }}>
          <TextField select label="Befogadóhely hozzáadása" fullWidth value={newShelterId} onChange={(e) => handleSelectNewShelter(e.target.value)}>
            {availableShelters.map((s) => (
              <MenuItem key={s.id} value={s.id} sx={{ minHeight: 44 }}>
                {s.name} (kapacitás: {s.capacity_total})
              </MenuItem>
            ))}
          </TextField>
          <TextField
            type="number"
            label="Kapacitás"
            value={newCapacity}
            onChange={(e) => setNewCapacity(Number(e.target.value))}
            slotProps={{ input: { endAdornment: <InputAdornment position="end">fő</InputAdornment> } }}
          />
          <Button onClick={addShelterRow} disabled={!newShelterId} startIcon={<AddIcon />} variant="outlined" sx={{ height: 56, borderRadius: '8px' }}>
            Hozzáadás
          </Button>
        </Box>
      </FormSection>
    </FormDialog>
  );
}
