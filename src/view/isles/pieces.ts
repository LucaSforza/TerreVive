// Creatures and structures: diffed against the previous state, so a move,
// an attack, damage or a death is animated from what changed.
import * as THREE from 'three';
import { cardArtUrl } from '../../cardart';
import { CARD_BY_ID } from '../../model/cards';
import { effectiveAtk, GOD_POS, type Creature, type GameState } from '../../model/engine';
import { easeBack, easeInOut, easeOut, lerp, type Motion } from './animate';
import { loadFigure, type Figure } from './assets';
import { cellKey, cellPos, TOP_Y, type Point } from './grid';
import { createLabel, type Label } from './label';
import { paintMaterial, type PaintMaterial } from './materials';
import type { Stage } from './renderer';
import { landGlow } from './board';
import { OWNER_HEX } from './theme';

const BASE_H = 0.07;
/** Moment of an attack tween at which the blow lands (seconds). */
const IMPACT = 0.2;
const MAX_PIECES = 63;

interface Piece {
  uid: number;
  defId: string;
  owner: number;
  col: number;
  row: number;
  hp: number;
  attacksLeft: number;
  ready: boolean;
  flying: boolean;
  phase: number;
  /** Ground position of the base; the figure adds `lunge` and hover. */
  pos: THREE.Vector3;
  lunge: THREE.Vector3;
  scale: number;
  figure: THREE.Group;
  height: number;
  material: PaintMaterial;
  wings: Array<{ mesh: THREE.Mesh; side: number }>;
  tail: THREE.Mesh | null;
  label: Label;
  bubble: THREE.Mesh;
}

export interface PickTarget {
  col: number;
  row: number;
  x: number;
  z: number;
  top: number;
}

export interface Pieces {
  sync(state: GameState, first: boolean): { godsHit: Array<{ owner: number; delay: number }> };
  pickTargets(): PickTarget[];
  dispose(): void;
}

/** Round base for player 0, diamond for player 1 (readable without colour). */
function baseGeometry(owner: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.5, 0.56, BASE_H, owner === 0 ? 24 : 4).toNonIndexed();
  if (owner === 1) g.scale(1.14, 1, 1.14);
  g.translate(0, BASE_H / 2, 0);
  g.computeVertexNormals();
  return g;
}

export function createPieces(stage: Stage, motion: Motion): Pieces {
  const { scene } = stage;
  const pieces = new Map<number, Piece>();
  let prevGodHp: number[] | null = null;
  let disposed = false;

  // Bases and "can act" rings are instanced: one draw call each.
  const bases = [0, 1].map((owner) => {
    const mesh = new THREE.InstancedMesh(
      baseGeometry(owner), new THREE.MeshLambertMaterial({ color: OWNER_HEX[owner] }), MAX_PIECES,
    );
    mesh.receiveShadow = true;
    return mesh;
  });
  const ringGeometry = new THREE.RingGeometry(0.6, 0.7, 28).rotateX(-Math.PI / 2);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, depthWrite: false });
  const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, MAX_PIECES);
  rings.renderOrder = 4;
  for (const mesh of [...bases, rings]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
  }
  const bubbleGeometry = new THREE.IcosahedronGeometry(0.62, 2);
  const bubbleMaterial = new THREE.MeshBasicMaterial({
    color: 0x9fe4ff, transparent: true, opacity: 0.26, depthWrite: false,
  });
  const matrix = new THREE.Matrix4();

  // Merged figures, shared by every copy of a card on the same side.
  const figures = new Map<string, Promise<Figure | null>>();
  const figureOf = (defId: string, owner: number): Promise<Figure | null> => {
    const key = `${defId}:${owner}`;
    let pending = figures.get(key);
    if (!pending) figures.set(key, (pending = loadFigure(defId, owner)));
    return pending;
  };

  /** Card-art standee shown until (or instead of) the 3D figure. */
  function standee(piece: Piece): void {
    const url = cardArtUrl(piece.defId);
    if (!url) return;
    const image = new Image();
    image.onload = () => {
      if (disposed || piece.figure.children.length > 0) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const g = canvas.getContext('2d')!;
      g.beginPath();
      g.arc(64, 64, 62, 0, Math.PI * 2);
      g.clip();
      g.drawImage(image, 0, image.height * 0.06, image.width, image.width, 0, 0, 128, 128);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
      sprite.position.y = 0.55;
      piece.figure.add(sprite);
      stage.invalidate();
    };
    image.src = url;
  }

  function dropStandee(piece: Piece): void {
    for (const child of [...piece.figure.children]) {
      if (child instanceof THREE.Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
        piece.figure.remove(child);
      }
    }
  }

  function dress(piece: Piece): void {
    let settled = false;
    void figureOf(piece.defId, piece.owner).then((model) => {
      settled = true;
      if (disposed || !model) {
        if (!disposed) standee(piece);
        return;
      }
      dropStandee(piece);
      const part = (geometry: THREE.BufferGeometry): THREE.Mesh => {
        const mesh = new THREE.Mesh(geometry, piece.material);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.scale.setScalar(model.scale);
        piece.figure.add(mesh);
        return mesh;
      };
      part(model.body);
      for (const { kind, pivot, geometry } of model.parts) {
        const mesh = part(geometry);
        mesh.position.copy(pivot).multiplyScalar(model.scale);
        if (kind === 'tail') piece.tail = mesh;
        else piece.wings.push({ mesh, side: pivot.x < 0 ? -1 : 1 });
      }
      piece.height = model.height;
      piece.bubble.scale.setScalar(Math.max(1, model.height * 0.85));
      stage.invalidate(true);
    });
    // Only show the stand-in when the model is not already in memory.
    window.setTimeout(() => {
      if (!settled && !disposed) standee(piece);
    }, 250);
  }

  function groundY(state: GameState, col: number, row: number): number {
    const cell = state.cells.find((c) => c.col === col && c.row === row);
    return cell && cell.land !== null ? TOP_Y : 0.03;
  }

  function create(state: GameState, creature: Creature, col: number, row: number): Piece {
    const p = cellPos(col, row);
    const def = CARD_BY_ID[creature.defId];
    const figure = new THREE.Group();
    figure.rotation.y = creature.owner === 0 ? 0 : Math.PI;
    const bubble = new THREE.Mesh(bubbleGeometry, bubbleMaterial);
    const label = createLabel(OWNER_HEX[creature.owner], 1.3);
    scene.add(figure, bubble, label.sprite);
    const piece: Piece = {
      uid: creature.uid, defId: creature.defId, owner: creature.owner, col, row,
      hp: creature.hp, attacksLeft: creature.attacksLeft, ready: false,
      flying: def?.keywords.includes('flying') ?? false,
      phase: creature.uid * 1.7,
      pos: new THREE.Vector3(p.x, groundY(state, col, row), p.z),
      lunge: new THREE.Vector3(), scale: 1, figure, height: 1,
      material: paintMaterial(true), wings: [], tail: null, label, bubble,
    };
    dress(piece);
    return piece;
  }

  function destroy(piece: Piece): void {
    dropStandee(piece);
    scene.remove(piece.figure, piece.bubble, piece.label.sprite);
    piece.material.dispose();
    piece.label.dispose();
    pieces.delete(piece.uid);
  }

  const center = (piece: Piece): THREE.Vector3 =>
    piece.pos.clone().setY(piece.pos.y + BASE_H + piece.height * 0.55);

  /** Runs `fn` after `delay`, or at once with animations off. */
  const after = (tag: string, delay: number, fn: () => void): void =>
    motion.tween(tag, 0.01, () => undefined, fn, delay);

  function face(piece: Piece, yaw: number, dur = 0.2, delay = 0): void {
    const tag = `face-${piece.uid}`;
    motion.cancel(tag);
    let from: number | null = null;
    motion.tween(
      tag, dur,
      (k) => {
        from ??= piece.figure.rotation.y;
        const turn = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from));
        piece.figure.rotation.y = from + turn * easeInOut(k);
      },
      undefined, delay,
    );
  }
  const homeYaw = (piece: Piece): number => (piece.owner === 0 ? 0 : Math.PI);
  // Figures look towards -z at rotation 0.
  const yawTo = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

  function move(piece: Piece, state: GameState, col: number, row: number): void {
    const from = piece.pos.clone();
    const p = cellPos(col, row);
    const y = groundY(state, col, row);
    piece.col = col;
    piece.row = row;
    const reach = Math.hypot(p.x - from.x, p.z - from.z);
    const dur = Math.min(0.5, 0.2 + reach * 0.07);
    const tag = `move-${piece.uid}`;
    motion.cancel(tag);
    face(piece, yawTo(p.x - from.x, p.z - from.z), 0.12);
    motion.tween(
      tag, dur,
      (k) => {
        const e = easeInOut(k);
        // A low glide, not a hop: the piece is slid like on a table.
        piece.pos.set(lerp(from.x, p.x, e), lerp(from.y, y, e) + Math.sin(k * Math.PI) * 0.22, lerp(from.z, p.z, e));
      },
      () => {
        piece.pos.set(p.x, y, p.z);
        const land = state.cells.find((c) => c.col === col && c.row === row)?.land ?? null;
        motion.burst(new THREE.Vector3(p.x, y + 0.05, p.z), landGlow(land), 6, { speed: 1.4, up: 0.9, life: 0.35 });
        face(piece, homeYaw(piece), 0.22);
      },
    );
  }

  function strike(piece: Piece, target: Point & { y: number }): void {
    const dx = target.x - piece.pos.x;
    const dz = target.z - piece.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const tag = `hit-${piece.uid}`;
    motion.cancel(tag);
    face(piece, yawTo(dx, dz), 0.1);
    if (dist > 2) {
      // Out of reach: a bolt flies to the target instead of a lunge.
      const bolt = new THREE.Mesh(boltGeometry, boltMaterial);
      const from = center(piece);
      scene.add(bolt);
      motion.tween(
        tag, IMPACT,
        (k) => bolt.position.set(
          lerp(from.x, target.x, k), lerp(from.y, target.y, k) + Math.sin(k * Math.PI) * 0.4, lerp(from.z, target.z, k),
        ),
        () => scene.remove(bolt),
      );
    } else {
      const reach = dist * 0.45;
      motion.tween(
        tag, IMPACT * 2.4,
        (k) => {
          // Wind up, snap forward (contact at IMPACT), settle back.
          const hit = 1 / 2.4;
          const along = k < hit * 0.5
            ? -0.16 * easeOut(k / (hit * 0.5))
            : k < hit
              ? lerp(-0.16, reach, ((k - hit * 0.5) / (hit * 0.5)) ** 2)
              : lerp(reach, 0, easeOut((k - hit) / (1 - hit)));
          piece.lunge.set((dx / dist) * along, 0, (dz / dist) * along);
        },
        () => piece.lunge.set(0, 0, 0),
      );
    }
    face(piece, homeYaw(piece), 0.2, IMPACT * 2.4);
  }
  const boltGeometry = new THREE.OctahedronGeometry(0.13);
  const boltMaterial = new THREE.MeshBasicMaterial({ color: 0xffe9a0 });

  function flash(piece: Piece, delay: number): void {
    motion.tween(
      `flash-${piece.uid}`, 0.4,
      (k) => {
        piece.material.emissive.setRGB(0.95 * (1 - k), 0.12 * (1 - k), 0.05 * (1 - k));
        piece.figure.rotation.z = Math.sin(k * 26) * 0.12 * (1 - k);
      },
      undefined, delay,
    );
  }

  stage.onStep((_dt, time) => {
    const counts = [0, 0];
    let ready = 0;
    const idle = stage.ambient();
    const zoom = stage.zoom();
    for (const piece of pieces.values()) {
      const { pos, lunge, scale } = piece;
      matrix.makeScale(scale, scale, scale).setPosition(pos);
      bases[piece.owner].setMatrixAt(counts[piece.owner]++, matrix);
      if (piece.ready) rings.setMatrixAt(ready++, matrix.setPosition(pos.x, pos.y + 0.03, pos.z));
      const hover = piece.flying ? 0.16 + (idle ? Math.sin(time * 2.4 + piece.phase) * 0.05 : 0) : 0;
      piece.figure.position.set(pos.x + lunge.x, pos.y + BASE_H + hover, pos.z + lunge.z);
      const breath = idle ? Math.sin(time * 2.1 + piece.phase) * 0.014 : 0;
      piece.figure.scale.set(scale * (1 - breath * 0.6), scale * (1 + breath), scale * (1 - breath * 0.6));
      if (idle) {
        const flap = Math.sin(time * 9 + piece.phase) * 0.42;
        for (const wing of piece.wings) wing.mesh.rotation.z = wing.side * flap;
        if (piece.tail) piece.tail.rotation.y = Math.sin(time * 2.6 + piece.phase) * 0.25;
      }
      const top = pos.y + BASE_H + hover + piece.height;
      piece.label.sprite.position.set(pos.x + lunge.x, top + 0.12, pos.z + lunge.z);
      piece.label.sprite.visible = scale > 0.5;
      piece.label.fit(zoom);
      piece.bubble.position.set(pos.x + lunge.x, pos.y + BASE_H + hover + piece.height * 0.5, pos.z + lunge.z);
    }
    bases.forEach((mesh, owner) => {
      mesh.count = counts[owner];
      mesh.instanceMatrix.needsUpdate = true;
    });
    rings.count = ready;
    rings.instanceMatrix.needsUpdate = true;
    ringMaterial.opacity = idle ? 0.75 + Math.sin(time * 3.2) * 0.25 : 1;
    return false;
  });

  function sync(state: GameState, first: boolean): { godsHit: Array<{ owner: number; delay: number }> } {
    const now = new Map<number, { creature: Creature; col: number; row: number }>();
    for (const cell of state.cells) {
      if (cell.occupant) now.set(cell.occupant.uid, { creature: cell.occupant, col: cell.col, row: cell.row });
    }

    // What was hit, and who hit it: an attacker is a piece that stayed put
    // and spent an attack; its target is the nearest enemy that lost life.
    const victims: Array<Point & { y: number; owner: number }> = [];
    const live = [...pieces.values()].filter((p) => p.scale > 0.5 || now.has(p.uid));
    for (const piece of live) {
      const next = now.get(piece.uid);
      if (!next || next.creature.hp < piece.hp) victims.push({ ...centerPoint(piece), owner: piece.owner });
    }
    const godsHit: Array<{ owner: number; delay: number }> = [];
    GOD_POS.forEach((cell, owner) => {
      if (prevGodHp && state.players[owner].hp < prevGodHp[owner]) {
        victims.push({ ...cellPos(cell.col, cell.row), y: TOP_Y + 1.1, owner });
      }
    });
    let struck = false;
    if (!first) {
      for (const piece of live) {
        const next = now.get(piece.uid);
        const spent = next
          ? next.creature.attacksLeft < piece.attacksLeft && next.col === piece.col && next.row === piece.row
          : false;
        if (!spent) continue;
        const target = victims
          .filter((v) => v.owner !== piece.owner)
          .sort((a, b) => distance(a, piece.pos) - distance(b, piece.pos))[0];
        if (target) {
          strike(piece, target);
          struck = true;
        }
      }
    }
    const delay = struck ? IMPACT : 0;
    GOD_POS.forEach((_, owner) => {
      if (prevGodHp && !first && state.players[owner].hp < prevGodHp[owner]) godsHit.push({ owner, delay });
    });
    prevGodHp = state.players.map((p) => p.hp);

    let order = 0;
    for (const [uid, { creature, col, row }] of now) {
      let piece = pieces.get(uid);
      if (!piece) {
        const born = create(state, creature, col, row);
        piece = born;
        pieces.set(uid, born);
        const wait = first ? Math.min(0.4, order++ * 0.03) : 0;
        born.scale = motion.enabled() ? 0.001 : 1;
        motion.tween(`grow-${uid}`, 0.4, (k) => (born.scale = Math.max(0.001, easeBack(k))), undefined, wait);
        if (!first) motion.burst(born.pos.clone().setY(born.pos.y + 0.2), OWNER_HEX[creature.owner], 14);
      } else if (piece.col !== col || piece.row !== row) {
        move(piece, state, col, row);
      }
      const delta = creature.hp - piece.hp;
      if (delta !== 0 && !first) {
        const at = center(piece).setY(piece.pos.y + piece.height + 0.3);
        motion.number(at, `${delta > 0 ? '+' : ''}${delta}`, delta < 0 ? '#ff6a55' : '#9cf08a', delta < 0 ? delay : 0);
        if (delta < 0) {
          const hurt = piece;
          flash(piece, delay);
          after(`spark-${uid}`, delay, () => motion.burst(center(hurt), 0xffd27a, 10, { speed: 2.2 }));
        }
      }
      piece.hp = creature.hp;
      piece.attacksLeft = creature.attacksLeft;
      const def = CARD_BY_ID[creature.defId];
      const canAct = (creature.movesLeft > 0 || creature.attacksLeft > 0) && def?.type !== 'structure';
      piece.ready = canAct && creature.owner === state.turn && state.winner === null;
      // Already used this turn: slightly dimmed.
      const spent = creature.owner === state.turn && !canAct && def?.type !== 'structure';
      piece.material.color.setScalar(spent ? 0.66 : 1);
      piece.bubble.visible = creature.shieldUp;
      const atk = effectiveAtk(state, creature);
      piece.label.draw({
        atk: def?.type === 'structure' ? undefined : atk,
        buffed: atk > (def?.atk ?? 0),
        hp: creature.hp,
        maxHp: creature.maxHp,
        taunt: creature.keywords.includes('taunt'),
      });
    }

    for (const piece of live) {
      if (now.has(piece.uid)) continue;
      piece.ready = false;
      piece.bubble.visible = false;
      motion.cancel(`grow-${piece.uid}`);
      flash(piece, delay);
      motion.tween(
        `grow-${piece.uid}`, 0.4,
        (k) => {
          piece.scale = Math.max(0.001, 1 - k * k);
        },
        () => destroy(piece),
        delay + 0.08,
      );
      after(`spark-${piece.uid}`, delay, () => motion.burst(center(piece), 0xfff3d6, 18, { up: 3, life: 0.8, gravity: 3 }));
    }
    stage.invalidate(true);
    return { godsHit };
  }

  const centerPoint = (piece: Piece): Point & { y: number } => {
    const c = center(piece);
    return { x: c.x, y: c.y, z: c.z };
  };
  const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

  return {
    sync,
    pickTargets: () => {
      const seen = new Map<string, PickTarget>();
      for (const p of pieces.values()) {
        if (p.scale < 0.5) continue;
        const c = cellPos(p.col, p.row);
        seen.set(cellKey(p.col, p.row), { col: p.col, row: p.row, ...c, top: p.pos.y + p.height });
      }
      return [...seen.values()];
    },
    dispose() {
      disposed = true;
      for (const piece of [...pieces.values()]) destroy(piece);
      for (const pending of figures.values()) {
        void pending.then((f) => {
          f?.body.dispose();
          f?.parts.forEach((part) => part.geometry.dispose());
        });
      }
      for (const g of [bubbleGeometry, boltGeometry]) g.dispose();
      for (const m of [bubbleMaterial, boltMaterial]) m.dispose();
    },
  };
}
