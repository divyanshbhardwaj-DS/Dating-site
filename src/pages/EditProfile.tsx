import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  CalendarDays,
  Camera,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Save,
  Trash2,
  UserRound,
} from 'lucide-react';
import {
  ApiClient,
  uploadFileDirect,
  type UpdateProfileInput,
} from '../api/client';
import { useAuth } from '../auth/useAuth';
import ImageCropModal from '../components/ImageCropModal';
import UserAvatar from '../components/UserAvatar';

const USERNAME_PATTERN = /^[a-z0-9._]{3,24}$/;
const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/avif',
]);

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error';
type CropTarget = { kind: 'avatar' | 'cover'; file: File };

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeWebsiteInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, '')}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('protocol');
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      throw new Error('host');
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function dobError(value: string): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Use the YYYY-MM-DD date format.';
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return 'Enter a valid calendar date.';
  }
  const now = new Date();
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - date.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < date.getUTCDate())) age -= 1;
  if (age < 13 || age > 120) return 'Date of birth must belong to someone aged 13 to 120.';
  return null;
}

function validateImageFile(file: File): string | null {
  const type = (file.type || '').toLowerCase();
  if (!IMAGE_TYPES.has(type)) {
    return 'Choose a JPG, PNG, WebP, GIF, HEIC or AVIF image.';
  }
  if (file.size > MAX_PROFILE_IMAGE_BYTES) {
    return `That image is ${formatBytes(file.size)}. Profile and cover images must be 5 MB or smaller.`;
  }
  if (file.size <= 0) return 'That image file is empty.';
  return null;
}

export default function EditProfile() {
  const { profile, updateProfile } = useAuth();
  const navigate = useNavigate();

  const initial = useMemo(
    () => ({
      displayName: profile?.display_name || '',
      username: profile?.username || '',
      bio: profile?.bio || '',
      gender: profile?.gender || '',
      dob: profile?.date_of_birth || '',
      location: profile?.location || '',
      website: profile?.website || '',
      showGender: profile?.show_gender !== false,
      showAge: Boolean(profile?.show_age),
      avatarUrl: profile?.avatar_url || null,
      coverUrl: profile?.cover_url || null,
    }),
    [
      profile?.display_name,
      profile?.username,
      profile?.bio,
      profile?.gender,
      profile?.date_of_birth,
      profile?.location,
      profile?.website,
      profile?.show_gender,
      profile?.show_age,
      profile?.avatar_url,
      profile?.cover_url,
    ]
  );

  const [displayName, setDisplayName] = useState(initial.displayName);
  const [username, setUsername] = useState(initial.username);
  const [bio, setBio] = useState(initial.bio);
  const [gender, setGender] = useState<'male' | 'female' | 'other' | ''>(
    (initial.gender as any) || ''
  );
  const [dob, setDob] = useState(initial.dob);
  const [location, setLocation] = useState(initial.location);
  const [website, setWebsite] = useState(initial.website);
  const [showGender, setShowGender] = useState(initial.showGender);
  const [showAge, setShowAge] = useState(initial.showAge);

  const [avatarPreview, setAvatarPreview] = useState<string | null>(initial.avatarUrl);
  const [coverPreview, setCoverPreview] = useState<string | null>(initial.coverUrl);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [coverRemoved, setCoverRemoved] = useState(false);

  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle');
  const [usernameMessage, setUsernameMessage] = useState('');
  const [cropTarget, setCropTarget] = useState<CropTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingLabel, setSavingLabel] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const avatarObjectUrlRef = useRef<string | null>(null);
  const coverObjectUrlRef = useRef<string | null>(null);
  const usernameCheckSeq = useRef(0);

  useEffect(() => {
    return () => {
      if (avatarObjectUrlRef.current) URL.revokeObjectURL(avatarObjectUrlRef.current);
      if (coverObjectUrlRef.current) URL.revokeObjectURL(coverObjectUrlRef.current);
    };
  }, []);

  // Live username availability check with a short debounce.
  useEffect(() => {
    const value = username.trim().toLowerCase();
    const seq = ++usernameCheckSeq.current;
    if (!value) {
      setUsernameStatus('invalid');
      setUsernameMessage('Username is required.');
      return;
    }
    if (!USERNAME_PATTERN.test(value)) {
      setUsernameStatus('invalid');
      setUsernameMessage('Use 3-24 lowercase letters, numbers, dots or underscores.');
      return;
    }
    if (value === (initial.username || '').toLowerCase()) {
      setUsernameStatus('idle');
      setUsernameMessage('');
      return;
    }
    setUsernameStatus('checking');
    setUsernameMessage('Checking availability...');
    const timer = window.setTimeout(async () => {
      try {
        const result = await ApiClient.checkUsername(value);
        if (seq !== usernameCheckSeq.current) return;
        if (result.available) {
          setUsernameStatus('available');
          setUsernameMessage(`@${result.username} is available.`);
        } else {
          setUsernameStatus('taken');
          setUsernameMessage(`@${result.username} is already taken.`);
        }
      } catch (err: any) {
        if (seq !== usernameCheckSeq.current) return;
        setUsernameStatus('error');
        setUsernameMessage(err?.message || 'Could not check that username right now.');
      }
    }, 420);
    return () => window.clearTimeout(timer);
  }, [username, initial.username]);

  function replaceAvatarPreview(url: string | null) {
    if (avatarObjectUrlRef.current) {
      URL.revokeObjectURL(avatarObjectUrlRef.current);
      avatarObjectUrlRef.current = null;
    }
    if (url && url.startsWith('blob:')) avatarObjectUrlRef.current = url;
    setAvatarPreview(url);
  }

  function replaceCoverPreview(url: string | null) {
    if (coverObjectUrlRef.current) {
      URL.revokeObjectURL(coverObjectUrlRef.current);
      coverObjectUrlRef.current = null;
    }
    if (url && url.startsWith('blob:')) coverObjectUrlRef.current = url;
    setCoverPreview(url);
  }

  function handlePickFile(kind: 'avatar' | 'cover', file: File | null | undefined) {
    setError(null);
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setCropTarget({ kind, file });
  }

  function handleCropConfirm(kind: 'avatar' | 'cover', blob: Blob, previewUrl: string) {
    const fileName = kind === 'avatar' ? 'profile-photo.jpg' : 'cover-photo.jpg';
    const cropped = new File([blob], fileName, { type: 'image/jpeg' });
    if (kind === 'avatar') {
      setAvatarFile(cropped);
      setAvatarRemoved(false);
      replaceAvatarPreview(previewUrl);
    } else {
      setCoverFile(cropped);
      setCoverRemoved(false);
      replaceCoverPreview(previewUrl);
    }
    setCropTarget(null);
  }

  function handleRemoveImage(kind: 'avatar' | 'cover') {
    if (saving) return;
    if (kind === 'avatar') {
      if (avatarFile) {
        // Discard the unsaved crop and fall back to the currently saved photo.
        setAvatarFile(null);
        replaceAvatarPreview(initial.avatarUrl);
        return;
      }
      setAvatarRemoved(true);
      replaceAvatarPreview(null);
    } else {
      if (coverFile) {
        setCoverFile(null);
        replaceCoverPreview(initial.coverUrl);
        return;
      }
      setCoverRemoved(true);
      replaceCoverPreview(null);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError('Display name cannot be empty.');
      return;
    }
    if (trimmedName.length > 40) {
      setError('Display name must be 40 characters or fewer.');
      return;
    }
    const normalizedUsername = username.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setError('Username must be 3-24 characters using lowercase letters, numbers, dots or underscores.');
      return;
    }
    if (usernameStatus === 'taken') {
      setError('That username is already taken. Choose another one.');
      return;
    }
    if (bio.trim().length > 150) {
      setError('Bio must be 150 characters or fewer.');
      return;
    }
    if (location.trim().length > 80) {
      setError('Location must be 80 characters or fewer.');
      return;
    }
    const normalizedWebsite = normalizeWebsiteInput(website);
    if (website.trim() && !normalizedWebsite) {
      setError('Website must be a valid URL, such as https://yourname.com.');
      return;
    }
    const birthError = dobError(dob);
    if (birthError) {
      setError(birthError);
      return;
    }

    setSaving(true);
    const uploadedMediaIds: string[] = [];
    const uploadedFromThisSave: string[] = [];
    try {
      let avatarMediaId: string | null = null;
      let coverMediaId: string | null = null;

      if (avatarFile) {
        setSavingLabel('Uploading profile photo...');
        setUploadProgress(0);
        const result = await uploadFileDirect(
          {
            scope: 'profile',
            category: 'image',
            fileName: avatarFile.name,
            contentType: avatarFile.type || 'image/jpeg',
            size: avatarFile.size,
          },
          avatarFile,
          undefined,
          setUploadProgress
        );
        avatarMediaId = result.media.id;
        uploadedMediaIds.push(avatarMediaId);
        uploadedFromThisSave.push(avatarMediaId);
      }

      if (coverFile) {
        setSavingLabel('Uploading cover image...');
        setUploadProgress(0);
        const result = await uploadFileDirect(
          {
            scope: 'cover',
            category: 'image',
            fileName: coverFile.name,
            contentType: coverFile.type || 'image/jpeg',
            size: coverFile.size,
          },
          coverFile,
          undefined,
          setUploadProgress
        );
        coverMediaId = result.media.id;
        uploadedMediaIds.push(coverMediaId);
        uploadedFromThisSave.push(coverMediaId);
      }

      setSavingLabel('Saving profile changes...');
      setUploadProgress(null);

      const patch: UpdateProfileInput = {
        display_name: trimmedName,
        username: normalizedUsername,
        bio: bio.trim(),
        gender: gender || null,
        date_of_birth: dob || null,
        location: location.trim(),
        website: normalizedWebsite,
        show_gender: showGender,
        show_age: showAge,
      };
      if (avatarFile && avatarMediaId) {
        patch.avatarMediaId = avatarMediaId;
      } else if (avatarRemoved) {
        patch.avatarMediaId = null;
        patch.avatar_url = null;
      }
      if (coverFile && coverMediaId) {
        patch.coverMediaId = coverMediaId;
      } else if (coverRemoved) {
        patch.coverMediaId = null;
      }

      const updated = await updateProfile(patch);
      navigate(`/profile/${updated.id}`, {
        replace: true,
        state: { toast: 'Profile updated successfully.' },
      });
    } catch (err: any) {
      // Only remove uploads made in this attempt when the server definitely
      // rejected the save; a network failure could have persisted them.
      if (uploadedFromThisSave.length > 0 && typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
        void Promise.allSettled(uploadedFromThisSave.map((mediaId) => ApiClient.deleteMedia(mediaId)));
      }
      if (uploadedMediaIds.length > 0 && typeof err?.status !== 'number') {
        // Network failures during upload itself leave pending media to the
        // server's stale-upload cleanup. Nothing else is safe to delete here.
      }
      setError(err?.message || 'Could not save your profile. Please try again.');
      setSaving(false);
      setSavingLabel('');
      setUploadProgress(null);
    }
  }

  function handleCancel() {
    if (saving) return;
    if (profile?.id) navigate(`/profile/${profile.id}`);
    else navigate(-1);
  }

  if (!profile) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-3xl items-center justify-center px-4">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }

  const usernameTone =
    usernameStatus === 'available'
      ? 'text-emerald-300'
      : usernameStatus === 'taken' || usernameStatus === 'invalid' || usernameStatus === 'error'
        ? 'text-red-300'
        : 'text-white/40';

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      <button
        type="button"
        onClick={handleCancel}
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white/65 transition hover:border-white/25 hover:text-white disabled:opacity-40"
      >
        <ArrowLeft size={15} />
        Back to profile
      </button>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Edit profile</h1>
          <p className="mt-1 text-sm text-white/45">
            Tune how you appear on Mingloo. Changes are saved to your account.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-white/45">
          <AtSign size={12} />
          {profile.username ? `@${profile.username}` : 'Set your handle'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5" noValidate>
        {/* Cover + avatar */}
        <section className="profile-hero-card overflow-hidden rounded-3xl border border-white/10 bg-surface-dark/70">
          <div className="profile-cover relative h-36 w-full overflow-hidden bg-gradient-to-r from-primary/35 via-fuchsia-500/20 to-accent/30 sm:h-48">
            {coverPreview ? (
              <img src={coverPreview} alt="Profile cover preview" className="h-full w-full object-cover" />
            ) : (
              <div className="profile-cover-fallback flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_20%_20%,rgba(168,85,247,0.4),transparent_55%),radial-gradient(circle_at_80%_60%,rgba(236,72,153,0.35),transparent_55%)]">
                <div className="flex items-center gap-2 text-xs text-white/45">
                  <ImageIcon size={15} /> No cover image yet
                </div>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/10" />
            <div className="absolute bottom-3 right-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/75 disabled:opacity-40"
              >
                <Camera size={14} />
                {coverPreview ? 'Change cover' : 'Add cover'}
              </button>
              {coverPreview && (
                <button
                  type="button"
                  onClick={() => handleRemoveImage('cover')}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-400/25 bg-black/55 px-3 py-2 text-xs font-medium text-red-200 backdrop-blur transition hover:bg-red-500/20 disabled:opacity-40"
                  aria-label="Remove cover image"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif"
              className="sr-only"
              aria-label="Choose cover image"
              onChange={(event) => {
                handlePickFile('cover', event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-col gap-4 px-4 pb-5 sm:flex-row sm:items-end sm:px-6">
            <div className="-mt-12 sm:-mt-16">
              <div className="relative inline-block">
                <UserAvatar
                  name={displayName || profile.display_name}
                  avatarUrl={avatarPreview}
                  seed={profile.id}
                  size="2xl"
                  className="ring-4 ring-surface-dark"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={saving}
                  className="absolute bottom-1 right-1 rounded-full border-2 border-surface-dark bg-gradient-to-r from-primary to-accent p-2.5 text-white shadow-lg transition hover:opacity-95 disabled:opacity-40"
                  aria-label="Change profile picture"
                  title="Change profile picture"
                >
                  <Camera size={15} />
                </button>
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif"
                className="sr-only"
                aria-label="Choose profile picture"
                onChange={(event) => {
                  handlePickFile('avatar', event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
            <div className="flex-1 sm:pb-1">
              <p className="text-xs uppercase tracking-[0.18em] text-white/35">Profile photo</p>
              <p className="mt-1 text-sm text-white/60">
                Square image, up to 5 MB. Drag, zoom and position it before saving.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/80 transition hover:border-primary/40 hover:text-white disabled:opacity-40"
                >
                  <Camera size={13} />
                  {avatarPreview ? 'Change photo' : 'Upload photo'}
                </button>
                {avatarPreview && (
                  <button
                    type="button"
                    onClick={() => handleRemoveImage('avatar')}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/55 transition hover:border-red-400/40 hover:text-red-200 disabled:opacity-40"
                  >
                    <Trash2 size={13} />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Basic info */}
        <section className="glass-panel p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <UserRound size={17} className="text-primary" />
            Basic information
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Display name</span>
              <input
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={40}
                required
                disabled={saving}
                className="glass-input mt-1.5 w-full text-sm disabled:opacity-60"
                placeholder="Your name"
              />
            </label>

            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Username</span>
              <div className="relative mt-1.5">
                <AtSign
                  size={15}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
                />
                <input
                  type="text"
                  value={username}
                  onChange={(event) =>
                    setUsername(event.target.value.toLowerCase().replace(/\s+/g, ''))
                  }
                  maxLength={24}
                  required
                  disabled={saving}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="glass-input w-full !pl-9 text-sm disabled:opacity-60"
                  placeholder="yourhandle"
                  aria-describedby="username-help"
                />
              </div>
              <p id="username-help" className={`mt-1.5 min-h-[16px] text-xs ${usernameTone}`}>
                {usernameStatus === 'checking' && (
                  <Loader2 size={11} className="mr-1 inline animate-spin" />
                )}
                {usernameMessage || '3-24 characters: lowercase letters, numbers, dots or underscores.'}
              </p>
            </label>

            <label className="block sm:col-span-2">
              <span className="flex items-center justify-between text-xs uppercase tracking-wider text-white/45">
                <span>Bio</span>
                <span className="normal-case tracking-normal text-white/35">{bio.length}/150</span>
              </span>
              <textarea
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={150}
                rows={3}
                disabled={saving}
                className="glass-input mt-1.5 w-full resize-none text-sm leading-relaxed disabled:opacity-60"
                placeholder="A little about you, what you're looking for, or your favorite things..."
              />
            </label>

            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Gender</span>
              <select
                value={gender}
                onChange={(event) =>
                  setGender(event.target.value as 'male' | 'female' | 'other' | '')
                }
                disabled={saving}
                className="glass-input mt-1.5 w-full text-sm disabled:opacity-60"
              >
                <option value="" className="bg-surface-dark">
                  Prefer not to say
                </option>
                <option value="female" className="bg-surface-dark">
                  Female
                </option>
                <option value="male" className="bg-surface-dark">
                  Male
                </option>
                <option value="other" className="bg-surface-dark">
                  Other
                </option>
              </select>
              <p className="mt-1.5 text-xs text-white/35">
                Female accounts earn coins from gifts. You control visibility below.
              </p>
            </label>

            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Date of birth</span>
              <div className="relative mt-1.5">
                <CalendarDays
                  size={15}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
                />
                <input
                  type="date"
                  value={dob}
                  onChange={(event) => setDob(event.target.value)}
                  disabled={saving}
                  className="glass-input w-full !pl-10 text-sm disabled:opacity-60"
                />
              </div>
              <p className="mt-1.5 text-xs text-white/35">
                Only your age can be shown, never your exact birth date.
              </p>
            </label>

            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Location</span>
              <div className="relative mt-1.5">
                <MapPin
                  size={15}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
                />
                <input
                  type="text"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  maxLength={80}
                  disabled={saving}
                  className="glass-input w-full !pl-10 text-sm disabled:opacity-60"
                  placeholder="City, Country"
                />
              </div>
            </label>

            <label className="block">
              <span className="text-xs uppercase tracking-wider text-white/45">Website</span>
              <div className="relative mt-1.5">
                <Globe
                  size={15}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
                />
                <input
                  type="url"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                  maxLength={2048}
                  disabled={saving}
                  className="glass-input w-full !pl-10 text-sm disabled:opacity-60"
                  placeholder="https://yourlink.com"
                />
              </div>
            </label>
          </div>
        </section>

        {/* Privacy */}
        <section className="glass-panel p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Eye size={17} className="text-primary" />
            Privacy controls
          </h2>
          <p className="mt-1 text-sm text-white/45">
            Choose what other members can see on your public profile.
          </p>
          <div className="mt-4 space-y-3">
            <button
              type="button"
              role="switch"
              aria-checked={showGender}
              disabled={saving}
              onClick={() => setShowGender((value) => !value)}
              className="flex w-full items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 text-left transition hover:border-white/20 disabled:opacity-60"
            >
              <span>
                <span className="block text-sm font-medium text-white/85">Show gender on profile</span>
                <span className="mt-0.5 block text-xs text-white/40">
                  When off, other members see your gender as private.
                </span>
              </span>
              <span
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  showGender ? 'bg-gradient-to-r from-primary to-accent' : 'bg-white/15'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#ffffff] shadow transition-all ${
                    showGender ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={showAge}
              disabled={saving}
              onClick={() => setShowAge((value) => !value)}
              className="flex w-full items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 text-left transition hover:border-white/20 disabled:opacity-60"
            >
              <span>
                <span className="flex items-center gap-1.5 text-sm font-medium text-white/85">
                  {showAge ? <Eye size={14} /> : <EyeOff size={14} />}
                  Show my age on profile
                </span>
                <span className="mt-0.5 block text-xs text-white/40">
                  Off by default. Only your age is shown when enabled, never your birth date.
                </span>
              </span>
              <span
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  showAge ? 'bg-gradient-to-r from-primary to-accent' : 'bg-white/15'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#ffffff] shadow transition-all ${
                    showAge ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </span>
            </button>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            <AlertCircle size={17} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saving && (
          <div className="rounded-2xl border border-primary/25 bg-primary/10 px-4 py-3">
            <div className="flex items-center gap-2 text-sm text-white/85">
              <Loader2 size={15} className="animate-spin text-primary" />
              <span>{savingLabel || 'Saving...'}</span>
              {uploadProgress !== null && <span className="ml-auto text-xs text-white/55">{uploadProgress}%</span>}
            </div>
            {uploadProgress !== null && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="rounded-full border border-white/12 px-5 py-2.5 text-sm font-medium text-white/70 transition hover:border-white/30 hover:text-white disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || usernameStatus === 'checking' || usernameStatus === 'taken' || usernameStatus === 'invalid'}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-45"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>

      {cropTarget && (
        <ImageCropModal
          file={cropTarget.file}
          aspect={cropTarget.kind === 'avatar' ? 1 : 3}
          title={cropTarget.kind === 'avatar' ? 'Crop profile photo' : 'Crop cover image'}
          cropShape={cropTarget.kind === 'avatar' ? 'circle' : 'rect'}
          outputWidth={cropTarget.kind === 'avatar' ? 720 : 1080}
          onCancel={() => setCropTarget(null)}
          onConfirm={(blob, previewUrl) => handleCropConfirm(cropTarget.kind, blob, previewUrl)}
        />
      )}
    </div>
  );
}
