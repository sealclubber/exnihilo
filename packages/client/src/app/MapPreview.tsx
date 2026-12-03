/** A map drawn once to fit its box, with the world map's own drawing, for looking at a draft before keeping it. */
import { useEffect, useRef } from 'react';
import type { MapGeometry } from '@worldsim/core';
import { buildScene, draw } from '../render.ts';
import { fitView } from '../view.ts';

export function MapPreview({ map }: { map: MapGeometry }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const scene = buildScene(map);
    const paint = () => {
      const element = canvas.current;
      const holder = box.current;
      if (!element || !holder) return;
      const ratio = window.devicePixelRatio || 1;
      const width = holder.clientWidth;
      const height = holder.clientHeight;
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      const ctx = element.getContext('2d');
      if (!ctx || width === 0) return;
      draw(ctx, scene, fitView(map.width, map.height, width, height), { width, height, pixelRatio: ratio, zoom: 1 });
    };
    paint();
    const resizes = new ResizeObserver(paint);
    resizes.observe(box.current!);
    return () => resizes.disconnect();
  }, [map]);
  return (
    <div ref={box} className="map-preview">
      <canvas ref={canvas} aria-label="Preview of the new world's map" />
    </div>
  );
}
