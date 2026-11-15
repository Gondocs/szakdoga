import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Tooltip as LeafletTooltip, useMapEvents } from 'react-leaflet';
import { Box, Typography, Stack, Button, ButtonBase, Skeleton } from '@mui/material';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import { formatDistanceToNow } from 'date-fns';
import { hu } from 'date-fns/locale';
import AddLocationAltIcon from '@mui/icons-material/AddLocationAlt';
import ListAltIcon from '@mui/icons-material/ListAlt';
import HomeWorkIcon from '@mui/icons-material/HomeWork';
import DirectionsBusIcon from '@mui/icons-material/DirectionsBus';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import PlaceIcon from '@mui/icons-material/Place';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import RouteIcon from '@mui/icons-material/Route';
import { toast } from 'react-toastify';
import 'leaflet/dist/leaflet.css';
import { assemblyPointIcon, busIcon, incidentIcon, municipalityIcon, shelterIcon } from '../../lib/leafletIcons';
import type { AssemblyPoint, Incident, Municipality, ShelterWithRisk, TransportPositionUpdatedPayload } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { connectEcho } from '../../lib/echo';
import { AssemblyPointDialog } from '../assemblyPoints/AssemblyPointListPage';
import {
  fetchAssemblyPoints,
  fetchIncidents,
  fetchMunicipalities,
  fetchPersonMunicipalitySummary,
  fetchShelters,
  fetchTransports,
  simulateTransportPosition,
  type MunicipalityPersonSummary,
  type Transport,
} from '../../lib/api/endpoints';

const GYMS_CENTER: [number, number] = [47.75, 17.35];

type LayerKey = 'municipalities' | 'shelters' | 'transports' | 'assemblyPoints' | 'incidents' | 'plannedRoutes';

const layerConfig: { key: LayerKey; label: string; icon: React.ReactNode }[] = [
  { key: 'municipalities', label: 'Regisztráltak (település)', icon: <PeopleAltIcon fontSize="small" /> },
  { key: 'shelters', label: 'Befogadóhelyek', icon: <HomeWorkIcon fontSize="small" /> },
  { key: 'transports', label: 'Járművek', icon: <DirectionsBusIcon fontSize="small" /> },
  { key: 'assemblyPoints', label: 'Gyülekezési pontok', icon: <PlaceIcon fontSize="small" /> },
  { key: 'incidents', label: 'Incidensek', icon: <WarningAmberIcon fontSize="small" /> },
  { key: 'plannedRoutes', label: 'Tervezett útvonalak', icon: <RouteIcon fontSize="small" /> },
];

const severityLabels: Record<Incident['severity'], string> = {
  low: 'Alacsony',
  medium: 'Közepes',
  high: 'Magas',
};

/**
 * A "tervezett útvonal" itt csak egy egyenes, szaggatott jelzővonal az induló
 * és a célváros koordinátái között — nincs valós úthálózat-alapú
 * útvonaltervezés (ahhoz külső routing szolgáltató kellene), ez csak azt
 * mutatja meg vizuálisan, mely szállítóeszköz merre tart.
 */
function findMunicipalityCoords(name: string | null | undefined, municipalities: Municipality[]): [number, number] | null {
  if (!name) return null;
  const normalized = name.trim().toLowerCase();
  const match = municipalities.find((m) => m.name.trim().toLowerCase() === normalized);
  return match?.lat != null && match?.lng != null ? [match.lat, match.lng] : null;
}

export function EventMapPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManageAssemblyPoints = user?.role?.code === 'admin' || user?.role?.code === 'manager';
  const [shelters, setShelters] = useState<ShelterWithRisk[]>([]);
  const [transports, setTransports] = useState<Transport[]>([]);
  const [municipalitySummary, setMunicipalitySummary] = useState<MunicipalityPersonSummary[]>([]);
  const [assemblyPoints, setAssemblyPoints] = useState<AssemblyPoint[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [isPlacingPoint, setIsPlacingPoint] = useState(false);
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    municipalities: true,
    shelters: true,
    transports: true,
    assemblyPoints: true,
    incidents: true,
    plannedRoutes: false,
  });

  function toggleLayer(key: LayerKey) {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function load() {
    if (!eventId) return;
    setIsLoading(true);
    Promise.all([
      fetchShelters(eventId),
      fetchTransports(eventId),
      fetchPersonMunicipalitySummary(eventId),
      fetchAssemblyPoints(eventId),
      fetchIncidents(eventId, 'open'),
      fetchMunicipalities(),
    ])
      .then(([shelterList, transportList, summary, assemblyPointList, incidentList, municipalityList]) => {
        setShelters(shelterList);
        setTransports(transportList);
        setMunicipalitySummary(summary);
        setAssemblyPoints(assemblyPointList);
        setIncidents(incidentList);
        setMunicipalities(municipalityList);
      })
      .finally(() => setIsLoading(false));
  }

  useEffect(load, [eventId]);

  // A busz-markerek más felhasználó (vagy a Szállítás oldal) által
  // szimulált pozícióváltásra is élőben mozdulnak — a csatorna
  // (event.{id}.updates) élettartamát az EventSubNav birtokolja, itt csak
  // a saját listenert vesszük fel/le.
  useEffect(() => {
    if (!eventId) return;

    const channel = connectEcho().private(`event.${eventId}.updates`);
    channel.listen('.transport.position.updated', (payload: TransportPositionUpdatedPayload) => {
      setTransports((prev) =>
        prev.map((t) =>
          t.id === payload.transport_id
            ? { ...t, last_lat: payload.last_lat, last_lng: payload.last_lng, last_position_at: payload.last_position_at }
            : t
        )
      );
    });

    return () => {
      channel.stopListening('.transport.position.updated');
    };
  }, [eventId]);

  function handleMapClickForNewPoint(lat: number, lng: number) {
    setIsPlacingPoint(false);
    setDraftCoords({ lat, lng });
  }

  async function handleSimulate(transportId: string) {
    setSimulatingId(transportId);
    try {
      const updated = await simulateTransportPosition(transportId);
      setTransports((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err: unknown) {
      const apiMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(apiMessage ?? 'A pozíció szimulálása nem sikerült.');
    } finally {
      setSimulatingId(null);
    }
  }

  const shelterMarkers = shelters.filter((s) => s.shelter.coordinates);
  const transportMarkers = transports.filter((t) => t.last_lat !== null && t.last_lng !== null);
  const incidentMarkers = incidents.filter((i) => i.coordinates);

  const plannedRoutes = useMemo(() => {
    if (municipalities.length === 0) return [];

    return transports
      .map((t) => {
        const from = findMunicipalityCoords(t.origin, municipalities);
        const to = findMunicipalityCoords(t.destination, municipalities);
        return from && to ? { transport: t, from, to } : null;
      })
      .filter((r): r is { transport: Transport; from: [number, number]; to: [number, number] } => r !== null);
  }, [transports, municipalities]);

  if (isLoading) {
    return (
      <Box aria-hidden="true">
        <Skeleton width={220} height={48} />
        <Skeleton width="50%" height={24} sx={{ mb: 2 }} />
        <Skeleton variant="rounded" height={520} sx={{ borderRadius: '14px' }} />
      </Box>
    );
  }

  return (
    <Box sx={{ color: '#1d1718' }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 2.5, mb: 3 }}>
        <Box sx={{ maxWidth: 760 }}>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Térkép
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: '#6b5e5f' }}>
            A regisztráltak adatvédelmi okból lakóhelyük (település) szerint összesítve jelennek meg. A járművek pozíciója valós GPS hiányában szimulált.
          </Typography>
        </Box>
        {canManageAssemblyPoints && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button component={RouterLink} to={`/esemenyek/${eventId}/gyulekezopontok`} startIcon={<ListAltIcon />} sx={{ height: 48, borderRadius: '8px', color: '#1d1718' }}>
              Gyülekezőpontok
            </Button>
            <Button
              variant={isPlacingPoint ? 'outlined' : 'contained'}
              disableElevation
              startIcon={<AddLocationAltIcon />}
              onClick={() => setIsPlacingPoint((prev) => !prev)}
              sx={{ height: 48, borderRadius: '8px' }}
            >
              {isPlacingPoint ? 'Elhelyezés megszakítása' : 'Új gyülekezőpont'}
            </Button>
          </Stack>
        )}
      </Box>

      {/* Rétegkapcsolók */}
      <Box role="group" aria-label="Térképrétegek" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
        {layerConfig.map((layer) => {
          const on = layers[layer.key];
          return (
            <ButtonBase
              key={layer.key}
              role="switch"
              aria-checked={on}
              onClick={() => toggleLayer(layer.key)}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1,
                minHeight: 44,
                px: 1.75,
                borderRadius: '10px',
                border: '1.5px solid',
                borderColor: on ? '#1d1718' : '#e3dddc',
                bgcolor: 'background.paper',
                fontSize: '0.9rem',
                fontWeight: on ? 650 : 500,
                color: on ? '#1d1718' : '#6b5e5f',
                transition: 'border-color 0.15s, color 0.15s',
                '& svg': { fontSize: 18 },
                '&:hover': { borderColor: on ? '#1d1718' : '#b9b0af' },
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
              }}
            >
              {on ? <CheckBoxIcon sx={{ color: 'primary.main' }} /> : <CheckBoxOutlineBlankIcon />}
              {layer.label}
            </ButtonBase>
          );
        })}
      </Box>

      <Box sx={{ position: 'relative', height: { xs: 440, sm: 580 }, borderRadius: '14px', overflow: 'hidden', border: '1px solid #e3dddc' }}>
        {isPlacingPoint && (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            spacing={2}
            sx={{ position: 'absolute', zIndex: 1000, top: 12, left: 12, right: 12, px: 2, py: 1.25, bgcolor: '#1d1718', color: '#fff', borderRadius: '10px' }}
          >
            <Typography sx={{ fontSize: '0.95rem', fontWeight: 600 }}>Koppintson a térképre az új gyülekezőpont helyéhez.</Typography>
            <Button onClick={() => setIsPlacingPoint(false)} sx={{ color: '#fff', minHeight: 36 }}>
              Mégse
            </Button>
          </Stack>
        )}
        <MapContainer center={GYMS_CENTER} zoom={9} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {isPlacingPoint && <MapClickCatcher onClick={handleMapClickForNewPoint} />}
          {layers.municipalities && municipalitySummary.map((m) => (
            <Marker
              key={m.municipality_id}
              position={[m.lat, m.lng]}
              icon={municipalityIcon(m.person_count)}
              eventHandlers={{
                click: () => navigate(`/esemenyek/${eventId}/szemelyek?municipality_id=${m.municipality_id}`),
              }}
            >
              <LeafletTooltip direction="top" offset={[0, -10]} permanent opacity={0.9}>
                {m.name}
              </LeafletTooltip>
              <Popup>
                <strong>{m.name}</strong>
                <br />
                Regisztráltak: {m.person_count} fő
                <br />
                <em>Kattintson a listázáshoz</em>
              </Popup>
            </Marker>
          ))}
          {layers.shelters && shelterMarkers.map((s) => (
            <Marker
              key={s.shelter.id}
              position={[s.shelter.coordinates!.lat, s.shelter.coordinates!.lng]}
              icon={shelterIcon}
            >
              <Popup>
                <strong>{s.shelter.name}</strong>
                <br />
                {s.shelter.address}
                <br />
                Foglaltság: {s.checked_in_count} / {s.capacity_limit} ({Math.round(s.utilization * 100)}%)
              </Popup>
            </Marker>
          ))}
          {layers.transports && transportMarkers.map((t) => (
            <Marker key={t.id} position={[Number(t.last_lat), Number(t.last_lng)]} icon={busIcon}>
              <Popup>
                <strong>{t.code}</strong>
                <br />
                Fedélzeten: {t.onboard_count} fő
                <br />
                Utolsó pozíció: {t.last_position_at ? new Date(t.last_position_at).toLocaleTimeString('hu-HU') : '–'}
              </Popup>
            </Marker>
          ))}
          {layers.assemblyPoints && assemblyPoints.map((p) => (
            <Marker key={p.id} position={[p.lat, p.lng]} icon={assemblyPointIcon}>
              <Popup>
                <strong>{p.name}</strong>
                <br />
                {p.address}
                {p.notes && (
                  <>
                    <br />
                    {p.notes}
                  </>
                )}
              </Popup>
            </Marker>
          ))}
          {layers.incidents && incidentMarkers.map((i) => (
            <Marker key={i.id} position={[i.coordinates!.lat, i.coordinates!.lng]} icon={incidentIcon(i.severity)}>
              <Popup>
                <strong>{severityLabels[i.severity]} súlyosságú incidens</strong>
                <br />
                {i.description}
                {i.shelter && (
                  <>
                    <br />
                    Befogadóhely: {i.shelter.name}
                  </>
                )}
              </Popup>
            </Marker>
          ))}
          {layers.plannedRoutes && plannedRoutes.map((r) => (
            <Polyline
              key={r.transport.id}
              positions={[r.from, r.to]}
              pathOptions={{ color: '#6d4c41', weight: 3, dashArray: '8 8' }}
            >
              <Popup>
                <strong>{r.transport.code}</strong>
                <br />
                {r.transport.origin} → {r.transport.destination}
                <br />
                <em>Jelzésértékű egyenes, nem valós útvonal.</em>
              </Popup>
            </Polyline>
          ))}
        </MapContainer>
      </Box>

      {shelterMarkers.length === 0 && (
        <Typography sx={{ mt: 1.5, fontSize: '0.9rem', color: '#8a7d7e' }}>
          Egyik hozzárendelt befogadóhely településéhez sincs rögzítve koordináta, ezért nem látszanak a térképen.
        </Typography>
      )}

      {transports.length > 0 && (
        <Box component="section" sx={{ mt: 3, bgcolor: 'background.paper', border: '1px solid #e3dddc', borderRadius: '14px', overflow: 'hidden' }}>
          <Box sx={{ px: 3, pt: 2.5, pb: 1.5 }}>
            <Typography component="h2" sx={{ fontSize: '1.15rem', fontWeight: 700 }}>Szállítóeszközök</Typography>
            <Typography sx={{ fontSize: '0.9rem', color: '#6b5e5f', mt: 0.5 }}>A pozíció frissítése egy szimulált, új helyzetet rögzít a járműhöz.</Typography>
          </Box>
          {transports.map((t) => (
            <Stack
              key={t.id}
              direction={{ xs: 'column', sm: 'row' }}
              alignItems={{ sm: 'center' }}
              spacing={{ xs: 1, sm: 2 }}
              sx={{ px: 3, py: 1.5, minHeight: 64, borderTop: '1px solid #ece7e6' }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 650, fontSize: '0.98rem' }}>{t.code}</Typography>
                <Typography sx={{ fontSize: '0.85rem', color: '#6b5e5f' }}>
                  {t.onboard_count}
                  {t.capacity ? ` / ${t.capacity}` : ''} fő a fedélzeten ·{' '}
                  {t.last_position_at
                    ? `pozíció ${formatDistanceToNow(new Date(t.last_position_at), { addSuffix: true, locale: hu })}`
                    : 'még nincs pozíció'}
                </Typography>
              </Box>
              <Button
                startIcon={<MyLocationIcon />}
                disabled={simulatingId === t.id}
                onClick={() => handleSimulate(t.id)}
                sx={{ minHeight: 44, borderRadius: '8px', alignSelf: { xs: 'flex-start', sm: 'center' } }}
              >
                {simulatingId === t.id ? 'Frissítés…' : 'Pozíció frissítése'}
              </Button>
            </Stack>
          ))}
        </Box>
      )}

      {draftCoords && eventId && (
        <AssemblyPointDialog
          eventId={eventId}
          point={null}
          initialCoords={draftCoords}
          onClose={() => setDraftCoords(null)}
          onSaved={(saved) => {
            setAssemblyPoints((prev) => [...prev, saved]);
            setDraftCoords(null);
          }}
        />
      )}
    </Box>
  );
}

function MapClickCatcher({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click: (e) => onClick(e.latlng.lat, e.latlng.lng),
  });
  return null;
}
