import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteCode, inviteLink, keepInvite, openInvite, takeInvite } from '../src/lib/utils/invite.js';

const site = 'https://velocity.example';

function storage() {
  const items = new Map();
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key),
    items
  };
}

test('an invite link gives its code back', () => {
  for (const code of ['AB12C', 'K7M2QX9PRT4W']) assert.equal(inviteCode(inviteLink(site, code)), code);
});

test('the code of a link stays out of what is sent to the server', () => {
  const { pathname, search, hash } = new URL(inviteLink(site, 'AB12C'));
  assert.deepEqual([pathname, search, hash], ['/join', '', '#AB12C']);
});

test('codes and links work the way people paste them', () => {
  for (const text of ['ab12c', '  AB12C\n', 'velocity.example/join#ab12c', `${site}/join/#AB12C`, `${site}/join?fbclid=x1#AB12C`])
    assert.equal(inviteCode(text), 'AB12C', text);
});

test('anything else is not a code', () => {
  for (const text of ['', ' ', null, undefined, '#', `${site}/join`, `${site}/join#`, `${site}/teams#AB12C`, `${site}/joined#AB12C`, 'AB 12C', 'AB-12',
    `${site}/join#<img src=x>`, `${site}/join#AB12C/../x`, 'javascript:alert(1)', 'A'.repeat(41)])
    assert.equal(inviteCode(text), '', String(text));
});

test('only the invite page has an open invite', () => {
  const at = path => openInvite(new URL(site + path));
  for (const path of ['/join#AB12C', '/join/#ab12c', '/join?fbclid=x1#AB12C']) assert.equal(at(path), 'AB12C', path);
  for (const path of ['/', '/join', '/join#', '/teams#AB12C', '/teams?next=/join#AB12C', '/teams#/join#AB12C', '/profile/join#AB12C', '//join#AB12C'])
    assert.equal(at(path), '', path);
});

test('an invite waits for one Discord sign-in', () => {
  const tab = storage();
  keepInvite(tab, 'AB12C', 'state-1');
  assert.equal(takeInvite(tab, 'state-1'), 'AB12C');
  assert.equal(takeInvite(tab, 'state-1'), '');
});

test('another sign-in does not get the invite, and it is gone afterwards', () => {
  for (const state of ['state-2', '', null, undefined]) {
    const tab = storage();
    keepInvite(tab, 'AB12C', 'state-1');
    assert.equal(takeInvite(tab, state), '');
    assert.equal(tab.items.size, 0);
  }
});

test('a sign-in without an invite removes the one of an earlier attempt', () => {
  const tab = storage();
  keepInvite(tab, 'AB12C', 'state-1');
  keepInvite(tab, '', 'state-2');
  assert.equal(tab.items.size, 0);
});

test('a damaged note is ignored', () => {
  for (const note of ['', 'null', '{', '[]', '"AB12C"', '{"state":"s"}', '{"state":"s","code":"//evil.test"}', '{"state":"s","code":{}}']) {
    const tab = storage();
    tab.setItem('velocity-pending-invite', note);
    assert.equal(takeInvite(tab, 's'), '', note);
  }
});
