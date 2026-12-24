import { CanvasTexture, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial } from 'three';

/** §171: words that float over the board and always face the reader. */

export interface LabelLine {
  text: string;
  colour?: string;
  /** Behind the words. Left out, the words stand alone with a dark edge. */
  plate?: string;
  edge?: string;
  /** Next to the ordinary size of one. */
  size?: number;
  picture?: CanvasImageSource;
}

const LINE = 44;
const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';

/** A sprite whose height is in lines; `fitLabel` gives it a size on screen. */
export function label(lines: LabelLine[]): Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const material = new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const sprite = new Sprite(material);
  // Its foot, not its middle, sits on the point it is given.
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 20;
  if (!ctx) return sprite;

  const font = (line: LabelLine) => `700 ${Math.round(26 * (line.size ?? 1))}px ${FONT}`;
  const tall = (line: LabelLine) => Math.round(LINE * (line.size ?? 1) * (line.picture ? 1.6 : 1));
  const wide = (line: LabelLine) => {
    ctx.font = font(line);
    return line.picture ? tall(line) : Math.max(tall(line), Math.ceil(ctx.measureText(line.text).width) + 22);
  };
  canvas.width = Math.max(...lines.map(wide)) + 4;
  canvas.height = lines.reduce((sum, line) => sum + tall(line), 0) + 4;
  let y = 2;
  for (const line of lines) {
    const h = tall(line);
    const w = wide(line);
    const x = (canvas.width - w) / 2;
    ctx.beginPath();
    ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, h / 2);
    if (line.plate) {
      ctx.fillStyle = line.plate;
      ctx.fill();
    }
    if (line.picture) {
      ctx.save();
      ctx.clip();
      ctx.drawImage(line.picture, x, y, w, h);
      ctx.restore();
    }
    if (line.edge) {
      ctx.strokeStyle = line.edge;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (!line.picture) {
      ctx.font = font(line);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (!line.plate) {
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(12,10,8,0.9)';
        ctx.strokeText(line.text, canvas.width / 2, y + h / 2 + 1);
      }
      ctx.fillStyle = line.colour ?? '#f7efdf';
      ctx.fillText(line.text, canvas.width / 2, y + h / 2 + 1);
    }
    y += h;
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  material.map = texture;
  sprite.userData = { lines: canvas.height / LINE, aspect: canvas.width / canvas.height };
  return sprite;
}

/** Give a label its size: `line` is how tall one line is, in squares. */
export function fitLabel(sprite: Sprite, line: number) {
  const tall = line * ((sprite.userData.lines as number) ?? 1);
  sprite.scale.set(tall * ((sprite.userData.aspect as number) ?? 1), tall, 1);
}

export function dropLabel(sprite: Sprite) {
  sprite.removeFromParent();
  sprite.material.map?.dispose();
  sprite.material.dispose();
}
