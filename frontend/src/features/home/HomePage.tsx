import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography, ButtonBase, Skeleton, Link } from '@mui/material';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined';
import LocationCityOutlinedIcon from '@mui/icons-material/LocationCityOutlined';
import DirectionsBusOutlinedIcon from '@mui/icons-material/DirectionsBusOutlined';
import HistoryEduOutlinedIcon from '@mui/icons-material/HistoryEduOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import type { EvacuationEvent } from '../../types';
import { fetchEvents } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';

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

const sectionTitleSx = { fontSize: '1.1rem', fontWeight: 700, mb: 1.5 } as const;

const tileSx = {
  bgcolor: 'background.paper',
  border: '1px solid',
  borderColor: 'divider',
  borderRadius: '6px',
  color: 'text.primary',
  textAlign: 'left',
  transition: 'border-color 0.15s',
  '&:hover': { borderColor: 'text.primary' },
  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
} as const;

export function HomePage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EvacuationEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const now = useMemo(() => new Date(), []);

  const roleCode = user?.role?.code ?? '';
  const links = hubLinks.filter((l) => !l.adminOnly || roleCode === 'admin');

  useEffect(() => {
    fetchEvents()
      .then((res) => setEvents(res.data))
      .finally(() => setIsLoading(false));
  }, []);

  const ongoingEvents = events
    .filter((e) => e.status === 'active' || e.status === 'paused')
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1));

  const date = now.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

  return (
    <Box sx={{ maxWidth: 1000 }}>
      <Box component="header" sx={{ mb: 5 }}>
        <Typography sx={{ color: 'text.secondary', '&::first-letter': { textTransform: 'uppercase' } }}>{date}</Typography>
        <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.2rem' }, fontWeight: 700, lineHeight: 1.2, mt: 0.5 }}>
          {greetingFor(now)}, {user?.name}!
        </Typography>
        <Typography sx={{ color: 'text.secondary', mt: 0.5 }}>{roleLabels[roleCode] ?? ''}</Typography>
      </Box>

      <Box component="section" sx={{ mb: 5 }}>
        <Typography component="h2" sx={sectionTitleSx}>
          Folyamatban lévő események
        </Typography>

        {isLoading ? (
          <Skeleton variant="rectangular" height={64} sx={{ borderRadius: '6px' }} />
        ) : ongoingEvents.length === 0 ? (
          <Typography sx={{ color: 'text.secondary' }}>
            Jelenleg nincs aktív vagy szüneteltetett esemény.{' '}
            <Link component={RouterLink} to="/esemenyek">
              Események kezelése
            </Link>
          </Typography>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 1.5 }}>
            {ongoingEvents.map((event) => (
              <ButtonBase
                key={event.id}
                component={RouterLink}
                to={`/esemenyek/${event.id}/attekintes`}
                sx={{ ...tileSx, display: 'flex', alignItems: 'center', gap: 2, px: 2.5, py: 2 }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.3 }}>{event.name}</Typography>
                  <Typography sx={{ fontSize: '0.875rem', color: 'text.secondary', mt: 0.25 }}>
                    {event.code}
                    {event.status === 'paused' && ' · szüneteltetve'}
                  </Typography>
                </Box>
                <ArrowForwardIcon sx={{ color: 'primary.main' }} />
              </ButtonBase>
            ))}
          </Box>
        )}
      </Box>

      <Box component="nav">
        <Typography component="h2" sx={sectionTitleSx}>
          Gyors elérés
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: 1.5 }}>
          {links.map((link) => (
            <ButtonBase
              key={link.to}
              component={RouterLink}
              to={link.to}
              sx={{
                ...tileSx,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start',
                gap: 1.75,
                minHeight: 76,
                px: 2.5,
                '& svg': { fontSize: 28, color: 'primary.main' },
              }}
            >
              {link.icon}
              <Typography sx={{ fontWeight: 700, fontSize: '1.05rem' }}>{link.label}</Typography>
            </ButtonBase>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
