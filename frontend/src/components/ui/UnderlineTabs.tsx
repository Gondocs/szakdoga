import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Box, ButtonBase } from '@mui/material';

const INK = '#1d1718';
const MUTED = '#6b5e5f';
const FAINT = '#8a7d7e';
const LINE = '#e3dddc';

export interface UnderlineTab<T extends string> {
  key: T;
  label: string;
  count?: number;
}

interface Props<T extends string> {
  tabs: UnderlineTab<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

/**
 * Aláhúzásos fülsáv, aminek a kijelölő vonala a kiválasztott fülre csúszik
 * (nem ugrik). Érintőképernyőn legalább 48 px magas fülek; a nyíl-, Home- és
 * End-billentyűkkel is lehet a fülek között lépkedni.
 */
export function UnderlineTabs<T extends string>({ tabs, value, onChange, ariaLabel }: Props<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);

  // A fülek szélessége a darabszámmal együtt változhat, és ablakméret-
  // váltáskor is újra kell mérni, ezért ResizeObserver figyeli a sávot.
  const countsKey = tabs.map((t) => `${t.key}:${t.count ?? ''}`).join('|');
  useLayoutEffect(() => {
    function measure() {
      const el = tabRefs.current[value];
      if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    }
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [value, countsKey]);

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((t) => t.key === value);
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    onChange(tabs[next].key);
    tabRefs.current[tabs[next].key]?.focus();
  }

  return (
    <Box
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      sx={{
        position: 'relative',
        display: 'flex',
        gap: 3.5,
        borderBottom: `1px solid ${LINE}`,
        overflowX: 'auto',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {tabs.map((t) => {
        const selected = t.key === value;
        return (
          <ButtonBase
            key={t.key}
            ref={(el: HTMLButtonElement | null) => {
              tabRefs.current[t.key] = el;
            }}
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.key)}
            sx={{
              flexShrink: 0,
              minHeight: 48,
              gap: 0.75,
              fontSize: '1rem',
              fontWeight: 600,
              color: selected ? INK : MUTED,
              transition: 'color 0.2s',
              '&:hover': { color: INK },
              '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2, borderRadius: '4px' },
            }}
          >
            {t.label}
            {t.count !== undefined && (
              <Box component="span" sx={{ fontWeight: 500, color: FAINT }}>
                {t.count}
              </Box>
            )}
          </ButtonBase>
        );
      })}
      {indicator && (
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            height: 2,
            bgcolor: INK,
            width: indicator.width,
            transform: `translateX(${indicator.left}px)`,
            transition: 'transform 0.28s cubic-bezier(0.2, 0, 0, 1), width 0.28s cubic-bezier(0.2, 0, 0, 1)',
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          }}
        />
      )}
    </Box>
  );
}
