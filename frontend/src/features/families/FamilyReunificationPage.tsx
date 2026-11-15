import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Stack,
  CircularProgress,
  Button,
  IconButton,
  Tooltip,
  Collapse,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Checkbox,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  Divider,
} from '@mui/material';
import GroupsIcon from '@mui/icons-material/Groups';
import HomeWorkIcon from '@mui/icons-material/HomeWork';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MapIcon from '@mui/icons-material/Map';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { shelterIcon } from '../../lib/leafletIcons';
import { toast } from 'react-toastify';
import type { FamilyReunificationEntry, FamilyReunificationNote } from '../../types';
import { addReunificationNote, fetchReunificationNotes, fetchReunificationWorklist } from '../../lib/api/endpoints';
import { EmptyState } from '../../components/ui/EmptyState';

export function FamilyReunificationPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const [families, setFamilies] = useState<FamilyReunificationEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeFamily, setActiveFamily] = useState<FamilyReunificationEntry | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  function load() {
    if (!eventId) return;
    setIsLoading(true);
    fetchReunificationWorklist(eventId).then(setFamilies).finally(() => setIsLoading(false));
  }

  useEffect(load, [eventId]);

  function toggleExpanded(familyId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(familyId)) next.delete(familyId);
      else next.add(familyId);
      return next;
    });
  }

  if (isLoading) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>;

  return (
    <Box>
      <Box component="header" sx={{ mb: 4, maxWidth: 820 }}>
        <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
          Családegyesítés
        </Typography>
        <Typography sx={{ mt: 1, fontSize: '0.95rem', color: '#6b5e5f' }}>
          Azok a családok, amelyek tagjai jelenleg különböző befogadóhelyeken vannak. Rögzítse itt az ügyintézés lépéseit, amíg a család újra egy helyre nem kerül.
        </Typography>
      </Box>

      {families.length === 0 ? (
        <Paper variant="outlined">
          <EmptyState icon={<GroupsIcon fontSize="inherit" />} title="Jelenleg nincs szétszakadt család" />
        </Paper>
      ) : (
        <Stack spacing={2}>
          {families.map((f) => (
            <FamilyCard
              key={f.id}
              family={f}
              isExpanded={expandedIds.has(f.id)}
              onToggleExpand={() => toggleExpanded(f.id)}
              onOpenNotes={() => setActiveFamily(f)}
              onPersonClick={(personId) => navigate(`/szemelyek/${personId}`)}
            />
          ))}
        </Stack>
      )}

      {activeFamily && (
        <ReunificationNotesDialog
          family={activeFamily}
          onClose={() => setActiveFamily(null)}
          onNoteAdded={() => load()}
        />
      )}
    </Box>
  );
}

function FamilyCard({
  family,
  isExpanded,
  onToggleExpand,
  onOpenNotes,
  onPersonClick,
}: {
  family: FamilyReunificationEntry;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onOpenNotes: () => void;
  onPersonClick: (personId: string) => void;
}) {
  // A családtagokat befogadóhelyenként csoportosítjuk (Map kulcs =
  // shelter_id), hogy a térképen szálláshelyenként egy jelölőn belül
  // lehessen felsorolni az odatartozó tagok neveit
  const shelterGroups = useMemo(() => {
    const groups = new Map<string, { name: string; coordinates: { lat: number; lng: number }; members: string[] }>();
    for (const m of family.members) {
      if (!m.shelter_id || !m.shelter_coordinates) continue;
      const existing = groups.get(m.shelter_id);
      if (existing) {
        existing.members.push(m.full_name);
      } else {
        groups.set(m.shelter_id, {
          name: m.current_shelter ?? 'Befogadóhely',
          coordinates: m.shelter_coordinates,
          members: [m.full_name],
        });
      }
    }
    return [...groups.values()];
  }, [family.members]);

  const withoutLocation = family.members.filter((m) => !m.shelter_id).length;
  const distinctShelters = new Set(family.members.map((m) => m.shelter_id ?? 'none')).size;

  return (
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Box sx={{ px: { xs: 2.5, sm: 3 }, pt: 2.5, pb: 2 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1}
        >
          <Box>
            <Typography sx={{ fontSize: '1.2rem', fontWeight: 650 }}>{family.family_code}</Typography>
            <Typography sx={{ fontSize: '0.9rem', fontWeight: 600, color: '#8a4b08', mt: 0.25 }}>
              {family.members.length} családtag · {distinctShelters} különböző helyen
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
            <Button variant="outlined" onClick={onOpenNotes} sx={{ minHeight: 44, borderRadius: '8px', borderColor: '#e3dddc', color: '#1d1718' }}>
              Bejegyzések ({family.notes_count})
            </Button>
            <Tooltip title={isExpanded ? 'Térkép elrejtése' : 'Térkép'}>
              <IconButton
                onClick={onToggleExpand}
                aria-label={isExpanded ? 'Térkép elrejtése' : 'Térkép megjelenítése'}
                sx={{ width: 44, height: 44, transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}
              >
                <ExpandMoreIcon />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>

        {/* Helyszínenként csoportosítva: ki hol van most */}
        <Box sx={{ mt: 2, borderTop: '1px solid #ece7e6' }}>
          {Object.entries(
            family.members.reduce<Record<string, typeof family.members>>((acc, m) => {
              const key = m.current_shelter ?? '';
              (acc[key] ??= []).push(m);
              return acc;
            }, {}),
          ).map(([shelterName, members]) => (
            <Box
              key={shelterName || 'none'}
              sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '240px minmax(0, 1fr)' }, columnGap: 2, rowGap: 0.25, py: 1.25, borderBottom: '1px solid #ece7e6' }}
            >
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ fontSize: '0.92rem', fontWeight: 650, color: shelterName ? '#1d1718' : '#8a4b08', '& svg': { fontSize: 18, color: shelterName ? '#6b5e5f' : '#8a4b08' } }}>
                {shelterName ? <HomeWorkIcon /> : <HelpOutlineIcon />}
                <span>{shelterName || 'Nincs befogadóhelyen'}</span>
              </Stack>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.25 }}>
                {members.map((m) => (
                  <Box
                    key={m.id}
                    component="button"
                    type="button"
                    onClick={() => onPersonClick(m.id)}
                    sx={{ p: 0, minHeight: 32, border: 0, bgcolor: 'transparent', font: 'inherit', fontSize: '0.92rem', color: '#1d1718', cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#c9c0bf', textUnderlineOffset: 3, '&:hover': { textDecorationColor: '#1d1718' } }}
                  >
                    {m.full_name}
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
        </Box>

        {family.latest_note && (
          <Typography sx={{ mt: 1.5, fontSize: '0.9rem', color: '#6b5e5f' }}>
            <Box component="span" sx={{ color: '#8a7d7e' }}>Utolsó bejegyzés:</Box> {family.latest_note.note}
            {family.latest_note.resolved && ' (megoldva)'}
          </Typography>
        )}
      </Box>

      <Collapse in={isExpanded} timeout="auto" unmountOnExit>
        <Divider />
        <Box sx={{ p: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
            <MapIcon fontSize="small" color="action" />
            <Typography variant="subtitle2" fontWeight={700}>Hol vannak most</Typography>
          </Stack>

          {shelterGroups.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              A család egyik tagja sincs jelenleg befogadóhelyen — nincs megjeleníthető pozíció.
            </Typography>
          ) : (
            <Paper variant="outlined" sx={{ overflow: 'hidden', height: 280 }}>
              <MapContainer
                center={[shelterGroups[0].coordinates.lat, shelterGroups[0].coordinates.lng]}
                zoom={9}
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> közreműködők'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {shelterGroups.map((g, index) => (
                  <Marker key={index} position={[g.coordinates.lat, g.coordinates.lng]} icon={shelterIcon}>
                    <Popup>
                      <strong>{g.name}</strong>
                      <br />
                      {g.members.join(', ')}
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </Paper>
          )}

          {withoutLocation > 0 && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
              {withoutLocation} családtagnak nincs rögzített befogadóhelye, ő(k) nem szerepel(nek) a térképen.
            </Typography>
          )}
        </Box>
      </Collapse>
    </Paper>
  );
}

function ReunificationNotesDialog({
  family,
  onClose,
  onNoteAdded,
}: {
  family: FamilyReunificationEntry;
  onClose: () => void;
  onNoteAdded: () => void;
}) {
  const [notes, setNotes] = useState<FamilyReunificationNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [newNote, setNewNote] = useState('');
  const [resolved, setResolved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchReunificationNotes(family.id).then(setNotes).finally(() => setIsLoading(false));
  }, [family.id]);

  async function handleSubmit() {
    if (!newNote.trim()) return;
    setIsSubmitting(true);
    try {
      const created = await addReunificationNote(family.id, { note: newNote.trim(), resolved });
      setNotes((prev) => [created, ...prev]);
      setNewNote('');
      setResolved(false);
      toast.success('Bejegyzés rögzítve.');
      onNoteAdded();
    } catch {
      toast.error('A bejegyzés rögzítése nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{family.family_code} — családegyesítési bejegyzések</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ mb: 2 }}>
          <TextField
            label="Új bejegyzés"
            multiline
            minRows={2}
            fullWidth
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
          />
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <FormControlLabel
              control={<Checkbox checked={resolved} onChange={(e) => setResolved(e.target.checked)} />}
              label="Megoldottnak jelölöm"
            />
            <Button variant="contained" onClick={handleSubmit} disabled={isSubmitting || !newNote.trim()}>
              {isSubmitting ? 'Mentés…' : 'Hozzáadás'}
            </Button>
          </Stack>
        </Stack>

        <Divider sx={{ mb: 1 }} />

        {isLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={24} /></Box>
        ) : notes.length === 0 ? (
          <Typography variant="body2" color="text.secondary">Még nincs bejegyzés.</Typography>
        ) : (
          <List dense>
            {notes.map((n) => (
              <ListItem key={n.id} disableGutters>
                <ListItemText
                  primary={`${n.note}${n.resolved ? ' (megoldva)' : ''}`}
                  secondary={`${new Date(n.created_at).toLocaleString('hu-HU')}${n.created_by ? ` · ${n.created_by}` : ''}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Bezárás</Button>
      </DialogActions>
    </Dialog>
  );
}
