import type { ReactNode } from 'react';
import { Box, ButtonBase, Stack, Typography } from '@mui/material';

const INK = '#1d1718';
const MUTED = '#6b5e5f';
const LINE = '#e3dddc';
const DIVIDER = '#ece7e6';

/**
 * Keretes tartalmi szakasz az esemény belső oldalain: cím (+ opcionális
 * súgó és jobb oldali művelet), rövid magyarázat, majd a tartalom.
 */
export function Panel({
  title,
  hint,
  help,
  action,
  children,
  flush,
}: {
  title: ReactNode;
  hint?: ReactNode;
  /** A cím mellé kerülő elem (pl. HelpTip). */
  help?: ReactNode;
  /** Jobb felső sarokba kerülő gomb/link. */
  action?: ReactNode;
  /** Ha igaz, a tartalom szélig ér (pl. lista sorai saját belső margóval). */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <Box component="section" sx={{ bgcolor: 'background.paper', border: `1px solid ${LINE}`, borderRadius: '14px', mb: 3, overflow: 'hidden' }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'flex-start' }}
        spacing={1.5}
        sx={{ px: { xs: 2.5, sm: 3 }, pt: 2.5, pb: hint ? 2 : 1.5 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" alignItems="center" spacing={0.5}>
            <Typography component="h2" sx={{ fontSize: '1.15rem', fontWeight: 700, color: INK, lineHeight: 1.3 }}>
              {title}
            </Typography>
            {help}
          </Stack>
          {hint && <Typography sx={{ fontSize: '0.9rem', color: MUTED, mt: 0.5 }}>{hint}</Typography>}
        </Box>
        {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
      </Stack>
      <Box sx={flush ? undefined : { px: { xs: 2.5, sm: 3 }, pb: 3 }}>{children}</Box>
    </Box>
  );
}

export interface FigureItem {
  label: string;
  value: ReactNode;
  unit?: string;
  icon?: ReactNode;
  onClick?: () => void;
  /** Kiemelő szín (pl. figyelmeztetésnél). */
  color?: string;
}

/**
 * Egyforma számcellák rácsa vékony elválasztó vonalakkal (a különálló
 * KPI-kártyák helyett). A kattintható cellák gombként működnek.
 */
export function FigureGrid({ items, min = 170 }: { items: FigureItem[]; min?: number }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`,
        border: `1px solid ${LINE}`,
        borderRadius: '12px',
        overflow: 'hidden',
        bgcolor: 'background.paper',
        // Minden cella jobb és alsó vonalat kap; a rács széle a külső keret.
        '& > *': { borderRight: `1px solid ${DIVIDER}`, borderBottom: `1px solid ${DIVIDER}`, mr: '-1px', mb: '-1px' },
      }}
    >
      {items.map((item) => {
        const content = (
          <>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ color: MUTED, '& svg': { fontSize: 18 } }}>
              {item.icon}
              <Typography component="span" sx={{ fontSize: '0.85rem', color: MUTED, lineHeight: 1.3 }}>
                {item.label}
              </Typography>
            </Stack>
            <Stack direction="row" alignItems="baseline" spacing={0.5} sx={{ mt: 1 }}>
              <Typography component="span" sx={{ fontSize: '1.75rem', fontWeight: 700, lineHeight: 1.1, color: item.color ?? INK, fontVariantNumeric: 'tabular-nums' }}>
                {item.value}
              </Typography>
              {item.unit && (
                <Typography component="span" sx={{ fontSize: '0.85rem', color: MUTED }}>
                  {item.unit}
                </Typography>
              )}
            </Stack>
          </>
        );
        const cellSx = { display: 'block', textAlign: 'left', px: 2.25, py: 2, minHeight: 96 } as const;
        return item.onClick ? (
          <ButtonBase
            key={item.label}
            onClick={item.onClick}
            sx={{
              ...cellSx,
              transition: 'background-color 0.15s',
              '&:hover': { bgcolor: '#faf8f7' },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
            }}
          >
            {content}
          </ButtonBase>
        ) : (
          <Box key={item.label} sx={cellSx}>
            {content}
          </Box>
        );
      })}
    </Box>
  );
}
