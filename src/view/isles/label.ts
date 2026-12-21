// Attack / health tag floating by a piece: two big coloured discs, so the
// numbers read at phone size. Redrawn only when a value changes.
import * as THREE from 'three';

export interface LabelValues {
  /** Omitted for structures and gods. */
  atk?: number;
  buffed?: boolean;
  hp: number;
  maxHp: number;
  taunt?: boolean;
}

export interface Label {
  sprite: THREE.Sprite;
  draw(values: LabelValues): void;
  /** Keeps tags from ballooning up close; `zoom` = distance / home distance. */
  fit(zoom: number): void;
  dispose(): void;
}

const W = 224;
const H = 104;

export function createLabel(ownerHex: number, size = 1): Label {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 20;
  const owner = `#${ownerHex.toString(16).padStart(6, '0')}`;
  let shown = '';

  const disc = (x: number, fill: string, text: string, ink: string): void => {
    g.beginPath();
    g.arc(x, H / 2, 40, 0, Math.PI * 2);
    g.fillStyle = '#2b2118';
    g.fill();
    g.beginPath();
    g.arc(x, H / 2, 36, 0, Math.PI * 2);
    g.fillStyle = owner;
    g.fill();
    g.beginPath();
    g.arc(x, H / 2, 29, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.font = `900 ${text.length > 1 ? 40 : 48}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = '#2b2118';
    g.strokeText(text, x, H / 2 + 3);
    g.fillStyle = ink;
    g.fillText(text, x, H / 2 + 3);
  };

  const fit = (zoom: number): void => {
    const s = 0.52 * size * Math.min(1.2, zoom ** 0.75);
    sprite.scale.set((W / H) * s, s, 1);
  };
  fit(1);

  return {
    sprite,
    fit,
    draw(v) {
      const key = JSON.stringify(v);
      if (key === shown) return;
      shown = key;
      g.clearRect(0, 0, W, H);
      const single = v.atk === undefined;
      if (v.taunt) {
        // Guard bar joining the two discs.
        g.fillStyle = '#2b2118';
        g.fillRect(54, 34, W - 108, 36);
        g.fillStyle = '#d9e2ea';
        g.fillRect(54, 39, W - 108, 26);
      }
      if (!single) disc(46, '#c9852b', String(v.atk), v.buffed ? '#fff07a' : '#ffffff');
      disc(single ? W / 2 : W - 46, '#c8382e', String(v.hp), v.hp < v.maxHp ? '#ffc2b0' : '#ffffff');
      map.needsUpdate = true;
    },
    dispose() {
      map.dispose();
      material.dispose();
    },
  };
}
