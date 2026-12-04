import { Typography } from '@mui/material';
import type { EventStatus } from '../../types';

const labelMap: Record<EventStatus, string> = {
  draft: 'Tervezet',
  active: 'Aktív',
  paused: 'Szüneteltetve',
  closed: 'Lezárva',
};

/* Színes szöveg buborék nélkül: aktív zöld, szüneteltetett borostyán, a többi szürke. */
const colorMap: Record<EventStatus, string> = {
  draft: '#6b5e5f',
  active: '#1d6b3a',
  paused: '#8a4b08',
  closed: '#6b5e5f',
};

export function EventStatusBadge({ status }: { status: EventStatus }) {
  return (
    <Typography
      component="span"
      data-status={status}
      sx={{ fontSize: '0.9rem', fontWeight: 650, color: colorMap[status], whiteSpace: 'nowrap' }}
    >
      {labelMap[status]}
    </Typography>
  );
}
