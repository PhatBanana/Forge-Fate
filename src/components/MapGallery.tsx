import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { SavedDungeon } from '../dungeons';
import { corridorSquares, dungeonFrom } from '../engine/dungeon';

function MapThumbnail({ map }: { map: SavedDungeon['map'] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const plan = dungeonFrom(map.mapSeed, map.mapSize, map.mapRooms, map.layout);
    const rooms = plan.rooms.filter((room) => !room.hidden && room.x < plan.width);
    const paths = plan.corridors.flatMap(corridorSquares).filter(({ x }) => x < plan.width);
    const painted = Object.entries(map.terrain ?? {}).flatMap(([key, kind]) => {
      const [x, y] = key.split(',').map(Number);
      return x < plan.width && ['floor', 'planks', 'earth', 'grass', 'water'].includes(kind)
        ? [{ x, y, kind }]
        : [];
    });
    const areas = [...rooms, ...[...paths, ...painted].map((point) => ({ ...point, w: 1, h: 1 }))];
    ctx.fillStyle = '#212326';
    ctx.fillRect(0, 0, 240, 120);
    if (!areas.length) return;
    const left = Math.min(...areas.map(({ x }) => x));
    const right = Math.max(...areas.map(({ x, w }) => x + w));
    const top = Math.min(...areas.map(({ y }) => y));
    const bottom = Math.max(...areas.map(({ y, h }) => y + h));
    const scale = Math.min(216 / (right - left), 96 / (bottom - top), 16);
    const draw = (x: number, y: number, w: number, h: number) =>
      ctx.fillRect(120 + (x - (left + right) / 2) * scale, 60 + (y - (top + bottom) / 2) * scale, w * scale, h * scale);
    ctx.fillStyle = '#a69e8e';
    for (const { x, y, w, h } of areas) draw(x, y, w, h);
    for (const { x, y, kind } of painted) {
      ctx.fillStyle = kind === 'water' ? '#6592a8' : kind === 'grass' ? '#7e9365' : '#bc9d75';
      draw(x, y, 1, 1);
    }
  }, [map]);
  return <canvas ref={canvas} width={240} height={120} aria-hidden="true" />;
}

interface GalleryProps {
  maps: SavedDungeon[];
  onUse?: (map: SavedDungeon, delve?: boolean) => void;
  onEdit?: (map: SavedDungeon) => void;
  renderManage?: (map: SavedDungeon) => ReactNode;
}

export function MapGallery({ maps, onUse, onEdit, renderManage }: GalleryProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const detail = maps.find((map) => map.id === picked);
  return detail ? (
    <div className="map-detail">
      <button className="btn btn-sm" onClick={() => setPicked(null)}>All maps</button>
      <MapThumbnail map={detail.map} />
      <h3>{detail.name}</h3>
      <div className="map-gallery-actions">
        {onUse && <button className="btn btn-primary" onClick={() => onUse(detail)}>Use map</button>}
        {onUse && <button className="btn" onClick={() => onUse(detail, true)}>Begin delve</button>}
        {onEdit && <button className="btn" onClick={() => onEdit(detail)}>Edit a copy</button>}
        {renderManage?.(detail)}
      </div>
    </div>
  ) : (
    <ul className="map-gallery">
      {maps.map((map) => (
        <li key={map.id}>
          <button className="map-gallery-card" onClick={() => setPicked(map.id)}>
            <MapThumbnail map={map.map} />
            <strong>{map.name}</strong>
            <small>{map.id.startsWith('starter:') ? 'Starter map' : 'Saved map'}</small>
          </button>
          {onUse && (
            <button className="btn btn-sm btn-primary" aria-label={`Use map: ${map.name}`} onClick={() => onUse(map)}>
              Use map
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function MapPicker({ onClose, ...props }: GalleryProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    if (typeof sheet.showModal === 'function') sheet.showModal();
    else sheet.setAttribute('open', '');
  }, []);
  return (
    <dialog ref={dialog} className="map-picker" aria-labelledby="map-picker-title" onCancel={onClose}>
      <header>
        <h2 id="map-picker-title">Choose a map</h2>
        <button className="btn btn-sm" onClick={onClose}>Close</button>
      </header>
      <MapGallery {...props} />
    </dialog>
  );
}
