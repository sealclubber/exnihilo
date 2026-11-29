/**
 * The route in the page's address, as React state: the screen re-renders when the address after `#` changes. An
 * address from before the app is put in its current form at once, without a step back.
 */
import { useEffect, useState } from 'react';
import { type Route, parseRoute, routeHash } from '../address.ts';

function current(): Route {
  const route = parseRoute(location.hash);
  const hash = routeHash(route);
  if (location.hash !== hash && !(hash === '#/' && location.hash === '')) history.replaceState(null, '', hash);
  return route;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const changed = () => setRoute(current());
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return route;
}

/** Goes to a route, as a step the back button returns from. */
export function go(route: Route): void {
  location.hash = routeHash(route);
}
