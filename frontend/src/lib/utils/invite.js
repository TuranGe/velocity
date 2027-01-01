// The code sits behind the #, the part of an address that browsers keep to themselves:
// it reaches neither the server's logs nor the sites a visitor goes to next.
export function inviteLink(origin, code) {
  return `${origin}/join#${code}`;
}

/** The code in an invite link, or in what somebody typed. Empty if there is none. */
export function inviteCode(text) {
  const match = String(text ?? '').trim().toUpperCase().match(/^(?:\S*\/JOIN\/?(?:\?[^\s#]*)?#)?([A-Z0-9]{1,40})$/);
  return match ? match[1] : '';
}

/** The code of the invite page that is open at this address. Empty on any other page. */
export function openInvite({ pathname, hash }) {
  return /^\/join\/?$/.test(pathname) ? inviteCode(hash.slice(1)) : '';
}

const WAITING = 'velocity-pending-invite';

// Signing in with Discord leaves the site, and its phone app may come back in another tab.
// An invite that is open waits in the browser meanwhile, tied to that one sign-in.
export function keepInvite(storage, code, state) {
  if (code && state) storage.setItem(WAITING, JSON.stringify({ code, state }));
  else storage.removeItem(WAITING);
}

/** The invite that waited for this sign-in. It can be taken once. */
export function takeInvite(storage, state) {
  const waiting = storage.getItem(WAITING);
  storage.removeItem(WAITING);
  try {
    const invite = JSON.parse(waiting);
    return state && invite.state === state ? inviteCode(invite.code) : '';
  } catch {
    return '';
  }
}
