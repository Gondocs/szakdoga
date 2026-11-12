import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography, Stack, Button, ButtonBase, TextField, MenuItem, InputAdornment } from '@mui/material';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDistanceToNow } from 'date-fns';
import { hu } from 'date-fns/locale';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SearchIcon from '@mui/icons-material/Search';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import DirectionsBusOutlinedIcon from '@mui/icons-material/DirectionsBusOutlined';
import AirportShuttleOutlinedIcon from '@mui/icons-material/AirportShuttleOutlined';
import TrainOutlinedIcon from '@mui/icons-material/TrainOutlined';
import DirectionsCarOutlinedIcon from '@mui/icons-material/DirectionsCarOutlined';
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { toast } from 'react-toastify';
import { busIcon } from '../../lib/leafletIcons';
import { createVehicle, deleteVehicle, fetchVehicles, updateVehicle, type Vehicle, type VehiclePayload, type VehicleType } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';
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
import {
  FAINT,
  INK,
  INK_MUTED,
  LINE,
  MUTED,
  SUCCESS_TEXT,
  WARNING_TEXT,
  aboveCardSx,
  controlSx,
  recordListSx,
} from '../../components/ui/recordCardStyles';
import { scheduleUndoableDelete } from '../../lib/undoableDelete';

const GYMS_CENTER: [number, number] = [47.75, 17.35];
const numberFormat = new Intl.NumberFormat('hu-HU');

const VEHICLE_TYPES: { key: VehicleType; label: string; icon: ReactNode }[] = [
  { key: 'bus', label: 'Busz', icon: <DirectionsBusOutlinedIcon /> },
  { key: 'minibus', label: 'Kisbusz', icon: <AirportShuttleOutlinedIcon /> },
  { key: 'train', label: 'Vonat', icon: <TrainOutlinedIcon /> },
  { key: 'car', label: 'Személygépkocsi', icon: <DirectionsCarOutlinedIcon /> },
  { key: 'ambulance', label: 'Mentőjármű', icon: <LocalHospitalOutlinedIcon /> },
  { key: 'truck', label: 'Teherautó', icon: <LocalShippingOutlinedIcon /> },
  { key: 'other', label: 'Egyéb', icon: <MoreHorizIcon /> },
];

const vehicleTypeLabels = Object.fromEntries(VEHICLE_TYPES.map((t) => [t.key, t.label])) as Record<VehicleType, string>;

type FilterKey = 'all' | 'free' | 'inUse';
type SortKey = 'label' | 'plate' | 'type' | 'capacity';

const sortLabels: Record<SortKey, string> = {
  label: 'Megnevezés szerint',
  plate: 'Rendszám szerint',
  type: 'Típus szerint',
  capacity: 'Kapacitás szerint',
};

/** A backend a koordinátát szövegként (decimal) is adhatja. */
function positionOf(v: Vehicle): [number, number] | null {
  const a = v.active_assignment;
  if (!a || a.last_lat == null || a.last_lng == null) return null;
  const lat = Number(a.last_lat);
  const lng = Number(a.last_lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

/* ---------- sor ---------- */

const VEHICLE_DETAILS_COLUMNS = { xs: '1fr', md: '160px minmax(0, 1.2fr) minmax(0, 1fr)' };

function VehicleRow({ vehicle, onEdit, onDelete }: { vehicle: Vehicle; onEdit?: () => void; onDelete?: () => void }) {
  const assignment = vehicle.active_assignment;
  const actions = [
    ...(onEdit ? [{ label: 'Szerkesztés', icon: <EditOutlinedIcon fontSize="small" />, onClick: onEdit }] : []),
    ...(onDelete ? [{ label: 'Jármű törlése', icon: <DeleteOutlineIcon fontSize="small" />, onClick: onDelete, danger: true }] : []),
  ];

  return (
    <RecordCard
      interactive={!!onEdit}
      menu={actions.length > 0 && <RecordCardMenu label={`${vehicle.label} – további műveletek`} actions={actions} />}
    >
      <RecordCardHeader
        status={assignment ? { label: 'Használatban', color: WARNING_TEXT } : { label: 'Szabad', color: SUCCESS_TEXT }}
        title={vehicle.label}
        subtitle={[
          <Box key="plate" component="span" sx={{ fontWeight: 600, color: INK, letterSpacing: '0.04em' }}>
            {vehicle.plate_number}
          </Box>,
          vehicleTypeLabels[vehicle.vehicle_type],
        ]}
        onOpen={onEdit}
        openLabel={`${vehicle.label} szerkesztése`}
        hasMenu={actions.length > 0}
      />

      <RecordCardDetails columns={VEHICLE_DETAILS_COLUMNS}>
        <RecordCardFigures>
          <RecordCardFigure
            label="Kapacitás"
            value={vehicle.capacity ? numberFormat.format(vehicle.capacity) : '–'}
            unit={vehicle.capacity ? 'fő' : undefined}
          />
        </RecordCardFigures>

        <RecordCardSection label="Jelenlegi feladat">
          {!assignment ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs folyamatban lévő eseményhez rendelve</Typography>
          ) : (
            <Box sx={{ minWidth: 0 }}>
              <Box
                component={RouterLink}
                to={`/esemenyek/${assignment.event_id}/szallitas`}
                sx={{
                  ...aboveCardSx,
                  display: 'block',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  color: INK,
                  textDecoration: 'none',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  '&:hover': { textDecoration: 'underline' },
                }}
              >
                {assignment.event_name ?? 'Ismeretlen esemény'}
              </Box>
              <Typography sx={{ fontSize: '0.85rem', color: MUTED }}>
                Szállítás: {assignment.transport_code}
                {assignment.last_position_at &&
                  ` · utolsó pozíció ${formatDistanceToNow(new Date(assignment.last_position_at), { addSuffix: true, locale: hu })}`}
              </Typography>
            </Box>
          )}
        </RecordCardSection>

        <RecordCardSection label="Sofőr és megjegyzés">
          {!vehicle.driver_name && !vehicle.notes ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs megadva</Typography>
          ) : (
            <Stack spacing={0.25}>
              {vehicle.driver_name && (
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ fontSize: '0.95rem', fontWeight: 600, color: INK, '& svg': { fontSize: 18, color: MUTED } }}>
                  <PersonOutlineIcon />
                  <span>{vehicle.driver_name}</span>
                </Stack>
              )}
              {vehicle.notes && (
                <Typography
                  sx={{
                    fontSize: '0.875rem',
                    color: INK_MUTED,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {vehicle.notes}
                </Typography>
              )}
            </Stack>
          )}
        </RecordCardSection>
      </RecordCardDetails>
    </RecordCard>
  );
}

/* ---------- oldal ---------- */

export function VehicleListPage() {
  const { user } = useAuth();
  const canManage = user?.role?.code === 'admin' || user?.role?.code === 'manager';

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogVehicle, setDialogVehicle] = useState<Vehicle | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortBy, setSortBy] = useState<SortKey>('label');

  function load() {
    setIsLoading(true);
    fetchVehicles()
      .then(setVehicles)
      .finally(() => setIsLoading(false));
  }

  useEffect(load, []);

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setVehicles((prev) => prev.filter((v) => v.id !== target.id));

    scheduleUndoableDelete({
      message: `"${target.label}" törölve.`,
      onCommit: () => deleteVehicle(target.id),
      onUndo: () => setVehicles((prev) => [...prev, target]),
      onError: (err: unknown) => {
        const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(apiMessage ?? 'A jármű törlése nem sikerült — visszaállítva.');
      },
    });
  }

  const searched = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    if (!term) return vehicles;
    return vehicles.filter((v) =>
      [v.label, v.plate_number, v.driver_name ?? ''].some((s) => s.toLocaleLowerCase('hu').includes(term)),
    );
  }, [vehicles, search]);

  const filters: Record<FilterKey, (v: Vehicle) => boolean> = {
    all: () => true,
    free: (v) => !v.active_assignment,
    inUse: (v) => !!v.active_assignment,
  };

  const displayed = [...searched.filter(filters[filter])].sort((a, b) => {
    if (sortBy === 'plate') return a.plate_number.localeCompare(b.plate_number, 'hu');
    if (sortBy === 'type') return vehicleTypeLabels[a.vehicle_type].localeCompare(vehicleTypeLabels[b.vehicle_type], 'hu') || a.label.localeCompare(b.label, 'hu');
    if (sortBy === 'capacity') return (b.capacity ?? 0) - (a.capacity ?? 0);
    return a.label.localeCompare(b.label, 'hu');
  });

  const positioned = vehicles.filter((v) => positionOf(v) !== null);
  const inUseCount = vehicles.filter((v) => v.active_assignment).length;
  const totalCapacity = vehicles.reduce((sum, v) => sum + (v.capacity ?? 0), 0);

  const summary = isLoading
    ? 'Törzsadat'
    : [
        'Törzsadat',
        `${vehicles.length} jármű`,
        totalCapacity > 0 && `${numberFormat.format(totalCapacity)} fő össz-kapacitás`,
        `${inUseCount} használatban`,
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Járművek
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summary}</Typography>
        </Box>
        {canManage && (
          <Button
            variant="contained"
            disableElevation
            startIcon={<AddIcon />}
            onClick={() => setDialogVehicle('new')}
            sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
          >
            Új jármű
          </Button>
        )}
      </Box>

      {positioned.length > 0 && (
        <Box component="section" sx={{ mb: 4 }}>
          <Typography component="h2" sx={{ fontSize: '1.1rem', fontWeight: 700, mb: 1.5 }}>
            Úton lévő járművek
          </Typography>
          <Box sx={{ height: { xs: 260, sm: 340 }, borderRadius: '14px', overflow: 'hidden', border: `1px solid ${LINE}` }}>
            <MapContainer center={GYMS_CENTER} zoom={9} style={{ height: '100%', width: '100%' }}>
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {positioned.map((v) => (
                <Marker key={v.id} position={positionOf(v)!} icon={busIcon}>
                  <Popup>
                    <strong>{v.label}</strong> ({v.plate_number})
                    <br />
                    {v.active_assignment!.event_name ?? 'Ismeretlen esemény'} — {v.active_assignment!.transport_code}
                    <br />
                    Utolsó pozíció:{' '}
                    {v.active_assignment!.last_position_at ? new Date(v.active_assignment!.last_position_at).toLocaleString('hu-HU') : '–'}
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </Box>
        </Box>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Keresés megnevezés, rendszám vagy sofőr alapján"
          sx={{ ...controlSx, flex: 1, maxWidth: { sm: 440 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Keresés megnevezés, rendszám vagy sofőr alapján', type: 'search' },
          }}
        />
        <TextField
          select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          sx={{ ...controlSx, minWidth: 210 }}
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
        <UnderlineTabs<FilterKey>
          ariaLabel="Járművek szűrése"
          value={filter}
          onChange={setFilter}
          tabs={[
            { key: 'all', label: 'Mind', count: searched.length },
            { key: 'free', label: 'Szabad', count: searched.filter(filters.free).length },
            { key: 'inUse', label: 'Használatban', count: searched.filter(filters.inUse).length },
          ]}
        />
      </Box>

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1, 2].map((i) => (
            <RecordCardSkeleton key={i} figures={1} />
          ))}
        </Box>
      ) : displayed.length === 0 ? (
        <Box key={`empty-${filter}`} className="stagger-in">
          <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
            <Typography sx={{ fontWeight: 600 }}>{vehicles.length === 0 ? 'Még nincs felvett jármű.' : 'Nincs a feltételeknek megfelelő jármű.'}</Typography>
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
              {vehicles.length === 0
                ? canManage
                  ? 'Az „Új jármű” gombbal vehet fel egyet; utána bármely eseményben szállítóeszközként használható.'
                  : 'Járművet rendszergazda vagy vezető vehet fel.'
                : 'Próbáljon más keresőszót, vagy válassza a „Mind” fület.'}
            </Typography>
          </Box>
        </Box>
      ) : (
        <Box key={`${filter}-${sortBy}`} role="tabpanel" sx={recordListSx} className="stagger-in">
          {displayed.map((v) => (
            <VehicleRow
              key={v.id}
              vehicle={v}
              onEdit={canManage ? () => setDialogVehicle(v) : undefined}
              onDelete={canManage ? () => setDeleteTarget(v) : undefined}
            />
          ))}
        </Box>
      )}

      {dialogVehicle && (
        <VehicleFormDialog
          vehicle={dialogVehicle === 'new' ? undefined : dialogVehicle}
          onClose={() => setDialogVehicle(null)}
          onSaved={() => {
            setDialogVehicle(null);
            load();
          }}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Jármű törlése"
        description={`Biztosan törli a(z) "${deleteTarget?.label}" járművet a flottából? A törlés csak akkor sikeres, ha jelenleg nincs folyamatban lévő eseményhez rendelve.`}
        confirmLabel="Törlés"
        severity="error"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Box>
  );
}

/* ---------- létrehozás / szerkesztés ---------- */

function VehicleFormDialog({ vehicle, onClose, onSaved }: { vehicle?: Vehicle; onClose: () => void; onSaved: (vehicle: Vehicle) => void }) {
  const [plateNumber, setPlateNumber] = useState(vehicle?.plate_number ?? '');
  const [label, setLabel] = useState(vehicle?.label ?? '');
  const [vehicleType, setVehicleType] = useState<VehicleType>(vehicle?.vehicle_type ?? 'bus');
  const [capacity, setCapacity] = useState(vehicle?.capacity ? String(vehicle.capacity) : '');
  const [driverName, setDriverName] = useState(vehicle?.driver_name ?? '');
  const [notes, setNotes] = useState(vehicle?.notes ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!plateNumber.trim() || !label.trim()) return;
    setIsSubmitting(true);
    try {
      const payload: VehiclePayload = {
        plate_number: plateNumber.trim(),
        label: label.trim(),
        vehicle_type: vehicleType,
        capacity: capacity ? Number(capacity) : undefined,
        driver_name: driverName.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      const saved = vehicle ? await updateVehicle(vehicle.id, payload) : await createVehicle(payload);
      toast.success(vehicle ? 'Jármű frissítve.' : 'Jármű felvéve.');
      onSaved(saved);
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(apiMessage ?? 'A jármű mentése nem sikerült. Ellenőrizze, hogy a rendszám egyedi-e.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormDialog
      title={vehicle ? 'Jármű szerkesztése' : 'Új jármű'}
      subtitle="Egy járművet elég egyszer felvenni; utána bármely eseményben szállítóeszközként használható, de egyszerre csak egy folyamatban lévő eseményhez rendelhető."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={vehicle ? 'Változások mentése' : 'Jármű felvétele'}
      isSubmitting={isSubmitting}
    >
      <FormSection title="Alapadatok">
        <Stack spacing={2}>
          <TextField label="Megnevezés" placeholder="pl. 1. sz. busz" required fullWidth value={label} onChange={(e) => setLabel(e.target.value)} />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="Rendszám"
              required
              fullWidth
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
              placeholder="pl. ABC-123"
              slotProps={{ htmlInput: { style: { letterSpacing: '0.05em' } } }}
            />
            <TextField
              label="Kapacitás"
              type="number"
              fullWidth
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              slotProps={{ input: { endAdornment: <InputAdornment position="end">fő</InputAdornment> }, htmlInput: { min: 0 } }}
            />
          </Box>
        </Stack>
      </FormSection>

      <FormSection title="Típus">
        <Box role="radiogroup" aria-label="Jármű típusa" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, gap: 1.25 }}>
          {VEHICLE_TYPES.map((t) => {
            const selected = vehicleType === t.key;
            return (
              <ButtonBase
                key={t.key}
                role="radio"
                aria-checked={selected}
                onClick={() => setVehicleType(t.key)}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  minHeight: 84,
                  px: 1.75,
                  py: 1.5,
                  textAlign: 'left',
                  borderRadius: '10px',
                  border: '1.5px solid',
                  borderColor: selected ? INK : LINE,
                  bgcolor: 'background.paper',
                  transition: 'border-color 0.15s',
                  '&:hover': { borderColor: selected ? INK : '#b9b0af' },
                  '& svg': { fontSize: 24, color: selected ? 'primary.main' : MUTED },
                  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                }}
              >
                {t.icon}
                <Typography component="span" sx={{ fontSize: '0.92rem', fontWeight: selected ? 700 : 550, color: INK }}>
                  {t.label}
                </Typography>
              </ButtonBase>
            );
          })}
        </Box>
      </FormSection>

      <FormSection title="Sofőr és megjegyzés" hint="Nem kötelező.">
        <Stack spacing={2}>
          <TextField label="Sofőr neve" fullWidth value={driverName} onChange={(e) => setDriverName(e.target.value)} sx={{ maxWidth: { sm: 420 } }} />
          <TextField label="Megjegyzés" fullWidth multiline minRows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Stack>
      </FormSection>
    </FormDialog>
  );
}
