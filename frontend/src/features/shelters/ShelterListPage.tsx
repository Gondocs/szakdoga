import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Box, Typography, Stack, Button, Checkbox, TextField, MenuItem, InputAdornment } from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import SearchIcon from '@mui/icons-material/Search';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import AccessibleIcon from '@mui/icons-material/Accessible';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import ShowerOutlinedIcon from '@mui/icons-material/ShowerOutlined';
import ChildCareOutlinedIcon from '@mui/icons-material/ChildCareOutlined';
import PsychologyOutlinedIcon from '@mui/icons-material/PsychologyOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import type { RiskLevel, ShelterWithRisk } from '../../types';
import { fetchShelters } from '../../lib/api/endpoints';
import { ShelterRosterPrintDialog } from '../../components/ShelterRosterPrintDialog';
import { BulkShelterRosterPrintDialog } from '../../components/BulkShelterRosterPrintDialog';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import {
  RecordCard,
  RecordCardActions,
  RecordCardDetails,
  RecordCardFigure,
  RecordCardFigures,
  RecordCardHeader,
  RecordCardSection,
  RecordCardSkeleton,
} from '../../components/ui/RecordCard';
import { FAINT, INK, INK_MUTED, MUTED, SUCCESS_TEXT, WARNING_TEXT, aboveCardSx, controlSx, recordListSx } from '../../components/ui/recordCardStyles';
import { useAuth } from '../auth/AuthContext';

type SortKey = 'name' | 'utilization_desc' | 'risk_desc' | 'free_capacity_desc';
type FilterKey = 'all' | 'hasRoom' | 'attention';

const sortLabels: Record<SortKey, string> = {
  name: 'Név szerint',
  utilization_desc: 'Telítettség szerint',
  risk_desc: 'Kockázat szerint',
  free_capacity_desc: 'Szabad hely szerint',
};

const riskRank: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };

const riskLabels: Record<RiskLevel, string> = {
  low: 'Alacsony kockázat',
  medium: 'Közepes kockázat',
  high: 'Magas kockázat',
  critical: 'Kritikus',
};

const riskColors: Record<RiskLevel, string> = {
  low: SUCCESS_TEXT,
  medium: WARNING_TEXT,
  high: '#a3172b',
  critical: '#a3172b',
};

const numberFormat = new Intl.NumberFormat('hu-HU');

const SHELTER_DETAILS_COLUMNS = { xs: '1fr', md: '300px 150px minmax(0, 1fr)' };

function features(s: ShelterWithRisk['shelter']): { key: string; label: string; icon: ReactNode }[] {
  const list: { key: string; label: string; icon: ReactNode }[] = [];
  if (s.accessible_capacity > 0) list.push({ key: 'acc', label: `${s.accessible_capacity} akadálymentes hely`, icon: <AccessibleIcon /> });
  if (s.medical_support_available) list.push({ key: 'med', label: 'Egészségügy', icon: <LocalHospitalOutlinedIcon /> });
  if (s.drinking_water_available) list.push({ key: 'water', label: 'Ivóvíz', icon: <WaterDropOutlinedIcon /> });
  if (s.meals_available) list.push({ key: 'meals', label: 'Étkeztetés', icon: <RestaurantOutlinedIcon /> });
  if (s.hygiene_facilities_available) list.push({ key: 'hyg', label: 'Higiénia', icon: <ShowerOutlinedIcon /> });
  if (s.childcare_available) list.push({ key: 'child', label: 'Gyermekellátás', icon: <ChildCareOutlinedIcon /> });
  if (s.psychological_support_available) list.push({ key: 'psy', label: 'Lelki segítség', icon: <PsychologyOutlinedIcon /> });
  return list;
}

function formatLocation(s: ShelterWithRisk['shelter']): string {
  const municipality = s.municipality?.trim() ?? '';
  const address = s.address?.trim() ?? '';
  if (!address) return municipality;
  if (!municipality || address.toLocaleLowerCase('hu').includes(municipality.toLocaleLowerCase('hu'))) return address;
  return `${municipality}, ${address}`;
}

export function ShelterListPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const roleCode = user?.role?.code;
  const canBulkPrint = roleCode === 'admin' || roleCode === 'manager';
  const canOperate = roleCode !== 'auditor';
  const [shelters, setShelters] = useState<ShelterWithRisk[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [rosterShelter, setRosterShelter] = useState<ShelterWithRisk | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkRosterOpen, setBulkRosterOpen] = useState(false);

  useEffect(() => {
    if (!eventId) return;
    fetchShelters(eventId)
      .then(setShelters)
      .finally(() => setIsLoading(false));
  }, [eventId]);

  const filters: Record<FilterKey, (s: ShelterWithRisk) => boolean> = {
    all: () => true,
    hasRoom: (s) => s.capacity_limit - s.checked_in_count > 0,
    attention: (s) => riskRank[s.risk_level] >= 1,
  };

  const searched = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    if (!term) return shelters;
    return shelters.filter((s) => [s.shelter.name, s.shelter.municipality ?? '', s.shelter.address ?? ''].some((v) => v.toLocaleLowerCase('hu').includes(term)));
  }, [shelters, search]);

  const visible = useMemo(() => {
    const list = searched.filter(filters[filter]);
    switch (sortKey) {
      case 'utilization_desc':
        return list.sort((a, b) => b.utilization - a.utilization);
      case 'risk_desc':
        return list.sort((a, b) => riskRank[b.risk_level] - riskRank[a.risk_level] || b.utilization - a.utilization);
      case 'free_capacity_desc':
        return list.sort((a, b) => b.capacity_limit - b.checked_in_count - (a.capacity_limit - a.checked_in_count));
      default:
        return list.sort((a, b) => a.shelter.name.localeCompare(b.shelter.name, 'hu'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searched, sortKey, filter]);

  const totals = useMemo(() => {
    const capacity = shelters.reduce((sum, s) => sum + s.capacity_limit, 0);
    const occupied = shelters.reduce((sum, s) => sum + s.checked_in_count, 0);
    return { capacity, occupied, free: Math.max(0, capacity - occupied) };
  }, [shelters]);

  function toggleSelected(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const selectedShelters = shelters.filter((s) => selected.has(s.event_shelter_id));
  const canPrintFor = (s: ShelterWithRisk) => roleCode === 'admin' || roleCode === 'manager' || user?.shelter_id === s.shelter.id;

  const summary = isLoading
    ? ' '
    : shelters.length === 0
      ? 'Még nincs befogadóhely rendelve az eseményhez.'
      : `${shelters.length} befogadóhely · ${numberFormat.format(totals.occupied)} / ${numberFormat.format(totals.capacity)} fő bent · ${numberFormat.format(totals.free)} szabad hely`;

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Befogadóhelyek
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summary}</Typography>
        </Box>
        {canOperate && (
          <Button
            variant="contained"
            disableElevation
            startIcon={<QrCodeScannerIcon />}
            onClick={() => navigate(`/esemenyek/${eventId}/erkeztetes`)}
            sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
          >
            QR érkeztetés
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
        <TextField select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} sx={{ ...controlSx, minWidth: 210 }} slotProps={{ htmlInput: { 'aria-label': 'Rendezés' } }}>
          {(Object.keys(sortLabels) as SortKey[]).map((key) => (
            <MenuItem key={key} value={key} sx={{ minHeight: 48 }}>
              {sortLabels[key]}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      <Box sx={{ mb: 3 }}>
        <UnderlineTabs<FilterKey>
          ariaLabel="Befogadóhelyek szűrése"
          value={filter}
          onChange={setFilter}
          tabs={[
            { key: 'all', label: 'Mind', count: searched.length },
            { key: 'hasRoom', label: 'Van szabad hely', count: searched.filter(filters.hasRoom).length },
            { key: 'attention', label: 'Figyelmet igényel', count: searched.filter(filters.attention).length },
          ]}
        />
      </Box>

      {canBulkPrint && selected.size > 0 && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ sm: 'center' }}
          justifyContent="space-between"
          spacing={1.5}
          sx={{ mb: 2, px: 2.5, py: 1.5, bgcolor: INK, color: '#fff', borderRadius: '12px' }}
        >
          <Typography sx={{ fontWeight: 600 }}>{selected.size} befogadóhely kijelölve</Typography>
          <Stack direction="row" spacing={1}>
            <Button startIcon={<PrintOutlinedIcon />} onClick={() => setBulkRosterOpen(true)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}>
              Nyomtatható névsor
            </Button>
            <Button onClick={() => setSelected(new Set())} sx={{ color: 'rgba(255,255,255,0.8)' }}>
              Kijelölés törlése
            </Button>
          </Stack>
        </Stack>
      )}

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1].map((i) => (
            <RecordCardSkeleton key={i} />
          ))}
        </Box>
      ) : visible.length === 0 ? (
        <Box key={`empty-${filter}`} className="stagger-in">
          <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
            <Typography sx={{ fontWeight: 600 }}>
              {shelters.length === 0 ? 'Nincs befogadóhely hozzárendelve az eseményhez.' : 'Nincs a feltételeknek megfelelő befogadóhely.'}
            </Typography>
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>
              {shelters.length === 0
                ? 'Befogadóhelyet az esemény szerkesztésével (Áttekintés › ⋯ › Esemény szerkesztése) lehet hozzárendelni.'
                : 'Próbáljon más keresőszót, vagy válassza a „Mind” fület.'}
            </Typography>
          </Box>
        </Box>
      ) : (
        <Box key={`${filter}-${sortKey}`} role="tabpanel" sx={recordListSx} className="stagger-in">
          {visible.map((s) => {
            const pct = Math.round(s.utilization * 100);
            const free = Math.max(0, s.capacity_limit - s.checked_in_count);
            const feats = features(s.shelter);
            const listUrl = `/esemenyek/${eventId}/szemelyek?shelter_id=${s.shelter.id}`;
            const phone = s.shelter.contact_phone ? (
              <Box
                component="a"
                href={`tel:${s.shelter.contact_phone.replace(/\s/g, '')}`}
                sx={{ ...aboveCardSx, display: 'inline-flex', alignItems: 'center', gap: 0.5, minHeight: 32, color: INK, fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' }, '& svg': { fontSize: 16, color: MUTED } }}
              >
                <PhoneOutlinedIcon />
                {s.shelter.contact_phone}
              </Box>
            ) : null;

            return (
              <RecordCard key={s.event_shelter_id} interactive>
                <RecordCardHeader
                  leading={
                    canBulkPrint ? (
                      <Checkbox
                        checked={selected.has(s.event_shelter_id)}
                        onChange={() => toggleSelected(s.event_shelter_id)}
                        slotProps={{ input: { 'aria-label': `${s.shelter.name} kijelölése` } }}
                        sx={{ ...aboveCardSx, m: -1 }}
                      />
                    ) : undefined
                  }
                  status={{ label: riskLabels[s.risk_level], color: riskColors[s.risk_level] }}
                  title={s.shelter.name}
                  subtitle={[formatLocation(s.shelter), phone]}
                  href={listUrl}
                  openLabel={`${s.shelter.name} – bent lévők listája`}
                />

                <RecordCardDetails columns={SHELTER_DETAILS_COLUMNS}>
                  <RecordCardFigures>
                    <RecordCardFigure label="Bent" value={numberFormat.format(s.checked_in_count)} unit="fő" />
                    <RecordCardFigure label="Kapacitás" value={numberFormat.format(s.capacity_limit)} unit="fő" />
                    <RecordCardFigure label="Szabad" value={free === 0 ? '0' : numberFormat.format(free)} unit="hely" color={free === 0 ? '#a3172b' : undefined} />
                  </RecordCardFigures>

                  <RecordCardSection label="Telítettség">
                    <Typography sx={{ fontSize: '1.7rem', fontWeight: 700, lineHeight: 1.1, color: riskColors[s.risk_level], fontVariantNumeric: 'tabular-nums' }}>{pct}%</Typography>
                  </RecordCardSection>

                  <RecordCardSection label="Adottságok">
                    {feats.length === 0 ? (
                      <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nincs megadva</Typography>
                    ) : (
                      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.75 }}>
                        {feats.map((f) => (
                          <Box component="li" key={f.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.9rem', color: INK_MUTED, '& svg': { fontSize: 18, color: MUTED } }}>
                            {f.icon}
                            {f.label}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </RecordCardSection>
                </RecordCardDetails>

                <RecordCardActions>
                  <Button component={RouterLink} to={listUrl} variant="contained" disableElevation endIcon={<ArrowForwardIcon />} sx={{ minHeight: 44, px: 2, mr: 1, borderRadius: '8px' }}>
                    Bent lévők listája
                  </Button>
                  {canOperate && (
                    <Button
                      component={RouterLink}
                      to={`/esemenyek/${eventId}/erkeztetes?shelter_id=${s.shelter.id}`}
                      startIcon={<QrCodeScannerIcon />}
                      sx={{ minHeight: 44, px: 1.5, color: INK, '& .MuiButton-startIcon': { color: MUTED } }}
                    >
                      QR érkeztetés ide
                    </Button>
                  )}
                  {canPrintFor(s) && (
                    <Button onClick={() => setRosterShelter(s)} startIcon={<PrintOutlinedIcon />} sx={{ minHeight: 44, px: 1.5, color: INK, '& .MuiButton-startIcon': { color: MUTED } }}>
                      Nyomtatható névsor
                    </Button>
                  )}
                </RecordCardActions>
              </RecordCard>
            );
          })}
        </Box>
      )}

      {rosterShelter && eventId && <ShelterRosterPrintDialog open onClose={() => setRosterShelter(null)} eventId={eventId} shelter={rosterShelter} />}

      {bulkRosterOpen && eventId && <BulkShelterRosterPrintDialog open onClose={() => setBulkRosterOpen(false)} eventId={eventId} shelters={selectedShelters} />}
    </Box>
  );
}
