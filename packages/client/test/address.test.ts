/** Phase 7B: the app's routes, in the address after `#`, and the world view's addresses of before the app. */
import { describe, expect, it } from 'vitest';
import { type Route, parseRoute, routeHash } from '../src/address.ts';

describe('routes', () => {
  it.each<[string, Route]>([
    ['', { screen: 'home' }],
    ['#', { screen: 'home' }],
    ['#/', { screen: 'home' }],
    ['#/new', { screen: 'new' }],
    ['#/trash', { screen: 'trash' }],
    ['#/worlds/world-3/edit', { screen: 'edit', worldId: 'world-3' }],
    ['#/world', { screen: 'world', address: '' }],
    ['#/world/settlement-641', { screen: 'world', address: 'settlement-641' }],
    ['#/world/settlement-641/city', { screen: 'world', address: 'settlement-641/city' }],
    ['#/nowhere', { screen: 'unknown', hash: '/nowhere' }],
    ['#/worlds/../edit', { screen: 'unknown', hash: '/worlds/../edit' }],
  ])('reads %s', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
  });

  it('reads the addresses of before the app as the world view\'s, and writes them in the current form', () => {
    expect(parseRoute('#settlement-641')).toEqual({ screen: 'world', address: 'settlement-641' });
    expect(routeHash(parseRoute('#settlement-641/city'))).toBe('#/world/settlement-641/city');
  });

  it('writes each route as it reads it', () => {
    for (const hash of ['#/', '#/new', '#/trash', '#/worlds/world-12/edit', '#/world', '#/world/settlement-1', '#/world/settlement-1/city']) {
      expect(routeHash(parseRoute(hash))).toBe(hash);
    }
  });
});
