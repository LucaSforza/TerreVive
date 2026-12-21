// The board itself: islets, wells, gods, empty-cell grid and highlights.
// Everything repeated is instanced, so a full board costs the same number
// of draw calls as an empty one plus one per land variant in use.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLS, GOD_HP, GOD_POS, ROWS, WELLS, wellCharged, type GameState, type LandType } from '../../model/engine';
import type { BoardHighlight, ElixirHarvest } from '../boardView';
import { easeBack, easeInOut, easeOut, lerp, type Motion } from './animate';
import type { Kit } from './assets';
import { cellKey, cellPos, TOP_Y } from './grid';
import { paintMaterial, type PaintMaterial } from './materials';
import type { Stage } from './renderer';
import { HIGHLIGHT_HEX, HIGHLIGHT_RANK, LAND_GLOW, LAND_HEX, OWNER_HEX } from './theme';
import { createLabel, type Label } from './label';

const CELLS = COLS * ROWS;
const LAND_TYPES: LandType[] = ['neutra', 'natura', 'fuoco', 'acqua', 'deserto'];
export const GOD_SCALE = 0.86;
const GOD_BASE = TOP_Y + 0.26;
const CRYSTAL_Y = TOP_Y + 0.04;

/** Flat hexagonal frame between two radii; alpha per ring for soft discs. */
function hexFrame(inner: number, outer: number, innerAlpha = 1, outerAlpha = 1): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const corner = (i: number, r: number): [number, number, number] => [
    Math.sin((i * Math.PI) / 3) * r, 0, Math.cos((i * Math.PI) / 3) * r,
  ];
  for (let i = 0; i < 6; i++) {
    const quad: Array<[[number, number, number], number]> = [
      [corner(i, inner), innerAlpha], [corner(i, outer), outerAlpha], [corner(i + 1, outer), outerAlpha],
      [corner(i, inner), innerAlpha], [corner(i + 1, outer), outerAlpha], [corner(i + 1, inner), innerAlpha],
    ];
    for (const [p, a] of quad) {
      position.push(...p);
      color.push(1, 1, 1, a);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  return geometry;
}

/** Plain coloured islet: keeps the game playable if the kit cannot load. */
function fallbackIslet(hex: number): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.93, 0.78, TOP_Y + 0.2, 6).toNonIndexed();
  geometry.translate(0, (TOP_Y - 0.2) / 2, 0);
  geometry.deleteAttribute('uv');
  geometry.computeVertexNormals();
  const c = new THREE.Color(hex);
  const count = geometry.getAttribute('position').count;
  const color = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) color.set([c.r, c.g, c.b, 1], i * 4);
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 4));
  return geometry;
}

const flat = (opacity: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
  });

interface Islet {
  type: LandType;
  owner: number;
  x: number;
  z: number;
  y: number;
  scale: number;
  sinking: boolean;
}

export interface Board {
  sync(state: GameState, highlights: BoardHighlight[], harvests: ElixirHarvest[], first: boolean): void;
  hurtGod(owner: number, delay: number): void;
}

export function createBoard(
  stage: Stage,
  motion: Motion,
  kit: Kit,
  onHarvested: (harvest: ElixirHarvest) => void,
): Board {
  const { scene } = stage;
  const paint = paintMaterial();
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();

  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, max: number, solid = true): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = solid;
    scene.add(mesh);
    return mesh;
  };

  // ----- empty cells: every hexagon in one mesh -----
  {
    const frame = hexFrame(0.9, 0.935);
    const all: THREE.BufferGeometry[] = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const p = cellPos(col, row);
        all.push(frame.clone().translate(p.x, 0.02, p.z));
      }
    }
    const grid = new THREE.Mesh(mergeGeometries(all), flat(0.34));
    grid.renderOrder = 1;
    scene.add(grid);
    for (const g of all) g.dispose();
    frame.dispose();
  }

  // ----- islets -----
  const islets = new Map<string, Islet>();
  const landMeshes = new Map<string, THREE.InstancedMesh>();
  for (const type of LAND_TYPES) {
    for (const variant of ['A', 'B']) {
      const geometry = kit.get(`Land_${type}_${variant}`) ?? fallbackIslet(LAND_HEX[type]);
      landMeshes.set(`${type}${variant}`, instanced(geometry, paint, CELLS));
    }
  }
  const rims = instanced(hexFrame(0.855, 0.925), flat(0.95), CELLS, false);
  rims.renderOrder = 2;
  const foam = instanced(hexFrame(0.86, 1.16, 0.85, 0), flat(0.6), CELLS, false);
  foam.renderOrder = 1;
  let layoutDirty = true;

  const fixedCells = [...WELLS, ...GOD_POS].map((c) => cellPos(c.col, c.row));

  function layoutIslets(): void {
    layoutDirty = false;
    const counts = new Map<THREE.InstancedMesh, number>();
    const put = (mesh: THREE.InstancedMesh, m: THREE.Matrix4, hex?: number): void => {
      const i = counts.get(mesh) ?? 0;
      mesh.setMatrixAt(i, m);
      if (hex !== undefined) mesh.setColorAt(i, color.setHex(hex));
      counts.set(mesh, i + 1);
    };
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    for (const isle of islets.values()) {
      // Two variants, each also turned half way: four looks per land. The
      // props stay on the left/right corners, clear of the creature.
      const hash = Math.abs(Math.round(isle.x * 31 + isle.z * 17));
      quaternion.setFromAxisAngle(UP, hash % 4 > 1 ? Math.PI : 0);
      matrix.compose(at.set(isle.x, isle.y, isle.z), quaternion, size.setScalar(isle.scale));
      put(landMeshes.get(`${isle.type}${hash % 2 ? 'B' : 'A'}`)!, matrix);
      quaternion.identity();
      matrix.compose(at.set(isle.x, isle.y + TOP_Y + 0.052, isle.z), quaternion, size);
      put(rims, matrix, OWNER_HEX[isle.owner]);
      matrix.compose(at.set(isle.x, 0.012, isle.z), quaternion, size);
      put(foam, matrix);
    }
    quaternion.identity();
    for (const p of fixedCells) {
      matrix.compose(at.set(p.x, 0.012, p.z), quaternion, size.setScalar(1));
      put(foam, matrix);
    }
    for (const mesh of [...landMeshes.values(), rims, foam]) {
      mesh.count = counts.get(mesh) ?? 0;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    stage.invalidate(true);
  }

  // ----- wells -----
  const wellGeometry = kit.get('Well_Base') ?? fallbackIslet(0xa39d92);
  const wellBases = instanced(wellGeometry, paint, WELLS.length);
  wellBases.count = WELLS.length;
  wellBases.visible = true;
  const crystalGeometry = kit.get('Well_Crystal') ?? new THREE.OctahedronGeometry(0.4).translate(0, 0.45, 0);
  const wells = WELLS.map((well, i) => {
    const p = cellPos(well.col, well.row);
    wellBases.setMatrixAt(i, matrix.makeRotationY(p.x > 0 ? 0 : Math.PI).setPosition(p.x, 0, p.z));
    const material = paintMaterial();
    const mesh = new THREE.Mesh(crystalGeometry, material);
    mesh.castShadow = true;
    mesh.position.set(p.x, CRYSTAL_Y, p.z);
    scene.add(mesh);
    return { ...well, p, mesh, material, charged: null as boolean | null, level: 1 };
  });
  type Well = (typeof wells)[number];
  const EMPTY = new THREE.Color(0x77808a);
  const FULL = new THREE.Color(0xffffff);
  function setLevel(well: Well, k: number): void {
    well.level = k;
    well.mesh.scale.set(lerp(0.62, 1, k), lerp(0.42, 1, k), lerp(0.62, 1, k));
    well.material.color.lerpColors(EMPTY, FULL, k);
    well.material.glow.value = k;
  }
  function chargeWell(well: Well, charged: boolean, animate: boolean): void {
    const tag = `well-${well.col}-${well.row}`;
    const from = well.level;
    const to = charged ? 1 : 0;
    motion.cancel(tag);
    if (!animate || from === to) setLevel(well, to);
    else motion.tween(tag, 0.5, (k) => setLevel(well, lerp(from, to, easeOut(k))));
  }

  const orbGeometry = new THREE.IcosahedronGeometry(0.15, 1);
  const orbMaterial = new THREE.MeshBasicMaterial({ color: 0xa9fff2 });
  function flyElixir(harvest: ElixirHarvest): void {
    const from = cellPos(harvest.col, harvest.row);
    const to = cellPos(harvest.targetCol, harvest.targetRow);
    const orb = new THREE.Mesh(orbGeometry, orbMaterial);
    orb.visible = false;
    scene.add(orb);
    motion.tween(
      `orb-${harvest.col}-${harvest.row}`,
      0.65,
      (k) => {
        const e = easeInOut(k);
        orb.visible = true;
        orb.position.set(
          lerp(from.x, to.x, e),
          lerp(CRYSTAL_Y + 0.7, TOP_Y + 0.6, e) + Math.sin(k * Math.PI) * 0.9,
          lerp(from.z, to.z, e),
        );
        orb.scale.setScalar(k < 0.2 ? k * 5 : 1);
      },
      () => {
        motion.burst(orb.position, 0x8ff5e8, 10, { size: 0.05 });
        scene.remove(orb);
        onHarvested(harvest);
      },
      0.25,
    );
  }

  // ----- gods -----
  const isleGeometry = kit.get('God_Isle') ?? fallbackIslet(0x7fae52);
  const godIsles = instanced(isleGeometry, paint, GOD_POS.length);
  godIsles.count = GOD_POS.length;
  godIsles.visible = true;
  const gods = GOD_POS.map((cell, owner) => {
    const p = cellPos(cell.col, cell.row);
    godIsles.setMatrixAt(owner, matrix.makeTranslation(p.x, 0, p.z));
    const group = new THREE.Group();
    group.position.set(p.x, GOD_BASE, p.z);
    group.scale.setScalar(GOD_SCALE);
    group.rotation.y = owner === 0 ? 0 : Math.PI; // statues face each other
    const material = paintMaterial(true);
    const statue = new THREE.Mesh(
      kit.get(owner === 0 ? 'God_A' : 'God_B') ?? new THREE.CapsuleGeometry(0.4, 1.4).translate(0, 1.1, 0),
      material,
    );
    statue.castShadow = statue.receiveShadow = true;
    const heartMaterial = paintMaterial();
    const heartGeometry = kit.get('God_Heart') ?? new THREE.OctahedronGeometry(0.13);
    const heart = new THREE.Mesh(heartGeometry, heartMaterial);
    heart.position.set(0, 1.17, -0.42);
    group.add(statue, heart);
    scene.add(group);
    const label: Label = createLabel(OWNER_HEX[owner], 1.4);
    label.sprite.position.set(p.x, GOD_BASE + 0.2, p.z + (owner === 0 ? 0.75 : -0.75));
    scene.add(label.sprite);
    return { p, group, material, heart, heartMaterial, label, hp: GOD_HP };
  });

  // ----- distant rocks -----
  {
    const spots: Array<[number, number, number, number]> = [
      [-11.5, -8.5, 1.3, 0], [12, -10.5, 1.6, 1], [-14.5, 3.5, 1.1, 2], [13.4, 5.5, 1.2, 0], [9.5, -15, 1, 2], [-8.5, -15.5, 1.4, 1],
    ];
    const rocks: THREE.BufferGeometry[] = [];
    for (const [x, z, s, i] of spots) {
      const g = kit.get(`SeaRock_${i}`);
      if (g) rocks.push(g.clone().scale(s, s * 0.8, s).translate(x, 0, z));
    }
    if (rocks.length > 0) scene.add(new THREE.Mesh(mergeGeometries(rocks), paint));
    for (const g of rocks) g.dispose();
  }

  // ----- highlights: soft disc + bright frame, one draw call -----
  const markGeometry = mergeGeometries([hexFrame(0, 0.82, 0.3, 0.5), hexFrame(0.82, 0.96)]);
  const markMaterial = flat(0.95);
  const marks = instanced(markGeometry, markMaterial, CELLS, false);
  marks.renderOrder = 3;

  stage.onStep((_dt, time) => {
    if (layoutDirty) layoutIslets();
    for (const god of gods) god.label.fit(stage.zoom());
    if (stage.ambient()) {
      markMaterial.opacity = 0.8 + Math.sin(time * 4) * 0.18;
      for (const well of wells) well.mesh.position.y = CRYSTAL_Y + Math.sin(time * 1.3 + well.p.x) * 0.03 * well.level;
      for (const god of gods) {
        const pulse = 1 + Math.sin(time * (god.hp <= 7 ? 5 : 2)) * 0.12;
        god.heart.scale.setScalar(pulse);
      }
    }
    return false;
  });

  function syncLands(state: GameState): void {
    let order = 0;
    const seen = new Set<string>();
    for (const cell of state.cells) {
      if (cell.land === null) continue;
      const key = cellKey(cell.col, cell.row);
      seen.add(key);
      const owner = cell.landOwner ?? 0;
      const old = islets.get(key);
      if (old && !old.sinking) {
        if (old.type !== cell.land || old.owner !== owner) {
          old.type = cell.land;
          old.owner = owner;
          layoutDirty = true;
        }
        continue;
      }
      const p = cellPos(cell.col, cell.row);
      const isle: Islet = { type: cell.land, owner, x: p.x, z: p.z, y: 0, scale: 1, sinking: false };
      islets.set(key, isle);
      motion.cancel(`isle-${key}`);
      let splashed = false;
      motion.tween(
        `isle-${key}`,
        0.5,
        (k) => {
          if (!splashed && k > 0) {
            splashed = true;
            motion.burst(new THREE.Vector3(p.x, 0.1, p.z), 0xe6fff8, 12, { speed: 2, up: 2.4 });
          }
          isle.y = lerp(-0.9, 0, easeOut(k));
          isle.scale = lerp(0.6, 1, easeBack(k));
          layoutDirty = true;
        },
        undefined,
        Math.min(0.5, order++ * 0.03),
      );
    }
    for (const [key, isle] of islets) {
      if (seen.has(key) || isle.sinking) continue;
      isle.sinking = true;
      motion.tween(
        `isle-${key}`,
        0.4,
        (k) => {
          isle.y = -k;
          isle.scale = lerp(1, 0.6, k);
          layoutDirty = true;
        },
        () => {
          islets.delete(key);
          layoutDirty = true;
        },
      );
    }
  }

  function syncMarks(state: GameState, highlights: BoardHighlight[]): void {
    const best = new Map<string, BoardHighlight>();
    for (const h of highlights) {
      const key = cellKey(h.col, h.row);
      const old = best.get(key);
      if (!old || HIGHLIGHT_RANK[h.kind] > HIGHLIGHT_RANK[old.kind]) best.set(key, h);
    }
    let i = 0;
    for (const h of best.values()) {
      const cell = state.cells[h.row * COLS + h.col];
      if (!cell) continue;
      const p = cellPos(h.col, h.row);
      const raised = cell.land !== null || cell.well || cell.god !== null;
      marks.setMatrixAt(i, matrix.makeTranslation(p.x, raised ? TOP_Y + 0.058 : 0.05, p.z));
      marks.setColorAt(i, color.setHex(HIGHLIGHT_HEX[h.kind]));
      i++;
    }
    marks.count = i;
    marks.visible = i > 0;
    marks.instanceMatrix.needsUpdate = true;
    if (marks.instanceColor) marks.instanceColor.needsUpdate = true;
  }

  return {
    sync(state, highlights, harvests, first) {
      syncLands(state);
      syncMarks(state, highlights);

      for (const well of wells) {
        const charged = wellCharged(state, well.col, well.row);
        const harvested = harvests.some((h) => h.col === well.col && h.row === well.row);
        if (harvested && !first) setLevel(well, 1); // recharged and taken in one update
        if (well.charged !== charged || harvested) chargeWell(well, charged, !first);
        well.charged = charged;
      }
      if (!first && motion.enabled()) harvests.forEach(flyElixir);

      gods.forEach((god, owner) => {
        const hp = Math.max(0, state.players[owner].hp);
        if (hp !== god.hp && !first) {
          const at = new THREE.Vector3(god.p.x, GOD_BASE + 1.9, god.p.z);
          const lost = hp < god.hp;
          motion.number(at, `${lost ? '-' : '+'}${Math.abs(hp - god.hp)}`, lost ? '#ff6a55' : '#9cf08a', 0.2);
        }
        god.hp = hp;
        god.label.draw({ hp, maxHp: GOD_HP });
        // Lantern-statues: the heart dims as the god weakens.
        god.heartMaterial.glow.value = 0.15 + 1.1 * (hp / GOD_HP);
        god.heartMaterial.color.setScalar(0.35 + 0.65 * (hp / GOD_HP));
      });
      if (layoutDirty) layoutIslets();
    },
    hurtGod(owner, delay) {
      const god = gods[owner];
      const flash = (m: PaintMaterial, k: number): void => {
        m.emissive.setRGB(0.9 * k, 0.12 * k, 0.05 * k);
      };
      motion.tween(
        `god-${owner}`,
        0.45,
        (k) => {
          god.group.position.x = god.p.x + Math.sin(k * 40) * 0.07 * (1 - k);
          flash(god.material, 1 - k);
        },
        () => {
          god.group.position.x = god.p.x;
          flash(god.material, 0);
        },
        delay,
      );
      motion.tween(
        `god-burst-${owner}`, 0.01, () => undefined,
        () => motion.burst(new THREE.Vector3(god.p.x, GOD_BASE + 1, god.p.z), OWNER_HEX[owner], 18, { size: 0.08 }),
        delay,
      );
    },
  };
}

export const landGlow = (land: LandType | null): number => (land ? LAND_GLOW[land] : 0xdffaf5);
