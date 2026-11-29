/**
 * The open world: the world view of before phase 7B, mounted as it is. It is built again when another world is
 * opened or this one is edited, and taken down, with everything it started, when the screen is left.
 */
import { useEffect, useRef } from 'react';
import { mountWorldView } from '../world-view.ts';

export function WorldScreen({ worldKey }: { worldKey: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => mountWorldView(host.current!), [worldKey]);
  return <div ref={host} className="world-view" />;
}
