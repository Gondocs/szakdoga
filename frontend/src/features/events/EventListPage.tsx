import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Menu,
  ListItemIcon,
  Stack,
  Skeleton,
  IconButton,
  InputAdornment,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import SearchIcon from '@mui/icons-material/Search';
import { toast } from 'react-toastify';
import type { EvacuationEvent, Shelter } from '../../types';
import { createEvent, deleteEvent, fetchAllShelters, fetchEvents } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { scheduleUndoableDelete } from '../../lib/undoableDelete';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { EventRowSkeleton, OngoingEventRow } from './EventTile';
import { FAINT, INK, LINE, MUTED, stretchedLinkSx, useEventSnapshots } from './eventTileShared';
import { RecordCardMenu, RecordCardSkeleton } from '../../components/ui/RecordCard';
import { recordListSx } from '../../components/ui/recordCardStyles';

/* ---------- segédfüggvények ---------- */

const DAY_MS = 86_400_000;

function referenceTime(event: EvacuationEvent): number {
  const iso = event.starts_at ?? event.created_at;
  return iso ? new Date(iso).getTime() : 0;
}

/** Legújabb elöl; a kezdési dátum hiányában a létrehozás ideje dönt. */
function newestFirst(a: EvacuationEvent, b: EvacuationEvent): number {
  return referenceTime(b) - referenceTime(a);
}

function formatDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleDateString('hu-HU') : '';
}

/** Lezárt esemény időszaka, pl. "2026. 01. 19. – 01. 21. · 3 nap". */
function closedPeriod(event: EvacuationEvent): string {
  const { starts_at: start, ends_at: end } = event;
  if (!start) return end ? `lezárva ${formatDate(end)}` : 'dátum nincs megadva';
  if (!end) return `kezdés ${formatDate(start)}`;
  const s = new Date(start);
  const e = new Date(end);
  const endText = s.getFullYear() === e.getFullYear() ? e.toLocaleDateString('hu-HU', { month: '2-digit', day: '2-digit' }) : formatDate(end);
  const days = Math.floor((e.getTime() - s.getTime()) / DAY_MS) + 1;
  return `${formatDate(start)} – ${endText}${days > 0 ? ` · ${days} nap` : ''}`;
}

/* ---------- ⋯ menü (törlés) ---------- */

function RowMenu({ event, onDelete }: { event: EvacuationEvent; onDelete: (event: EvacuationEvent) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton aria-label={`${event.name} – további műveletek`} onClick={(e) => setAnchor(e.currentTarget)} sx={{ width: 44, height: 44 }}>
        <MoreHorizIcon />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            setAnchor(null);
            onDelete(event);
          }}
          sx={{ color: 'error.main', minHeight: 48 }}
        >
          <ListItemIcon sx={{ color: 'inherit' }}>
            <DeleteOutlineIcon fontSize="small" />
          </ListItemIcon>
          Esemény törlése
        </MenuItem>
      </Menu>
    </>
  );
}

/* ---------- tervezet / lezárt: listasor ---------- */

function EventListRow({
  event,
  dateText,
  onDelete,
}: {
  event: EvacuationEvent;
  dateText: string;
  onDelete?: (event: EvacuationEvent) => void;
}) {
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr) 44px', md: 'minmax(0, 1fr) 210px 230px 44px' },
        alignItems: 'center',
        columnGap: 3,
        minHeight: 64,
        px: 1,
        py: 1.25,
        borderBottom: '1px solid #ece7e6',
        '&:hover': { bgcolor: '#faf8f7' },
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Box component={RouterLink} to={`/esemenyek/${event.id}/attekintes`} sx={{ ...stretchedLinkSx, fontSize: '1rem', fontWeight: 500, color: INK }}>
          {event.name}
        </Box>
        <Typography sx={{ display: { xs: 'block', md: 'none' }, fontSize: '0.85rem', color: MUTED, mt: 0.25 }}>
          {[event.code, dateText].filter(Boolean).join(' · ')}
        </Typography>
      </Box>
      <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: '0.875rem', color: FAINT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {event.code}
      </Typography>
      <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: '0.875rem', color: MUTED, textAlign: 'right' }}>{dateText}</Typography>
      <Box sx={{ position: 'relative', zIndex: 1, justifySelf: 'end' }}>{onDelete && <RowMenu event={event} onDelete={onDelete} />}</Box>
    </Box>
  );
}

/* ---------- oldal ---------- */

type OtherTab = 'draft' | 'closed';

export function EventListPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EvacuationEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EvacuationEvent | null>(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<OtherTab | null>(null);
  const snapshots = useEventSnapshots(events);

  const roleCode = user?.role?.code;
  const canCreate = roleCode === 'admin' || roleCode === 'manager';
  const onDelete = roleCode === 'admin' ? setDeleteTarget : undefined;
  const canOperate = roleCode !== 'auditor';

  function load() {
    setIsLoading(true);
    fetchEvents()
      .then((res) => setEvents(res.data))
      .finally(() => setIsLoading(false));
  }

  useEffect(load, []);

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setEvents((prev) => prev.filter((e) => e.id !== target.id));

    scheduleUndoableDelete({
      message: `"${target.name}" törölve.`,
      onCommit: () => deleteEvent(target.id),
      onUndo: () => setEvents((prev) => [...prev, target]),
      onError: (err: unknown) => {
        const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(apiMessage ?? 'Az esemény nem törölhető — visszaállítva.');
      },
    });
  }

  const totals = useMemo(
    () => ({
      ongoing: events.filter((e) => e.status === 'active' || e.status === 'paused').length,
      draft: events.filter((e) => e.status === 'draft').length,
      closed: events.filter((e) => e.status === 'closed').length,
    }),
    [events],
  );

  const { ongoing, drafts, closed } = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('hu');
    const matches = events.filter(
      (e) => !q || e.name.toLocaleLowerCase('hu').includes(q) || e.code.toLocaleLowerCase('hu').includes(q),
    );
    return {
      // Előbb az aktívak, utána a szüneteltetettek, azon belül a legújabb elöl.
      ongoing: matches
        .filter((e) => e.status === 'active' || e.status === 'paused')
        .sort((a, b) => (a.status === b.status ? newestFirst(a, b) : a.status === 'active' ? -1 : 1)),
      drafts: matches.filter((e) => e.status === 'draft').sort(newestFirst),
      closed: matches.filter((e) => e.status === 'closed').sort(newestFirst),
    };
  }, [events, query]);

  // Alapból a Tervezet fül nyílik, ha van tervezet; különben a Lezárt.
  const activeTab: OtherTab = tab ?? (totals.draft > 0 ? 'draft' : 'closed');
  const tabRows = activeTab === 'draft' ? drafts : closed;
  const isFiltering = query.trim() !== '';

  const summary = [
    totals.ongoing > 0 && `${totals.ongoing} folyamatban`,
    totals.draft > 0 && `${totals.draft} tervezet`,
    totals.closed > 0 && `${totals.closed} lezárt`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Box sx={{ color: INK }}>
      <Box
        component="header"
        sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 5 }}
      >
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Kitelepítési események
          </Typography>
          {!isLoading && summary && <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summary}</Typography>}
        </Box>

        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1.5} sx={{ width: { xs: '100%', sm: 'auto' } }}>
          <TextField
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Keresés név vagy kód alapján"
            sx={{
              flex: { xs: '1 1 100%', sm: '0 0 300px' },
              '& .MuiOutlinedInput-root': { height: 48, bgcolor: 'background.paper', borderRadius: '8px' },
              '& .MuiOutlinedInput-notchedOutline': { borderColor: LINE },
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
              htmlInput: { 'aria-label': 'Keresés név vagy kód alapján', type: 'search' },
            }}
          />
          {canCreate && (
            <Button
              variant="contained"
              disableElevation
              startIcon={<AddIcon />}
              onClick={() => setDialogOpen(true)}
              sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', flex: { xs: '1 1 100%', sm: '0 0 auto' } }}
            >
              Új esemény
            </Button>
          )}
        </Stack>
      </Box>

      {isLoading ? (
        <>
          <Box component="section" sx={{ mb: 6 }}>
            <Skeleton width={130} height={30} sx={{ mb: 2 }} />
            <Box sx={recordListSx}>
              {[0, 1].map((i) => (
                <RecordCardSkeleton key={i} />
              ))}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', gap: 3.5, borderBottom: `1px solid ${LINE}`, minHeight: 48, alignItems: 'center' }}>
            <Skeleton width={90} height={24} />
            <Skeleton width={70} height={24} />
          </Box>
          {[0, 1, 2].map((i) => (
            <EventRowSkeleton key={i} />
          ))}
        </>
      ) : events.length === 0 ? (
        <Typography sx={{ color: MUTED }}>
          Még nincs esemény a rendszerben.{canCreate && ' Az „Új esemény” gombbal hozhat létre egyet.'}
        </Typography>
      ) : (
        <>
          <Box component="section" sx={{ mb: 6 }}>
            <Typography component="h2" sx={{ fontSize: '1.15rem', fontWeight: 700, mb: 2 }}>
              Folyamatban
            </Typography>
            {ongoing.length === 0 ? (
              <Typography sx={{ color: MUTED }}>
                {isFiltering ? 'Nincs a keresésnek megfelelő folyamatban lévő esemény.' : 'Jelenleg nincs aktív vagy szüneteltetett esemény.'}
              </Typography>
            ) : (
              <Box sx={recordListSx} className="stagger-in">
                {ongoing.map((event) => (
                  <OngoingEventRow
                    key={event.id}
                    event={event}
                    snapshot={snapshots[event.id]}
                    canOperate={canOperate}
                    menu={
                      onDelete && (
                        <RecordCardMenu
                          label={`${event.name} – további műveletek`}
                          actions={[
                            { label: 'Esemény törlése', icon: <DeleteOutlineIcon fontSize="small" />, onClick: () => onDelete(event), danger: true },
                          ]}
                        />
                      )
                    }
                  />
                ))}
              </Box>
            )}
          </Box>

          <Box component="section">
            <UnderlineTabs<OtherTab>
              ariaLabel="Egyéb események"
              value={activeTab}
              onChange={setTab}
              tabs={[
                { key: 'draft', label: 'Tervezet', count: drafts.length },
                { key: 'closed', label: 'Lezárt', count: closed.length },
              ]}
            />

            <Box role="tabpanel" key={activeTab} className="stagger-in">
              {tabRows.length === 0 ? (
                <Typography sx={{ color: MUTED, py: 3, px: 1 }}>
                  {isFiltering
                    ? 'Nincs a keresésnek megfelelő esemény.'
                    : activeTab === 'draft'
                      ? 'Nincs tervezet állapotú esemény.'
                      : 'Még nincs lezárt esemény.'}
                </Typography>
              ) : (
                tabRows.map((event) => (
                  <EventListRow
                    key={event.id}
                    event={event}
                    dateText={
                      activeTab === 'draft'
                        ? event.starts_at
                          ? `tervezett kezdés ${formatDate(event.starts_at)}`
                          : 'kezdés még nincs megadva'
                        : closedPeriod(event)
                    }
                    onDelete={onDelete}
                  />
                ))
              )}
            </Box>
          </Box>
        </>
      )}

      <CreateEventDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={() => {
          setDialogOpen(false);
          load();
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Esemény törlése"
        description={`Biztosan törli a(z) "${deleteTarget?.name}" eseményt? A törlés csak akkor sikeres, ha még nincs hozzá regisztrált személy.`}
        confirmLabel="Törlés"
        severity="error"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Box>
  );
}

function CreateEventDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState<EvacuationEvent['status']>('draft');
  const [allShelters, setAllShelters] = useState<Shelter[]>([]);
  const [shelterRows, setShelterRows] = useState<{ shelter_id: string; name: string; capacity_limit: number }[]>([]);
  const [newShelterId, setNewShelterId] = useState('');
  const [newCapacity, setNewCapacity] = useState(50);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  useEffect(() => {
    if (open) {
      fetchAllShelters().then(setAllShelters).catch(() => setAllShelters([]));
    }
  }, [open]);

  function handleSelectShelter(shelterId: string) {
    setNewShelterId(shelterId);
    const shelter = allShelters.find((s) => s.id === shelterId);
    if (shelter) setNewCapacity(shelter.capacity_total);
  }

  function addShelterRow() {
    if (!newShelterId) return;
    const shelter = allShelters.find((s) => s.id === newShelterId);
    if (!shelter) return;
    if (shelterRows.some((r) => r.shelter_id === newShelterId)) {
      toast.warning('Ez a befogadóhely már hozzá van adva.');
      return;
    }
    setShelterRows((rows) => [...rows, { shelter_id: shelter.id, name: shelter.name, capacity_limit: newCapacity }]);
    setNewShelterId('');
    setNewCapacity(50);
  }

  function removeShelterRow(shelterId: string) {
    setShelterRows((rows) => rows.filter((r) => r.shelter_id !== shelterId));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await createEvent({
        code,
        name,
        status,
        shelters: shelterRows.map((r) => ({ shelter_id: r.shelter_id, capacity_limit: r.capacity_limit })),
      });
      toast.success('Esemény sikeresen létrehozva.');
      setCode('');
      setName('');
      setStatus('draft');
      setShelterRows([]);
      onCreated();
    } catch {
      toast.error('Az esemény létrehozása sikertelen. Ellenőrizze, hogy a kód egyedi-e.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const availableShelters = allShelters.filter((s) => !shelterRows.some((r) => r.shelter_id === s.id));

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile}>
      <Box component="form" onSubmit={handleSubmit}>
        <DialogTitle>Új kitelepítési esemény</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Esemény kód" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="EVT-2026-002" fullWidth />
            <TextField label="Esemény neve" required value={name} onChange={(e) => setName(e.target.value)} fullWidth />
            <TextField select label="Státusz" value={status} onChange={(e) => setStatus(e.target.value as EvacuationEvent['status'])} fullWidth>
              <MenuItem value="draft">Tervezet</MenuItem>
              <MenuItem value="active">Aktív</MenuItem>
              <MenuItem value="paused">Szüneteltetve</MenuItem>
              <MenuItem value="closed">Lezárva</MenuItem>
            </TextField>

            <Typography variant="subtitle2" fontWeight={700}>Befogadóhelyek (opcionális, később is hozzáadható)</Typography>
            {shelterRows.length > 0 && (
              <Stack spacing={1}>
                {shelterRows.map((row) => (
                  <Stack key={row.shelter_id} direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2" sx={{ flex: 1 }}>{row.name}</Typography>
                    <Typography variant="body2" color="text.secondary">{row.capacity_limit} fő</Typography>
                    <IconButton size="small" color="error" onClick={() => removeShelterRow(row.shelter_id)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                ))}
              </Stack>
            )}
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField select label="Befogadóhely hozzáadása" size="small" fullWidth value={newShelterId} onChange={(e) => handleSelectShelter(e.target.value)}>
                {availableShelters.map((s) => (
                  <MenuItem key={s.id} value={s.id}>{s.name} (kapacitás: {s.capacity_total})</MenuItem>
                ))}
              </TextField>
              <TextField type="number" size="small" label="Kapacitás" value={newCapacity} onChange={(e) => setNewCapacity(Number(e.target.value))} sx={{ width: 120 }} />
              <IconButton onClick={addShelterRow} color="primary"><AddIcon /></IconButton>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} color="inherit">Mégse</Button>
          <Button type="submit" variant="contained" disabled={isSubmitting}>
            {isSubmitting ? 'Létrehozás…' : 'Létrehozás'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
