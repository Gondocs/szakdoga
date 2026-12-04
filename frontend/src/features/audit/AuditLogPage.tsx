import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box,
  Typography,
  Collapse,
  Stack,
  TextField,
  MenuItem,
  Button,
  ButtonBase,
  Pagination,
  Switch,
  FormControlLabel,
  Tooltip,
  Skeleton,
  InputAdornment,
} from '@mui/material';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { formatDistanceToNow } from 'date-fns';
import { hu } from 'date-fns/locale';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import LoginIcon from '@mui/icons-material/Login';
import LogoutIcon from '@mui/icons-material/Logout';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import AutoDeleteOutlinedIcon from '@mui/icons-material/AutoDeleteOutlined';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import DirectionsBusOutlinedIcon from '@mui/icons-material/DirectionsBusOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import SearchIcon from '@mui/icons-material/Search';
import TuneIcon from '@mui/icons-material/Tune';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import type { AuditLogEntry, AuditLogFilterOptions, AuditLogRecordedPayload } from '../../types';
import { auditLogExportUrl, fetchAuditLogFilterOptions, fetchAuditLogs, type AuditLogFilters } from '../../lib/api/endpoints';
import { ErrorState } from '../../components/ui/ErrorState';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { DIVIDER, FAINT, INK, LINE, MUTED, controlSx } from '../../components/ui/recordCardStyles';
import { connectEcho } from '../../lib/echo';

const MAX_LIVE_ENTRIES = 15;

const actionMeta: Record<string, { label: string; icon: ReactNode }> = {
  create: { label: 'Létrehozás', icon: <AddCircleOutlineIcon /> },
  update: { label: 'Módosítás', icon: <EditOutlinedIcon /> },
  delete: { label: 'Törlés', icon: <DeleteOutlineIcon /> },
  checkin: { label: 'Érkeztetés', icon: <LoginIcon /> },
  status_update: { label: 'Státuszváltás', icon: <SwapHorizIcon /> },
  shelter_transfer: { label: 'Áthelyezés', icon: <SwapHorizIcon /> },
  qr_issue: { label: 'QR-kód kiadás', icon: <QrCode2Icon /> },
  qr_reissue_lost: { label: 'Elveszett kód pótlása', icon: <WarningAmberIcon /> },
  transport_board: { label: 'Felszállás', icon: <DirectionsBusOutlinedIcon /> },
  transport_alight: { label: 'Leszállás', icon: <DirectionsBusOutlinedIcon /> },
  transport_import: { label: 'Manifeszt import', icon: <UploadFileOutlinedIcon /> },
  self_update: { label: 'Önkiszolgáló frissítés', icon: <EditOutlinedIcon /> },
  self_arrival_confirmed: { label: 'Érkezés megerősítve', icon: <CheckCircleOutlineIcon /> },
  self_return_confirmed: { label: 'Hazatérés megerősítve', icon: <HomeOutlinedIcon /> },
  data_retention_purge: { label: 'Adatmegőrzési törlés', icon: <AutoDeleteOutlinedIcon /> },
  login: { label: 'Bejelentkezés', icon: <LoginIcon /> },
  logout: { label: 'Kijelentkezés', icon: <LogoutIcon /> },
  login_failed: { label: 'Sikertelen bejelentkezés', icon: <WarningAmberIcon /> },
  user_create: { label: 'Felhasználó létrehozása', icon: <AddCircleOutlineIcon /> },
  user_update: { label: 'Felhasználó módosítása', icon: <EditOutlinedIcon /> },
  role_change: { label: 'Szerepkör módosítása', icon: <AdminPanelSettingsOutlinedIcon /> },
};

function actionInfo(action: string) {
  return actionMeta[action] ?? { label: action, icon: <HelpOutlineIcon /> };
}

const entityTypeLabels: Record<string, string> = {
  Person: 'Személy',
  Family: 'Család',
  EvacuationEvent: 'Esemény',
  Shelter: 'Befogadóhely',
  EventShelter: 'Esemény-befogadóhely',
  Municipality: 'Település',
  Vehicle: 'Jármű',
  Transport: 'Szállítás',
  TransportPassenger: 'Utas',
  User: 'Felhasználó',
  Incident: 'Rendkívüli esemény',
  Registration: 'Regisztráció',
  AssemblyPoint: 'Gyülekezőpont',
  CareEvent: 'Ellátási esemény',
};

function buildEntityLink(entityType: string, entityId: string): string | null {
  switch (entityType) {
    case 'Person':
      return `/szemelyek/${entityId}`;
    case 'Family':
      return `/csaladok/${entityId}`;
    case 'EvacuationEvent':
      return `/esemenyek/${entityId}/attekintes`;
    default:
      return null;
  }
}

/** Az érintett elem olvasható neve az előtte/utána állapotból (név, kód, rendszám…). */
function entityName(log: AuditLogEntry): string | null {
  const data = (log.after ?? log.before ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const fullName = [str(data.last_name), str(data.first_name)].filter(Boolean).join(' ');
  return fullName || str(data.name) || str(data.family_code) || str(data.code) || str(data.plate_number) || str(data.label) || null;
}

const FIELD_LABELS: Record<string, string> = {
  event_id: 'Esemény',
  family_id: 'Család',
  municipality_id: 'Település',
  last_name: 'Vezetéknév',
  first_name: 'Keresztnév',
  birth_last_name: 'Születési vezetéknév',
  birth_first_name: 'Születési keresztnév',
  birth_place: 'Születési hely',
  birth_date: 'Születési dátum',
  mother_birth_name: 'Anyja neve',
  address_postal_code: 'Irányítószám',
  address_settlement: 'Település (cím)',
  address_street: 'Utca',
  address_house_number: 'Házszám',
  phone: 'Telefon',
  email: 'E-mail',
  created_by: 'Létrehozta',
  updated_by: 'Módosította',
  gender: 'Nem',
  id_document_number: 'Okmányszám',
  document_photo_front_path: 'Okmányfénykép (első)',
  document_photo_back_path: 'Okmányfénykép (hátsó)',
  person_id: 'Személy',
  status: 'Státusz',
  channel: 'Regisztráció csatorna',
  central_transport_required: 'Központi szállítás igénylése',
  central_accommodation_required: 'Központi elszállásolás igénylése',
  under_regular_medical_care: 'Rendszeres orvosi ellátás',
  own_vehicle: 'Saját jármű',
  travels_alone: 'Egyedül utazik',
  self_arrival_confirmed_at: 'Önálló megérkezés megerősítve',
  registered_at: 'Regisztráció időpontja',
  registered_by: 'Regisztrálta',
  shelter_id: 'Befogadóhely',
  bed_label: 'Ágy/szoba azonosító',
  checked_in_at: 'Érkeztetés időpontja',
  temporary_leave_at: 'Ideiglenes eltávozás',
  temporary_return_at: 'Visszaérkezés',
  checked_in_by: 'Érkeztette',
  name: 'Név',
  address: 'Cím',
  capacity_total: 'Teljes kapacitás',
  accessible_capacity: 'Akadálymentes férőhelyek',
  medical_support_available: 'Egészségügyi ellátás',
  drinking_water_available: 'Ivóvíz elérhető',
  meals_available: 'Étkezés elérhető',
  hygiene_facilities_available: 'Tisztálkodási lehetőség',
  childcare_available: 'Gyermekellátás',
  psychological_support_available: 'Lelki segítségnyújtás',
  house_rules: 'Házirend',
  public_health_notes: 'Közegészségügyi megjegyzés',
  contact_phone: 'Kapcsolattartó telefon',
  plate_number: 'Rendszám',
  label: 'Megnevezés',
  vehicle_type: 'Jármű típusa',
  capacity: 'Kapacitás',
  driver_name: 'Sofőr neve',
  notes: 'Megjegyzés',
  avatar_path: 'Profilkép',
  email_verified_at: 'E-mail megerősítve',
  password: 'Jelszó',
  remember_token: 'Munkamenet-token',
  role_id: 'Szerepkör',
  code: 'Kód',
  starts_at: 'Kezdés időpontja',
  ends_at: 'Befejezés időpontja',
  vehicle_id: 'Jármű',
  last_lat: 'Utolsó pozíció (szélesség)',
  last_lng: 'Utolsó pozíció (hosszúság)',
  last_position_at: 'Utolsó pozíció időpontja',
  origin: 'Indulási pont',
  destination: 'Célállomás',
  escort_name: 'Kísérő neve',
  departure_planned_at: 'Tervezett indulás',
  arrival_planned_at: 'Tervezett érkezés',
  delay_minutes: 'Késés (perc)',
  route_change_note: 'Útvonalváltozás megjegyzés',
  transport_id: 'Jármű/szállítás',
  boarded_at: 'Felszállás időpontja',
  boarded_by: 'Felszállást rögzítette',
  alighted_at: 'Leszállás időpontja',
  alighted_by: 'Leszállást rögzítette',
  family_code: 'Család kód',
  primary_contact_person_id: 'Elsődleges kapcsolattartó',
  category: 'Kategória',
  severity: 'Súlyosság',
  description: 'Leírás',
  reported_by: 'Bejelentette',
  resolved_by: 'Lezárta',
  resolved_at: 'Lezárás időpontja',
  lat: 'Szélesség',
  lng: 'Hosszúság',
  // A public_id/previous_public_id a 2026-11-es biztonsági javítás óta nem
  // kerül a naplóba (bearer titok); a régi bejegyzésekből a migráció törölte.
  qr_token_id: 'QR-kód azonosító',
  previous_qr_token_id: 'Korábbi QR-kód azonosító (visszavont)',
  token_hash: 'Token (kódolt)',
  delivery_method: 'Átadás módja',
  delivered_at: 'Átadás időpontja',
  delivered_by: 'Átadta',
  issued_by: 'Kiállította',
  county: 'Vármegye',
  postal_code: 'Irányítószám',
  type: 'Típus',
  priority: 'Prioritás',
  animal_type: 'Állat típusa',
  count: 'Darabszám',
  stays_at_address: 'A címen marad',
  note: 'Megjegyzés',
  recorded_by: 'Rögzítette',
  recorded_at: 'Rögzítés időpontja',
  capacity_limit: 'Kapacitáskorlát',
  checked_in_count: 'Jelenlegi létszám',
};

const HIDDEN_FIELDS = new Set(['id']);
const ALWAYS_MASKED_FIELDS = new Set(['password', 'token_hash', 'remember_token']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function fieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? key;
}

function formatValue(key: string, value: unknown): string {
  if (ALWAYS_MASKED_FIELDS.has(key)) return value ? '•••• (rejtve)' : '–';
  if (value === null || value === undefined || value === '') return '–';
  if (typeof value === 'boolean') return value ? 'igen' : 'nem';
  if (typeof value === 'string') {
    if (ISO_DATE_RE.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date.toLocaleString('hu-HU');
    }
    if (UUID_RE.test(value)) return `${value.slice(0, 8)}…`;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

// A napló "előtte" és "utána" JSON-állapotát hasonlítja össze mezőnként,
// és csak azokat a mezőket jeleníti meg, amelyeknek ténylegesen
// megváltozott az értéke (a JSON-szerializált formát vetjük össze, hogy a
// beágyazott objektum/tömb mezők is helyesen összehasonlíthatók legyenek)
function FieldDiff({ before, after }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }) {
  const keys = Array.from(new Set([...(before ? Object.keys(before) : []), ...(after ? Object.keys(after) : [])]))
    .filter((k) => !HIDDEN_FIELDS.has(k))
    .sort((a, b) => fieldLabel(a).localeCompare(fieldLabel(b), 'hu'));
  const changed = keys.filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null));

  if (changed.length === 0) {
    return <Typography sx={{ fontSize: '0.9rem', color: MUTED }}>Nincs mezőszintű eltérés.</Typography>;
  }

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: 'minmax(140px, 0.8fr) minmax(0, 1fr) 24px minmax(0, 1fr)' },
        columnGap: 1.5,
        rowGap: { xs: 0.25, sm: 0 },
        fontSize: '0.9rem',
      }}
    >
      {changed.map((key) => (
        <Box key={key} sx={{ display: 'contents', '& > *': { py: { sm: 0.9 }, borderTop: { sm: `1px solid ${DIVIDER}` } } }}>
          <Typography sx={{ fontSize: 'inherit', fontWeight: 650, color: INK, pt: { xs: 1.25 } }}>{fieldLabel(key)}</Typography>
          <Typography sx={{ fontSize: 'inherit', color: MUTED, wordBreak: 'break-word', textDecoration: before ? 'line-through' : 'none', textDecorationColor: '#c9c0bf' }}>
            {before ? formatValue(key, before[key]) : '–'}
          </Typography>
          <Typography aria-hidden="true" sx={{ fontSize: 'inherit', color: FAINT, display: { xs: 'none', sm: 'block' } }}>
            →
          </Typography>
          <Typography sx={{ fontSize: 'inherit', fontWeight: 600, color: INK, wordBreak: 'break-word' }}>
            {after ? formatValue(key, after[key]) : '–'}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function RawJson({ before, after }: { before: unknown; after: unknown }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
      {[
        ['Előtte', before],
        ['Utána', after],
      ].map(([label, value]) => (
        <Box key={label as string} sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: '0.8rem', color: FAINT, mb: 0.5 }}>{label as string}</Typography>
          <Box component="pre" sx={{ m: 0, p: 1.5, fontSize: '0.75rem', overflowX: 'auto', bgcolor: 'background.paper', border: `1px solid ${DIVIDER}`, borderRadius: '8px' }}>
            {value ? JSON.stringify(value, null, 2) : '–'}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/* ---------- egy naplóbejegyzés ---------- */

function LogRow({ log, expanded, onToggle, showRawJson }: { log: AuditLogEntry; expanded: boolean; onToggle: () => void; showRawJson: boolean }) {
  const info = actionInfo(log.action);
  const hasDiff = !!(log.before || log.after);
  const link = buildEntityLink(log.entity_type, log.entity_id);
  const name = entityName(log);
  const typeLabel = entityTypeLabels[log.entity_type] ?? log.entity_type;
  const date = new Date(log.created_at);
  const time = date.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });

  const entity = (
    <>
      {name ?? `#${log.entity_id.slice(0, 8)}`}
      <Box component="span" sx={{ color: FAINT, fontWeight: 400 }}>
        {' '}
        · {typeLabel}
      </Box>
    </>
  );

  return (
    <Box sx={{ '& + &': { borderTop: `1px solid ${DIVIDER}` } }}>
      <Box
        sx={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: { xs: '52px minmax(0, 1fr) auto', sm: '64px 28px minmax(0, 1fr) auto' },
          columnGap: 1.5,
          alignItems: 'center',
          minHeight: 64,
          px: { xs: 2, sm: 2.5 },
          py: 1.25,
          '&:hover': hasDiff ? { bgcolor: '#faf8f7' } : undefined,
        }}
      >
        <Tooltip title={date.toLocaleString('hu-HU')}>
          <Typography sx={{ fontSize: '0.95rem', fontWeight: 600, color: INK, fontVariantNumeric: 'tabular-nums' }}>{time}</Typography>
        </Tooltip>
        <Box sx={{ display: { xs: 'none', sm: 'flex' }, color: log.significant ? 'primary.main' : MUTED, '& svg': { fontSize: 20 } }}>{info.icon}</Box>

        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: '0.95rem', lineHeight: 1.4, color: INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <Box component="span" sx={{ fontWeight: 650 }}>
              {info.label}
            </Box>
            <Box component="span" sx={{ color: FAINT }}>
              {' '}
              —{' '}
            </Box>
            {link ? (
              <Box
                component={RouterLink}
                to={link}
                sx={{ position: 'relative', zIndex: 1, color: INK, fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
              >
                {entity}
              </Box>
            ) : (
              <Box component="span" sx={{ fontWeight: 600 }}>
                {entity}
              </Box>
            )}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ fontSize: '0.85rem', color: MUTED, mt: 0.25, minWidth: 0 }}>
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {log.user ?? 'Rendszer'}
              {log.event && ` · ${log.event.code}`}
            </Box>
            {log.data_masked && (
              <Tooltip title="Egyes érzékeny mezők a szerepköre miatt el vannak rejtve.">
                <VisibilityOffOutlinedIcon sx={{ fontSize: 16, color: FAINT }} aria-label="Részben rejtett adatok" />
              </Tooltip>
            )}
          </Stack>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center">
          {log.significant && (
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 650, color: 'primary.main', whiteSpace: 'nowrap' }}>Jelentős</Typography>
          )}
          {hasDiff && (
            <ButtonBase
              onClick={onToggle}
              aria-expanded={expanded}
              aria-label={expanded ? 'Részletek elrejtése' : 'Részletek megjelenítése'}
              sx={{
                width: 40,
                height: 40,
                borderRadius: '8px',
                color: MUTED,
                // A gomb ::after rétege az egész sort kattinthatóvá teszi.
                '&::after': { content: '""', position: 'absolute', inset: 0 },
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
              }}
            >
              <KeyboardArrowDownIcon sx={{ transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'none' }} />
            </ButtonBase>
          )}
        </Stack>
      </Box>

      {hasDiff && (
        <Collapse in={expanded} timeout="auto" unmountOnExit>
          <Box sx={{ px: { xs: 2, sm: 2.5 }, pb: 2.5, pl: { sm: 'calc(20px + 64px + 28px + 24px)' } }}>
            {showRawJson ? <RawJson before={log.before} after={log.after} /> : <FieldDiff before={log.before} after={log.after} />}
          </Box>
        </Collapse>
      )}
    </Box>
  );
}

function LogRowSkeleton() {
  return (
    <Box aria-hidden="true" sx={{ display: 'flex', alignItems: 'center', gap: 2, minHeight: 64, px: 2.5, '& + &': { borderTop: `1px solid ${DIVIDER}` } }}>
      <Skeleton width={44} height={22} />
      <Box sx={{ flex: 1 }}>
        <Skeleton width="55%" height={22} />
        <Skeleton width="25%" height={18} />
      </Box>
    </Box>
  );
}

/** "Ma", "Tegnap", különben pl. "2026. november 10., hétfő". */
function dayLabel(date: Date): string {
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (diffDays === 0) return 'Ma';
  if (diffDays === 1) return 'Tegnap';
  return date.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
}

const listBoxSx = { bgcolor: 'background.paper', border: `1px solid ${LINE}`, borderRadius: '14px', overflow: 'hidden' } as const;

/* ---------- oldal ---------- */

type Scope = 'all' | 'significant';

export function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [summary, setSummary] = useState<{ today_count: number; today_significant_count: number } | null>(null);
  const [filterOptions, setFilterOptions] = useState<AuditLogFilterOptions>({ users: [], events: [] });

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [scope, setScope] = useState<Scope>('all');
  const [dateFrom, setDateFrom] = useState<Date | null>(null);
  const [dateTo, setDateTo] = useState<Date | null>(null);
  const [action, setAction] = useState('');
  const [userId, setUserId] = useState<number | ''>('');
  const [eventId, setEventId] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchAuditLogFilterOptions().then(setFilterOptions).catch(() => {});
  }, []);

  function currentFilters(): AuditLogFilters {
    return {
      date_from: dateFrom ? dateFrom.toISOString() : undefined,
      date_to: dateTo ? dateTo.toISOString() : undefined,
      action: action || undefined,
      user_id: userId || undefined,
      event_id: eventId || undefined,
      q: search.trim() || undefined,
      significant_only: scope === 'significant' || undefined,
      page,
    };
  }

  // Lapozás, fülváltás vagy a "Szűrés" gomb (reloadKey) tölti újra a listát.
  useEffect(() => {
    setIsLoading(true);
    fetchAuditLogs(currentFilters())
      .then((res) => {
        setLogs(res.data);
        setTotal(res.meta?.total ?? res.data.length);
        setLastPage(res.meta?.last_page ?? 1);
        setSummary(res.meta?.summary ?? null);
      })
      .catch(() => setError('Nincs jogosultsága a napló megtekintéséhez.'))
      .finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, scope, reloadKey]);

  const [liveEntries, setLiveEntries] = useState<AuditLogRecordedPayload[]>([]);

  // Ez az oldal (ellentétben az esemény-scope-olt event.{id}.updates
  // csatornákkal) az egyetlen feliratkozó az "audit-logs" csatornára, ezért
  // itt biztonságos a teljes csatornát lezárni unmountkor — nincs másik
  // komponens, ami megszakadna tőle.
  useEffect(() => {
    const channel = connectEcho().private('audit-logs');
    channel.listen('.audit-log.recorded', (payload: AuditLogRecordedPayload) => {
      setLiveEntries((prev) => [payload, ...prev].slice(0, MAX_LIVE_ENTRIES));
    });

    return () => {
      channel.stopListening('.audit-log.recorded');
      connectEcho().leaveChannel('audit-logs');
    };
  }, []);

  function applyFilters() {
    setPage(1);
    setReloadKey((k) => k + 1);
  }

  function clearFilters() {
    setDateFrom(null);
    setDateTo(null);
    setAction('');
    setUserId('');
    setEventId('');
    setSearch('');
    setPage(1);
    setReloadKey((k) => k + 1);
  }

  const panelFilterCount = [dateFrom, dateTo, action, userId, eventId].filter(Boolean).length;
  const hasActiveFilters = panelFilterCount > 0 || search.trim() !== '';

  // Napok szerinti csoportosítás (a lista időrendben, legújabb elöl érkezik).
  const groups = useMemo(() => {
    const result: { label: string; entries: AuditLogEntry[] }[] = [];
    logs.forEach((log) => {
      const label = dayLabel(new Date(log.created_at));
      const last = result[result.length - 1];
      if (last && last.label === label) last.entries.push(log);
      else result.push({ label, entries: [log] });
    });
    return result;
  }, [logs]);

  if (error) return <ErrorState message={error} />;

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 3 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Műveleti napló
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>
            {summary
              ? `Ma ${summary.today_count} művelet történt, ebből ${summary.today_significant_count} jelentős.`
              : 'Ki, mikor, mit módosított a rendszerben.'}
          </Typography>
        </Box>
        <Button
          variant="outlined"
          startIcon={<DownloadIcon />}
          component="a"
          href={auditLogExportUrl(currentFilters())}
          target="_blank"
          rel="noopener"
          sx={{ height: 48, px: 2.5, borderRadius: '8px', borderColor: LINE, color: INK, width: { xs: '100%', sm: 'auto' } }}
        >
          CSV export
        </Button>
      </Box>

      {liveEntries.length > 0 && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            mb: 3,
            px: 2,
            minHeight: 44,
            border: `1px solid ${LINE}`,
            borderRadius: '10px',
            bgcolor: 'background.paper',
            overflow: 'hidden',
          }}
        >
          <Box
            aria-hidden="true"
            sx={{
              width: 8,
              height: 8,
              flexShrink: 0,
              borderRadius: '50%',
              bgcolor: 'success.main',
              animation: 'live-pulse 2s infinite',
              '@keyframes live-pulse': { '0%, 100%': { opacity: 1 }, '50%': { opacity: 0.3 } },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          <Typography sx={{ fontSize: '0.85rem', fontWeight: 650, flexShrink: 0 }}>Élő</Typography>
          <Box sx={{ display: 'flex', gap: 3, overflowX: 'auto', scrollbarWidth: 'none', py: 1.25 }}>
            {liveEntries.map((entry, index) => (
              <Typography
                key={`${entry.id}-${index}`}
                sx={{ fontSize: '0.85rem', color: entry.significant ? 'primary.main' : MUTED, whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                <Box component="span" sx={{ fontWeight: 600, color: entry.significant ? 'primary.main' : INK }}>
                  {actionInfo(entry.action).label}
                </Box>{' '}
                · {entry.user_name} · {formatDistanceToNow(new Date(entry.created_at), { addSuffix: true, locale: hu })}
              </Typography>
            ))}
          </Box>
        </Box>
      )}

      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters();
        }}
        sx={{ mb: 3 }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Keresés felhasználó vagy azonosító alapján"
            sx={{ ...controlSx, flex: 1, maxWidth: { sm: 420 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
              htmlInput: { 'aria-label': 'Keresés felhasználó vagy azonosító alapján', type: 'search' },
            }}
          />
          <Button
            onClick={() => setFiltersOpen((v) => !v)}
            startIcon={<TuneIcon />}
            aria-expanded={filtersOpen}
            sx={{ height: 48, px: 2, borderRadius: '8px', border: `1px solid ${filtersOpen ? INK : LINE}`, bgcolor: 'background.paper', color: INK }}
          >
            Szűrők{panelFilterCount > 0 && ` (${panelFilterCount})`}
          </Button>
          <Button type="submit" variant="contained" disableElevation sx={{ height: 48, px: 3, borderRadius: '8px' }}>
            Szűrés
          </Button>
          {hasActiveFilters && (
            <Button onClick={clearFilters} color="inherit" sx={{ height: 48, color: MUTED }}>
              Szűrők törlése
            </Button>
          )}
        </Stack>

        <Collapse in={filtersOpen}>
          <Box sx={{ mt: 1.5, p: { xs: 2, sm: 2.5 }, border: `1px solid ${LINE}`, borderRadius: '14px', bgcolor: 'background.paper' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 2 }}>
              <DateTimePicker label="Időszak kezdete" value={dateFrom} onChange={setDateFrom} ampm={false} format="yyyy.MM.dd HH:mm" />
              <DateTimePicker label="Időszak vége" value={dateTo} onChange={setDateTo} ampm={false} format="yyyy.MM.dd HH:mm" />
              <TextField select label="Művelet" value={action} onChange={(e) => setAction(e.target.value)}>
                <MenuItem value="">Összes</MenuItem>
                {Object.entries(actionMeta).map(([value, meta]) => (
                  <MenuItem key={value} value={value} sx={{ minHeight: 44 }}>
                    {meta.label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Felhasználó" value={userId} onChange={(e) => setUserId(e.target.value ? Number(e.target.value) : '')}>
                <MenuItem value="">Összes</MenuItem>
                {filterOptions.users.map((u) => (
                  <MenuItem key={u.id} value={u.id} sx={{ minHeight: 44 }}>
                    {u.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Esemény" value={eventId} onChange={(e) => setEventId(e.target.value)}>
                <MenuItem value="">Összes</MenuItem>
                {filterOptions.events.map((ev) => (
                  <MenuItem key={ev.id} value={ev.id} sx={{ minHeight: 44 }}>
                    {ev.code} — {ev.name}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                control={<Switch checked={showRawJson} onChange={(e) => setShowRawJson(e.target.checked)} />}
                label="Részleteknél nyers JSON"
                sx={{ m: 0, minHeight: 56 }}
              />
            </Box>
          </Box>
        </Collapse>
      </Box>

      <Box sx={{ mb: 3 }}>
        <UnderlineTabs<Scope>
          ariaLabel="Bejegyzések köre"
          value={scope}
          onChange={(value) => {
            setScope(value);
            setPage(1);
          }}
          tabs={[
            { key: 'all', label: 'Minden művelet' },
            { key: 'significant', label: 'Csak jelentős' },
          ]}
        />
      </Box>

      {isLoading ? (
        <Box sx={listBoxSx}>
          {[0, 1, 2, 3, 4].map((i) => (
            <LogRowSkeleton key={i} />
          ))}
        </Box>
      ) : logs.length === 0 ? (
        <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
          <Typography sx={{ fontWeight: 600 }}>Nincs naplóbejegyzés.</Typography>
          <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
            A jelenlegi szűrésnek megfelelő időszakban nem történt rögzített művelet.
          </Typography>
        </Box>
      ) : (
        <Stack key={`${scope}-${page}-${reloadKey}`} spacing={3} className="stagger-in">
          {groups.map((group) => (
            <Box component="section" key={group.label}>
              <Stack direction="row" alignItems="baseline" spacing={1} sx={{ mb: 1.25 }}>
                <Typography component="h2" sx={{ fontSize: '1.05rem', fontWeight: 700, '&::first-letter': { textTransform: 'uppercase' } }}>
                  {group.label}
                </Typography>
                <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>{group.entries.length}</Typography>
              </Stack>
              <Box sx={listBoxSx}>
                {group.entries.map((log) => (
                  <LogRow
                    key={log.id}
                    log={log}
                    expanded={expandedId === log.id}
                    onToggle={() => setExpandedId(expandedId === log.id ? null : log.id)}
                    showRawJson={showRawJson}
                  />
                ))}
              </Box>
            </Box>
          ))}
        </Stack>
      )}

      {lastPage > 1 && (
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 3 }} flexWrap="wrap" useFlexGap>
          <Typography sx={{ fontSize: '0.9rem', color: MUTED }}>{total} bejegyzés összesen</Typography>
          <Pagination count={lastPage} page={page} onChange={(_, value) => setPage(value)} color="primary" size="large" />
        </Stack>
      )}
    </Box>
  );
}
