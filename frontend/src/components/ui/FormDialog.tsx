import type { FormEvent, ReactNode } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, IconButton, Typography, useMediaQuery, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

const INK = '#1d1718';
const MUTED = '#6b5e5f';
const DIVIDER = '#ece7e6';

/**
 * Tagolt űrlapablak a törzsadatokhoz: cím + rövid magyarázat + bezárás gomb
 * fent, szakaszokra bontott tartalom, alul rögzített Mégse / Mentés sáv.
 * Telefonon teljes képernyős.
 */
export function FormDialog({
  title,
  subtitle,
  onClose,
  onSubmit,
  submitLabel,
  isSubmitting,
  submitDisabled,
  maxWidth = 'md',
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  submitLabel: string;
  isSubmitting?: boolean;
  submitDisabled?: boolean;
  maxWidth?: 'sm' | 'md' | 'lg';
  children: ReactNode;
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth={maxWidth}
      fullScreen={isMobile}
      aria-labelledby="form-dialog-title"
      slotProps={{ paper: { sx: { borderRadius: isMobile ? 0 : '16px' } } }}
    >
      <Box component="form" onSubmit={onSubmit} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, px: { xs: 2.5, sm: 4 }, pt: { xs: 2.5, sm: 3.5 }, pb: 1 }}>
          <Box sx={{ flex: 1 }}>
            <Typography id="form-dialog-title" component="h2" sx={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.01em', color: INK }}>
              {title}
            </Typography>
            {subtitle && <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>{subtitle}</Typography>}
          </Box>
          <IconButton aria-label="Bezárás" onClick={onClose} sx={{ width: 44, height: 44, mt: -0.5 }}>
            <CloseIcon />
          </IconButton>
        </Box>

        <DialogContent sx={{ px: { xs: 2.5, sm: 4 }, py: 0 }}>{children}</DialogContent>

        <DialogActions sx={{ px: { xs: 2.5, sm: 4 }, py: 2, gap: 1, borderTop: `1px solid ${DIVIDER}` }}>
          <Button onClick={onClose} color="inherit" sx={{ height: 48, px: 2.5 }}>
            Mégse
          </Button>
          <Button
            type="submit"
            variant="contained"
            disableElevation
            disabled={isSubmitting || submitDisabled}
            sx={{ height: 48, px: 3, borderRadius: '8px' }}
          >
            {isSubmitting ? 'Mentés…' : submitLabel}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export function FormSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Box component="section" sx={{ py: 3, '& + &': { borderTop: `1px solid ${DIVIDER}` } }}>
      <Typography component="h3" sx={{ fontSize: '1.02rem', fontWeight: 700, color: INK }}>
        {title}
      </Typography>
      {hint && <Typography sx={{ fontSize: '0.875rem', color: MUTED, mt: 0.25 }}>{hint}</Typography>}
      <Box sx={{ mt: 2 }}>{children}</Box>
    </Box>
  );
}
