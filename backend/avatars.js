import { HttpError } from './http.js';

const MAX_AVATAR_BYTES = 150 * 1024;

const ALLOWED_IMAGE_HOSTS = [
  'cdn.discordapp.com',
  'lh3.googleusercontent.com',
  'api.dicebear.com',
  'avatars.githubusercontent.com',
  'pbs.twimg.com',
];

export function isAllowedImageUrl(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && ALLOWED_IMAGE_HOSTS.some((h) => hostname === h || hostname.endsWith('.' + h));
  } catch { return false; }
}

// The type comes from the bytes themselves, never from what the client claims.
function sniffMime(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Turns a data: URL into { mime, data }, or throws a 400. */
export function parseAvatar(dataUrl) {
  const match = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  const data = match && Buffer.from(match[1], 'base64');
  const mime = data && sniffMime(data);
  if (!mime) throw new HttpError(400, 'Profile photo must be a PNG, JPEG or WebP image');
  if (data.length > MAX_AVATAR_BYTES) throw new HttpError(400, 'Profile photo is too large');
  return { mime, data };
}

/** Statements that store an avatar and point the user at its versioned address. */
export function saveAvatarStatements(userId, { mime, data }) {
  return [
    [`INSERT INTO user_avatars (user_id, mime, data) VALUES (?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime, data=excluded.data`, [userId, mime, data]],
    ['UPDATE users SET profile_image=? WHERE id=?', [`/api/users/${userId}/avatar?v=${Date.now().toString(36)}`, userId]],
  ];
}
