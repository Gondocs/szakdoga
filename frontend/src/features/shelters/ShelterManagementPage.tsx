import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography, Stack, Button, ButtonBase, Skeleton, TextField, MenuItem, InputAdornment } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SearchIcon from '@mui/icons-material/Search';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import ShowerOutlinedIcon from '@mui/icons-material/ShowerOutlined';
import ChildCareOutlinedIcon from '@mui/icons-material/ChildCareOutlined';
import PsychologyOutlinedIcon from '@mui/icons-material/PsychologyOutlined';
import { toast } from 'react-toastify';
import { useAuth } from '../auth/AuthContext';
import type { Municipality, Shelter, ShelterStatus } from '../../types';
import {
  createShelter,
  deleteShelter,
  fetchAllShelters,
  fetchEvent,
  fetchEvents,
  fetchMunicipalities,
  updateShelter,
} from '../../lib/api/endpoints';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MunicipalityAutocomplete } from '../../components/ui/MunicipalityAutocomplete';
import { SelectableToggleCard } from '../../components/ui/SelectableToggleCard';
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

/* ---------- állapotok, szolgáltatások ---------- */

const statusLabels: Record<ShelterStatus, string> = {
  planned: 'Tervezett',
  active: 'Aktív',
  full: 'Betelt',
  inactive: 'Inaktív',
};

const statusHints: Record<ShelterStatus, string> = {
  planned: 'Előkészítés alatt, még nem fogad',
  active: 'Fogadja a kitelepítetteket',
  full: 'Nincs szabad férőhely',
  inactive: 'Jelenleg nem használható',
};

const statusTextColors: Record<ShelterStatus, string> = {
  active: SUCCESS_TEXT,
  planned: MUTED,
  full: WARNING_TEXT,
  inactive: FAINT,
};

const statusOrder: ShelterStatus[] = ['active', 'planned', 'full', 'inactive'];

type ServiceKey =
  | 'medical_support_available'
  | 'drinking_water_available'
  | 'meals_available'
  | 'hygiene_facilities_available'
  | 'childcare_available'
  | 'psychological_support_available';

const SERVICES: { key: ServiceKey; label: string; formLabel: string; icon: ReactNode }[] = [
  { key: 'medical_support_available', label: 'Egészségügy', formLabel: 'Egészségügyi ellátás', icon: <LocalHospitalOutlinedIcon fontSize="small" /> },
  { key: 'drinking_water_available', label: 'Ivóvíz', formLabel: 'Ivóvíz biztosított', icon: <WaterDropOutlinedIcon fontSize="small" /> },
  { key: 'meals_available', label: 'Étkeztetés', formLabel: 'Étkeztetés biztosított', icon: <RestaurantOutlinedIcon fontSize="small" /> },
  { key: 'hygiene_facilities_available', label: 'Higiénia', formLabel: 'Tisztálkodási lehetőség', icon: <ShowerOutlinedIcon fontSize="small" /> },
  { key: 'childcare_available', label: 'Gyermekellátás', formLabel: 'Gyermekellátás', icon: <ChildCareOutlinedIcon fontSize="small" /> },
  { key: 'psychological_support_available', label: 'Lelki segítség', formLabel: 'Lelki segítségnyújtás', icon: <PsychologyOutlinedIcon fontSize="small" /> },
];

type SortKey = 'name' | 'municipality' | 'capacity';

const sortLabels: Record<SortKey, string> = {
  name: 'Név szerint',
  municipality: 'Település szerint',
  capacity: 'Kapacitás szerint',
};

const numberFormat = new Intl.NumberFormat('hu-HU');

/** Melyik folyamatban lévő esemény használja a befogadóhelyet, és hányan vannak bent. */
interface ShelterUsage {
  eventId: string;
  eventName: string;
  checkedIn: number;
  limit: number;
}

/* ---------- sor ---------- */

/** A cím, a település nélkül, ha a cím már tartalmazza (pl. "Csorna, Fő tér 1."). */
function formatLocation(shelter: Shelter): string {
  const municipality = shelter.municipality?.trim() ?? '';
  const address = shelter.address?.trim() ?? '';
  if (!address) return municipality;
  if (!municipality || address.toLocaleLowerCase('hu').includes(municipality.toLocaleLowerCase('hu'))) return address;
  return `${municipality}, ${address}`;
}

function ShelterRow({
  shelter,
  usage,
  onEdit,
  onDelete,
}: {
  shelter: Shelter;
  usage: ShelterUsage[] | undefined;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const muted = shelter.status === 'inactive';
  const ink = muted ? INK_MUTED : INK;
  const services = SERVICES.filter((s) => shelter[s.key]);
  const checkedIn = usage?.reduce((sum, u) => sum + u.checkedIn, 0) ?? 0;
  const inUse = (usage?.length ?? 0) > 0;
  const actions = [
    ...(onEdit ? [{ label: 'Szerkesztés', icon: <EditOutlinedIcon fontSize="small" />, onClick: onEdit }] : []),
    ...(onDelete ? [{ label: 'Befogadóhely törlése', icon: <DeleteOutlineIcon fontSize="small" />, onClick: onDelete, danger: true }] : []),
  ];

  const phone = shelter.contact_phone ? (
    <Box
      component="a"
      href={`tel:${shelter.contact_phone.replace(/\s/g, '')}`}
      aria-label={`Hívás: ${shelter.contact_phone}`}
      sx={{
        ...aboveCardSx,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        minHeight: 32,
        color: INK,
        fontWeight: 600,
        textDecoration: 'none',
        whiteSpace: 'nowrap',
        '&:hover': { textDecoration: 'underline' },
        '& svg': { fontSize: 16, color: MUTED },
      }}
    >
      <PhoneOutlinedIcon />
      {shelter.contact_phone}
    </Box>
  ) : null;

  return (
    <RecordCard
      muted={muted}
      interactive={!!onEdit}
      menu={actions.length > 0 && <RecordCardMenu label={`${shelter.name} – további műveletek`} actions={actions} />}
    >
      <RecordCardHeader
        status={{ label: statusLabels[shelter.status], color: statusTextColors[shelter.status] }}
        title={shelter.name}
        subtitle={[formatLocation(shelter), phone]}
        onOpen={onEdit}
        openLabel={`${shelter.name} szerkesztése`}
        muted={muted}
        hasMenu={actions.length > 0}
      />

      <RecordCardDetails>
        <RecordCardFigures>
          <RecordCardFigure label="Kapacitás" value={numberFormat.format(shelter.capacity_total)} unit="fő" color={ink} />
          <RecordCardFigure
            label="Akadálymentes"
            value={shelter.accessible_capacity > 0 ? numberFormat.format(shelter.accessible_capacity) : '–'}
            unit={shelter.accessible_capacity > 0 ? 'fő' : undefined}
            color={ink}
          />
          <RecordCardFigure
            label="Bent"
            value={usage === undefined ? <Skeleton width={32} /> : inUse ? numberFormat.format(checkedIn) : '–'}
            unit={inUse ? 'fő' : undefined}
            color={inUse && checkedIn >= shelter.capacity_total ? WARNING_TEXT : ink}
          />
        </RecordCardFigures>

        <RecordCardSection label="Használatban">
          {usage === undefined ? (
            <>
              <Skeleton width="80%" height={22} />
              <Skeleton width="50%" height={18} />
            </>
          ) : !inUse ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs folyamatban lévő eseményhez rendelve</Typography>
          ) : (
            <Stack spacing={1}>
              {usage.map((u) => {
                const free = Math.max(0, u.limit - u.checkedIn);
                return (
                  <Box key={u.eventId} sx={{ minWidth: 0 }}>
                    <Box
                      component={RouterLink}
                      to={`/esemenyek/${u.eventId}/befogadohelyek`}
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
                      {u.eventName}
                    </Box>
                    <Typography sx={{ fontSize: '0.85rem', color: free === 0 ? WARNING_TEXT : MUTED, fontVariantNumeric: 'tabular-nums' }}>
                      {free === 0 ? 'Betelt' : `${numberFormat.format(free)} szabad hely`} · {numberFormat.format(u.checkedIn)} /{' '}
                      {numberFormat.format(u.limit)} fő
                    </Typography>
                  </Box>
                );
              })}
            </Stack>
          )}
        </RecordCardSection>

        <RecordCardSection label="Szolgáltatások">
          {services.length === 0 ? (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs megadott szolgáltatás</Typography>
          ) : (
            <Box
              component="ul"
              aria-label="Szolgáltatások"
              sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.75 }}
            >
              {services.map((s) => (
                <Box
                  component="li"
                  key={s.key}
                  sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.9rem', color: INK_MUTED, '& svg': { fontSize: 18, color: MUTED } }}
                >
                  {s.icon}
                  {s.label}
                </Box>
              ))}
            </Box>
          )}
        </RecordCardSection>
      </RecordCardDetails>
    </RecordCard>
  );
}

/* ---------- oldal ---------- */

export function ShelterManagementPage() {
  const { user } = useAuth();
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [usage, setUsage] = useState<Record<string, ShelterUsage[]> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogShelter, setDialogShelter] = useState<Shelter | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Shelter | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ShelterStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('name');

  const canManage = user?.role?.code === 'admin' || user?.role?.code === 'manager';
  const isAdmin = user?.role?.code === 'admin';

  function load() {
    setIsLoading(true);
    Promise.all([fetchAllShelters(), fetchMunicipalities()])
      .then(([s, m]) => {
        setShelters(s);
        setMunicipalities(m);
      })
      .finally(() => setIsLoading(false));
  }

  // Az eseménylista nem tartalmazza a befogadóhely-hozzárendeléseket, ezért
  // a folyamatban lévő eseményeket egyenként kérjük le. Ha ez nem sikerül, a
  // kártyák egyszerűen "nincs hozzárendelve" állapotot mutatnak.
  function loadUsage() {
    fetchEvents()
      .then((res) => {
        const ongoing = res.data.filter((e) => e.status === 'active' || e.status === 'paused');
        return Promise.allSettled(ongoing.map((e) => fetchEvent(e.id)));
      })
      .then((results) => {
        const map: Record<string, ShelterUsage[]> = {};
        results.forEach((r) => {
          if (r.status !== 'fulfilled') return;
          const event = r.value;
          (event.shelters ?? []).forEach((es) => {
            (map[es.shelter_id] ??= []).push({
              eventId: event.id,
              eventName: event.name,
              checkedIn: es.checked_in_count,
              limit: es.capacity_limit,
            });
          });
        });
        setUsage(map);
      })
      .catch(() => setUsage({}));
  }

  useEffect(() => {
    load();
    loadUsage();
  }, []);

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setShelters((prev) => prev.filter((s) => s.id !== target.id));

    scheduleUndoableDelete({
      message: `"${target.name}" törölve.`,
      onCommit: () => deleteShelter(target.id),
      onUndo: () => setShelters((prev) => [...prev, target]),
      onError: (err: unknown) => {
        const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(apiMessage ?? 'A befogadóhely nem törölhető — visszaállítva.');
      },
    });
  }

  // Keresés (név, település, cím) után számoljuk a fülek darabszámait; a
  // kiválasztott állapotfül és a rendezés csak ezután szűkít.
  const searched = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    if (!term) return shelters;
    return shelters.filter((s) => [s.name, s.municipality ?? '', s.address].some((v) => v.toLocaleLowerCase('hu').includes(term)));
  }, [shelters, search]);

  const displayed = useMemo(() => {
    const filtered = statusFilter === 'all' ? searched : searched.filter((s) => s.status === statusFilter);
    return [...filtered].sort((a, b) => {
      if (sortBy === 'capacity') return b.capacity_total - a.capacity_total;
      if (sortBy === 'municipality') {
        return (a.municipality ?? '').localeCompare(b.municipality ?? '', 'hu') || a.name.localeCompare(b.name, 'hu');
      }
      return a.name.localeCompare(b.name, 'hu');
    });
  }, [searched, statusFilter, sortBy]);

  const totalCapacity = shelters.filter((s) => s.status !== 'inactive').reduce((sum, s) => sum + s.capacity_total, 0);
  const inUseCount = usage ? shelters.filter((s) => (usage[s.id]?.length ?? 0) > 0).length : null;

  const tabs = [
    { key: 'all' as const, label: 'Mind', count: searched.length },
    ...statusOrder.map((st) => ({ key: st, label: statusLabels[st], count: searched.filter((s) => s.status === st).length })),
  ];


  const summary = isLoading
    ? 'Törzsadat'
    : [
        'Törzsadat',
        `${shelters.length} befogadóhely`,
        `${numberFormat.format(totalCapacity)} fő kapacitás`,
        inUseCount !== null && `${inUseCount} használatban`,
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Befogadóhelyek
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summary}</Typography>
        </Box>
        {canManage && (
          <Button
            variant="contained"
            disableElevation
            startIcon={<AddIcon />}
            onClick={() => setDialogShelter('new')}
            sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
          >
            Új befogadóhely
          </Button>
        )}
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Keresés név, település vagy cím alapján"
          sx={{ ...controlSx, flex: 1, maxWidth: { sm: 420 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Keresés név, település vagy cím alapján', type: 'search' },
          }}
        />
        <TextField
          select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          sx={{ ...controlSx, minWidth: 200 }}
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
        <UnderlineTabs<ShelterStatus | 'all'> ariaLabel="Szűrés állapot szerint" value={statusFilter} onChange={setStatusFilter} tabs={tabs} />
      </Box>

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1, 2].map((i) => (
            <RecordCardSkeleton key={i} />
          ))}
        </Box>
      ) : displayed.length === 0 ? (
        <Box key={`empty-${statusFilter}`} className="stagger-in">
          <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '12px' }}>
            <Typography sx={{ fontWeight: 600 }}>
              {shelters.length === 0 ? 'Még nincs rögzített befogadóhely.' : 'Nincs a feltételeknek megfelelő befogadóhely.'}
            </Typography>
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
              {shelters.length === 0
                ? canManage
                  ? 'Az „Új befogadóhely” gombbal vehet fel egyet.'
                  : 'Befogadóhelyet rendszergazda vagy vezető vehet fel.'
                : 'Próbáljon más keresőszót, vagy válassza a „Mind” fület.'}
            </Typography>
          </Box>
        </Box>
      ) : (
        <Box key={`${statusFilter}-${sortBy}`} role="tabpanel" sx={recordListSx} className="stagger-in">
          {displayed.map((s) => (
            <ShelterRow
              key={s.id}
              shelter={s}
              usage={usage ? (usage[s.id] ?? []) : undefined}
              onEdit={canManage ? () => setDialogShelter(s) : undefined}
              onDelete={isAdmin ? () => setDeleteTarget(s) : undefined}
            />
          ))}
        </Box>
      )}

      {dialogShelter && (
        <ShelterDialog
          shelter={dialogShelter === 'new' ? null : dialogShelter}
          municipalities={municipalities}
          onClose={() => setDialogShelter(null)}
          onSaved={() => {
            setDialogShelter(null);
            load();
          }}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Befogadóhely törlése"
        description={`Biztosan törli a(z) "${deleteTarget?.name}" befogadóhelyet? A törlés csak akkor sikeres, ha jelenleg nincs eseményhez rendelve.`}
        confirmLabel="Törlés"
        severity="error"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Box>
  );
}

/* ---------- létrehozás / szerkesztés ---------- */

function ShelterDialog({
  shelter,
  municipalities,
  onClose,
  onSaved,
}: {
  shelter: Shelter | null;
  municipalities: Municipality[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(shelter?.name ?? '');
  const [municipalityId, setMunicipalityId] = useState<number | ''>('');
  const [address, setAddress] = useState(shelter?.address ?? '');
  const [capacityTotal, setCapacityTotal] = useState(shelter?.capacity_total ?? 50);
  const [accessibleCapacity, setAccessibleCapacity] = useState(shelter?.accessible_capacity ?? 0);
  const [services, setServices] = useState<Record<ServiceKey, boolean>>(() => ({
    medical_support_available: shelter?.medical_support_available ?? false,
    drinking_water_available: shelter?.drinking_water_available ?? false,
    meals_available: shelter?.meals_available ?? false,
    hygiene_facilities_available: shelter?.hygiene_facilities_available ?? false,
    childcare_available: shelter?.childcare_available ?? false,
    psychological_support_available: shelter?.psychological_support_available ?? false,
  }));
  const [houseRules, setHouseRules] = useState(shelter?.house_rules ?? '');
  const [publicHealthNotes, setPublicHealthNotes] = useState(shelter?.public_health_notes ?? '');
  const [status, setStatus] = useState<Shelter['status']>(shelter?.status ?? 'planned');
  const [contactPhone, setContactPhone] = useState(shelter?.contact_phone ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (shelter && municipalities.length > 0) {
      const match = municipalities.find((m) => m.name === shelter.municipality);
      if (match) setMunicipalityId(match.id);
    }
  }, [shelter, municipalities]);

  const accessibleTooHigh = accessibleCapacity > capacityTotal;
  const selectedServiceCount = Object.values(services).filter(Boolean).length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (municipalityId === '' || accessibleTooHigh) return;
    setIsSubmitting(true);
    try {
      const payload = {
        name,
        municipality_id: municipalityId,
        address,
        capacity_total: capacityTotal,
        accessible_capacity: accessibleCapacity,
        ...services,
        house_rules: houseRules || undefined,
        public_health_notes: publicHealthNotes || undefined,
        status,
        contact_phone: contactPhone || undefined,
      };
      if (shelter) {
        await updateShelter(shelter.id, payload);
        toast.success('Befogadóhely frissítve.');
      } else {
        await createShelter(payload);
        toast.success('Befogadóhely létrehozva.');
      }
      onSaved();
    } catch {
      toast.error('A mentés nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormDialog
      title={shelter ? 'Befogadóhely szerkesztése' : 'Új befogadóhely'}
      subtitle="Eseménytől független alapadatok. Eseményhez rendeléskor a kapacitás külön korlátozható."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={shelter ? 'Változások mentése' : 'Befogadóhely létrehozása'}
      isSubmitting={isSubmitting}
      submitDisabled={accessibleTooHigh}
    >
          <FormSection title="Alapadatok">
            <Stack spacing={2}>
              <TextField label="Név" required fullWidth value={name} onChange={(e) => setName(e.target.value)} placeholder="pl. Csornai Sportcsarnok" />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.4fr' }, gap: 2 }}>
                <MunicipalityAutocomplete municipalities={municipalities} value={municipalityId} onChange={setMunicipalityId} required sx={{ width: '100%' }} />
                <TextField label="Cím" required fullWidth value={address} onChange={(e) => setAddress(e.target.value)} placeholder="pl. Fő tér 1." />
              </Box>
              <TextField
                label="Kapcsolattartó telefonszám"
                fullWidth
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+36 30 123 4567"
                sx={{ maxWidth: { sm: 320 } }}
              />
            </Stack>
          </FormSection>

          <FormSection title="Állapot" hint="Csak aktív befogadóhelyre lehet embereket beosztani.">
            <Box role="radiogroup" aria-label="Állapot" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1.25 }}>
              {statusOrder.map((st) => {
                const selected = status === st;
                return (
                  <ButtonBase
                    key={st}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setStatus(st)}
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
                      bgcolor: 'background.paper',
                      transition: 'border-color 0.15s',
                      '&:hover': { borderColor: selected ? INK : '#b9b0af' },
                      '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                    }}
                  >
                    <Typography component="span" sx={{ fontSize: '0.95rem', fontWeight: 650, color: selected ? statusTextColors[st] : INK }}>
                      {statusLabels[st]}
                    </Typography>
                    <Typography component="span" sx={{ fontSize: '0.8rem', color: MUTED, lineHeight: 1.35 }}>
                      {statusHints[st]}
                    </Typography>
                  </ButtonBase>
                );
              })}
            </Box>
          </FormSection>

          <FormSection title="Kapacitás">
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
              <TextField
                label="Teljes kapacitás"
                type="number"
                required
                fullWidth
                value={capacityTotal}
                onChange={(e) => setCapacityTotal(Number(e.target.value))}
                slotProps={{ input: { endAdornment: <InputAdornment position="end">fő</InputAdornment> }, htmlInput: { min: 0 } }}
              />
              <TextField
                label="Ebből akadálymentes"
                type="number"
                fullWidth
                value={accessibleCapacity}
                onChange={(e) => setAccessibleCapacity(Number(e.target.value))}
                error={accessibleTooHigh}
                helperText={accessibleTooHigh ? 'Nem lehet több a teljes kapacitásnál.' : 'Kerekesszékkel is megközelíthető férőhelyek.'}
                slotProps={{ input: { endAdornment: <InputAdornment position="end">fő</InputAdornment> }, htmlInput: { min: 0 } }}
              />
            </Box>
          </FormSection>

          <FormSection
            title="Szolgáltatások"
            hint={`Az ügyintéző ez alapján választ befogadóhelyet a különleges igényű személyeknek. Kiválasztva: ${selectedServiceCount} / ${SERVICES.length}`}
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: 1.25 }}>
              {SERVICES.map((s) => (
                <SelectableToggleCard
                  key={s.key}
                  checked={services[s.key]}
                  onChange={(checked) => setServices((prev) => ({ ...prev, [s.key]: checked }))}
                  icon={s.icon}
                  label={s.formLabel}
                />
              ))}
            </Box>
          </FormSection>

          <FormSection title="Megjegyzések" hint="Nem kötelező; a befogadóhely kiválasztásakor jelenik meg az ügyintézőnek.">
            <Stack spacing={2}>
              <TextField
                label="Házirend / működési rend"
                multiline
                minRows={3}
                fullWidth
                value={houseRules}
                onChange={(e) => setHouseRules(e.target.value)}
              />
              <TextField
                label="Közegészségügyi / közbiztonsági megjegyzések"
                multiline
                minRows={3}
                fullWidth
                value={publicHealthNotes}
                onChange={(e) => setPublicHealthNotes(e.target.value)}
              />
            </Stack>
          </FormSection>
    </FormDialog>
  );
}
