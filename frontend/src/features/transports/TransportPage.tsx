import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box,
  Typography,
  Stack,
  Button,
  ButtonBase,
  TextField,
  MenuItem,
  Skeleton,
  Dialog,
  DialogContent,
  DialogActions,
  InputAdornment,
  IconButton,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import LoginIcon from '@mui/icons-material/Login';
import LogoutIcon from '@mui/icons-material/Logout';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import CloseIcon from '@mui/icons-material/Close';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDistanceToNow } from 'date-fns';
import { hu } from 'date-fns/locale';
import { busIcon } from '../../lib/leafletIcons';
import { toast } from 'react-toastify';
import type { Person, TransportPositionUpdatedPayload } from '../../types';
import {
  alightTransport,
  boardTransport,
  createTransport,
  deleteTransport,
  fetchTransportPassengers,
  fetchTransports,
  fetchVehicles,
  importTransportManifest,
  resolveQrToken,
  simulateTransportPosition,
  updateTransport,
  type Transport,
  type Vehicle,
} from '../../lib/api/endpoints';
import { specialNeedCategoryLabels, specialNeedDetailLabel } from '../../constants/specialNeeds';
import { registrationStatusLabels } from '../../constants/registrationStatus';
import { SpecialNeedIcon } from '../../components/ui/SpecialNeedIcon';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { QrScannerDialog } from '../../components/QrScannerDialog';
import { FigureGrid, Panel } from '../../components/ui/Panel';
import { RecordCardMenu } from '../../components/ui/RecordCard';
import { FormDialog, FormSection } from '../../components/ui/FormDialog';
import { DIVIDER, FAINT, INK, LINE, MUTED, WARNING_TEXT, controlSx } from '../../components/ui/recordCardStyles';
import { scheduleUndoableDelete } from '../../lib/undoableDelete';
import { connectEcho } from '../../lib/echo';

const numberFormat = new Intl.NumberFormat('hu-HU');

/** Telítettség szövegszíne: betelt vörös, 75% fölött borostyán. */
function loadColor(onboard: number, capacity: number | null): string {
  if (!capacity) return INK;
  const ratio = onboard / capacity;
  if (ratio >= 1) return '#a3172b';
  if (ratio >= 0.75) return WARNING_TEXT;
  return INK;
}

/** A backend a koordinátát szövegként (decimal) is adhatja. */
function positionOf(t: Transport): [number, number] | null {
  if (t.last_lat == null || t.last_lng == null) return null;
  const lat = Number(t.last_lat);
  const lng = Number(t.last_lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

function MapRecenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo([lat, lng], map.getZoom());
  }, [lat, lng, map]);
  return null;
}

/* ---------- bal oldali lista sora ---------- */

function TransportListItem({ transport, selected, onSelect }: { transport: Transport; selected: boolean; onSelect: () => void }) {
  const delayed = !!transport.delay_minutes && transport.delay_minutes > 0;
  return (
    <ButtonBase
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      sx={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        px: 2.25,
        py: 1.75,
        bgcolor: selected ? '#f4f1f0' : 'transparent',
        '& + &': { borderTop: `1px solid ${DIVIDER}` },
        '&:hover': { bgcolor: selected ? '#f4f1f0' : '#faf8f7' },
        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
      }}
    >
      <Typography sx={{ fontSize: '0.98rem', fontWeight: selected ? 700 : 650, color: INK, lineHeight: 1.35 }}>{transport.code}</Typography>
      {transport.vehicle && (
        <Typography sx={{ fontSize: '0.85rem', color: MUTED, mt: 0.25 }}>
          {transport.vehicle.label} · {transport.vehicle.plate_number}
        </Typography>
      )}
      {(transport.origin || transport.destination) && (
        <Typography sx={{ fontSize: '0.85rem', color: MUTED }}>
          {transport.origin ?? '–'} → {transport.destination ?? '–'}
        </Typography>
      )}
      <Stack direction="row" spacing={1.5} alignItems="baseline" sx={{ mt: 0.75 }}>
        <Typography sx={{ fontSize: '0.92rem', color: MUTED, fontVariantNumeric: 'tabular-nums' }}>
          <Box component="span" sx={{ fontWeight: 700, color: loadColor(transport.onboard_count, transport.capacity) }}>
            {transport.onboard_count}
          </Box>
          {transport.capacity ? ` / ${transport.capacity}` : ''} fő
        </Typography>
        {delayed && (
          <Typography sx={{ fontSize: '0.85rem', fontWeight: 650, color: WARNING_TEXT }}>{transport.delay_minutes} perc késés</Typography>
        )}
      </Stack>
    </ButtonBase>
  );
}

/* ---------- oldal ---------- */

export function TransportPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = user?.role?.code === 'admin' || user?.role?.code === 'manager';

  const [transports, setTransports] = useState<Transport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTransport, setEditTransport] = useState<Transport | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transport | null>(null);

  const [publicId, setPublicId] = useState('');
  const [previewPerson, setPreviewPerson] = useState<Person | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [passengers, setPassengers] = useState<Person[]>([]);
  const [isLoadingPassengers, setIsLoadingPassengers] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [detailsPerson, setDetailsPerson] = useState<Person | null>(null);

  function load() {
    if (!eventId) return;
    setIsLoading(true);
    fetchTransports(eventId)
      .then((list) => {
        setTransports(list);
        setSelectedId((current) => current || list[0]?.id || '');
      })
      .finally(() => setIsLoading(false));
  }

  useEffect(load, [eventId]);

  // A "Pozíció szimulálása" gomb helyi state-frissítése mellett más
  // felhasználók szimulált pozícióváltása is élőben megjelenik itt. A
  // csatornát (event.{id}.updates) NEM zárjuk le — azt az EventSubNav
  // birtokolja, ami a teljes esemény-munkamenet alatt feliratkozva marad.
  useEffect(() => {
    if (!eventId) return;

    const channel = connectEcho().private(`event.${eventId}.updates`);
    channel.listen('.transport.position.updated', (payload: TransportPositionUpdatedPayload) => {
      setTransports((prev) =>
        prev.map((t) =>
          t.id === payload.transport_id
            ? { ...t, last_lat: payload.last_lat, last_lng: payload.last_lng, last_position_at: payload.last_position_at }
            : t,
        ),
      );
    });

    return () => {
      channel.stopListening('.transport.position.updated');
    };
  }, [eventId]);

  function loadPassengers(transportId: string) {
    setIsLoadingPassengers(true);
    fetchTransportPassengers(transportId)
      .then(setPassengers)
      .catch(() => setPassengers([]))
      .finally(() => setIsLoadingPassengers(false));
  }

  useEffect(() => {
    if (selectedId) loadPassengers(selectedId);
    else setPassengers([]);
    setPreviewPerson(null);
    setPublicId('');
  }, [selectedId]);

  const selectedTransport = transports.find((t) => t.id === selectedId) ?? null;

  const summary = useMemo(() => {
    const totalOnboard = transports.reduce((sum, t) => sum + t.onboard_count, 0);
    const totalCapacity = transports.reduce((sum, t) => sum + (t.capacity ?? 0), 0);
    const delayedCount = transports.filter((t) => !!t.delay_minutes && t.delay_minutes > 0).length;
    return { totalOnboard, totalCapacity, delayedCount };
  }, [transports]);

  async function handleSimulatePosition(transportId: string) {
    setIsSimulating(true);
    try {
      const updated = await simulateTransportPosition(transportId);
      setTransports((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(apiMessage ?? 'A pozíció szimulálása nem sikerült.');
    } finally {
      setIsSimulating(false);
    }
  }

  async function handleLookup(overridePublicId?: string) {
    const idToLookup = (overridePublicId ?? publicId).trim();
    if (!idToLookup) return;
    setPreviewPerson(null);
    setIsBusy(true);
    try {
      const person = await resolveQrToken(idToLookup);
      setPublicId(idToLookup);
      setPreviewPerson(person);

      if (person.special_needs && person.special_needs.length > 0) {
        const labels = [...new Set(person.special_needs.map((n) => specialNeedCategoryLabels[n.category] ?? n.category))];
        toast.warning(`Figyelem: ${person.full_name} egyedi igénnyel rendelkezik — ${labels.join(', ')}.`, { autoClose: 8000 });
      }
    } catch {
      toast.error('A kód nem található vagy hibás.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleBoard(overrideCapacity = false) {
    if (!selectedTransport) return;
    setIsBusy(true);
    try {
      await boardTransport(selectedTransport.id, publicId.trim(), overrideCapacity);
      toast.success(`${previewPerson?.full_name ?? 'A személy'} felszállása rögzítve.`);
      setPreviewPerson(null);
      setPublicId('');
      load();
      loadPassengers(selectedTransport.id);
    } catch (err: unknown) {
      const apiCode = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      if (apiCode === 'TRANSPORT_OVERCAPACITY') {
        toast.warning(
          <Stack spacing={1}>
            <span>{apiMessage}</span>
            <Button size="small" variant="outlined" color="warning" onClick={() => handleBoard(true)}>
              Mégis felszállítom
            </Button>
          </Stack>,
          { autoClose: false },
        );
      } else {
        toast.error(apiMessage ?? 'A felszállás rögzítése nem sikerült.');
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAlight() {
    if (!selectedTransport) return;
    setIsBusy(true);
    try {
      await alightTransport(selectedTransport.id, publicId.trim());
      toast.success(`${previewPerson?.full_name ?? 'A személy'} leszállása rögzítve.`);
      setPreviewPerson(null);
      setPublicId('');
      load();
      loadPassengers(selectedTransport.id);
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(apiMessage ?? 'A leszállás rögzítése nem sikerült.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleImportManifest(file: File) {
    if (!selectedTransport) return;
    setIsImporting(true);
    try {
      const result = await importTransportManifest(selectedTransport.id, file);
      const parts = [`${result.boarded_count} fő felszállítva`];
      if (result.already_onboard.length > 0) parts.push(`${result.already_onboard.length} már fedélzeten volt`);
      if (result.not_found.length > 0) parts.push(`${result.not_found.length} okmányszám nem található`);
      if (result.capacity_exceeded.length > 0) parts.push(`${result.capacity_exceeded.length} a kapacitás miatt kimaradt`);
      toast.success(parts.join(', ') + '.');
      if (result.not_found.length > 0) {
        toast.warning(`Nem található okmányszámok: ${result.not_found.join(', ')}`, { autoClose: 10000 });
      }
      if (result.capacity_exceeded.length > 0) {
        toast.warning(`A kapacitás miatt kimaradt okmányszámok: ${result.capacity_exceeded.join(', ')}`, { autoClose: 10000 });
      }
      load();
      loadPassengers(selectedTransport.id);
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(apiMessage ?? 'Az utaslista importálása nem sikerült.');
    } finally {
      setIsImporting(false);
    }
  }

  function handleDeleteTransport() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setTransports((prev) => prev.filter((t) => t.id !== target.id));
    if (selectedId === target.id) setSelectedId('');

    scheduleUndoableDelete({
      message: `"${target.code}" törölve.`,
      onCommit: () => deleteTransport(target.id),
      onUndo: () => setTransports((prev) => [...prev, target]),
      onError: (err: unknown) => {
        const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(apiMessage ?? 'A jármű törlése nem sikerült — visszaállítva.');
      },
    });
  }

  const summaryText = isLoading
    ? ' '
    : transports.length === 0
      ? 'Még nincs szállítóeszköz ehhez az eseményhez.'
      : [
          `${transports.length} szállítóeszköz`,
          `${numberFormat.format(summary.totalOnboard)}${summary.totalCapacity > 0 ? ` / ${numberFormat.format(summary.totalCapacity)}` : ''} fő a fedélzeten`,
          summary.delayedCount > 0 ? `${summary.delayedCount} késésben` : null,
        ]
          .filter(Boolean)
          .join(' · ');

  const position = selectedTransport ? positionOf(selectedTransport) : null;

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Szállítás
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summaryText}</Typography>
        </Box>
        <Button
          variant="contained"
          disableElevation
          startIcon={<AddIcon />}
          onClick={() => setCreateOpen(true)}
          sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
        >
          Új szállítóeszköz
        </Button>
      </Box>

      {isLoading ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '320px minmax(0, 1fr)' }, gap: 3 }}>
          <Skeleton variant="rounded" height={300} sx={{ borderRadius: '14px' }} />
          <Skeleton variant="rounded" height={420} sx={{ borderRadius: '14px' }} />
        </Box>
      ) : transports.length === 0 ? (
        <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
          <Typography sx={{ fontWeight: 600 }}>Még nincs felvéve szállítóeszköz ehhez az eseményhez.</Typography>
          <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
            Az „Új szállítóeszköz” gombbal vehet fel egyet; a járműflottából is választhat.
          </Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '320px minmax(0, 1fr)' }, gap: 3, alignItems: 'start' }}>
          {/* Lista */}
          <Box
            component="nav"
            aria-label="Szállítóeszközök"
            sx={{ bgcolor: 'background.paper', border: `1px solid ${LINE}`, borderRadius: '14px', overflow: 'hidden', position: { md: 'sticky' }, top: { md: 80 } }}
          >
            {transports.map((t) => (
              <TransportListItem key={t.id} transport={t} selected={t.id === selectedId} onSelect={() => setSelectedId(t.id)} />
            ))}
          </Box>

          {/* Részletek */}
          {selectedTransport && (
            <Box key={selectedTransport.id} className="page-transition" sx={{ minWidth: 0 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2} sx={{ mb: 2.5 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography component="h2" sx={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.25, letterSpacing: '-0.01em' }}>
                    {selectedTransport.code}
                  </Typography>
                  <Typography sx={{ fontSize: '0.92rem', color: MUTED, mt: 0.5 }}>
                    {[
                      selectedTransport.vehicle ? `${selectedTransport.vehicle.label} · ${selectedTransport.vehicle.plate_number}` : null,
                      selectedTransport.origin || selectedTransport.destination ? `${selectedTransport.origin ?? '–'} → ${selectedTransport.destination ?? '–'}` : null,
                      selectedTransport.escort_name ? `kísérő: ${selectedTransport.escort_name}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Typography>
                  {selectedTransport.route_change_note && (
                    <Typography sx={{ fontSize: '0.9rem', color: WARNING_TEXT, fontWeight: 600, mt: 0.5 }}>{selectedTransport.route_change_note}</Typography>
                  )}
                </Box>
                {canManage && (
                  <RecordCardMenu
                    label="Szállítóeszköz műveletei"
                    actions={[
                      { label: 'Szerkesztés', icon: <EditOutlinedIcon fontSize="small" />, onClick: () => setEditTransport(selectedTransport) },
                      { label: 'Szállítóeszköz törlése', icon: <DeleteOutlineIcon fontSize="small" />, onClick: () => setDeleteTarget(selectedTransport), danger: true },
                    ]}
                  />
                )}
              </Stack>

              <Box sx={{ mb: 3 }}>
                <FigureGrid
                  min={140}
                  items={[
                    {
                      label: 'Fedélzeten',
                      value: numberFormat.format(selectedTransport.onboard_count),
                      unit: 'fő',
                      color: loadColor(selectedTransport.onboard_count, selectedTransport.capacity),
                    },
                    { label: 'Kapacitás', value: selectedTransport.capacity ? numberFormat.format(selectedTransport.capacity) : '–', unit: selectedTransport.capacity ? 'fő' : undefined },
                    {
                      label: 'Szabad hely',
                      value: selectedTransport.capacity ? numberFormat.format(Math.max(0, selectedTransport.capacity - selectedTransport.onboard_count)) : '–',
                    },
                    {
                      label: 'Késés',
                      value: selectedTransport.delay_minutes ? `${selectedTransport.delay_minutes}` : '–',
                      unit: selectedTransport.delay_minutes ? 'perc' : undefined,
                      color: selectedTransport.delay_minutes ? WARNING_TEXT : undefined,
                    },
                  ]}
                />
              </Box>

              {/* Fel- és leszállás */}
              <Panel title="Fel- és leszállás rögzítése" hint="Olvassa be az utas QR-kódját a kamerával, vagy írja be az azonosítót.">
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <TextField
                    value={publicId}
                    onChange={(e) => setPublicId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleLookup();
                      }
                    }}
                    placeholder="QR-kód azonosító"
                    fullWidth
                    sx={controlSx}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchIcon fontSize="small" />
                          </InputAdornment>
                        ),
                      },
                      htmlInput: { 'aria-label': 'QR-kód azonosító' },
                    }}
                  />
                  <Button variant="outlined" onClick={() => handleLookup()} disabled={isBusy || !publicId} sx={{ height: 48, flexShrink: 0, borderRadius: '8px', borderColor: LINE, color: INK }}>
                    Keresés
                  </Button>
                  <Button variant="contained" disableElevation onClick={() => setScannerOpen(true)} disabled={isBusy} startIcon={<QrCodeScannerIcon />} sx={{ height: 48, flexShrink: 0, borderRadius: '8px' }}>
                    Kamera
                  </Button>
                </Stack>

                {previewPerson && (
                  <Box
                    className="page-transition"
                    sx={{
                      mt: 2,
                      p: 2.25,
                      borderRadius: '12px',
                      border: '1.5px solid',
                      borderColor: previewPerson.special_needs?.length ? WARNING_TEXT : INK,
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: '1.15rem', fontWeight: 700 }}>{previewPerson.full_name}</Typography>
                        <Typography sx={{ fontSize: '0.9rem', color: MUTED, mt: 0.25 }}>
                          {[
                            previewPerson.municipality?.name,
                            previewPerson.phone,
                            previewPerson.id_document_number ? `okmány: ${previewPerson.id_document_number}` : null,
                            previewPerson.registration ? registrationStatusLabels[previewPerson.registration.status] : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Typography>
                      </Box>
                      <IconButton aria-label="Elvetés" onClick={() => setPreviewPerson(null)} sx={{ mt: -0.5 }}>
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                    {previewPerson.special_needs && previewPerson.special_needs.length > 0 && (
                      <Stack spacing={0.5} sx={{ mt: 1.5 }}>
                        {previewPerson.special_needs.map((n) => (
                          <Stack key={n.id} direction="row" spacing={1} alignItems="center" sx={{ color: WARNING_TEXT, fontWeight: 600, fontSize: '0.9rem' }}>
                            <SpecialNeedIcon category={n.category} needType={n.type} needDescription={n.description} fontSize="small" />
                            <span>{specialNeedDetailLabel(n)}</span>
                          </Stack>
                        ))}
                      </Stack>
                    )}
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 2 }}>
                      <Button variant="contained" disableElevation color="success" startIcon={<LoginIcon />} onClick={() => handleBoard()} disabled={isBusy} sx={{ height: 52, px: 3, borderRadius: '8px', fontSize: '1rem' }}>
                        Felszállás rögzítése
                      </Button>
                      <Button variant="outlined" startIcon={<LogoutIcon />} onClick={handleAlight} disabled={isBusy} sx={{ height: 52, px: 3, borderRadius: '8px', fontSize: '1rem', borderColor: LINE, color: INK }}>
                        Leszállás rögzítése
                      </Button>
                    </Stack>
                  </Box>
                )}
              </Panel>

              {/* Utaslista */}
              <Panel title="Jelenleg a fedélzeten" hint={passengers.length > 0 ? `${passengers.length} utas · koppintson egy névre a részletekért.` : undefined} flush>
                {isLoadingPassengers ? (
                  <Box sx={{ px: 3, pb: 2.5 }}>
                    <Skeleton height={28} />
                    <Skeleton height={28} width="80%" />
                  </Box>
                ) : passengers.length === 0 ? (
                  <Typography sx={{ px: 3, pb: 3, color: FAINT }}>Jelenleg senki nincs felszállva erre a járműre.</Typography>
                ) : (
                  <Box sx={{ maxHeight: 440, overflowY: 'auto', borderTop: `1px solid ${DIVIDER}` }}>
                    {passengers.map((p) => (
                      <ButtonBase
                        key={p.id}
                        onClick={() => setDetailsPerson(p)}
                        sx={{
                          display: 'flex',
                          width: '100%',
                          textAlign: 'left',
                          alignItems: 'center',
                          gap: 2,
                          minHeight: 60,
                          px: 3,
                          py: 1.25,
                          '& + &': { borderTop: `1px solid ${DIVIDER}` },
                          '&:hover': { bgcolor: '#faf8f7' },
                        }}
                      >
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 650, fontSize: '0.98rem' }}>{p.full_name}</Typography>
                          <Typography sx={{ fontSize: '0.85rem', color: MUTED }}>
                            {[p.municipality?.name, p.phone].filter(Boolean).join(' · ') || '–'}
                          </Typography>
                        </Box>
                        {(p.special_needs ?? []).length > 0 && (
                          <Stack direction="row" spacing={0.5} sx={{ color: WARNING_TEXT }}>
                            {(p.special_needs ?? []).map((n) => (
                              <SpecialNeedIcon key={n.id} category={n.category} needType={n.type} needDescription={n.description} fontSize="small" />
                            ))}
                          </Stack>
                        )}
                        {p.registration && (
                          <Typography sx={{ fontSize: '0.85rem', color: MUTED, display: { xs: 'none', sm: 'block' }, whiteSpace: 'nowrap' }}>
                            {registrationStatusLabels[p.registration.status]}
                          </Typography>
                        )}
                      </ButtonBase>
                    ))}
                  </Box>
                )}
              </Panel>

              {/* Pozíció */}
              <Panel
                title="Pozíció"
                hint={
                  selectedTransport.last_position_at
                    ? `Utolsó frissítés ${formatDistanceToNow(new Date(selectedTransport.last_position_at), { addSuffix: true, locale: hu })}.`
                    : 'Valós GPS-integráció hiányában a pozíció szimulálható.'
                }
                action={
                  <Button
                    startIcon={<MyLocationIcon />}
                    disabled={isSimulating}
                    onClick={() => handleSimulatePosition(selectedTransport.id)}
                    sx={{ minHeight: 44, borderRadius: '8px' }}
                  >
                    Pozíció szimulálása
                  </Button>
                }
              >
                {position ? (
                  <Box sx={{ height: { xs: 240, sm: 300 }, borderRadius: '12px', overflow: 'hidden', border: `1px solid ${LINE}` }}>
                    <MapContainer center={position} zoom={12} style={{ height: '100%', width: '100%' }}>
                      <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      <MapRecenter lat={position[0]} lng={position[1]} />
                      <Marker position={position} icon={busIcon}>
                        <Popup>
                          <strong>{selectedTransport.code}</strong>
                        </Popup>
                      </Marker>
                    </MapContainer>
                  </Box>
                ) : (
                  <Typography sx={{ color: FAINT }}>Még nincs rögzített pozíció ehhez a járműhöz.</Typography>
                )}
              </Panel>

              {/* Import */}
              <Panel
                title="Szervezett utaslista importálása"
                hint="A CSV első oszlopában szereplő okmányszámok alapján tömegesen felszállítja az előre regisztrált, egyező személyeket erre a járműre."
              >
                <Button
                  component="label"
                  variant="outlined"
                  startIcon={<UploadFileOutlinedIcon />}
                  disabled={isImporting}
                  sx={{ minHeight: 48, borderRadius: '8px', borderColor: LINE, color: INK }}
                >
                  {isImporting ? 'Importálás…' : 'CSV fájl kiválasztása'}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) handleImportManifest(file);
                    }}
                  />
                </Button>
              </Panel>
            </Box>
          )}
        </Box>
      )}

      <QrScannerDialog
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(value) => {
          setScannerOpen(false);
          handleLookup(value);
        }}
      />

      {createOpen && (
        <TransportFormDialog
          eventId={eventId!}
          onClose={() => setCreateOpen(false)}
          onSaved={(transport) => {
            setCreateOpen(false);
            setTransports((prev) => [...prev, transport]);
            setSelectedId(transport.id);
          }}
        />
      )}

      {editTransport && (
        <TransportFormDialog
          eventId={eventId!}
          transport={editTransport}
          onClose={() => setEditTransport(null)}
          onSaved={(transport) => {
            setEditTransport(null);
            setTransports((prev) => prev.map((t) => (t.id === transport.id ? transport : t)));
          }}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Szállítóeszköz törlése"
        description={`Biztosan törli a(z) "${deleteTarget?.code}" szállítóeszközt? A törlés csak akkor sikeres, ha jelenleg senki nincs a fedélzetén.`}
        confirmLabel="Törlés"
        severity="error"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteTransport}
      />

      <Dialog
        open={!!detailsPerson}
        onClose={() => setDetailsPerson(null)}
        fullWidth
        maxWidth="xs"
        slotProps={{ paper: { sx: { borderRadius: '16px' } } }}
      >
        {detailsPerson && (
          <>
            <DialogContent sx={{ pt: 3 }}>
              <Typography sx={{ fontSize: '1.35rem', fontWeight: 700 }}>{detailsPerson.full_name}</Typography>
              <Typography sx={{ fontSize: '0.9rem', color: MUTED, mb: 2 }}>
                {detailsPerson.registration ? registrationStatusLabels[detailsPerson.registration.status] : 'Nincs regisztrációs állapot'}
              </Typography>
              <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 1, fontSize: '0.92rem', '& dt': { color: MUTED }, '& dd': { m: 0, fontWeight: 600 } }}>
                <dt>Település</dt>
                <dd>{detailsPerson.municipality?.name ?? '–'}</dd>
                <dt>Telefon</dt>
                <dd>{detailsPerson.phone ?? '–'}</dd>
                <dt>Okmányszám</dt>
                <dd>{detailsPerson.id_document_number ?? '–'}</dd>
                <dt>Születés</dt>
                <dd>
                  {detailsPerson.birth_place ?? '–'}, {detailsPerson.birth_date ?? '–'}
                </dd>
              </Box>
              {detailsPerson.special_needs && detailsPerson.special_needs.length > 0 && (
                <Box sx={{ mt: 2, pt: 2, borderTop: `1px solid ${DIVIDER}` }}>
                  <Typography sx={{ fontSize: '0.85rem', color: FAINT, mb: 0.75 }}>Egyedi igények</Typography>
                  <Stack spacing={0.75}>
                    {detailsPerson.special_needs.map((n) => (
                      <Stack key={n.id} direction="row" spacing={1} alignItems="center" sx={{ fontSize: '0.92rem' }}>
                        <SpecialNeedIcon category={n.category} needType={n.type} needDescription={n.description} fontSize="small" />
                        <span>
                          {specialNeedDetailLabel(n)}
                          {n.type && n.description ? ` — ${n.description}` : ''}
                        </span>
                      </Stack>
                    ))}
                  </Stack>
                </Box>
              )}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
              <Button onClick={() => setDetailsPerson(null)} color="inherit" sx={{ height: 44 }}>
                Bezárás
              </Button>
              <Button variant="contained" disableElevation startIcon={<OpenInNewIcon />} onClick={() => navigate(`/szemelyek/${detailsPerson.id}`)} sx={{ height: 44, borderRadius: '8px' }}>
                Adatlap megnyitása
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
}

/* ---------- létrehozás / szerkesztés ---------- */

function TransportFormDialog({
  eventId,
  transport,
  onClose,
  onSaved,
}: {
  eventId: string;
  transport?: Transport;
  onClose: () => void;
  onSaved: (transport: Transport) => void;
}) {
  const [code, setCode] = useState(transport?.code ?? '');
  const [capacity, setCapacity] = useState(transport?.capacity ? String(transport.capacity) : '');
  const [vehicleId, setVehicleId] = useState(transport?.vehicle?.id ?? '');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [origin, setOrigin] = useState(transport?.origin ?? '');
  const [destination, setDestination] = useState(transport?.destination ?? '');
  const [escortName, setEscortName] = useState(transport?.escort_name ?? '');
  const [departurePlannedAt, setDeparturePlannedAt] = useState<Date | null>(
    transport?.departure_planned_at ? new Date(transport.departure_planned_at) : null,
  );
  const [arrivalPlannedAt, setArrivalPlannedAt] = useState<Date | null>(transport?.arrival_planned_at ? new Date(transport.arrival_planned_at) : null);
  const [delayMinutes, setDelayMinutes] = useState(transport?.delay_minutes ? String(transport.delay_minutes) : '');
  const [routeChangeNote, setRouteChangeNote] = useState(transport?.route_change_note ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchVehicles().then(setVehicles).catch(() => setVehicles([]));
  }, []);

  function handleSelectVehicle(id: string) {
    setVehicleId(id);
    const vehicle = vehicles.find((v) => v.id === id);
    if (vehicle) {
      if (!code.trim()) setCode(`${vehicle.label} (${vehicle.plate_number})`);
      if (!capacity && vehicle.capacity) setCapacity(String(vehicle.capacity));
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setIsSubmitting(true);
    try {
      const payload = {
        code: code.trim(),
        capacity: capacity ? Number(capacity) : undefined,
        vehicle_id: vehicleId || null,
        origin: origin.trim() || undefined,
        destination: destination.trim() || undefined,
        escort_name: escortName.trim() || undefined,
        departure_planned_at: departurePlannedAt ? departurePlannedAt.toISOString() : undefined,
        arrival_planned_at: arrivalPlannedAt ? arrivalPlannedAt.toISOString() : undefined,
        delay_minutes: delayMinutes ? Number(delayMinutes) : undefined,
        route_change_note: routeChangeNote.trim() || undefined,
      };
      const saved = transport ? await updateTransport(transport.id, payload) : await createTransport(eventId, payload);
      toast.success(transport ? 'Szállítóeszköz frissítve.' : 'Szállítóeszköz felvéve.');
      onSaved(saved);
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(apiMessage ?? 'A mentés nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const twoCols = { display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 } as const;

  return (
    <FormDialog
      title={transport ? 'Szállítóeszköz szerkesztése' : 'Új szállítóeszköz'}
      subtitle="Egy kitelepítési járat ebben az eseményben. A járműflottából is választhat járművet."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={transport ? 'Változások mentése' : 'Szállítóeszköz felvétele'}
      isSubmitting={isSubmitting}
    >
      <FormSection title="Jármű">
        <Stack spacing={2}>
          <TextField select label="Jármű a flottából" fullWidth value={vehicleId} onChange={(e) => handleSelectVehicle(e.target.value)} helperText="Nem kötelező; a kiválasztott jármű kitölti a nevet és a kapacitást.">
            <MenuItem value="">Nincs (kézi megadás)</MenuItem>
            {vehicles.map((v) => {
              const inUseElsewhere = v.active_assignment && v.active_assignment.transport_id !== transport?.id;
              return (
                <MenuItem key={v.id} value={v.id} disabled={!!inUseElsewhere} sx={{ minHeight: 44 }}>
                  {v.label} ({v.plate_number}){inUseElsewhere ? ` — foglalt: ${v.active_assignment?.event_name}` : ''}
                </MenuItem>
              );
            })}
          </TextField>
          <Box sx={{ ...twoCols, gridTemplateColumns: { xs: '1fr', sm: '1.6fr 1fr' } }}>
            <TextField label="Megnevezés" placeholder="pl. 1. sz. busz – Győr" required fullWidth value={code} onChange={(e) => setCode(e.target.value)} />
            <TextField
              label="Kapacitás"
              type="number"
              fullWidth
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              slotProps={{ input: { endAdornment: <InputAdornment position="end">fő</InputAdornment> } }}
            />
          </Box>
        </Stack>
      </FormSection>

      <FormSection title="Útvonal">
        <Stack spacing={2}>
          <Box sx={twoCols}>
            <TextField label="Indulási pont" fullWidth value={origin} onChange={(e) => setOrigin(e.target.value)} />
            <TextField label="Célállomás" fullWidth value={destination} onChange={(e) => setDestination(e.target.value)} />
          </Box>
          <TextField label="Kísérő neve" fullWidth value={escortName} onChange={(e) => setEscortName(e.target.value)} sx={{ maxWidth: { sm: 420 } }} />
        </Stack>
      </FormSection>

      <FormSection title="Időzítés">
        <Box sx={twoCols}>
          <DateTimePicker label="Tervezett indulás" value={departurePlannedAt} onChange={setDeparturePlannedAt} ampm={false} format="yyyy.MM.dd HH:mm" slotProps={{ textField: { fullWidth: true } }} />
          <DateTimePicker label="Tervezett érkezés" value={arrivalPlannedAt} onChange={setArrivalPlannedAt} ampm={false} format="yyyy.MM.dd HH:mm" slotProps={{ textField: { fullWidth: true } }} />
        </Box>
      </FormSection>

      <FormSection title="Késés és útvonalváltozás" hint="Csak akkor töltse ki, ha a járat késik vagy más útvonalon halad.">
        <Box sx={{ ...twoCols, gridTemplateColumns: { xs: '1fr', sm: '180px 1fr' } }}>
          <TextField
            label="Késés"
            type="number"
            fullWidth
            value={delayMinutes}
            onChange={(e) => setDelayMinutes(e.target.value)}
            slotProps={{ input: { endAdornment: <InputAdornment position="end">perc</InputAdornment> } }}
          />
          <TextField label="Megjegyzés" fullWidth value={routeChangeNote} onChange={(e) => setRouteChangeNote(e.target.value)} />
        </Box>
      </FormSection>
    </FormDialog>
  );
}
