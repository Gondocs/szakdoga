import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Box, Typography, Stack, Button, TextField, MenuItem, InputAdornment, Checkbox, Skeleton, ButtonBase } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CallSplitIcon from '@mui/icons-material/CallSplit';
import DownloadIcon from '@mui/icons-material/Download';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import type { FamilySummary } from '../../types';
import { familiesExportUrl, fetchFamilies } from '../../lib/api/endpoints';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { DIVIDER, FAINT, INK, LINE, MUTED, WARNING_TEXT, controlSx } from '../../components/ui/recordCardStyles';

type FilterKey = 'all' | 'split';
type SortKey = 'code' | 'members';

export function FamilyListPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();

  const [families, setFamilies] = useState<FamilySummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortBy, setSortBy] = useState<SortKey>('code');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!eventId) return;
    fetchFamilies(eventId)
      .then(setFamilies)
      .finally(() => setIsLoading(false));
  }, [eventId]);

  const searched = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    return term ? families.filter((f) => f.family_code.toLocaleLowerCase('hu').includes(term)) : families;
  }, [families, search]);

  const visible = useMemo(
    () =>
      (filter === 'split' ? searched.filter((f) => f.is_split) : searched).sort((a, b) =>
        sortBy === 'members' ? b.members_count - a.members_count : a.family_code.localeCompare(b.family_code, 'hu'),
      ),
    [searched, filter, sortBy],
  );

  const splitCount = families.filter((f) => f.is_split).length;
  const totalMembers = families.reduce((sum, f) => sum + f.members_count, 0);

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allVisibleSelected = visible.length > 0 && visible.every((f) => selected.has(f.id));

  function toggleSelectAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach((f) => next.delete(f.id));
      else visible.forEach((f) => next.add(f.id));
      return next;
    });
  }

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ mb: 4 }}>
        <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
          Családok
        </Typography>
        <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>
          {isLoading ? ' ' : `${families.length} család vagy csoport · ${totalMembers} fő`}
        </Typography>
      </Box>

      {splitCount > 0 && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ sm: 'center' }}
          justifyContent="space-between"
          spacing={1.5}
          sx={{ mb: 3, px: 2.5, py: 2, border: `1.5px solid ${WARNING_TEXT}`, borderRadius: '14px', bgcolor: 'background.paper' }}
        >
          <Stack direction="row" spacing={1.5} alignItems="flex-start">
            <CallSplitIcon sx={{ color: WARNING_TEXT, mt: '2px' }} />
            <Box>
              <Typography sx={{ fontWeight: 700 }}>{splitCount} család tagjai különböző befogadóhelyeken vannak</Typography>
              <Typography sx={{ fontSize: '0.9rem', color: MUTED }}>Érdemes ellenőrizni és segíteni az újraegyesítésüket.</Typography>
            </Box>
          </Stack>
          <Button
            component={RouterLink}
            to={`/esemenyek/${eventId}/csaladok/egyesites`}
            variant="outlined"
            endIcon={<ArrowForwardIcon />}
            sx={{ minHeight: 44, flexShrink: 0, borderRadius: '8px', borderColor: WARNING_TEXT, color: WARNING_TEXT }}
          >
            Egyesítési munkalista
          </Button>
        </Stack>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
        <TextField
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Keresés családkód alapján"
          sx={{ ...controlSx, flex: 1, maxWidth: { sm: 360 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
            htmlInput: { 'aria-label': 'Keresés családkód alapján', type: 'search' },
          }}
        />
        <TextField
          select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          sx={{ ...controlSx, minWidth: 200 }}
          slotProps={{ htmlInput: { 'aria-label': 'Rendezés' } }}
        >
          <MenuItem value="code" sx={{ minHeight: 48 }}>
            Családkód szerint
          </MenuItem>
          <MenuItem value="members" sx={{ minHeight: 48 }}>
            Létszám szerint
          </MenuItem>
        </TextField>
      </Stack>

      <Box sx={{ mb: 3 }}>
        <UnderlineTabs<FilterKey>
          ariaLabel="Családok szűrése"
          value={filter}
          onChange={setFilter}
          tabs={[
            { key: 'all', label: 'Mind', count: searched.length },
            { key: 'split', label: 'Szétszakadt', count: searched.filter((f) => f.is_split).length },
          ]}
        />
      </Box>

      {selected.size > 0 && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ sm: 'center' }}
          justifyContent="space-between"
          spacing={1.5}
          sx={{ mb: 2, px: 2.5, py: 1.5, bgcolor: INK, color: '#fff', borderRadius: '12px' }}
        >
          <Typography sx={{ fontWeight: 600 }}>{selected.size} család kijelölve</Typography>
          <Stack direction="row" spacing={1}>
            <Button
              startIcon={<DownloadIcon />}
              component="a"
              href={eventId ? familiesExportUrl(eventId, [...selected]) : undefined}
              target="_blank"
              rel="noopener"
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}
            >
              CSV export
            </Button>
            <Button onClick={() => setSelected(new Set())} sx={{ color: 'rgba(255,255,255,0.8)' }}>
              Kijelölés törlése
            </Button>
          </Stack>
        </Stack>
      )}

      <Box sx={{ bgcolor: 'background.paper', border: `1px solid ${LINE}`, borderRadius: '14px', overflow: 'hidden' }}>
        {isLoading ? (
          [0, 1, 2, 3].map((i) => (
            <Box key={i} sx={{ px: 2.5, py: 1.5, borderTop: i ? `1px solid ${DIVIDER}` : 'none' }}>
              <Skeleton width="35%" height={26} />
            </Box>
          ))
        ) : visible.length === 0 ? (
          <Typography sx={{ px: 3, py: 3, color: FAINT }}>
            {families.length === 0 ? 'Még nincs család rögzítve ehhez az eseményhez.' : 'Nincs a feltételeknek megfelelő család.'}
          </Typography>
        ) : (
          <>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 0.5, borderBottom: `1px solid ${DIVIDER}`, color: FAINT, fontSize: '0.85rem' }}>
              <Checkbox
                checked={allVisibleSelected}
                indeterminate={!allVisibleSelected && visible.some((f) => selected.has(f.id))}
                onChange={toggleSelectAll}
                slotProps={{ input: { 'aria-label': 'Összes kijelölése' } }}
              />
              <span>Összes kijelölése</span>
            </Stack>
            <Box key={`${filter}-${sortBy}`} className="stagger-in">
              {visible.map((f) => (
                <Stack
                  key={f.id}
                  direction="row"
                  alignItems="center"
                  sx={{ minHeight: 60, pl: 1.5, '& + &': { borderTop: `1px solid ${DIVIDER}` }, '&:hover': { bgcolor: '#faf8f7' } }}
                >
                  <Checkbox checked={selected.has(f.id)} onChange={() => toggleSelected(f.id)} slotProps={{ input: { 'aria-label': `${f.family_code} kijelölése` } }} />
                  <ButtonBase
                    onClick={() => navigate(`/csaladok/${f.id}`)}
                    sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 2, alignSelf: 'stretch', textAlign: 'left', pl: 1, pr: 2 }}
                  >
                    <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 650, fontSize: '1rem' }}>{f.family_code}</Typography>
                    {f.is_split && (
                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: WARNING_TEXT, fontWeight: 650, fontSize: '0.88rem', '& svg': { fontSize: 18 } }}>
                        <CallSplitIcon />
                        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                          Szétszakadt
                        </Box>
                      </Stack>
                    )}
                    <Typography sx={{ width: 64, textAlign: 'right', fontSize: '0.95rem', color: MUTED, fontVariantNumeric: 'tabular-nums' }}>
                      <Box component="span" sx={{ fontWeight: 700, color: INK }}>
                        {f.members_count}
                      </Box>{' '}
                      fő
                    </Typography>
                    <ChevronRightIcon sx={{ color: FAINT }} />
                  </ButtonBase>
                </Stack>
              ))}
            </Box>
          </>
        )}
      </Box>
    </Box>
  );
}
