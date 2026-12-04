import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Box,
  Typography,
  Stack,
  Button,
  ButtonBase,
  TextField,
  Skeleton,
  InputAdornment,
  Checkbox,
  MenuItem,
  IconButton,
  Collapse,
  Pagination,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import DownloadIcon from '@mui/icons-material/Download';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { toast } from 'react-toastify';
import type { Municipality, Person, RegistrationStatus, Shelter } from '../../types';
import {
  bulkImportPersons,
  bulkUpdateRegistrationStatus,
  fetchAllShelters,
  fetchMunicipalities,
  fetchPersonMunicipalitySummary,
  fetchPersons,
  personsExportUrl,
  type MunicipalityPersonSummary,
} from '../../lib/api/endpoints';
import { specialNeedCategoryLabels, specialNeedDetailLabel, specialNeedOptions } from '../../constants/specialNeeds';
import { SpecialNeedIcon } from '../../components/ui/SpecialNeedIcon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MunicipalityAutocomplete } from '../../components/ui/MunicipalityAutocomplete';
import { RecordCardMenu } from '../../components/ui/RecordCard';
import { DIVIDER, FAINT, INK, LINE, MUTED, SUCCESS_TEXT, WARNING_TEXT, controlSx } from '../../components/ui/recordCardStyles';
import { useAuth } from '../auth/AuthContext';

const statusLabels: Record<string, string> = {
  registered: 'Regisztrált',
  checked_in_assembly: 'Megjelent a gyülekezőponton',
  in_transport: 'Szállítás alatt',
  arrived_shelter: 'Megérkezett',
  left_shelter: 'Befogadóhelyet elhagyta',
  returned_home: 'Visszatelepült',
  missing: 'Hiányzik',
  cancelled: 'Törölt',
};

const statusColors: Record<string, string> = {
  registered: INK,
  checked_in_assembly: INK,
  in_transport: WARNING_TEXT,
  arrived_shelter: SUCCESS_TEXT,
  left_shelter: MUTED,
  returned_home: SUCCESS_TEXT,
  missing: '#a3172b',
  cancelled: FAINT,
};

const channelLabels: Record<string, string> = {
  staff: 'helyszíni regisztráció',
  self_service: 'önkiszolgáló',
};

const PER_PAGE_OPTIONS = [25, 50, 100, 200];
const PER_PAGE_ALL = 1000;
const GYMS_CENTER: [number, number] = [47.75, 17.35];

/** Asztali nézetben a sorok oszlopai (jelölő · név · állapot · igények · család · lenyitás). */
const ROW_COLUMNS = { xs: '1fr', md: 'minmax(0, 1.5fr) minmax(0, 1fr) 110px 120px 44px' };

function filterDescription(searchParams: URLSearchParams, shelters: Shelter[], municipalities: Municipality[]): string | null {
  const category = searchParams.get('special_need_category');
  const type = searchParams.get('special_need_type');
  const status = searchParams.get('status');
  const transport = searchParams.get('central_transport_required');
  const accommodation = searchParams.get('central_accommodation_required');
  const shelterId = searchParams.get('shelter_id');
  const municipalityId = searchParams.get('municipality_id');

  if (category) {
    const label = type
      ? specialNeedOptions[category as keyof typeof specialNeedOptions]?.find((o) => o.value === type)?.label
      : specialNeedCategoryLabels[category as keyof typeof specialNeedCategoryLabels];
    return `${label ?? category}`;
  }
  if (status) return `${statusLabels[status] ?? status} állapotúak`;
  if (transport === '1') return 'központi szállítást igénylők';
  if (accommodation === '1') return 'központi elszállásolást igénylők';
  if (shelterId) {
    const shelter = shelters.find((s) => s.id === shelterId);
    return shelter ? shelter.name : 'kiválasztott befogadóhely';
  }
  if (municipalityId) {
    const municipality = municipalities.find((m) => String(m.id) === municipalityId);
    return municipality ? municipality.name : 'kiválasztott település';
  }
  return null;
}

const bulkStatusOptions: { value: RegistrationStatus; label: string }[] = [
  { value: 'checked_in_assembly', label: 'Megjelent a gyülekezőponton' },
  { value: 'in_transport', label: 'Szállítás alatt' },
  { value: 'arrived_shelter', label: 'Megérkezett' },
  { value: 'left_shelter', label: 'Befogadóhelyet elhagyta' },
  { value: 'returned_home', label: 'Visszatelepült' },
  { value: 'missing', label: 'Hiányzik' },
  { value: 'cancelled', label: 'Törölt' },
];

function PersonQuickInfo({ person }: { person: Person }) {
  const address = [person.address.postal_code, person.address.settlement, person.address.street, person.address.house_number].filter(Boolean).join(', ');
  const items: [string, string][] = [
    ['Telefon', person.phone ?? '–'],
    ['E-mail', person.email ?? '–'],
    ['Születés', `${person.birth_place ?? '–'}, ${person.birth_date ?? '–'}`],
    ['Okmányszám', person.id_document_number ?? '–'],
    ['Cím', address || '–'],
  ];

  return (
    <Box sx={{ mx: { xs: 2, sm: 2.5 }, mb: 2, p: 2, bgcolor: '#faf8f7', borderRadius: '10px', border: `1px solid ${DIVIDER}` }}>
      <Box
        component="dl"
        sx={{
          m: 0,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
          columnGap: 3,
          rowGap: 1.5,
          '& dt': { fontSize: '0.8rem', color: FAINT },
          '& dd': { m: 0, fontSize: '0.92rem', color: INK, wordBreak: 'break-word' },
        }}
      >
        {items.map(([label, value]) => (
          <Box key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Box>
        ))}
        <Box sx={{ gridColumn: { sm: '1 / -1' } }}>
          <dt>Egyedi igények</dt>
          <dd>
            {person.special_needs?.length
              ? person.special_needs.map((n) => `${specialNeedDetailLabel(n)}${n.type && n.description ? ` — ${n.description}` : ''}`).join('; ')
              : '–'}
          </dd>
        </Box>
      </Box>
    </Box>
  );
}

export function PersonListPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [searchParams, setSearchParams] = useSearchParams();
  const [persons, setPersons] = useState<Person[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<RegistrationStatus | ''>('');
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);
  const [pendingBulkCancel, setPendingBulkCancel] = useState(false);
  const [isBulkImporting, setIsBulkImporting] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [sortBy, setSortBy] = useState<'name' | 'status' | 'municipality' | 'created_at'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showTransportMap, setShowTransportMap] = useState(false);
  const [transportMapData, setTransportMapData] = useState<MunicipalityPersonSummary[]>([]);
  const [isLoadingTransportMap, setIsLoadingTransportMap] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const canBulkEdit = user?.role?.code === 'admin' || user?.role?.code === 'manager' || user?.role?.code === 'registrar';
  const canRegister = user?.role?.code !== 'auditor';
  const activeFilterLabel = filterDescription(searchParams, shelters, municipalities);
  const isTransportFilterActive = searchParams.get('central_transport_required') === '1';

  useEffect(() => {
    fetchAllShelters().then(setShelters).catch(() => setShelters([]));
    fetchMunicipalities().then(setMunicipalities).catch(() => setMunicipalities([]));
  }, []);

  useEffect(() => {
    setShowTransportMap(false);
  }, [isTransportFilterActive, eventId]);

  useEffect(() => {
    if (!eventId || !isTransportFilterActive || !showTransportMap) return;
    setIsLoadingTransportMap(true);
    fetchPersonMunicipalitySummary(eventId, { central_transport_required: true })
      .then(setTransportMapData)
      .catch(() => setTransportMapData([]))
      .finally(() => setIsLoadingTransportMap(false));
  }, [eventId, isTransportFilterActive, showTransportMap, refreshKey]);

  // Szűrés/keresés/oldalméret változásakor vissza az első oldalra.
  useEffect(() => {
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, search, searchParams, perPage]);

  useEffect(() => {
    if (!eventId) return;
    setIsLoading(true);
    const municipalityIdParam = searchParams.get('municipality_id');
    fetchPersons(eventId, {
      search: search || undefined,
      status: searchParams.get('status') ?? undefined,
      special_need_category: searchParams.get('special_need_category') ?? undefined,
      special_need_type: searchParams.get('special_need_type') ?? undefined,
      central_transport_required: searchParams.get('central_transport_required') === '1' ? true : undefined,
      central_accommodation_required: searchParams.get('central_accommodation_required') === '1' ? true : undefined,
      shelter_id: searchParams.get('shelter_id') ?? undefined,
      municipality_id: municipalityIdParam ? Number(municipalityIdParam) : undefined,
      sort_by: sortBy,
      sort_dir: sortDir,
      page,
      per_page: perPage,
    })
      .then((res) => {
        setPersons(res.data);
        setSelected(new Set());
        setExpandedIds(new Set());
        setTotal(res.meta?.total ?? res.data.length);
        setLastPage(res.meta?.last_page ?? 1);
      })
      .finally(() => setIsLoading(false));
  }, [eventId, search, searchParams, refreshKey, page, perPage, sortBy, sortDir]);

  function updateFilterParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setSearch('');
    setSearchParams({}, { replace: true });
  }

  function toggleSelected(personId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelected((prev) => (prev.size === persons.length ? new Set() : new Set(persons.map((p) => p.id))));
  }

  function toggleExpanded(personId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  }

  async function applyBulkStatus(status: RegistrationStatus) {
    if (!eventId || selected.size === 0) return;
    setIsBulkSubmitting(true);
    try {
      const result = await bulkUpdateRegistrationStatus(eventId, [...selected], status);
      if (result.failed.length > 0) {
        toast.warning(`${result.updated.length} személy frissítve, ${result.failed.length} sikertelen volt.`);
      } else {
        toast.success(`${result.updated.length} személy állapota frissítve.`);
      }
      setBulkStatus('');
      setRefreshKey((k) => k + 1);
    } catch {
      toast.error('A tömeges állapotváltás nem sikerült.');
    } finally {
      setIsBulkSubmitting(false);
    }
  }

  async function handleBulkImport(file: File) {
    if (!eventId) return;
    setIsBulkImporting(true);
    try {
      const result = await bulkImportPersons(eventId, file);
      toast.success(`${result.created_count} személy importálva, QR-kóddal ellátva.`);
      if (result.errors.length > 0) {
        toast.warning(`${result.errors.length} sor kihagyva: ${result.errors.join(' ')}`, { autoClose: 12000 });
      }
      setRefreshKey((k) => k + 1);
    } catch {
      toast.error('A tömeges import nem sikerült.');
    } finally {
      setIsBulkImporting(false);
    }
  }

  function handleBulkStatusChange(status: RegistrationStatus) {
    setBulkStatus(status);
    if (status === 'cancelled') setPendingBulkCancel(true);
    else applyBulkStatus(status);
  }

  const rangeStart = total === 0 ? 0 : (page - 1) * perPage + 1;
  const rangeEnd = Math.min(page * perPage, total);

  const menuActions = [
    { label: 'CSV export', icon: <DownloadIcon fontSize="small" />, onClick: () => eventId && window.open(personsExportUrl(eventId), '_blank', 'noopener') },
    ...(canBulkEdit
      ? [{ label: isBulkImporting ? 'Importálás…' : 'Tömeges import (CSV)', icon: <UploadFileOutlinedIcon fontSize="small" />, onClick: () => importInputRef.current?.click() }]
      : []),
  ];

  const filterFieldSx = { ...controlSx, minWidth: 0 } as const;

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 3 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Regisztráltak
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{isLoading && total === 0 ? ' ' : `${total} fő a jelenlegi szűréssel`}</Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          {canRegister && (
            <Button
              variant="contained"
              disableElevation
              startIcon={<AddIcon />}
              onClick={() => navigate(`/esemenyek/${eventId}/uj-regisztracio`)}
              sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem' }}
            >
              Új regisztráció
            </Button>
          )}
          <RecordCardMenu label="További műveletek" actions={menuActions} />
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) handleBulkImport(file);
            }}
          />
        </Stack>
      </Box>

      {/* Kereső és szűrők */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: '1.4fr repeat(4, minmax(0, 1fr))' }, gap: 1.5, mb: 2 }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Keresés név alapján"
          sx={{ ...filterFieldSx, gridColumn: { sm: '1 / -1', lg: 'auto' } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Keresés név alapján', type: 'search' },
          }}
        />
        <TextField select label="Állapot" value={searchParams.get('status') ?? ''} onChange={(e) => updateFilterParam('status', e.target.value)} sx={filterFieldSx}>
          <MenuItem value="">Összes</MenuItem>
          {Object.entries(statusLabels).map(([value, label]) => (
            <MenuItem key={value} value={value} sx={{ minHeight: 44 }}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Speciális igény"
          value={searchParams.get('special_need_category') ?? ''}
          onChange={(e) => updateFilterParam('special_need_category', e.target.value)}
          sx={filterFieldSx}
        >
          <MenuItem value="">Összes</MenuItem>
          {Object.entries(specialNeedCategoryLabels).map(([value, label]) => (
            <MenuItem key={value} value={value} sx={{ minHeight: 44 }}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        <MunicipalityAutocomplete
          label="Település"
          municipalities={municipalities}
          value={searchParams.get('municipality_id') ? Number(searchParams.get('municipality_id')) : ''}
          onChange={(id) => updateFilterParam('municipality_id', id === '' ? '' : String(id))}
          sx={{ ...filterFieldSx, '& .MuiOutlinedInput-root': { minHeight: 48, bgcolor: 'background.paper', borderRadius: '8px' } }}
        />
        <TextField select label="Befogadóhely" value={searchParams.get('shelter_id') ?? ''} onChange={(e) => updateFilterParam('shelter_id', e.target.value)} sx={filterFieldSx}>
          <MenuItem value="">Összes</MenuItem>
          {shelters.map((s) => (
            <MenuItem key={s.id} value={s.id} sx={{ minHeight: 44 }}>
              {s.name}
            </MenuItem>
          ))}
        </TextField>
      </Box>

      <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        {activeFilterLabel ? (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography sx={{ fontSize: '0.95rem' }}>
              <Box component="span" sx={{ color: MUTED }}>Szűrve:</Box> <b>{activeFilterLabel}</b>
            </Typography>
            {isTransportFilterActive && (
              <Button startIcon={<MapOutlinedIcon />} onClick={() => setShowTransportMap((prev) => !prev)} sx={{ minHeight: 40, borderRadius: '8px' }}>
                {showTransportMap ? 'Térkép elrejtése' : 'Térképen'}
              </Button>
            )}
            <Button startIcon={<FilterAltOffIcon />} onClick={clearFilters} sx={{ minHeight: 40, borderRadius: '8px', color: MUTED }}>
              Szűrő törlése
            </Button>
          </Stack>
        ) : (
          <span />
        )}
        <TextField
          select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [by, dir] = e.target.value.split(':') as ['name' | 'status' | 'municipality' | 'created_at', 'asc' | 'desc'];
            setSortBy(by);
            setSortDir(dir);
          }}
          sx={{ ...controlSx, minWidth: 200 }}
          slotProps={{ htmlInput: { 'aria-label': 'Rendezés' } }}
        >
          <MenuItem value="name:asc">Név szerint (A–Z)</MenuItem>
          <MenuItem value="name:desc">Név szerint (Z–A)</MenuItem>
          <MenuItem value="status:asc">Állapot szerint</MenuItem>
          <MenuItem value="municipality:asc">Település szerint</MenuItem>
          <MenuItem value="created_at:desc">Legújabb elöl</MenuItem>
        </TextField>
      </Stack>

      {isTransportFilterActive && (
        <Collapse in={showTransportMap} timeout="auto" unmountOnExit>
          <Box sx={{ height: 360, mb: 2, borderRadius: '14px', overflow: 'hidden', border: `1px solid ${LINE}` }}>
            {isLoadingTransportMap ? (
              <Skeleton variant="rectangular" height="100%" />
            ) : (
              <MapContainer center={GYMS_CENTER} zoom={9} style={{ height: '100%', width: '100%' }}>
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {transportMapData.map((m) => (
                  <CircleMarker
                    key={m.municipality_id}
                    center={[Number(m.lat), Number(m.lng)]}
                    // A kör sugara a létszám négyzetgyökével arányos (felső korláttal),
                    // hogy a terület nagysága arányos legyen a létszámmal.
                    radius={Math.min(6 + Math.sqrt(m.person_count) * 2, 22)}
                    pathOptions={{ color: '#a3172b', fillColor: '#a3172b', fillOpacity: 0.3, weight: 1 }}
                    eventHandlers={{ click: () => updateFilterParam('municipality_id', String(m.municipality_id)) }}
                  >
                    <Popup>
                      <strong>{m.name}</strong>
                      <br />
                      Központi szállítást igénylők: {m.person_count} fő
                      <br />
                      <em>Kattintson a szűkítéshez</em>
                    </Popup>
                  </CircleMarker>
                ))}
              </MapContainer>
            )}
          </Box>
        </Collapse>
      )}

      {canBulkEdit && selected.size > 0 && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ sm: 'center' }}
          justifyContent="space-between"
          spacing={1.5}
          sx={{ mb: 2, px: 2.5, py: 1.5, bgcolor: INK, color: '#fff', borderRadius: '12px' }}
        >
          <Typography sx={{ fontWeight: 600 }}>{selected.size} személy kijelölve</Typography>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              select
              size="small"
              value={bulkStatus}
              onChange={(e) => handleBulkStatusChange(e.target.value as RegistrationStatus)}
              disabled={isBulkSubmitting}
              slotProps={{ select: { displayEmpty: true, renderValue: (v) => (v ? statusLabels[v as string] : 'Állapot módosítása…') }, htmlInput: { 'aria-label': 'Új állapot' } }}
              sx={{ minWidth: 240, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '8px', minHeight: 44 } }}
            >
              {bulkStatusOptions.map((opt) => (
                <MenuItem key={opt.value} value={opt.value} sx={{ minHeight: 44 }}>
                  {opt.label}
                </MenuItem>
              ))}
            </TextField>
            <Button onClick={() => setSelected(new Set())} sx={{ color: 'rgba(255,255,255,0.8)', flexShrink: 0 }}>
              Mégse
            </Button>
          </Stack>
        </Stack>
      )}

      {/* Lista */}
      <Box sx={{ bgcolor: 'background.paper', border: `1px solid ${LINE}`, borderRadius: '14px', overflow: 'hidden' }}>
        {canBulkEdit && persons.length > 0 && !isLoading && (
          <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 0.5, borderBottom: `1px solid ${DIVIDER}`, color: FAINT, fontSize: '0.85rem' }}>
            <Checkbox
              checked={persons.length > 0 && selected.size === persons.length}
              indeterminate={selected.size > 0 && selected.size < persons.length}
              onChange={toggleSelectAll}
              slotProps={{ input: { 'aria-label': 'Az oldal összes személyének kijelölése' } }}
            />
            <span>Az oldal összes személyének kijelölése</span>
          </Stack>
        )}

        {isLoading ? (
          [0, 1, 2, 3, 4].map((i) => (
            <Box key={i} sx={{ px: 2.5, py: 1.5, borderTop: i ? `1px solid ${DIVIDER}` : 'none' }}>
              <Skeleton width="30%" height={24} />
              <Skeleton width="18%" height={18} />
            </Box>
          ))
        ) : persons.length === 0 ? (
          <Box sx={{ px: 3, py: 3 }}>
            <Typography sx={{ fontWeight: 600 }}>Nincs találat.</Typography>
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>A keresésnek vagy szűrésnek megfelelő regisztrált személy nem található.</Typography>
          </Box>
        ) : (
          <Box key={`${page}-${refreshKey}`} className="stagger-in">
            {persons.map((person) => {
              const expanded = expandedIds.has(person.id);
              const status = person.registration?.status;
              const needs = person.special_needs ?? [];
              return (
                <Box key={person.id} sx={{ '& + &': { borderTop: `1px solid ${DIVIDER}` } }}>
                  <Stack direction="row" alignItems="center" sx={{ minHeight: 64, pl: canBulkEdit ? 1.5 : 0, '&:hover': { bgcolor: '#faf8f7' } }}>
                    {canBulkEdit && (
                      <Checkbox checked={selected.has(person.id)} onChange={() => toggleSelected(person.id)} slotProps={{ input: { 'aria-label': `${person.full_name} kijelölése` } }} />
                    )}
                    <ButtonBase
                      component="div"
                      role="link"
                      aria-label={`${person.full_name} adatlapja`}
                      onClick={() => navigate(`/szemelyek/${person.id}`)}
                      sx={{
                        cursor: 'pointer',
                        flex: 1,
                        minWidth: 0,
                        alignSelf: 'stretch',
                        display: 'grid',
                        gridTemplateColumns: ROW_COLUMNS,
                        alignItems: 'center',
                        columnGap: 2,
                        rowGap: 0.25,
                        textAlign: 'left',
                        px: canBulkEdit ? 1 : 2.5,
                        py: 1.25,
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 650, fontSize: '1rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{person.full_name}</Typography>
                        <Typography sx={{ fontSize: '0.85rem', color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {[person.municipality?.name, person.registration?.channel ? channelLabels[person.registration.channel] : null].filter(Boolean).join(' · ') || '–'}
                          {isMobile && status ? ` · ${statusLabels[status]}` : ''}
                        </Typography>
                      </Box>
                      <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: '0.92rem', fontWeight: status === 'missing' ? 700 : 550, color: status ? statusColors[status] : FAINT }}>
                        {status ? statusLabels[status] : '–'}
                      </Typography>
                      <Stack direction="row" spacing={0.5} sx={{ display: { xs: 'none', md: 'flex' }, color: WARNING_TEXT }}>
                        {needs.map((n) => (
                          <SpecialNeedIcon key={n.id} category={n.category} needType={n.type} needDescription={n.description} fontSize="small" />
                        ))}
                      </Stack>
                      <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}>
                        {person.family_id && (
                          <Box
                            component={RouterLink}
                            to={`/csaladok/${person.family_id}`}
                            onClick={(e: { stopPropagation: () => void }) => e.stopPropagation()}
                            sx={{ fontSize: '0.88rem', fontWeight: 600, color: INK, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                          >
                            {person.family?.family_code ?? 'Család'}
                          </Box>
                        )}
                      </Box>
                      <Box sx={{ display: { xs: 'none', md: 'block' } }} />
                    </ButtonBase>
                    <IconButton
                      onClick={() => toggleExpanded(person.id)}
                      aria-expanded={expanded}
                      aria-label={expanded ? 'Gyors adatok elrejtése' : 'Gyors adatok megjelenítése'}
                      sx={{ width: 44, height: 44, mr: 1, color: MUTED }}
                    >
                      <ExpandMoreIcon sx={{ transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'none' }} />
                    </IconButton>
                  </Stack>
                  <Collapse in={expanded} timeout="auto" unmountOnExit>
                    <PersonQuickInfo person={person} />
                  </Collapse>
                </Box>
              );
            })}
          </Box>
        )}
      </Box>

      {!isLoading && total > 0 && (
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems="center" spacing={1.5} sx={{ mt: 2.5 }}>
          <Typography sx={{ fontSize: '0.9rem', color: MUTED }}>
            {rangeStart}–{rangeEnd} / {total} fő
          </Typography>
          <Pagination count={lastPage} page={page} onChange={(_, value) => setPage(value)} size={isMobile ? 'medium' : 'large'} color="primary" />
          <TextField
            select
            label="Oldalanként"
            value={perPage}
            onChange={(e) => setPerPage(Number(e.target.value))}
            sx={{ ...controlSx, minWidth: 140 }}
          >
            {PER_PAGE_OPTIONS.map((n) => (
              <MenuItem key={n} value={n}>
                {n}
              </MenuItem>
            ))}
            <MenuItem value={PER_PAGE_ALL}>Mind</MenuItem>
          </TextField>
        </Stack>
      )}

      <ConfirmDialog
        open={pendingBulkCancel}
        title="Regisztrációk törlése"
        description={`Biztosan törölt állapotúra állítja a kijelölt ${selected.size} személy regisztrációját? A művelet a naplóban visszakövethető marad, de a személyek kikerülnek az aktív listákból.`}
        confirmLabel="Törlés megerősítése"
        severity="error"
        isSubmitting={isBulkSubmitting}
        onCancel={() => {
          setPendingBulkCancel(false);
          setBulkStatus('');
        }}
        onConfirm={async () => {
          await applyBulkStatus('cancelled');
          setPendingBulkCancel(false);
        }}
      />
    </Box>
  );
}
