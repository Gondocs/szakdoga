import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography, Button } from '@mui/material';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined';
import LocationCityOutlinedIcon from '@mui/icons-material/LocationCityOutlined';
import DirectionsBusOutlinedIcon from '@mui/icons-material/DirectionsBusOutlined';
import HistoryEduOutlinedIcon from '@mui/icons-material/HistoryEduOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import type { EvacuationEvent } from '../../types';
import { fetchEvents } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { OngoingEventRow } from '../events/EventTile';
import { INK, LINE, MUTED, stretchedLinkSx, useEventSnapshots } from '../events/eventTileShared';
import { RecordCardSkeleton } from '../../components/ui/RecordCard';
import { recordListSx } from '../../components/ui/recordCardStyles';

const roleLabels: Record<string, string> = {
  admin: 'Rendszergazda',
  manager: 'Vezető',
  registrar: 'Regisztrátor',
  shelter_operator: 'Befogadóhelyi kezelő',
  auditor: 'Auditor',
};

interface HubLink {
  to: string;
  label: string;
  icon: ReactNode;
  adminOnly?: boolean;
}

const hubLinks: HubLink[] = [
  { to: '/esemenyek', label: 'Események', icon: <EventNoteOutlinedIcon /> },
  { to: '/befogadohelyek', label: 'Befogadóhelyek', icon: <HomeWorkOutlinedIcon /> },
  { to: '/telepulesek', label: 'Települések', icon: <LocationCityOutlinedIcon /> },
  { to: '/jarmuvek', label: 'Járművek', icon: <DirectionsBusOutlinedIcon /> },
  { to: '/naplo', label: 'Napló', icon: <HistoryEduOutlinedIcon /> },
  { to: '/felhasznalok', label: 'Felhasználók', icon: <ManageAccountsOutlinedIcon />, adminOnly: true },
];

function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 9) return 'Jó reggelt';
  if (hour < 18) return 'Jó napot';
  return 'Jó estét';
}

const sectionTitleSx = { fontSize: '1.15rem', fontWeight: 700, mb: 2 } as const;

export function HomePage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EvacuationEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const now = useMemo(() => new Date(), []);
  const snapshots = useEventSnapshots(events);

  const roleCode = user?.role?.code ?? '';
  const links = hubLinks.filter((l) => !l.adminOnly || roleCode === 'admin');

  useEffect(() => {
    fetchEvents()
      .then((res) => setEvents(res.data))
      .finally(() => setIsLoading(false));
  }, []);

  const ongoingEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'active' || e.status === 'paused')
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1)),
    [events],
  );

  const date = now.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ mb: 5 }}>
        <Typography sx={{ fontSize: '0.95rem', color: MUTED, '&::first-letter': { textTransform: 'uppercase' } }}>{date}</Typography>
        <Typography
          component="h1"
          sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em', mt: 0.75 }}
        >
          {greetingFor(now)}, {user?.name}!
        </Typography>
        <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 1 }}>
          {roleLabels[roleCode] ?? ''}
          {!isLoading && (
            <>
              {' · '}
              {ongoingEvents.length === 0
                ? 'nincs folyamatban lévő kitelepítés'
                : `${ongoingEvents.length} folyamatban lévő kitelepítés`}
            </>
          )}
        </Typography>
      </Box>

      <Box component="section" sx={{ mb: 6 }}>
        <Typography component="h2" sx={sectionTitleSx}>
          Folyamatban
        </Typography>

        {isLoading ? (
          <Box sx={recordListSx}>
            {[0, 1].map((i) => (
              <RecordCardSkeleton key={i} />
            ))}
          </Box>
        ) : ongoingEvents.length === 0 ? (
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              p: 3,
              border: '1px dashed #d6cfce',
              borderRadius: '12px',
            }}
          >
            <Box>
              <Typography sx={{ fontWeight: 600 }}>Jelenleg nincs aktív vagy szüneteltetett kitelepítés.</Typography>
              <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
                Új eseményt az Események oldalon lehet létrehozni és elindítani.
              </Typography>
            </Box>
            <Button component={RouterLink} to="/esemenyek" variant="outlined" sx={{ height: 48, borderRadius: '8px' }}>
              Események megnyitása
            </Button>
          </Box>
        ) : (
          <Box sx={recordListSx} className="stagger-in">
            {ongoingEvents.map((event) => (
              <OngoingEventRow key={event.id} event={event} snapshot={snapshots[event.id]} canOperate={roleCode !== 'auditor'} />
            ))}
          </Box>
        )}
      </Box>

      <Box component="nav" aria-label="Gyors elérés">
        <Typography component="h2" sx={sectionTitleSx}>
          Gyors elérés
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 2 }}>
          {links.map((link) => (
              <Box
                key={link.to}
                sx={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: 128,
                  p: 2.5,
                  bgcolor: 'background.paper',
                  border: `1px solid ${LINE}`,
                  borderRadius: '12px',
                  transition: 'border-color 0.15s',
                  '&:hover': { borderColor: INK },
                  '& svg': { fontSize: 28, color: 'primary.main' },
                }}
              >
                {link.icon}
                <Box component={RouterLink} to={link.to} sx={{ ...stretchedLinkSx, fontSize: '1.1rem', fontWeight: 650, color: INK }}>
                  {link.label}
                </Box>
              </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
