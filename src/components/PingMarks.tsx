import type { Square } from '../encounter';
import type { MapPing } from './mapContract';

/**
 * §172: a ring on each square being pointed at, and who is pointing. The
 * spreading ring is the stylesheet's, and only for those who take movement.
 */
export function PingMarks({
  pings,
  centre,
  rx,
  ry,
}: {
  pings: MapPing[] | undefined;
  /** Where a square's middle is drawn. */
  centre: (at: Square) => { x: number; y: number };
  rx: number;
  ry: number;
}) {
  return pings?.map((ping) => {
    const { x, y } = centre(ping.at);
    return (
      <g key={ping.id} className="dmap-ping" data-at={`${ping.at.x},${ping.at.y}`} pointerEvents="none">
        <ellipse className="dmap-ping-wave" cx={x} cy={y} rx={rx} ry={ry} />
        <ellipse className="dmap-ping-ring" cx={x} cy={y} rx={rx} ry={ry} />
        <text x={x} y={y - ry - 2} textAnchor="middle">
          {ping.by}
        </text>
      </g>
    );
  });
}
