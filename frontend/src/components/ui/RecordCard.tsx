import { useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, ButtonBase, IconButton, ListItemIcon, Menu, MenuItem, Skeleton, Stack, Typography } from '@mui/material';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { DIVIDER, FAINT, INK, INK_MUTED, LINE, MUTED, recordDetailsColumns } from './recordCardStyles';

/*
 * Soronként egy elemet mutató lista sora, két szinttel:
 *   - fent a fejléc (név, állapot, alcím) és a ⋯ menü,
 *   - alatta vékony vonallal elválasztva a részletek három oszlopban
 *     (számok · 1. szakasz · 2. szakasz). Az oszlopok szélessége minden
 *     sorban azonos, így a sorok tartalma pontosan egymás alá kerül.
 * Keskeny kijelzőn a részletek oszlopai egymás alá rendeződnek.
 */

export function RecordCard({
  muted,
  interactive,
  menu,
  children,
}: {
  /** Halványított, szaggatott keretes megjelenés (pl. inaktív elem). */
  muted?: boolean;
  /** Ha a sor kattintható, rámutatáskor sötétebb lesz a kerete. */
  interactive?: boolean;
  /** ⋯ menü a jobb felső sarokban. */
  menu?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box
      component="article"
      sx={{
        position: 'relative',
        borderRadius: '14px',
        border: '1px solid',
        bgcolor: muted ? '#fbfaf9' : 'background.paper',
        borderStyle: muted ? 'dashed' : 'solid',
        borderColor: muted ? '#d6cfce' : LINE,
        transition: 'border-color 0.15s',
        '&:hover': interactive ? { borderColor: INK } : undefined,
      }}
    >
      {children}
      {menu && <Box sx={{ position: 'absolute', top: 16, right: 16, zIndex: 2 }}>{menu}</Box>}
    </Box>
  );
}

/* ---------- fejléc ---------- */

export function RecordCardHeader({
  status,
  title,
  subtitle,
  onOpen,
  href,
  openLabel,
  muted,
  hasMenu,
  leading,
}: {
  /** A név elé kerülő elem (pl. profilkép). */
  leading?: ReactNode;
  status?: { label: string; color: string };
  title: string;
  /** Egy vagy több elem; több elem esetén "·" választja el őket. */
  subtitle?: ReactNode[];
  /** Ha meg van adva, a név gombjának ::after rétege az egész sort kattinthatóvá teszi. */
  onOpen?: () => void;
  /** Mint az `onOpen`, de a név egy alkalmazáson belüli link (pl. esemény áttekintése). */
  href?: string;
  openLabel?: string;
  muted?: boolean;
  hasMenu?: boolean;
}) {
  const titleSx = {
    display: 'inline',
    textAlign: 'left',
    fontSize: '1.2rem',
    fontWeight: 650,
    lineHeight: 1.35,
    letterSpacing: '-0.01em',
    color: muted ? INK_MUTED : INK,
  } as const;
  const parts = (subtitle ?? []).filter(Boolean);
  const stretchSx = {
    '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: '14px' },
  } as const;

  return (
    <Box
      sx={{
        px: { xs: 2.5, sm: 3 },
        pt: 2.5,
        pb: 2,
        pr: hasMenu ? 8 : undefined,
        display: leading ? 'flex' : 'block',
        alignItems: 'center',
        gap: 2,
      }}
    >
      {leading}
      <Box sx={{ minWidth: 0, flex: 1 }}>
      <Box>
        {href ? (
          <Box
            component={RouterLink}
            to={href}
            aria-label={openLabel}
            sx={{
              ...titleSx,
              ...stretchSx,
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
              '&:focus-visible': { outline: 'none' },
              '&:focus-visible::after': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            {title}
          </Box>
        ) : onOpen ? (
          <ButtonBase
            onClick={onOpen}
            aria-label={openLabel}
            sx={{
              ...titleSx,
              '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: '14px' },
              '&.Mui-focusVisible::after': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            {title}
          </ButtonBase>
        ) : (
          <Typography component="span" sx={titleSx}>
            {title}
          </Typography>
        )}
        {status && (
          <Typography component="span" sx={{ ml: 1.5, fontSize: '0.875rem', fontWeight: 600, color: status.color, whiteSpace: 'nowrap' }}>
            {status.label}
          </Typography>
        )}
      </Box>
      {parts.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, rowGap: 0.25, mt: 0.5, fontSize: '0.9rem', color: MUTED }}>
          {parts.map((part, i) => (
            <Box key={i} component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
              {i > 0 && (
                <Box component="span" aria-hidden="true" sx={{ color: FAINT }}>
                  ·
                </Box>
              )}
              {part}
            </Box>
          ))}
        </Box>
      )}
      </Box>
    </Box>
  );
}

/* ---------- részletek ---------- */

export function RecordCardDetails({
  children,
  columns = recordDetailsColumns,
}: {
  children: ReactNode;
  /** Oszlopsablon (töréspontonként); alapból számok · szakasz · szakasz. */
  columns?: Record<string, string>;
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: columns,
        mx: { xs: 2.5, sm: 3 },
        borderTop: `1px solid ${DIVIDER}`,
        '& > *': { py: 2 },
        '& > * + *': {
          borderTop: { xs: `1px solid ${DIVIDER}`, md: 'none' },
          borderLeft: { md: `1px solid ${DIVIDER}` },
          pl: { md: 3 },
        },
        '& > *:not(:last-child)': { pr: { md: 3 } },
      }}
    >
      {children}
    </Box>
  );
}

export function RecordCardFigures({ children }: { children: ReactNode }) {
  return <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 3 }}>{children}</Box>;
}

export function RecordCardFigure({ label, value, unit, color }: { label: string; value: ReactNode; unit?: string; color?: string }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Stack direction="row" alignItems="baseline" spacing={0.5}>
        <Typography
          component="span"
          sx={{ fontSize: '1.7rem', fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.01em', color: color ?? INK, fontVariantNumeric: 'tabular-nums' }}
        >
          {value}
        </Typography>
        {unit && (
          <Typography component="span" sx={{ fontSize: '0.85rem', color: MUTED }}>
            {unit}
          </Typography>
        )}
      </Stack>
      <Typography sx={{ fontSize: '0.8rem', color: MUTED, mt: 0.25, whiteSpace: 'nowrap' }}>{label}</Typography>
    </Box>
  );
}

/**
 * A sor alján lévő vízszintes gombsáv (pl. Áttekintés, Új regisztráció).
 * A gombok a sorra feszített link fölé kerülnek, így külön kattinthatók.
 */
export function RecordCardActions({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.5,
        px: { xs: 1.5, sm: 2 },
        py: 1,
        borderTop: `1px solid ${DIVIDER}`,
        '& > *': { position: 'relative', zIndex: 1 },
      }}
    >
      {children}
    </Box>
  );
}

/** Egy részlet-oszlop kis címkével (pl. "Használatban", "Szolgáltatások"). */
export function RecordCardSection({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontSize: '0.8rem', color: FAINT, mb: 0.75 }}>{label}</Typography>
      {children}
    </Box>
  );
}

/* ---------- ⋯ menü ---------- */

export interface RecordCardAction {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  danger?: boolean;
}

export function RecordCardMenu({ label, actions }: { label: string; actions: RecordCardAction[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (actions.length === 0) return null;
  return (
    <>
      <IconButton aria-label={label} onClick={(e) => setAnchor(e.currentTarget)} sx={{ width: 44, height: 44 }}>
        <MoreHorizIcon />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {actions.map((a) => (
          <MenuItem
            key={a.label}
            sx={{ minHeight: 48, ...(a.danger && { color: 'error.main' }) }}
            onClick={() => {
              setAnchor(null);
              a.onClick();
            }}
          >
            <ListItemIcon sx={a.danger ? { color: 'inherit' } : undefined}>{a.icon}</ListItemIcon>
            {a.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

/* ---------- csontváz ---------- */

export function RecordCardSkeleton({ figures = 3 }: { figures?: number }) {
  return (
    <Box aria-hidden="true" sx={{ borderRadius: '14px', border: `1px solid ${LINE}`, bgcolor: 'background.paper' }}>
      <Box sx={{ px: { xs: 2.5, sm: 3 }, pt: 2.5, pb: 2 }}>
        <Skeleton width="40%" height={30} />
        <Skeleton width="28%" height={22} />
      </Box>
      <RecordCardDetails>
        <Box sx={{ display: 'flex', gap: 3 }}>
          {Array.from({ length: figures }, (_, i) => (
            <Box key={i}>
              <Skeleton width={48} height={34} />
              <Skeleton width={70} height={18} />
            </Box>
          ))}
        </Box>
        <Box>
          <Skeleton width={90} height={18} />
          <Skeleton width="80%" height={24} />
        </Box>
        <Box>
          <Skeleton width={90} height={18} />
          <Skeleton width="70%" height={24} />
        </Box>
      </RecordCardDetails>
    </Box>
  );
}
