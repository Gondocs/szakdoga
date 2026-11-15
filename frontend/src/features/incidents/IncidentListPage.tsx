import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Box, Typography, Stack, Button, ButtonBase, TextField, MenuItem } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import { formatDistanceToNow } from 'date-fns';
import { hu } from 'date-fns/locale';
import { toast } from 'react-toastify';
import type { Incident, IncidentCategory, IncidentSeverity, ShelterWithRisk } from '../../types';
import { createIncident, fetchIncidents, fetchShelters, resolveIncident } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { FormDialog, FormSection } from '../../components/ui/FormDialog';
import { RecordCard, RecordCardActions, RecordCardHeader, RecordCardSkeleton } from '../../components/ui/RecordCard';
import { DIVIDER, FAINT, INK, INK_MUTED, LINE, MUTED, SUCCESS_TEXT, WARNING_TEXT, recordListSx } from '../../components/ui/recordCardStyles';

const categoryLabels: Record<IncidentCategory, string> = {
  complaint: 'Panasz',
  conflict: 'Konfliktus',
  security: 'Biztonsági esemény',
  damage: 'Káresemény',
  other: 'Egyéb',
};

const SEVERITIES: { key: IncidentSeverity; label: string; color: string; hint: string }[] = [
  { key: 'low', label: 'Alacsony', color: INK_MUTED, hint: 'Nem sürgős, később kezelhető' },
  { key: 'medium', label: 'Közepes', color: WARNING_TEXT, hint: 'Rövid időn belül foglalkozni kell vele' },
  { key: 'high', label: 'Magas', color: '#a3172b', hint: 'Azonnali beavatkozást igényel' },
];

const severityMeta = Object.fromEntries(SEVERITIES.map((s) => [s.key, s])) as Record<IncidentSeverity, (typeof SEVERITIES)[number]>;

type StatusFilter = 'open' | 'resolved' | 'all';

function ChoiceGrid<T extends string>({
  options,
  value,
  onChange,
  label,
  columns,
}: {
  options: { key: T; label: string; hint?: string; color?: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  columns: Record<string, string>;
}): ReactNode {
  return (
    <Box role="radiogroup" aria-label={label} sx={{ display: 'grid', gridTemplateColumns: columns, gap: 1.25 }}>
      {options.map((o) => {
        const selected = value === o.key;
        return (
          <ButtonBase
            key={o.key}
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.key)}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 0.5,
              minHeight: o.hint ? 72 : 52,
              px: 1.75,
              py: 1.25,
              textAlign: 'left',
              borderRadius: '10px',
              border: '1.5px solid',
              borderColor: selected ? INK : LINE,
              '&:hover': { borderColor: selected ? INK : '#b9b0af' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            <Typography component="span" sx={{ fontSize: '0.95rem', fontWeight: selected ? 700 : 600, color: selected && o.color ? o.color : INK }}>
              {o.label}
            </Typography>
            {o.hint && (
              <Typography component="span" sx={{ fontSize: '0.8rem', color: MUTED, lineHeight: 1.35 }}>
                {o.hint}
              </Typography>
            )}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

export function IncidentListPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { user } = useAuth();
  const canManage = ['admin', 'manager', 'registrar', 'shelter_operator'].includes(user?.role?.code ?? '');

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [createOpen, setCreateOpen] = useState(false);
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  function load() {
    if (!eventId) return;
    setIsLoading(true);
    fetchIncidents(eventId, statusFilter === 'all' ? undefined : statusFilter)
      .then(setIncidents)
      .finally(() => setIsLoading(false));
  }

  useEffect(load, [eventId, statusFilter]);

  async function handleResolve(id: number) {
    setResolvingId(id);
    try {
      await resolveIncident(id);
      toast.success('Bejegyzés lezárva.');
      load();
    } catch {
      toast.error('A lezárás nem sikerült.');
    } finally {
      setResolvingId(null);
    }
  }

  // Nyitott nézetben a súlyosabbak kerülnek előre, egyébként a legújabb.
  const sorted = [...incidents].sort((a, b) => {
    if (statusFilter === 'open') {
      const rank = { high: 2, medium: 1, low: 0 } as const;
      const diff = rank[b.severity] - rank[a.severity];
      if (diff !== 0) return diff;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const highOpen = incidents.filter((i) => i.status === 'open' && i.severity === 'high').length;

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Rendkívüli események
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>Panaszok, konfliktusok, biztonsági és káresemények nyilvántartása.</Typography>
        </Box>
        {canManage && (
          <Button
            variant="contained"
            disableElevation
            startIcon={<AddIcon />}
            onClick={() => setCreateOpen(true)}
            sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
          >
            Új bejegyzés
          </Button>
        )}
      </Box>

      <Box sx={{ mb: 3 }}>
        <UnderlineTabs<StatusFilter>
          ariaLabel="Szűrés állapot szerint"
          value={statusFilter}
          onChange={setStatusFilter}
          tabs={[
            { key: 'open', label: 'Nyitott' },
            { key: 'resolved', label: 'Lezárt' },
            { key: 'all', label: 'Összes' },
          ]}
        />
      </Box>

      {statusFilter === 'open' && highOpen > 0 && !isLoading && (
        <Typography sx={{ mb: 2, fontWeight: 650, color: '#a3172b' }}>
          {highOpen} magas súlyosságú bejegyzés vár intézkedésre.
        </Typography>
      )}

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1].map((i) => (
            <RecordCardSkeleton key={i} />
          ))}
        </Box>
      ) : sorted.length === 0 ? (
        <Box key={`empty-${statusFilter}`} className="stagger-in">
          <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
            <Typography sx={{ fontWeight: 600 }}>
              {statusFilter === 'open' ? 'Nincs nyitott bejegyzés.' : statusFilter === 'resolved' ? 'Még nincs lezárt bejegyzés.' : 'Még nincs bejegyzés.'}
            </Typography>
            {canManage && statusFilter !== 'resolved' && (
              <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>Új panaszt vagy eseményt az „Új bejegyzés” gombbal rögzíthet.</Typography>
            )}
          </Box>
        </Box>
      ) : (
        <Box key={statusFilter} sx={recordListSx} className="stagger-in">
          {sorted.map((i) => {
            const sev = severityMeta[i.severity];
            const resolved = i.status === 'resolved';
            const created = new Date(i.created_at);
            return (
              <RecordCard key={i.id} muted={resolved}>
                <RecordCardHeader
                  status={resolved ? { label: 'Lezárva', color: SUCCESS_TEXT } : { label: `${sev.label} súlyosság`, color: sev.color }}
                  title={categoryLabels[i.category]}
                  subtitle={[
                    <span key="time" title={created.toLocaleString('hu-HU')}>
                      {formatDistanceToNow(created, { addSuffix: true, locale: hu })}
                    </span>,
                    i.reported_by ? `rögzítette: ${i.reported_by}` : null,
                  ]}
                  muted={resolved}
                />
                <Box sx={{ mx: { xs: 2.5, sm: 3 }, pt: 2, pb: 2.25, borderTop: `1px solid ${DIVIDER}` }}>
                  <Typography sx={{ fontSize: '1rem', lineHeight: 1.55, color: resolved ? INK_MUTED : INK, whiteSpace: 'pre-line' }}>{i.description}</Typography>
                  {(i.shelter || i.person) && (
                    <Stack direction="row" spacing={2.5} flexWrap="wrap" useFlexGap sx={{ mt: 1.5, fontSize: '0.9rem', color: INK_MUTED, '& svg': { fontSize: 18, color: MUTED } }}>
                      {i.shelter && (
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <HomeWorkOutlinedIcon />
                          <span>{i.shelter.name}</span>
                        </Stack>
                      )}
                      {i.person && (
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <PersonOutlineIcon />
                          <span>{i.person.full_name}</span>
                        </Stack>
                      )}
                    </Stack>
                  )}
                  {resolved && i.resolved_at && (
                    <Typography sx={{ mt: 1.5, fontSize: '0.85rem', color: FAINT }}>
                      Lezárva: {new Date(i.resolved_at).toLocaleString('hu-HU')}
                      {i.resolved_by ? ` (${i.resolved_by})` : ''}
                    </Typography>
                  )}
                </Box>
                {!resolved && canManage && (
                  <RecordCardActions>
                    <Button
                      startIcon={<CheckCircleOutlineIcon />}
                      onClick={() => handleResolve(i.id)}
                      disabled={resolvingId === i.id}
                      sx={{ minHeight: 44, px: 1.5, color: SUCCESS_TEXT, borderRadius: '8px' }}
                    >
                      {resolvingId === i.id ? 'Lezárás…' : 'Lezárás, megoldva'}
                    </Button>
                  </RecordCardActions>
                )}
              </RecordCard>
            );
          })}
        </Box>
      )}

      {createOpen && (
        <CreateIncidentDialog
          eventId={eventId!}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            setStatusFilter('open');
            load();
          }}
        />
      )}
    </Box>
  );
}

function CreateIncidentDialog({ eventId, onClose, onCreated }: { eventId: string; onClose: () => void; onCreated: () => void }) {
  const [category, setCategory] = useState<IncidentCategory>('complaint');
  const [severity, setSeverity] = useState<IncidentSeverity>('low');
  const [description, setDescription] = useState('');
  const [shelterId, setShelterId] = useState('');
  const [shelters, setShelters] = useState<ShelterWithRisk[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchShelters(eventId).then(setShelters).catch(() => setShelters([]));
  }, [eventId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!description.trim()) return;
    setIsSubmitting(true);
    try {
      await createIncident(eventId, {
        category,
        severity,
        description: description.trim(),
        shelter_id: shelterId || undefined,
      });
      toast.success('Bejegyzés rögzítve.');
      onCreated();
    } catch {
      toast.error('A bejegyzés rögzítése nem sikerült.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormDialog
      title="Új rendkívüli esemény"
      subtitle="Magas súlyosság esetén az esemény minden munkatársa azonnali értesítést kap."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Bejegyzés rögzítése"
      isSubmitting={isSubmitting}
      submitDisabled={!description.trim()}
    >
      <FormSection title="Mi történt?">
        <ChoiceGrid<IncidentCategory>
          label="Kategória"
          value={category}
          onChange={setCategory}
          columns={{ xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', md: 'repeat(5, 1fr)' }}
          options={(Object.keys(categoryLabels) as IncidentCategory[]).map((k) => ({ key: k, label: categoryLabels[k] }))}
        />
      </FormSection>

      <FormSection title="Mennyire sürgős?">
        <ChoiceGrid<IncidentSeverity>
          label="Súlyosság"
          value={severity}
          onChange={setSeverity}
          columns={{ xs: '1fr', sm: 'repeat(3, 1fr)' }}
          options={SEVERITIES.map((s) => ({ key: s.key, label: s.label, hint: s.hint, color: s.color }))}
        />
      </FormSection>

      <FormSection title="Részletek">
        <Stack spacing={2}>
          <TextField label="Leírás" multiline minRows={4} fullWidth required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mi történt, hol, kik érintettek?" />
          <TextField select label="Befogadóhely" value={shelterId} onChange={(e) => setShelterId(e.target.value)} fullWidth helperText="Nem kötelező." sx={{ maxWidth: { sm: 480 } }}>
            <MenuItem value="">Nincs megadva</MenuItem>
            {shelters.map((s) => (
              <MenuItem key={s.shelter.id} value={s.shelter.id} sx={{ minHeight: 44 }}>
                {s.shelter.name}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </FormSection>
    </FormDialog>
  );
}
