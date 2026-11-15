import { Typography } from '@mui/material';
import type { RiskLevel } from '../../types';

const labels: Record<RiskLevel, string> = {
  low: 'Alacsony',
  medium: 'Közepes',
  high: 'Magas',
  critical: 'Kritikus',
};

/* Színes szöveg buborék nélkül; a kritikus szint félkövér, hogy kiemelkedjen. */
const textColors: Record<RiskLevel, string> = {
  low: '#1d6b3a',
  medium: '#8a4b08',
  high: '#a3172b',
  critical: '#a3172b',
};

export function RiskBadge({ level }: { level: RiskLevel }) {
  return (
    <Typography
      component="span"
      data-level={level}
      sx={{
        fontSize: '0.875rem',
        fontWeight: level === 'critical' ? 800 : 600,
        color: textColors[level],
        whiteSpace: 'nowrap',
      }}
    >
      {labels[level]}
    </Typography>
  );
}
