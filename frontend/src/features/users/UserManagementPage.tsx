import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Box, Typography, Stack, Button, ButtonBase, TextField, MenuItem, Avatar, InputAdornment } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PersonIcon from '@mui/icons-material/Person';
import PhotoCameraOutlinedIcon from '@mui/icons-material/PhotoCameraOutlined';
import SearchIcon from '@mui/icons-material/Search';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import GppMaybeOutlinedIcon from '@mui/icons-material/GppMaybeOutlined';
import HomeWorkOutlinedIcon from '@mui/icons-material/HomeWorkOutlined';
import { toast } from 'react-toastify';
import type { Role, RoleCode, Shelter, User } from '../../types';
import { createUser, deleteUserAvatar, fetchAllShelters, fetchRoles, fetchUsers, updateUser, uploadUserAvatar } from '../../lib/api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { FormDialog, FormSection } from '../../components/ui/FormDialog';
import {
  RecordCard,
  RecordCardDetails,
  RecordCardHeader,
  RecordCardMenu,
  RecordCardSection,
  RecordCardSkeleton,
} from '../../components/ui/RecordCard';
import { FAINT, INK, INK_MUTED, LINE, MUTED, SUCCESS_TEXT, WARNING_TEXT, controlSx, recordListSx } from '../../components/ui/recordCardStyles';

const roleLabels: Record<string, string> = {
  admin: 'Rendszergazda',
  manager: 'Vezető',
  registrar: 'Regisztrátor',
  shelter_operator: 'Befogadóhelyi kezelő',
  auditor: 'Auditor',
};

/** Rövid, közérthető leírás a szerepkör választásához és a listához. */
const roleDescriptions: Record<string, string> = {
  admin: 'Teljes hozzáférés, felhasználók és törzsadatok kezelése',
  manager: 'Események, törzsadatok és a napi műveletek irányítása',
  registrar: 'Kitelepítettek regisztrálása és érkeztetése',
  shelter_operator: 'Egy kijelölt befogadóhely napi kezelése',
  auditor: 'Csak megtekintés: napló és folyamatok ellenőrzése',
};

const ROLE_ORDER: RoleCode[] = ['admin', 'manager', 'registrar', 'shelter_operator', 'auditor'] as RoleCode[];

function roleLabel(user: User): string {
  return user.role ? (roleLabels[user.role.code] ?? user.role.name) : 'Nincs szerepkör';
}

/* ---------- sor ---------- */

const USER_DETAILS_COLUMNS = { xs: '1fr', md: 'minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr)' };

function UserRow({ user, isSelf, onEdit }: { user: User; isSelf: boolean; onEdit: () => void }) {
  const code = user.role?.code ?? '';
  const isShelterOperator = code === 'shelter_operator';

  return (
    <RecordCard
      interactive
      menu={
        <RecordCardMenu
          label={`${user.name} – további műveletek`}
          actions={[{ label: 'Szerkesztés', icon: <EditOutlinedIcon fontSize="small" />, onClick: onEdit }]}
        />
      }
    >
      <RecordCardHeader
        leading={
          <Avatar src={user.avatar_url ?? undefined} alt="" sx={{ width: 48, height: 48, bgcolor: '#e9e4e3', color: MUTED }}>
            {!user.avatar_url && <PersonIcon />}
          </Avatar>
        }
        status={isSelf ? { label: 'Ön', color: MUTED } : undefined}
        title={user.name}
        subtitle={[user.email]}
        onOpen={onEdit}
        openLabel={`${user.name} szerkesztése`}
        hasMenu
      />

      <RecordCardDetails columns={USER_DETAILS_COLUMNS}>
        <RecordCardSection label="Szerepkör">
          <Typography sx={{ fontSize: '0.95rem', fontWeight: 650, color: INK }}>{roleLabel(user)}</Typography>
          {roleDescriptions[code] && <Typography sx={{ fontSize: '0.85rem', color: MUTED }}>{roleDescriptions[code]}</Typography>}
        </RecordCardSection>

        <RecordCardSection label="Befogadóhely">
          {isShelterOperator ? (
            user.shelter?.name ? (
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ fontSize: '0.95rem', fontWeight: 600, color: INK, '& svg': { fontSize: 18, color: MUTED } }}>
                <HomeWorkOutlinedIcon />
                <span>{user.shelter.name}</span>
              </Stack>
            ) : (
              <Typography sx={{ fontSize: '0.9rem', fontWeight: 600, color: WARNING_TEXT }}>Nincs kijelölve</Typography>
            )
          ) : (
            <Typography sx={{ fontSize: '0.9rem', color: FAINT }}>Nem kötődik befogadóhelyhez</Typography>
          )}
        </RecordCardSection>

        <RecordCardSection label="Bejelentkezés">
          {user.two_factor_enabled ? (
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ fontSize: '0.95rem', fontWeight: 600, color: SUCCESS_TEXT, '& svg': { fontSize: 18 } }}>
              <VerifiedUserOutlinedIcon />
              <span>Kétlépcsős azonosítás be</span>
            </Stack>
          ) : (
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ fontSize: '0.95rem', color: INK_MUTED, '& svg': { fontSize: 18, color: MUTED } }}>
              <GppMaybeOutlinedIcon />
              <span>Csak jelszó</span>
            </Stack>
          )}
        </RecordCardSection>
      </RecordCardDetails>
    </RecordCard>
  );
}

/* ---------- oldal ---------- */

type RoleFilter = 'all' | string;

export function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogUser, setDialogUser] = useState<User | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');

  function load() {
    setIsLoading(true);
    Promise.all([fetchUsers(), fetchRoles(), fetchAllShelters()])
      .then(([u, r, s]) => {
        setUsers(u);
        setRoles(r);
        setShelters(s);
      })
      .finally(() => setIsLoading(false));
  }

  useEffect(load, []);

  const searched = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('hu');
    if (!term) return users;
    return users.filter((u) => u.name.toLocaleLowerCase('hu').includes(term) || u.email.toLocaleLowerCase('hu').includes(term));
  }, [users, search]);

  const displayed = (roleFilter === 'all' ? searched : searched.filter((u) => u.role?.code === roleFilter)).sort((a, b) =>
    a.name.localeCompare(b.name, 'hu'),
  );

  const tabs = [
    { key: 'all', label: 'Mind', count: searched.length },
    ...ROLE_ORDER.map((code) => ({ key: code as string, label: roleLabels[code], count: searched.filter((u) => u.role?.code === code).length })),
  ];

  const twoFactorCount = users.filter((u) => u.two_factor_enabled).length;
  const summary = isLoading ? ' ' : `${users.length} felhasználó · ${twoFactorCount} kétlépcsős azonosítással`;

  return (
    <Box sx={{ color: INK }}>
      <Box component="header" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 3, mb: 4 }}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: '1.8rem', sm: '2.1rem' }, fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Felhasználók
          </Typography>
          <Typography sx={{ mt: 1, fontSize: '0.95rem', color: MUTED }}>{summary}</Typography>
        </Box>
        <Button
          variant="contained"
          disableElevation
          startIcon={<AddIcon />}
          onClick={() => setDialogUser('new')}
          sx={{ height: 48, px: 2.5, borderRadius: '8px', fontSize: '0.95rem', width: { xs: '100%', sm: 'auto' } }}
        >
          Új felhasználó
        </Button>
      </Box>

      <TextField
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Keresés név vagy e-mail alapján"
        sx={{ ...controlSx, mb: 3, width: '100%', maxWidth: { sm: 420 } }}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          },
          htmlInput: { 'aria-label': 'Keresés név vagy e-mail alapján', type: 'search' },
        }}
      />

      <Box sx={{ mb: 3 }}>
        <UnderlineTabs<RoleFilter> ariaLabel="Szűrés szerepkör szerint" value={roleFilter} onChange={setRoleFilter} tabs={tabs} />
      </Box>

      {isLoading ? (
        <Box sx={recordListSx}>
          {[0, 1, 2].map((i) => (
            <RecordCardSkeleton key={i} figures={1} />
          ))}
        </Box>
      ) : displayed.length === 0 ? (
        <Box key={`empty-${roleFilter}`} className="stagger-in">
          <Box sx={{ p: 3, border: '1px dashed #d6cfce', borderRadius: '14px' }}>
            <Typography sx={{ fontWeight: 600 }}>Nincs a feltételeknek megfelelő felhasználó.</Typography>
            <Typography sx={{ fontSize: '0.95rem', color: MUTED, mt: 0.5 }}>Próbáljon más keresőszót, vagy válassza a „Mind” fület.</Typography>
          </Box>
        </Box>
      ) : (
        <Box key={roleFilter} role="tabpanel" sx={recordListSx} className="stagger-in">
          {displayed.map((u) => (
            <UserRow key={u.id} user={u} isSelf={u.id === currentUser?.id} onEdit={() => setDialogUser(u)} />
          ))}
        </Box>
      )}

      {dialogUser && (
        <UserDialog
          user={dialogUser === 'new' ? null : dialogUser}
          roles={roles}
          shelters={shelters}
          onClose={() => setDialogUser(null)}
          onSaved={() => {
            setDialogUser(null);
            load();
          }}
        />
      )}
    </Box>
  );
}

/* ---------- létrehozás / szerkesztés ---------- */

function UserDialog({
  user,
  roles,
  shelters,
  onClose,
  onSaved,
}: {
  user: User | null;
  roles: Role[];
  shelters: Shelter[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState<number | ''>(user?.role?.id ?? '');
  const [shelterId, setShelterId] = useState<string>(user?.shelter_id ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null | undefined>(user?.avatar_url);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAvatarBusy, setIsAvatarBusy] = useState(false);

  const selectedRoleCode = roles.find((r) => r.id === roleId)?.code;
  const isShelterOperator = selectedRoleCode === 'shelter_operator';
  const orderedRoles = [...roles].sort((a, b) => ROLE_ORDER.indexOf(a.code) - ROLE_ORDER.indexOf(b.code));

  async function handleAvatarChange(file: File) {
    if (!user) return;
    setIsAvatarBusy(true);
    try {
      const updated = await uploadUserAvatar(user.id, file);
      setAvatarUrl(updated.avatar_url);
      toast.success('Profilkép frissítve.');
    } catch {
      toast.error('A profilkép feltöltése nem sikerült.');
    } finally {
      setIsAvatarBusy(false);
    }
  }

  async function handleAvatarRemove() {
    if (!user) return;
    setIsAvatarBusy(true);
    try {
      const updated = await deleteUserAvatar(user.id);
      setAvatarUrl(updated.avatar_url);
    } catch {
      toast.error('A profilkép eltávolítása nem sikerült.');
    } finally {
      setIsAvatarBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (roleId === '') return;
    setIsSubmitting(true);
    try {
      const payload = {
        name,
        email,
        role_id: roleId,
        shelter_id: isShelterOperator && shelterId ? shelterId : null,
        ...(password ? { password } : {}),
      };
      if (user) {
        await updateUser(user.id, payload);
        toast.success('Felhasználó frissítve.');
      } else {
        await createUser({ ...payload, password: password || 'password' });
        toast.success('Felhasználó létrehozva.');
      }
      onSaved();
    } catch {
      toast.error('A mentés nem sikerült. Ellenőrizze az adatokat (pl. egyedi e-mail cím).');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormDialog
      title={user ? 'Felhasználó szerkesztése' : 'Új felhasználó'}
      subtitle="A szerepkör határozza meg, mely oldalakat és műveleteket érheti el a felhasználó."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={user ? 'Változások mentése' : 'Felhasználó létrehozása'}
      isSubmitting={isSubmitting}
      submitDisabled={roleId === ''}
    >
      <FormSection title="Alapadatok">
        <Stack spacing={2}>
          {user && (
            <Stack direction="row" spacing={2} alignItems="center">
              <Avatar src={avatarUrl ?? undefined} alt="" sx={{ width: 64, height: 64, bgcolor: '#e9e4e3', color: MUTED }}>
                {!avatarUrl && <PersonIcon />}
              </Avatar>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button
                  component="label"
                  variant="outlined"
                  startIcon={<PhotoCameraOutlinedIcon />}
                  disabled={isAvatarBusy}
                  sx={{ minHeight: 44, borderRadius: '8px', borderColor: LINE, color: INK }}
                >
                  Profilkép cseréje
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleAvatarChange(file);
                    }}
                  />
                </Button>
                {avatarUrl && (
                  <Button color="inherit" disabled={isAvatarBusy} onClick={handleAvatarRemove} sx={{ minHeight: 44, color: MUTED }}>
                    Eltávolítás
                  </Button>
                )}
              </Stack>
            </Stack>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField label="Név" required fullWidth value={name} onChange={(e) => setName(e.target.value)} />
            <TextField label="E-mail" type="email" required fullWidth value={email} onChange={(e) => setEmail(e.target.value)} />
          </Box>
        </Stack>
      </FormSection>

      <FormSection title="Jelszó" hint={user ? 'Üresen hagyva a jelenlegi jelszó marad.' : 'Üresen hagyva az alapértelmezett jelszó: „password”.'}>
        <TextField
          label={user ? 'Új jelszó' : 'Jelszó'}
          type="password"
          autoComplete="new-password"
          fullWidth
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          sx={{ maxWidth: { sm: 420 } }}
        />
      </FormSection>

      <FormSection title="Szerepkör">
        <Box role="radiogroup" aria-label="Szerepkör" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: 1.25 }}>
          {orderedRoles.map((r) => {
            const selected = roleId === r.id;
            return (
              <ButtonBase
                key={r.id}
                role="radio"
                aria-checked={selected}
                onClick={() => setRoleId(r.id)}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 0.5,
                  minHeight: 80,
                  px: 1.75,
                  py: 1.5,
                  textAlign: 'left',
                  borderRadius: '10px',
                  border: '1.5px solid',
                  borderColor: selected ? INK : LINE,
                  bgcolor: 'background.paper',
                  transition: 'border-color 0.15s',
                  '&:hover': { borderColor: selected ? INK : '#b9b0af' },
                  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                }}
              >
                <Typography component="span" sx={{ fontSize: '0.95rem', fontWeight: selected ? 700 : 600, color: selected ? 'primary.main' : INK }}>
                  {roleLabels[r.code] ?? r.name}
                </Typography>
                {roleDescriptions[r.code] && (
                  <Typography component="span" sx={{ fontSize: '0.8rem', color: MUTED, lineHeight: 1.35 }}>
                    {roleDescriptions[r.code]}
                  </Typography>
                )}
              </ButtonBase>
            );
          })}
        </Box>

        {isShelterOperator && (
          <TextField
            select
            label="Kezelt befogadóhely"
            fullWidth
            value={shelterId}
            onChange={(e) => setShelterId(e.target.value)}
            helperText="A befogadóhelyi kezelő csak ennek a befogadóhelynek az adatait kezeli."
            sx={{ mt: 2.5, maxWidth: { sm: 480 } }}
          >
            <MenuItem value="">Nincs kiválasztva</MenuItem>
            {shelters.map((s) => (
              <MenuItem key={s.id} value={s.id} sx={{ minHeight: 44 }}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormSection>
    </FormDialog>
  );
}
