import * as THREE from 'three';
import {
  COLS, ROWS, GOD_POS, WELLS, neighbors, wellCharged, effectiveAtk,
  type GameState, type Creature,
} from '../../engine';
import { CARD_BY_ID } from '../../cards';
import type { SceneContext } from '../shared/context';
import { TOP_Y, OWNER_COLORS, HIGHLIGHT_COLORS, HIGHLIGHT_PRIORITY, ELEMENT_PALETTE } from '../shared/constants';
import { clamp, lerp, easeOutCubic, easeInCubic, easeOutBack, easeInOut, cellPos, cellKey } from '../shared/math';
import { FALLBACK_DEF } from '../shared/sprites';
import type { SceneHighlight, LandRec, CreatureRec, HighlightRec } from '../shared/types';
import { buildLandGroup } from '../models/land';
import { buildWellGroup } from '../models/well';
import { buildGodGroup } from '../models/god';
import { buildFigure } from '../models/creatures/index';

/**
 * Diff-based scene state: lands, creatures, highlights and wells are
 * reconciled against the engine state on every update.
 */
export function createSync(ctx: SceneContext) {
  const {
    GEO, hexDiscGeo, hexRingGeo, hexLineGeo, grassGeo, dryGrassGeo, reedGeo,
    landLayer, creatureLayer, highlightLayer, fxLayer, particles, floatTexts,
    addTween, cancelTweens, finishAllTweens, spawnParticles, spawnFloatText,
    cheer, shakeCamera, disposeFloatText,
  } = ctx;
  const lands = new Map<string, LandRec>();
  const creatures = new Map<number, CreatureRec>();
  const dying: CreatureRec[] = [];
  const highlights = new Map<string, HighlightRec>();
  const wellActive = new Map<string, number | null>(); // adjacent owner, -1 = both
  const sharedGeos = new Set<THREE.BufferGeometry>([...Object.values(GEO), hexDiscGeo, hexRingGeo, hexLineGeo, grassGeo, dryGrassGeo, reedGeo]);

  function disposeGroupExtras(group: THREE.Object3D): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !sharedGeos.has(mesh.geometry)) mesh.geometry.dispose();
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      const material = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(material) ? material : material ? [material] : [];
      for (const m of mats) {
        if (m.userData.disposeWithGroup || obj instanceof THREE.Line) m.dispose();
      }
    });
  }

  // special tiles: wells and gods, always present
  for (const well of WELLS) {
    const { group, crystals, elixir, elixirHaloMat, glow, crystalMat } = buildWellGroup(ctx, well.col, well.row);
    const pos = cellPos(well.col, well.row);
    group.position.set(pos.x, 0, pos.z);
    group.userData.cell = { col: well.col, row: well.row };
    landLayer.add(group);
    lands.set(cellKey(well.col, well.row), {
      key: cellKey(well.col, well.row),
      kind: 'well',
      owner: null,
      col: well.col,
      row: well.row,
      group,
      baseY: 0,
      phase: well.col * 1.7 + well.row,
      crystals,
      elixir,
      elixirHaloMat,
      wellGlow: glow,
      wellCrystalMat: crystalMat,
      shake: 0,
    });
  }
  GOD_POS.forEach((godPos, owner) => {
    const { group, orb, halo, badge } = buildGodGroup(ctx, owner);
    const pos = cellPos(godPos.col, godPos.row);
    group.position.set(pos.x, 0, pos.z);
    group.userData.cell = { col: godPos.col, row: godPos.row };
    badge.draw(0, 20, 20, true, false);
    landLayer.add(group);
    lands.set(cellKey(godPos.col, godPos.row), {
      key: cellKey(godPos.col, godPos.row),
      kind: 'god',
      owner,
      col: godPos.col,
      row: godPos.row,
      group,
      baseY: 0,
      phase: owner * 2.4,
      orb,
      halo,
      badge,
      shake: 0,
    });
  });

  function groundY(state: GameState, col: number, row: number): number {
    const cell = state.cells[row * COLS + col];
    return cell && (cell.land !== null || cell.well || cell.god !== null) ? TOP_Y : 0.14;
  }

  function removeLand(rec: LandRec, animate: boolean): void {
    cancelTweens(`l${rec.key}`);
    if (!animate) {
      landLayer.remove(rec.group);
      disposeGroupExtras(rec.group);
      return;
    }
    const startY = rec.baseY;
    addTween(
      `l${rec.key}`,
      0.55,
      (k) => {
        rec.baseY = lerp(startY, -1.35, easeInCubic(k));
        rec.group.position.y = rec.baseY;
        rec.group.scale.setScalar(lerp(1, 0.55, k));
      },
      () => {
        landLayer.remove(rec.group);
        disposeGroupExtras(rec.group);
      },
    );
  }

  function disposeCreatureRec(rec: CreatureRec): void {
    creatureLayer.remove(rec.group);
    rec.badge.dispose();
    for (const fm of rec.mats) fm.mat.dispose();
    (rec.bubble.material as THREE.Material).dispose();
    rec.group.traverse((obj) => {
      const material = (obj as THREE.Mesh).material as THREE.Material | undefined;
      if (material instanceof THREE.MeshBasicMaterial && obj !== rec.bubble && !material.userData.shared) material.dispose();
    });
    disposeGroupExtras(rec.group);
  }

  function damageFx(rec: CreatureRec, amount: number, heal: boolean): void {
    const pos = rec.group.position.clone();
    pos.y += 1.35 * rec.baseScale;
    if (heal) {
      spawnFloatText(pos, `+${amount}`, '#8fe388', 1 + Math.min(amount, 8) * 0.05);
      spawnParticles(pos, 0x8fe388, 10, 0.35, 0.8, 0.05, 0.75, 0.4);
    } else {
      rec.flash = 1;
      rec.shake = 1;
      rec.squash = Math.min(rec.squash, 0.78);
      spawnFloatText(pos, `-${amount}`, '#ff6a5e', 1 + Math.min(amount, 9) * 0.08);
      spawnParticles(pos, 0xff5347, 12, 0.7, 0.95, 0.055, 0.6);
      spawnParticles(pos, 0xffd98a, 6, 0.5, 1.1, 0.04, 0.5);
    }
  }

  function faceOwner(rec: CreatureRec, animate: boolean): void {
    const target0 = rec.owner === 0 ? 0 : Math.PI;
    if (!animate) {
      rec.group.rotation.y = target0;
      return;
    }
    const start = rec.group.rotation.y;
    const target = target0 + Math.round((start - target0) / (Math.PI * 2)) * Math.PI * 2;
    addTween(`c${rec.uid}`, 0.32, (k) => {
      rec.group.rotation.y = lerp(start, target, easeInOut(k));
    });
  }

  // ----- diff-based update -----
  function update(
    state: GameState,
    opts: { highlights: SceneHighlight[]; flipped: boolean; animations: boolean },
  ): void {
    if (ctx.disposed) return;
    ctx.animationsEnabled = opts.animations;
    if (!ctx.animationsEnabled) {
      finishAllTweens();
      for (const p of particles) fxLayer.remove(p.mesh);
      particles.length = 0;
      for (const ft of floatTexts) disposeFloatText(ft);
      floatTexts.length = 0;
    }
    if (opts.flipped !== ctx.flipped) {
      ctx.flipped = opts.flipped;
      ctx.azimuthBase += Math.PI;
      if (!ctx.animationsEnabled || ctx.firstUpdate) ctx.azimuthCurrent = ctx.azimuthBase + ctx.userYaw;
    }
    const animate = ctx.animationsEnabled;
    let stagger = 0;
    const nextDelay = (): number => (ctx.firstUpdate && animate ? Math.min(0.55, stagger++ * 0.035) : 0);

    // --- lands ---
    const seenLands = new Set<string>();
    for (const cell of state.cells) {
      if (cell.land === null || cell.well || cell.god !== null) continue;
      const key = cellKey(cell.col, cell.row);
      seenLands.add(key);
      let rec = lands.get(key);
      if (rec && (rec.kind !== cell.land || rec.owner !== cell.landOwner)) {
        lands.delete(key);
        removeLand(rec, animate);
        rec = undefined;
      }
      if (!rec) {
        const owner = cell.landOwner ?? 0;
        const group = buildLandGroup(ctx, cell.land, owner, cell.col, cell.row);
        const pos = cellPos(cell.col, cell.row);
        group.position.set(pos.x, animate ? -1.3 : 0, pos.z);
        group.userData.cell = { col: cell.col, row: cell.row };
        landLayer.add(group);
        rec = {
          key,
          kind: cell.land,
          owner,
          col: cell.col,
          row: cell.row,
          group,
          baseY: animate ? -1.3 : 0,
          phase: cell.col * 1.3 + cell.row * 0.9,
          shake: 0,
        };
        lands.set(key, rec);
        if (animate) {
          const target = rec;
          let splashed = false;
          group.scale.setScalar(0.55);
          addTween(
            `l${key}`,
            0.65,
            (k) => {
              if (!splashed) {
                splashed = true;
                const p = cellPos(target.col, target.row);
                p.y = 0.12;
                spawnParticles(p, 0xbfe8dd, 14, 0.85, 1.15, 0.055, 0.7);
                spawnParticles(p, 0xffffff, 8, 0.6, 0.9, 0.04, 0.55);
              }
              target.baseY = lerp(-1.3, 0, easeOutCubic(k));
              target.group.scale.setScalar(lerp(0.55, 1, easeOutBack(k)));
            },
            () => {
              target.baseY = 0;
              target.group.scale.setScalar(1);
            },
            nextDelay(),
          );
        }
      }
    }
    for (const [key, rec] of [...lands]) {
      if (rec.kind !== 'well' && rec.kind !== 'god' && !seenLands.has(key)) {
        lands.delete(key);
        removeLand(rec, animate);
      }
    }

    // --- snapshot of occupants, attackers and damaged targets ---
    interface OccupantInfo {
      creature: Creature;
      col: number;
      row: number;
    }
    const occupants = new Map<number, OccupantInfo>();
    for (const cell of state.cells) {
      if (cell.occupant) occupants.set(cell.occupant.uid, { creature: cell.occupant, col: cell.col, row: cell.row });
    }
    const attackers: CreatureRec[] = [];
    const damagedTargets: THREE.Vector3[] = [];
    for (const [uid, info] of occupants) {
      const rec = creatures.get(uid);
      if (!rec) continue;
      if (info.creature.attacksLeft < rec.attacksLeft) attackers.push(rec);
      if (info.creature.hp < rec.hp) damagedTargets.push(rec.group.position.clone());
    }
    for (const [uid, rec] of creatures) {
      if (!occupants.has(uid)) damagedTargets.push(rec.group.position.clone());
    }
    if (ctx.prevGodHp) {
      GOD_POS.forEach((godPos, owner) => {
        if (state.players[owner].hp < ctx.prevGodHp![owner]) damagedTargets.push(cellPos(godPos.col, godPos.row));
      });
    }
    const movedUids = new Set<number>();

    // --- creatures: creation, move, update ---
    for (const [uid, info] of occupants) {
      const { creature, col, row } = info;
      const def = CARD_BY_ID[creature.defId] ?? FALLBACK_DEF;
      let rec = creatures.get(uid);
      if (rec && (rec.defId !== creature.defId || rec.owner !== creature.owner)) {
        creatures.delete(uid);
        cancelTweens(`c${uid}`);
        disposeCreatureRec(rec);
        rec = undefined;
      }
      const atkEff = effectiveAtk(state, creature);
      if (!rec) {
        const built = buildFigure(ctx, def, creature);
        const pos = cellPos(col, row);
        const y = groundY(state, col, row);
        built.group.position.set(pos.x, y, pos.z);
        built.group.userData.cell = { col, row };
        creatureLayer.add(built.group);
        rec = {
          uid,
          defId: creature.defId,
          owner: creature.owner,
          col,
          row,
          group: built.group,
          body: built.body,
          badge: built.badge,
          bubble: built.bubble,
          atkShown: atkEff,
          hp: creature.hp,
          maxHp: creature.maxHp,
          shieldUp: creature.shieldUp,
          attacksLeft: creature.attacksLeft,
          flash: 0,
          shake: 0,
          mats: built.mats,
          wings: built.wings,
          tail: built.tail,
          phase: (uid % 17) * 0.7,
          baseScale: built.baseScale,
          visualScale: animate ? 0 : 1,
          squash: 1,
          hover: built.hover,
          idleAmp: built.idleAmp,
          lunge: new THREE.Vector3(),
          dead: false,
        };
        creatures.set(uid, rec);
        rec.badge.draw(atkEff, creature.hp, creature.maxHp, def.type === 'structure', atkEff > def.atk);
        if (animate) {
          const target = rec;
          const baseY = y;
          addTween(
            `c${uid}`,
            0.5,
            (k) => {
              target.visualScale = Math.max(0.001, easeOutBack(k));
              target.group.position.y = baseY + Math.sin(k * Math.PI) * 0.38;
            },
            () => {
              target.visualScale = 1;
              target.group.position.y = groundY(state, target.col, target.row);
            },
            nextDelay(),
          );
          const p = pos.clone();
          p.y = y + 0.25;
          spawnParticles(p, OWNER_COLORS[creature.owner], 10, 0.55, 0.9, 0.05, 0.6);
          spawnParticles(p, ELEMENT_PALETTE[def.element].glow, 8, 0.4, 1.1, 0.045, 0.7, -0.6);
        }
        continue;
      }

      // move of the same uid
      if (rec.col !== col || rec.row !== row) {
        movedUids.add(uid);
        rec.col = col;
        rec.row = row;
        rec.group.userData.cell = { col, row };
        const to = cellPos(col, row);
        to.y = groundY(state, col, row);
        if (animate) {
          cancelTweens(`c${uid}`);
          const from = rec.group.position.clone();
          const target = rec;
          const dx = to.x - from.x;
          const dz = to.z - from.z;
          if (Math.abs(dx) + Math.abs(dz) > 0.01) target.group.rotation.y = Math.atan2(-dx, -dz);
          addTween(
            `c${uid}`,
            0.48,
            (k) => {
              const e = easeInOut(k);
              target.group.position.set(
                lerp(from.x, to.x, e),
                lerp(from.y, to.y, e) + Math.sin(k * Math.PI) * 0.55,
                lerp(from.z, to.z, e),
              );
            },
            () => {
              target.group.position.copy(to);
              target.squash = 0.74;
              addTween(`c${uid}`, 0.3, (k) => {
                target.squash = lerp(0.74, 1, easeOutBack(k));
              });
              const dust = to.clone();
              dust.y += 0.08;
              spawnParticles(dust, 0xf2dfba, 6, 0.5, 0.35, 0.05, 0.45);
              faceOwner(target, true);
            },
          );
        } else {
          rec.group.position.copy(to);
          faceOwner(rec, false);
        }
      }

      // damage, heals, badge
      if (creature.hp < rec.hp) damageFx(rec, rec.hp - creature.hp, false);
      else if (creature.hp > rec.hp) damageFx(rec, creature.hp - rec.hp, true);
      if (
        atkEff !== rec.atkShown ||
        creature.hp !== rec.hp ||
        creature.maxHp !== rec.maxHp ||
        creature.shieldUp !== rec.shieldUp
      ) {
        rec.badge.draw(atkEff, creature.hp, creature.maxHp, def.type === 'structure', atkEff > def.atk);
      }
      rec.bubble.visible = creature.shieldUp;
      rec.atkShown = atkEff;
      rec.hp = creature.hp;
      rec.maxHp = creature.maxHp;
      rec.shieldUp = creature.shieldUp;
      rec.attacksLeft = creature.attacksLeft;
    }

    // --- deaths ---
    let deathsThisUpdate = 0;
    for (const [uid, rec] of [...creatures]) {
      if (occupants.has(uid)) continue;
      creatures.delete(uid);
      cancelTweens(`c${uid}`);
      const def = CARD_BY_ID[rec.defId] ?? FALLBACK_DEF;
      const pos = rec.group.position.clone();
      pos.y += 0.55 * rec.baseScale;
      deathsThisUpdate += 1;
      if (animate) {
        rec.dead = true;
        rec.group.userData.dead = true;
        rec.flash = 1;
        dying.push(rec);
        spawnFloatText(pos.clone().setY(pos.y + 0.75), '✕', '#ff6a5e', 1.25);
        spawnParticles(pos, ELEMENT_PALETTE[def.element].body, 16, 0.85, 1.2, 0.065, 0.8);
        spawnParticles(pos, 0xffffff, 8, 0.55, 1.4, 0.045, 0.65, -0.8);
        const startY = rec.group.position.y;
        const startRot = rec.group.rotation.y;
        addTween(
          `c${uid}`,
          0.5,
          (k) => {
            rec.visualScale = Math.max(0.001, 1 - easeInCubic(k));
            rec.group.rotation.y = startRot + k * 2.6;
            rec.group.position.y = startY + Math.sin(k * Math.PI) * 0.3 - k * 0.25;
          },
          () => {
            const idx = dying.indexOf(rec);
            if (idx >= 0) dying.splice(idx, 1);
            disposeCreatureRec(rec);
          },
        );
      } else {
        disposeCreatureRec(rec);
      }
    }

    if (animate && !ctx.firstUpdate && deathsThisUpdate > 0) {
      cheer(0.85 + Math.min(deathsThisUpdate, 3) * 0.15);
      shakeCamera(0.04);
    }

    // --- gods: life, damage ---
    GOD_POS.forEach((godPos, owner) => {
      const rec = lands.get(cellKey(godPos.col, godPos.row));
      const hp = state.players[owner].hp;
      if (rec?.badge) rec.badge.draw(0, hp, 20, true, false);
      if (ctx.prevGodHp && rec) {
        const delta = hp - ctx.prevGodHp[owner];
        if (delta !== 0) {
          const pos = cellPos(godPos.col, godPos.row);
          pos.y = 3.85;
          if (delta < 0) {
            rec.shake = 1;
            spawnFloatText(pos, `-${-delta}`, '#ff6a5e', 1.25 + Math.min(-delta, 8) * 0.07);
            spawnParticles(pos.clone().setY(2.5), OWNER_COLORS[owner], 18, 0.85, 1.1, 0.065, 0.8);
            spawnParticles(pos.clone().setY(2.5), 0xffffff, 10, 0.6, 1.3, 0.045, 0.65);
            if (animate && !ctx.firstUpdate) {
              cheer(1.15);
              shakeCamera(0.13);
            }
          } else {
            spawnFloatText(pos, `+${delta}`, '#8fe388');
            spawnParticles(pos.clone().setY(2.5), 0x8fe388, 10, 0.5, 0.8, 0.05, 0.7, 0.3);
          }
        }
      }
    });
    ctx.prevGodHp = [state.players[0].hp, state.players[1].hp];
    if (animate && !ctx.firstUpdate && state.winner !== null && ctx.prevWinner === null) {
      cheer(1.65);
      shakeCamera(0.07);
      const confetti = [0xffd24d, 0xff8fab, 0x54e0d2, 0xb48ce8, 0x8fe388, 0xff8a3c];
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Vector3((Math.random() - 0.5) * 9, 3.4 + Math.random() * 1.6, (Math.random() - 0.5) * 9);
        spawnParticles(p, confetti[i % confetti.length], 16, 0.9, 0.4, 0.06, 1.6, -1.1);
      }
    }
    ctx.prevWinner = state.winner;

    // --- attacker lunge toward the nearest damaged target ---
    if (animate) {
      for (const rec of attackers) {
        if (rec.dead || movedUids.has(rec.uid) || !creatures.has(rec.uid)) continue;
        let best: THREE.Vector3 | null = null;
        let bestDist = Infinity;
        for (const targetPos of damagedTargets) {
          const d = rec.group.position.distanceTo(targetPos);
          if (d > 0.4 && d < bestDist) {
            bestDist = d;
            best = targetPos;
          }
        }
        if (!best) continue;
        const dir = best.clone().sub(rec.group.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) continue;
        dir.normalize();
        rec.group.rotation.y = Math.atan2(-dir.x, -dir.z);
        const reach = clamp(bestDist * 0.38, 0.34, 0.72);
        const impactPos = best.clone();
        impactPos.y += 0.85;
        let impacted = false;
        addTween(
          `c${rec.uid}`,
          0.52,
          (k) => {
            // wind-up (anticipation), sharp snap, soft return
            let along: number;
            let lift: number;
            if (k < 0.3) {
              const e = easeOutCubic(k / 0.3);
              along = -0.2 * e;
              lift = 0.03 * e;
              rec.squash = 1 - 0.16 * e;
            } else if (k < 0.52) {
              const e = easeInCubic((k - 0.3) / 0.22);
              along = lerp(-0.2, reach, e);
              lift = lerp(0.03, 0.2, e);
              rec.squash = lerp(0.84, 1.1, e);
            } else {
              const e = easeOutCubic((k - 0.52) / 0.48);
              along = lerp(reach, 0, e);
              lift = lerp(0.2, 0, e);
              rec.squash = lerp(1.1, 1, e);
            }
            rec.lunge.set(dir.x * along, lift, dir.z * along);
            if (!impacted && k >= 0.52) {
              impacted = true;
              spawnParticles(impactPos, 0xffffff, 10, 0.75, 0.9, 0.05, 0.45);
              spawnParticles(impactPos, 0xffb347, 12, 0.95, 0.7, 0.06, 0.55);
              spawnParticles(impactPos, 0xff5347, 8, 0.6, 1.1, 0.045, 0.5);
            }
          },
          () => {
            rec.lunge.set(0, 0, 0);
            rec.squash = 1;
            faceOwner(rec, true);
          },
        );
      }
    }

    // --- wells occupied (adjacent creature) and elixir charge ---
    wellActive.clear();
    for (const well of WELLS) {
      const owners = new Set<number>();
      let collector: { col: number; row: number; owner: number } | null = null;
      for (const n of neighbors(well.col, well.row)) {
        const occ = state.cells[n.row * COLS + n.col]?.occupant;
        if (occ && (CARD_BY_ID[occ.defId]?.type ?? 'creature') === 'creature') {
          owners.add(occ.owner);
          if (!collector) collector = { col: n.col, row: n.row, owner: occ.owner };
        }
      }
      wellActive.set(
        cellKey(well.col, well.row),
        owners.size === 0 ? null : owners.size > 1 ? -1 : [...owners][0],
      );

      // Elixir charge as stored by the engine.
      const charged = wellCharged(state, well.col, well.row);

      const rec = lands.get(cellKey(well.col, well.row));
      if (!rec || !rec.elixir) continue;
      const applyChargeVisual = (isCharged: boolean): void => {
        rec.group.userData.pulseDim = isCharged ? 1 : 0.18;
        if (rec.wellGlow) rec.wellGlow.intensity = isCharged ? 5 : 0.5;
        if (rec.wellCrystalMat) {
          rec.wellCrystalMat.color.setHex(isCharged ? 0x6fd4f7 : 0x54707c);
          rec.wellCrystalMat.emissive.setHex(isCharged ? 0x2ea8e8 : 0x16303a);
        }
        if (rec.elixir) rec.elixir.visible = isCharged;
      };
      if (rec.charged === undefined || ctx.firstUpdate) {
        rec.charged = charged;
        applyChargeVisual(charged);
        rec.elixir.scale.setScalar(1);
        continue;
      }
      if (charged === rec.charged) continue;
      rec.charged = charged;
      const wellPos = cellPos(well.col, well.row);
      const orbWorld = wellPos.clone();
      orbWorld.y = TOP_Y + 1.92;
      if (!charged) {
        // Harvest: the orb flies to the adjacent creature, then rises toward
        // the HUD (off-scene), dissolving with a particle trail; +1.
        applyChargeVisual(false);
        const targetCell = collector ?? { col: well.col, row: well.row, owner: state.turn };
        const target = cellPos(targetCell.col, targetCell.row);
        target.y = TOP_Y + 1.15;
        if (animate) {
          spawnFloatText(target.clone().setY(target.y + 0.55), '+1', '#8fe3dd', 1.15);
          if (ctx.currentQuality !== 'bassa') {
            const flyMat = new THREE.MeshBasicMaterial({ color: 0x9be7f2, transparent: true, opacity: 0.95 });
            const fly = new THREE.Mesh(GEO.sphere, flyMat);
            fly.scale.setScalar(0.145);
            fly.position.copy(orbWorld);
            fly.raycast = () => undefined;
            fxLayer.add(fly);
            const hudDir = ctx.flipped ? -1 : 1;
            const hud = target.clone();
            hud.x *= 0.35;
            hud.y = 5.2;
            hud.z += hudDir * 7.5;
            let trail = 0;
            addTween(
              `elixir-${well.col}-${well.row}`,
              1.05,
              (k) => {
                if (k < 0.55) {
                  const e = easeInOut(k / 0.55);
                  fly.position.lerpVectors(orbWorld, target, e);
                  fly.position.y += Math.sin(e * Math.PI) * 0.55;
                  fly.scale.setScalar(0.145 * (1 + Math.sin(e * Math.PI) * 0.35));
                } else {
                  const e = easeInCubic((k - 0.55) / 0.45);
                  fly.position.lerpVectors(target, hud, e);
                  fly.scale.setScalar(Math.max(0.01, 0.145 * (1 - e * 0.75)));
                  flyMat.opacity = 0.95 * (1 - e);
                }
                trail += 1;
                if (trail % 2 === 0) {
                  spawnParticles(fly.position.clone(), 0x8fe3dd, 2, 0.12, 0.25, 0.04, 0.5, 0.2);
                }
              },
              () => {
                fxLayer.remove(fly);
                flyMat.dispose();
                spawnParticles(target, OWNER_COLORS[targetCell.owner] ?? 0x8fe3dd, 8, 0.4, 0.8, 0.045, 0.6);
              },
            );
          } else {
            spawnParticles(target, 0x8fe3dd, 8, 0.4, 0.8, 0.045, 0.6);
          }
        }
      } else {
        // Recharge at the start of the turn: the orb forms with a pulse and particles.
        applyChargeVisual(true);
        if (animate) {
          rec.elixir.scale.setScalar(0.01);
          const elixirGroup = rec.elixir;
          addTween(
            `elixir-${well.col}-${well.row}`,
            0.65,
            (k) => {
              elixirGroup.scale.setScalar(Math.max(0.01, easeOutBack(k)));
            },
            () => elixirGroup.scale.setScalar(1),
          );
          spawnParticles(orbWorld, 0x8fe3dd, 14, 0.55, 0.5, 0.05, 0.8, -0.4);
          spawnParticles(orbWorld, 0xffffff, 8, 0.35, 0.7, 0.04, 0.7, -0.2);
        } else {
          rec.elixir.scale.setScalar(1);
        }
      }
    }

    // --- highlights ---
    const desired = new Map<string, SceneHighlight>();
    for (const h of opts.highlights) {
      if (h.col < 0 || h.col >= COLS || h.row < 0 || h.row >= ROWS) continue;
      const key = cellKey(h.col, h.row);
      const prev = desired.get(key);
      if (!prev || HIGHLIGHT_PRIORITY[h.kind] > HIGHLIGHT_PRIORITY[prev.kind]) desired.set(key, h);
    }
    for (const [key, h] of desired) {
      const pos = cellPos(h.col, h.row);
      const cell = state.cells[h.row * COLS + h.col];
      const y = cell && (cell.land !== null || cell.well || cell.god !== null) ? TOP_Y + 0.06 : 0.09;
      let rec = highlights.get(key);
      if (!rec) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: HIGHLIGHT_COLORS[h.kind],
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const discMat = new THREE.MeshBasicMaterial({
          color: HIGHLIGHT_COLORS[h.kind],
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const group = new THREE.Group();
        const ring = new THREE.Mesh(hexRingGeo, ringMat);
        ring.raycast = () => undefined;
        ring.renderOrder = 6;
        const disc = new THREE.Mesh(hexDiscGeo, discMat);
        disc.position.y = -0.012;
        disc.raycast = () => undefined;
        disc.renderOrder = 5;
        group.add(ring, disc);
        highlightLayer.add(group);
        rec = { group, ringMat, discMat, kind: h.kind };
        highlights.set(key, rec);
      } else if (rec.kind !== h.kind) {
        rec.kind = h.kind;
        rec.ringMat.color.setHex(HIGHLIGHT_COLORS[h.kind]);
        rec.discMat.color.setHex(HIGHLIGHT_COLORS[h.kind]);
      }
      rec.group.position.set(pos.x, y, pos.z);
    }
    for (const [key, rec] of [...highlights]) {
      if (!desired.has(key)) {
        highlights.delete(key);
        highlightLayer.remove(rec.group);
        rec.ringMat.dispose();
        rec.discMat.dispose();
      }
    }

    ctx.firstUpdate = false;
  }

  return { update, lands, creatures, dying, highlights, wellActive, sharedGeos };
}
