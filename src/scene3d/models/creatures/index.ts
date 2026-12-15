import * as THREE from 'three';
import type { Creature } from '../../../model/engine';
import type { CardDef } from '../../../model/cards';
import type { SceneContext } from '../../shared/context';
import { clamp } from '../../shared/math';
import { makeBadge } from '../../shared/sprites';
import { createFigureKit, type BuiltFigure } from './kit';
import { tryBuildModelFigure } from './modelFigure';
import { buildNeutralFigure } from './neutral';
import { buildFireFigure } from './fire';
import { buildWaterFigure } from './water';
import { buildNatureFigure } from './nature';
import { buildDesertFigure } from './desert';

export type { BuiltFigure } from './kit';

/** Builds the dedicated 3D figure for a creature or structure card. */
export function buildFigure(ctx: SceneContext, def: CardDef, creature: Creature): BuiltFigure {
  const kit = createFigureKit(ctx, def, creature);
  const {
    fig, pal, body, group, kind, taunt, ranged, mats, wings,
    bodyMat, accentMat, darkMat, lightMat, glowMat,
    M, noOl, ball, cone, octa, bow, sword, staff, shieldKite,
    quadruped, pointyAnimalEars, tailCone, bird, chibi, structureBase,
    GEO, add, outlineMat,
  } = kit;
  fig.specialFigure = true;
  const id = def.id;
  // Blender figure when its model is loaded; the procedural per-card
  // builders below are the complete fallback (model missing/not loaded).
  const handled =
    tryBuildModelFigure(kit) ||
    (id === 'd-sciacallo' || id.startsWith('v-')
      ? buildNatureFigure(kit, id)
      : id.startsWith('n-')
        ? buildNeutralFigure(kit, id)
        : id.startsWith('f-')
          ? buildFireFigure(kit, id)
          : id.startsWith('a-')
            ? buildWaterFigure(kit, id)
            : id.startsWith('d-')
              ? buildDesertFigure(kit, id)
              : false);
  if (!handled) {
    if (kind === 'structure') {
      structureBase(0xcbb894, pal.accent);
      cone(M(pal.body), 0, 1.32, 0, 0.52, 0.62);
      noOl(ball(glowMat, 0, 1.72, 0, 0.11));
      fig.badgeY = 2.05;
    } else if (kind === 'winged') {
      bird(bodyMat, darkMat, lightMat, { crest: pal.glow });
    } else if (kind === 'quadruped') {
      quadruped(bodyMat, darkMat, lightMat, { belly: pal.light, bulky: taunt || def.hp >= 7 ? 1.15 : 1 });
      pointyAnimalEars(darkMat);
      tailCone(accentMat);
    } else {
      chibi(bodyMat, darkMat, lightMat, { robe: def.element !== 'neutra', belly: pal.light });
      if (ranged) bow(-0.48);
      else if (def.atk >= 4) sword(0.5);
      else staff(0.5, pal.glow, 1.3);
    }
  }

  if (taunt && kind !== 'structure' && !fig.hasShield) {
    // front shield, visible for Taunt (if the figure does not already have one)
    shieldKite(0, pal.accent, pal.glow, fig.shieldFrontZ ?? undefined);
  }

  // Legendary: orbiting gold sparks; Last Breath: a purple soul-flame
  // behind the shoulder. Instantly readable without touching base or badge.
  const defAny = def as { legendary?: boolean; onDeath?: unknown };
  if (defAny.legendary === true || (def.keywords as string[]).includes('legendary')) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.6;
      noOl(octa(M(0xffd98a, 0xffc93c, 1.1), Math.cos(a) * 0.52, 0.75 + i * 0.34, Math.sin(a) * 0.52, 0.055, 0.1, 0.055));
    }
  }
  if (defAny.onDeath !== undefined || (def.keywords as string[]).includes('last-breath')) {
    noOl(ball(M(0xb48ce8, 0x9a6ae0, 0.95, 0.92), -0.48, 1.28, 0.12, 0.085, 0.11, 0.085));
    noOl(cone(M(0xd8c2f2, 0xb48ce8, 0.9, 0.92), -0.48, 1.46, 0.12, 0.05, 0.18, [0.2, 0, 0.15]));
  }

  // Thin dark outline: inverted shell (BackSide) on the main shapes,
  // roughly constant thickness in world space. Shared material, no
  // shadows; fine details, eyes and glow are marked noOutline.
  {
    const targets: THREE.Mesh[] = [];
    body.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.noOutline) return;
      const material = mesh.material as THREE.Material;
      if (!material || material.transparent) return;
      const s = mesh.scale;
      const maxDim = Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
      if (maxDim < 0.09) return;
      targets.push(mesh);
    });
    for (const mesh of targets) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const radius = Math.max(0.05, mesh.geometry.boundingSphere?.radius ?? 1);
      const outline = new THREE.Mesh(mesh.geometry, outlineMat);
      const thick = (axis: number): number =>
        clamp(1 + 0.021 / (radius * Math.max(0.04, Math.abs(axis))), 1.02, 1.45);
      outline.scale.set(thick(mesh.scale.x), thick(mesh.scale.y), thick(mesh.scale.z));
      outline.raycast = () => undefined;
      outline.castShadow = false;
      outline.receiveShadow = false;
      mesh.add(outline);
    }
  }

  const bubble = add(
    group,
    GEO.sphere,
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.2, depthWrite: false }),
    [0, fig.bubbleY, 0],
    fig.bubbleScale,
    [0, 0, 0],
    false,
  );
  bubble.raycast = () => undefined;
  bubble.visible = creature.shieldUp;

  const badge = makeBadge(creature.owner);
  badge.sprite.position.y = fig.badgeY;
  group.add(badge.sprite);

  const power = def.atk + def.hp;
  const baseScale = fig.specialFigure
    ? clamp(0.88 + power * 0.01, 0.9, 1.02) * fig.scaleBoost
    : kind === 'structure'
      ? 0.92
      : clamp(0.82 + power * 0.022, 0.85, 1.14);
  group.scale.setScalar(baseScale);
  group.rotation.y = creature.owner === 0 ? 0 : Math.PI;
  return { group, body, badge, bubble, mats, wings, tail: fig.tail, hover: fig.hover, baseScale, idleAmp: fig.idleAmp };
    }
