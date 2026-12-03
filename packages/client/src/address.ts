/**
 * The app's routes, kept in the address after `#` so that the client stays a static page (phase 7B).
 *
 *   #/                         the library (or, on a server serving one file, the world)
 *   #/new                      a new world
 *   #/trash                    the trash
 *   #/worlds/world-3/edit      editing a world
 *   #/world                    the open world's map
 *   #/world/settlement-641     the map with a settlement chosen
 *   #/world/settlement-641/city   its town
 *
 * Addresses from before the app, `#settlement-641` and `#settlement-641/city`, mean the world's.
 */

export type Route =
  | { screen: 'home' }
  | { screen: 'new' }
  | { screen: 'trash' }
  | { screen: 'edit'; worldId: string }
  /** `address` is what follows `#/world/`: a settlement ID, maybe with `/city`, or nothing. */
  | { screen: 'world'; address: string }
  | { screen: 'unknown'; hash: string };

const WORLD = '/world';

/** The route an address after `#` stands for. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '');
  if (path === '' || path === '/') return { screen: 'home' };
  if (path === '/new') return { screen: 'new' };
  if (path === '/trash') return { screen: 'trash' };
  const edit = /^\/worlds\/(world-\d+)\/edit$/.exec(path);
  if (edit) return { screen: 'edit', worldId: edit[1]! };
  if (path === WORLD) return { screen: 'world', address: '' };
  if (path.startsWith(`${WORLD}/`)) return { screen: 'world', address: path.slice(WORLD.length + 1) };
  // The world's own addresses, as they were before the app.
  if (!path.startsWith('/')) return { screen: 'world', address: path };
  return { screen: 'unknown', hash: path };
}

/** The address after `#` of a route, in its current form. */
export function routeHash(route: Route): string {
  switch (route.screen) {
    case 'home':
      return '#/';
    case 'new':
      return '#/new';
    case 'trash':
      return '#/trash';
    case 'edit':
      return `#/worlds/${route.worldId}/edit`;
    case 'world':
      return route.address === '' ? `#${WORLD}` : `#${WORLD}/${route.address}`;
    case 'unknown':
      return `#${route.hash}`;
  }
}

/** The world view's own address, read from the page's: a settlement ID, maybe with `/city`, or nothing. */
export function worldAddress(): string {
  const route = parseRoute(location.hash);
  return route.screen === 'world' ? route.address : '';
}

/** Goes to an address of the world view, as a step the back button returns from. */
export function goToWorldAddress(address: string): void {
  location.hash = routeHash({ screen: 'world', address });
}

/** Puts an address of the world view in place of the present one, without a step back. */
export function replaceWorldAddress(address: string): void {
  history.replaceState(null, '', routeHash({ screen: 'world', address }));
}
