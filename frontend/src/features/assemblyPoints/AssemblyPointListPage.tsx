import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import type { Marker as LeafletMarker } from 'leaflet';
import { Box, Typography, Stack, Button, TextField, InputAdornment } from '@mui/material';
import 'leaflet/dist/leaflet.css';
import { assemblyPointIcon } from '../../lib/leafletIcons';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SearchIcon from '@mui/icons-material/Search';
import { toast } from 'react-toastify';
import { createAssemblyPoint, deleteAssemblyPoint, fetchAssemblyPoints, updateAssemblyPoint, type AssemblyPointPayload } from '../../lib/api/endpoints';
import type { AssemblyPoint } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FormDialog, FormSection } from '../../components/ui/FormDialog';
import { RecordCard, RecordCardHeader, RecordCardMenu, RecordCardSkeleton } from '../../components/ui/RecordCard';
import { DIVIDER, FAINT, INK, INK_MUTED, LINE, MUTED, controlSx, recordListSx } from '../../components/ui/recordCardStyles';
import { scheduleUndoableDelete } from '../../lib/undoableDelete';

const GYMS_CENTER: [number, number] = [47.75, 17.35];

export function AssemblyPointListPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { user } = useAuth();
  const canManage = user?.role?.code === 'admin' || user?.role?.code === 'manager';

  const [points, setPoints] = useState<AssemblyPoint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogPoint, setDialogPoint] = useState<AssemblyPoint | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssemblyPoint | null>(null);
  const [search, setSearch] = useState('');

  function load() {
    if (!eventId) return;
    fetchAssemblyPoints(eventId)
      .then(setPoints)
      .finally(() => setIsLoading(false));
  }

  useEffect(load, [eventId]);

  const displayed = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    const filtered = term ? points.filter((p) => [p.name, p.address ?? '', p.notes ?? ''].some((v) => v.toLocaleLowerCase('hu').includes(term))) : points;
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'hu'));
  }, [points, search]);

  function handleDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setPoints((prev) => prev.filter((p) => p.id !== target.id));

    scheduleUndoableDelete({
      message: `"${target.name}" törölve.`,
      onCommit: () => deleteAssemblyPoint(target.id),
      onUndo: () => setPoints((prev) => [...prev, target]),
    });
  }

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box sx={{ maxWidth: 760 }}>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Gyülekezőpontok
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>
            {isLoading ? ' ' : `${points.length} gyülekezőpont · ahol a kitelepítendők összegyűlnek a szállítás előtt.`}
          </Typography>
        </Box>
        {canManage && (
          <Button
            variant="contained"
            disableElevation
            startIcon={<AddIcon />}
            onClick={() => setDialogPoint('new')}
            sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
          >
            Új gyülekezőpont
          </Button>
        )}
      </Box>

      {points.length > 0 && (
        <Box sx={{ height: { xs: 260, sm: 340 }, mb: 3, borderRadius: '14px', overflow: 'hidden', border: `1px solid ${LINE}` }}>
          <MapContainer center={GYMS_CENTER} zoom={9} style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {points.map((p) => (
              <Marker key={p.id} position={[Number(p.lat), Number(p.lng)]} icon={assemblyPointIcon}>
                <Popup>
                  <strong>{p.name}</strong>
                  {p.address && (
                    <>
                      <br />
                      {p.address}
                    </>
                  )}
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </Box>
      )}

      {points.length > 3 && (
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Keresés név, cím vagy megjegyzés alapján"
          sx={{ ...controlSx, mb: 3, width: '100%', maxWidth: { sm: 420 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Keresés', type: 'search' },
          }}
        />
      )}

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1].map((i) => (
            <RecordCardSkeleton key={i} figures={0} />
          ))}
        </Box>
      ) : displayed.length === 0 ? (
        <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
          <Typography sx={{ fontWeight: 600 }}>{points.length === 0 ? 'Még nincs gyülekezőpont.' : 'Nincs a keresésnek megfelelő gyülekezőpont.'}</Typography>
          {points.length === 0 && canManage && (
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>Az „Új gyülekezőpont” gombbal vehet fel egyet, a helyét a térképen jelölheti ki.</Typography>
          )}
        </Box>
      ) : (
        <Box sx={recordListSx} className="stagger-in">
          {displayed.map((p) => {
            const actions = canManage
              ? [
                  { label: 'Szerkesztés', icon: <EditOutlinedIcon fontSize="small" />, onClick: () => setDialogPoint(p) },
                  { label: 'Gyülekezőpont törlése', icon: <DeleteOutlineIcon fontSize="small" />, onClick: () => setDeleteTarget(p), danger: true },
                ]
              : [];
            return (
              <RecordCard key={p.id} interactive={canManage} menu={actions.length > 0 && <RecordCardMenu label={`${p.name} – további műveletek`} actions={actions} />}>
                <RecordCardHeader
                  title={p.name}
                  subtitle={[p.address ?? 'Cím nincs megadva']}
                  onOpen={canManage ? () => setDialogPoint(p) : undefined}
                  openLabel={`${p.name} szerkesztése`}
                  hasMenu={actions.length > 0}
                />
                {p.notes && (
                  <Box sx={{ mx: { xs: 2.5, sm: 3 }, py: 1.75, borderTop: `1px solid ${DIVIDER}` }}>
                    <Typography sx={{ fontSize: '0.8rem', color: FAINT, mb: 0.5 }}>Megjegyzés</Typography>
                    <Typography sx={{ fontSize: '0.95rem', color: INK_MUTED, whiteSpace: 'pre-line' }}>{p.notes}</Typography>
                  </Box>
                )}
              </RecordCard>
            );
          })}
        </Box>
      )}

      {dialogPoint && eventId && (
        <AssemblyPointDialog
          eventId={eventId}
          point={dialogPoint === 'new' ? null : dialogPoint}
          initialCoords={null}
          onClose={() => setDialogPoint(null)}
          onSaved={() => {
            setDialogPoint(null);
            load();
          }}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Gyülekezőpont törlése"
        description={`Biztosan törli a(z) "${deleteTarget?.name}" gyülekezőpontot?`}
        confirmLabel="Törlés"
        severity="error"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </Box>
  );
}

function MapClickCatcher({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onClick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * A térképes oldal (EventMapPage) is ezt használja "kattintás a térképre →
 * új pont" folyamathoz (initialCoords-szal), ezért innen exportálva, nem
 * duplikálva. A helyet térképen kell kijelölni (koppintás vagy a jelölő
 * húzása); a nyers koordináták nem jelennek meg.
 */
export function AssemblyPointDialog({
  eventId,
  point,
  initialCoords,
  onClose,
  onSaved,
}: {
  eventId: string;
  point: AssemblyPoint | null;
  initialCoords: { lat: number; lng: number } | null;
  onClose: () => void;
  onSaved: (point: AssemblyPoint) => void;
}) {
  const startLat = point ? Number(point.lat) : initialCoords?.lat ?? null;
  const startLng = point ? Number(point.lng) : initialCoords?.lng ?? null;
  const [name, setName] = useState(point?.name ?? '');
  const [address, setAddress] = useState(point?.address ?? '');
  const [position, setPosition] = useState<[number, number] | null>(startLat !== null && startLng !== null ? [startLat, startLng] : null);
  const [notes, setNotes] = useState(point?.notes ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!position) return;
    setIsSubmitting(true);
    try {
      const payload: AssemblyPointPayload = { name, address: address || null, lat: position[0], lng: position[1], notes: notes || null };
      const saved = point ? await updateAssemblyPoint(point.id, payload) : await createAssemblyPoint(eventId, payload);
      toast.success('Gyülekezőpont mentve.');
      onSaved(saved);
    } catch {
      toast.error('A mentés nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormDialog
      title={point ? 'Gyülekezőpont szerkesztése' : 'Új gyülekezőpont'}
      subtitle="Ahol a kitelepítendők összegyűlnek, és ahonnan a szállítás indul."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={point ? 'Változások mentése' : 'Gyülekezőpont felvétele'}
      isSubmitting={isSubmitting}
      submitDisabled={!position}
    >
      <FormSection title="Alapadatok">
        <Stack spacing={2}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.3fr' }, gap: 2 }}>
            <TextField label="Név" required fullWidth value={name} onChange={(e) => setName(e.target.value)} placeholder="pl. Iskola parkoló" />
            <TextField label="Cím" fullWidth value={address} onChange={(e) => setAddress(e.target.value)} placeholder="pl. Fő utca 12." />
          </Box>
          <TextField label="Megjegyzés" fullWidth multiline minRows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="pl. a tornacsarnok bejáratánál" />
        </Stack>
      </FormSection>

      <FormSection title="Hely a térképen" hint={position ? 'A hely ki van jelölve. Húzza a jelölőt vagy koppintson máshová a pontosításhoz.' : 'Koppintson a térképre a gyülekezőpont helyéhez.'}>
        <Box sx={{ height: { xs: 260, sm: 340 }, borderRadius: '12px', overflow: 'hidden', border: `1.5px solid ${position ? LINE : '#a3172b'}` }}>
          <MapContainer center={position ?? GYMS_CENTER} zoom={position ? 14 : 9} style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapClickCatcher onClick={(lat, lng) => setPosition([lat, lng])} />
            {position && (
              <Marker
                position={position}
                icon={assemblyPointIcon}
                draggable
                eventHandlers={{
                  dragend: (e) => {
                    const ll = (e.target as LeafletMarker).getLatLng();
                    setPosition([ll.lat, ll.lng]);
                  },
                }}
              />
            )}
          </MapContainer>
        </Box>
      </FormSection>
    </FormDialog>
  );
}
