import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography, Stack, Button, Skeleton, TextField, MenuItem, InputAdornment } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SearchIcon from '@mui/icons-material/Search';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import type { Marker as LeafletMarker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../../lib/leafletIcons';
import { toast } from 'react-toastify';
import { useAuth } from '../auth/AuthContext';
import type { Municipality, Shelter } from '../../types';
import {
  createMunicipality,
  deleteMunicipality,
  fetchAllShelters,
  fetchEvents,
  fetchMunicipalities,
  fetchPersonMunicipalitySummary,
  updateMunicipality,
} from '../../lib/api/endpoints';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { FormDialog, FormSection } from '../../components/ui/FormDialog';
import {
  RecordCard,
  RecordCardDetails,
  RecordCardFigure,
  RecordCardFigures,
  RecordCardHeader,
  RecordCardMenu,
  RecordCardSection,
  RecordCardSkeleton,
} from '../../components/ui/RecordCard';
import { FAINT, INK, LINE, MUTED, aboveCardSx, controlSx, recordListSx } from '../../components/ui/recordCardStyles';
import { scheduleUndoableDelete } from '../../lib/undoableDelete';

const GYMS_CENTER: [number, number] = [47.75, 17.35];
const numberFormat = new Intl.NumberFormat('hu-HU');

type FilterKey = 'all' | 'evacuated' | 'withShelter' | 'noCoords';
type SortKey = 'name' | 'county' | 'evacuated' | 'shelters';

const sortLabels: Record<SortKey, string> = {
  name: 'Név szerint',
  county: 'Megye szerint',
  evacuated: 'Kitelepítettek szerint',
  shelters: 'Befogadóhelyek szerint',
};

/** A backend a koordinátákat szövegként (decimal) is adhatja, ezért számmá alakítjuk. */
function coordsOf(m: Municipality): [number, number] | null {
  if (m.lat == null || m.lng == null) return null;
  const lat = Number(m.lat);
  const lng = Number(m.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

function hasCoords(m: Municipality): boolean {
  return coordsOf(m) !== null;
}

/** "Győr-Moson-Sopron" → "Győr-Moson-Sopron megye"; ha már benne van, nem ismétli. */
function countyLabel(county: string): string {
  const c = county.trim();
  if (!c) return '';
  return /megye|főváros/i.test(c) ? c : `${c} megye`;
}

/* ---------- sor ---------- */

/** Egy folyamatban lévő esemény kitelepítettjei az adott településről. */
interface Evacuation {
  eventId: string;
  eventName: string;
  count: number;
}

const rowTextSx = {
  fontSize: '0.95rem',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

function MunicipalityRow({
  municipality,
  shelters,
  evacuations,
  onEdit,
  onDelete,
}: {
  municipality: Municipality;
  shelters: Shelter[];
  /** `undefined` = még tölt. */
  evacuations: Evacuation[] | undefined;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const evacuated = evacuations?.reduce((sum, e) => sum + e.count, 0);
  const capacity = shelters.filter((s) => s.status !== 'inactive').reduce((sum, s) => sum + s.capacity_total, 0);
  const actions = [
    ...(onEdit ? [{ label: 'Szerkesztés', icon: <EditOutlinedIcon fontSize="small" />, onClick: onEdit }] : []),
    ...(onDelete ? [{ label: 'Település törlése', icon: <DeleteOutlineIcon fontSize="small" />, onClick: onDelete, danger: true }] : []),
  ];
  const shownShelters = shelters.slice(0, 3);

  return (
    <RecordCard
      interactive={!!onEdit}
      menu={actions.length > 0 && <RecordCardMenu label={`${municipality.name} – további műveletek`} actions={actions} />}
    >
      <RecordCardHeader
        status={evacuated ? { label: 'Kitelepítéssel érintett', color: 'primary.main' } : undefined}
        title={municipality.name}
        subtitle={[municipality.postal_code, countyLabel(municipality.county)]}
        onOpen={onEdit}
        openLabel={`${municipality.name} szerkesztése`}
        hasMenu={actions.length > 0}
      />

      <RecordCardDetails>
        <RecordCardFigures>
          <RecordCardFigure
            label="Kitelepített"
            value={evacuated === undefined ? <Skeleton width={32} /> : evacuated > 0 ? numberFormat.format(evacuated) : '–'}
            unit={evacuated ? 'fő' : undefined}
            color={evacuated ? 'primary.main' : undefined}
          />
          <RecordCardFigure label="Befogadóhely" value={shelters.length > 0 ? shelters.length : '–'} unit={shelters.length > 0 ? 'db' : undefined} />
          <RecordCardFigure label="Férőhely" value={capacity > 0 ? numberFormat.format(capacity) : '–'} unit={capacity > 0 ? 'fő' : undefined} />
        </RecordCardFigures>

        <RecordCardSection label="Kitelepítés innen">
          {evacuations === undefined ? (
            <>
              <Skeleton width="80%" height={22} />
              <Skeleton width="60%" height={22} />
            </>
          ) : evacuations.length === 0 ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs kitelepített a folyamatban lévő eseményekben</Typography>
          ) : (
            <Stack spacing={0.5}>
              {evacuations.map((e) => (
                <Stack key={e.eventId} direction="row" spacing={1.5} alignItems="baseline" justifyContent="space-between">
                  <Box
                    component={RouterLink}
                    to={`/esemenyek/${e.eventId}/szemelyek`}
                    sx={{ ...aboveCardSx, ...rowTextSx, fontWeight: 600, color: INK, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                  >
                    {e.eventName}
                  </Box>
                  <Typography sx={{ fontSize: '0.9rem', color: MUTED, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {numberFormat.format(e.count)} fő
                  </Typography>
                </Stack>
              ))}
            </Stack>
          )}
        </RecordCardSection>

        <RecordCardSection label="Befogadóhelyek">
          {shelters.length === 0 ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs befogadóhely a településen</Typography>
          ) : (
            <Stack spacing={0.5}>
              {shownShelters.map((s) => (
                <Stack key={s.id} direction="row" spacing={1.5} alignItems="baseline" justifyContent="space-between">
                  <Typography sx={{ ...rowTextSx, fontWeight: 600, color: s.status === 'inactive' ? FAINT : INK }}>{s.name}</Typography>
                  <Typography sx={{ fontSize: '0.9rem', color: MUTED, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {numberFormat.format(s.capacity_total)} fő
                  </Typography>
                </Stack>
              ))}
              {shelters.length > shownShelters.length && (
                <Typography sx={{ fontSize: '0.85rem', color: MUTED }}>és még {shelters.length - shownShelters.length}</Typography>
              )}
            </Stack>
          )}
        </RecordCardSection>
      </RecordCardDetails>
    </RecordCard>
  );
}

/* ---------- oldal ---------- */

export function MunicipalityManagementPage() {
  const { user } = useAuth();
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [evacuationsById, setEvacuationsById] = useState<Record<number, Evacuation[]> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogMunicipality, setDialogMunicipality] = useState<Municipality | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Municipality | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortBy, setSortBy] = useState<SortKey>('name');

  const canManage = user?.role?.code === 'admin' || user?.role?.code === 'manager';
  const isAdmin = user?.role?.code === 'admin';

  function load() {
    setIsLoading(true);
    Promise.all([fetchMunicipalities(), fetchAllShelters().catch(() => [] as Shelter[])])
      .then(([m, s]) => {
        setMunicipalities(m);
        setShelters(s);
      })
      .finally(() => setIsLoading(false));
  }

  // Kitelepítettek lakóhely szerint, a folyamatban lévő események összesítőiből.
  function loadEvacuated() {
    fetchEvents()
      .then((res) => {
        const ongoing = res.data.filter((e) => e.status === 'active' || e.status === 'paused');
        return Promise.allSettled(
          ongoing.map((e) => fetchPersonMunicipalitySummary(e.id).then((rows) => ({ event: e, rows }))),
        );
      })
      .then((results) => {
        const byMunicipality: Record<number, Evacuation[]> = {};
        results.forEach((r) => {
          if (r.status !== 'fulfilled') return;
          const { event, rows } = r.value;
          rows.forEach((row) => {
            if (row.person_count <= 0) return;
            (byMunicipality[row.municipality_id] ??= []).push({ eventId: event.id, eventName: event.name, count: row.person_count });
          });
        });
        setEvacuationsById(byMunicipality);
      })
      .catch(() => setEvacuationsById({}));
  }

  useEffect(() => {
    load();
    loadEvacuated();
  }, []);

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setMunicipalities((prev) => prev.filter((m) => m.id !== target.id));

    scheduleUndoableDelete({
      message: `"${target.name}" törölve.`,
      onCommit: () => deleteMunicipality(target.id),
      onUndo: () => setMunicipalities((prev) => [...prev, target]),
      onError: (err: unknown) => {
        const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(apiMessage ?? 'A település nem törölhető — visszaállítva.');
      },
    });
  }

  const sheltersByName = useMemo(() => {
    const map = new Map<string, Shelter[]>();
    shelters.forEach((s) => {
      const key = (s.municipality ?? '').trim().toLocaleLowerCase('hu');
      if (!key) return;
      map.set(key, [...(map.get(key) ?? []), s]);
    });
    map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'hu')));
    return map;
  }, [shelters]);

  const sheltersOf = (m: Municipality) => sheltersByName.get(m.name.trim().toLocaleLowerCase('hu')) ?? [];
  const evacuationsOf = (m: Municipality) => (evacuationsById ? (evacuationsById[m.id] ?? []) : undefined);
  const evacuatedOf = (m: Municipality) => evacuationsOf(m)?.reduce((sum, e) => sum + e.count, 0);

  const searched = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    if (!term) return municipalities;
    return municipalities.filter((m) =>
      [m.name, m.county, m.postal_code ?? ''].some((v) => v.toLocaleLowerCase('hu').includes(term)),
    );
  }, [municipalities, search]);

  const filters: Record<FilterKey, (m: Municipality) => boolean> = {
    all: () => true,
    evacuated: (m) => (evacuatedOf(m) ?? 0) > 0,
    withShelter: (m) => sheltersOf(m).length > 0,
    noCoords: (m) => !hasCoords(m),
  };

  const displayed = [...searched.filter(filters[filter])].sort((a, b) => {
    if (sortBy === 'county') return a.county.localeCompare(b.county, 'hu') || a.name.localeCompare(b.name, 'hu');
    if (sortBy === 'evacuated') return (evacuatedOf(b) ?? 0) - (evacuatedOf(a) ?? 0) || a.name.localeCompare(b.name, 'hu');
    if (sortBy === 'shelters') return sheltersOf(b).length - sheltersOf(a).length || a.name.localeCompare(b.name, 'hu');
    return a.name.localeCompare(b.name, 'hu');
  });

  const tabs = [
    { key: 'all' as const, label: 'Mind', count: searched.length },
    { key: 'evacuated' as const, label: 'Kitelepítéssel érintett', count: searched.filter(filters.evacuated).length },
    { key: 'withShelter' as const, label: 'Befogadóhellyel', count: searched.filter(filters.withShelter).length },
    { key: 'noCoords' as const, label: 'Koordináta nélkül', count: searched.filter(filters.noCoords).length },
  ];

  const countyCount = new Set(municipalities.map((m) => m.county.trim()).filter(Boolean)).size;
  const missingCoords = municipalities.filter((m) => !hasCoords(m)).length;
  const summary = isLoading
    ? 'Törzsadat'
    : [
        'Törzsadat',
        `${municipalities.length} település`,
        countyCount > 0 && `${countyCount} megye`,
        missingCoords > 0 && `${missingCoords} koordináta nélkül`,
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Települések
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summary}</Typography>
        </Box>
        {canManage && (
          <Button
            variant="contained"
            disableElevation
            startIcon={<AddIcon />}
            onClick={() => setDialogMunicipality('new')}
            sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
          >
            Új település
          </Button>
        )}
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Keresés név, megye vagy irányítószám alapján"
          sx={{ ...controlSx, flex: 1, maxWidth: { sm: 420 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Keresés név, megye vagy irányítószám alapján', type: 'search' },
          }}
        />
        <TextField
          select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          sx={{ ...controlSx, minWidth: 220 }}
          slotProps={{ htmlInput: { 'aria-label': 'Rendezés' } }}
        >
          {(Object.keys(sortLabels) as SortKey[]).map((key) => (
            <MenuItem key={key} value={key} sx={{ minHeight: 48 }}>
              {sortLabels[key]}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      <Box sx={{ mb: 3 }}>
        <UnderlineTabs<FilterKey> ariaLabel="Települések szűrése" value={filter} onChange={setFilter} tabs={tabs} />
      </Box>

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1, 2].map((i) => (
            <RecordCardSkeleton key={i} />
          ))}
        </Box>
      ) : displayed.length === 0 ? (
        <Box key={`empty-${filter}`} className="stagger-in">
          <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '12px' }}>
            <Typography sx={{ fontWeight: 600 }}>
              {municipalities.length === 0 ? 'Még nincs rögzített település.' : 'Nincs a feltételeknek megfelelő település.'}
            </Typography>
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
              {municipalities.length === 0
                ? canManage
                  ? 'Az „Új település” gombbal vehet fel egyet.'
                  : 'Települést rendszergazda vagy vezető vehet fel.'
                : 'Próbáljon más keresőszót, vagy válassza a „Mind” fület.'}
            </Typography>
          </Box>
        </Box>
      ) : (
        <Box key={`${filter}-${sortBy}`} role="tabpanel" sx={recordListSx} className="stagger-in">
          {displayed.map((m) => (
            <MunicipalityRow
              key={m.id}
              municipality={m}
              shelters={sheltersOf(m)}
              evacuations={evacuationsOf(m)}
              onEdit={canManage ? () => setDialogMunicipality(m) : undefined}
              onDelete={isAdmin ? () => setDeleteTarget(m) : undefined}
            />
          ))}
        </Box>
      )}

      {dialogMunicipality && (
        <MunicipalityDialog
          municipality={dialogMunicipality === 'new' ? null : dialogMunicipality}
          onClose={() => setDialogMunicipality(null)}
          onSaved={() => {
            setDialogMunicipality(null);
            load();
          }}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Település törlése"
        description={`Biztosan törli a(z) "${deleteTarget?.name}" települést? A törlés csak akkor sikeres, ha nincs hozzá kapcsolódó személy vagy befogadóhely.`}
        confirmLabel="Törlés"
        severity="error"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Box>
  );
}

/* ---------- létrehozás / szerkesztés ---------- */

function MapClickCatcher({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click: (e) => onClick(e.latlng.lat, e.latlng.lng),
  });
  return null;
}

function MunicipalityDialog({
  municipality,
  onClose,
  onSaved,
}: {
  municipality: Municipality | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(municipality?.name ?? '');
  const [county, setCounty] = useState(municipality?.county ?? 'Győr-Moson-Sopron');
  const [postalCode, setPostalCode] = useState(municipality?.postal_code ?? '');
  const [lat, setLat] = useState(municipality?.lat != null ? String(municipality.lat) : '');
  const [lng, setLng] = useState(municipality?.lng != null ? String(municipality.lng) : '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        name,
        county,
        postal_code: postalCode || undefined,
        // Üres mező szerkesztéskor null-t küld, hogy a meglévő koordináta
        // ténylegesen törlődjön (undefined esetén a backend nem módosítaná).
        lat: lat ? Number(lat) : null,
        lng: lng ? Number(lng) : null,
      };
      if (municipality) {
        await updateMunicipality(municipality.id, payload);
        toast.success('Település frissítve.');
      } else {
        await createMunicipality(payload);
        toast.success('Település létrehozva.');
      }
      onSaved();
    } catch {
      toast.error('A mentés nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const latInvalid = lat !== '' && (Number.isNaN(Number(lat)) || Math.abs(Number(lat)) > 90);
  const lngInvalid = lng !== '' && (Number.isNaN(Number(lng)) || Math.abs(Number(lng)) > 180);
  const halfFilled = (lat === '') !== (lng === '');
  const markerPosition: [number, number] | null =
    lat && lng && !latInvalid && !lngInvalid ? [Number(lat), Number(lng)] : null;

  return (
    <FormDialog
      title={municipality ? 'Település szerkesztése' : 'Új település'}
      subtitle="A személyek lakóhelye és a befogadóhelyek címe is ehhez a listához kapcsolódik."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={municipality ? 'Változások mentése' : 'Település létrehozása'}
      isSubmitting={isSubmitting}
      submitDisabled={latInvalid || lngInvalid || halfFilled}
    >
      <FormSection title="Alapadatok">
        <Stack spacing={2}>
          <TextField label="Név" required fullWidth value={name} onChange={(e) => setName(e.target.value)} placeholder="pl. Mosonmagyaróvár" />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.6fr 1fr' }, gap: 2 }}>
            <TextField label="Megye" required fullWidth value={county} onChange={(e) => setCounty(e.target.value)} />
            <TextField
              label="Irányítószám"
              fullWidth
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="pl. 9200"
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
          </Box>
        </Stack>
      </FormSection>

      <FormSection
        title="Elhelyezkedés"
        hint="Koppintson a térképre a település helyének kijelöléséhez, vagy húzza a jelölőt. Koordináta nélkül a település nem jelenik meg a térképes nézeteken."
      >
        <Box sx={{ height: { xs: 260, sm: 340 }, borderRadius: '12px', overflow: 'hidden', border: `1px solid ${LINE}` }}>
          <MapContainer center={markerPosition ?? GYMS_CENTER} zoom={markerPosition ? 12 : 9} style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapClickCatcher
              onClick={(clickedLat, clickedLng) => {
                setLat(clickedLat.toFixed(6));
                setLng(clickedLng.toFixed(6));
              }}
            />
            {markerPosition && (
              <Marker
                position={markerPosition}
                draggable
                eventHandlers={{
                  dragend: (e) => {
                    const position = (e.target as LeafletMarker).getLatLng();
                    setLat(position.lat.toFixed(6));
                    setLng(position.lng.toFixed(6));
                  },
                }}
              />
            )}
          </MapContainer>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr auto' }, gap: 2, mt: 2, alignItems: 'start' }}>
          <TextField
            label="Szélesség (lat)"
            fullWidth
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            error={latInvalid || (halfFilled && lat === '')}
            helperText={latInvalid ? 'Érvénytelen érték.' : halfFilled && lat === '' ? 'Mindkét koordináta kell.' : ' '}
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          />
          <TextField
            label="Hosszúság (lng)"
            fullWidth
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            error={lngInvalid || (halfFilled && lng === '')}
            helperText={lngInvalid ? 'Érvénytelen érték.' : halfFilled && lng === '' ? 'Mindkét koordináta kell.' : ' '}
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          />
          <Button
            onClick={() => {
              setLat('');
              setLng('');
            }}
            disabled={!lat && !lng}
            color="inherit"
            sx={{ height: 56, color: MUTED }}
          >
            Törlés
          </Button>
        </Box>
      </FormSection>
    </FormDialog>
  );
}
