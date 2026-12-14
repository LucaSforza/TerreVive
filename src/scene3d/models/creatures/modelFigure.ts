import * as THREE from 'three';
import { cloneUnitModel, convertModelMaterials, findModelPart } from '../../shared/assets';
import { clamp } from '../../shared/math';
import type { FigureKit } from './kit';

// Blender character figures (src/assets/models/units_*.glb): one root per
// unit card, feet at y=0, front towards -z like the procedural figures.
// The authored heights are ~0.8-1.1 for humanoids (structures and big
// creatures up to ~1.55), smaller than the procedural chibi figures
// (~1.45 tall, badge at 1.82), so models are scaled up uniformly to sit on
// the cell with the same presence. Relative sizes between cards are the
// ones authored in Blender; only the widest footprints are capped so a
// figure does not swallow the neighbouring cells (hex radius 1).
const MODEL_SCALE = 1.35;
const MAX_FOOTPRINT = 1.95;
/** Wingspan may overhang more (legendary phoenix), but not without limit. */
const MAX_WINGSPAN = 2.4;

/**
 * Figures that hover in the procedural builders (flying units plus the
 * water spirits/serpents and the little fire flyers); kept identical for
 * the Blender figures so idle motion does not change with the model.
 */
const HOVER_IDS = new Set([
  'n-falco',
  'n-regina',
  'f-imp',
  'f-draghetto',
  'f-fenice',
  'f-fenice-antica',
  'a-ondina',
  'a-serpente',
  'a-leviatano',
  'a-sirena',
  'a-kraken',
  'v-spirito-foglia',
  'd-ginn',
]);

/**
 * Builds the figure body from its Blender model, if one is loaded.
 * Registers wings/tail for the idle animation, converts materials to
 * per-figure toon materials (damage flash via `kit.mats`) and derives
 * badge/bubble placement from the model bounds. The owner disc, Taunt
 * shield, legendary/last-breath marks, outline pass, badge and bubble stay
 * the shared ones in buildFigure. Returns false when no model root exists
 * for the card (models not loaded yet): caller uses the procedural figure.
 */
export function tryBuildModelFigure(kit: FigureKit): boolean {
  const { ctx, def, creature, body, fig, wings, mats, kind } = kit;
  const model = cloneUnitModel(def.id);
  if (!model) return false;

  convertModelMaterials(model, ctx.gradientMap, creature.owner, { flashMats: mats });

  // Part names repeat across figures (GLTFLoader suffixes duplicates):
  // always look them up under this root, tolerating the _N suffix.
  const wingL = findModelPart(model, 'Wing_L');
  const wingR = findModelPart(model, 'Wing_R');
  const tail = findModelPart(model, 'Tail');

  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const hasWings = Boolean(wingL || wingR);
  const footprint = hasWings ? size.x : Math.max(size.x, size.z);
  const footprintCap = hasWings ? MAX_WINGSPAN : MAX_FOOTPRINT;
  const scale = Math.min(MODEL_SCALE, footprintCap / Math.max(footprint, 0.001));
  model.scale.setScalar(scale);
  body.add(model);

  // Wings flap around their shoulder pivot on the local Z axis: the render
  // loop drives rotation.z = baseZ + side * flap (side -1 left, +1 right).
  for (const wing of [wingL, wingR]) {
    if (!wing) continue;
    wing.userData.side = wing.position.x < 0 ? -1 : 1;
    wing.userData.baseZ = wing.rotation.z;
    wings.push(wing);
  }
  if (tail && tail.parent) {
    // Sway pivot at the tail origin: the loop overwrites rotation.y, so it
    // must not clobber the authored tail orientation.
    const pivot = new THREE.Group();
    pivot.position.copy(tail.position);
    tail.parent.add(pivot);
    pivot.add(tail);
    tail.position.set(0, 0, 0);
    fig.tail = pivot;
  }

  const height = size.y * scale;
  const width = Math.max(size.x, size.z) * scale;
  // Badge/bubble live in group space; the body (and model feet) sit at
  // y=0.09 on top of the owner disc.
  fig.badgeY = 0.09 + height + 0.34;
  fig.bubbleY = 0.09 + height * 0.52;
  const bubbleXZ = clamp(width * 0.62, 0.55, 1.02);
  fig.bubbleScale = [bubbleXZ, clamp(height * 0.56, 0.48, 1.1), bubbleXZ];
  fig.hover = HOVER_IDS.has(def.id);
  fig.idleAmp = kind === 'structure' ? 0 : 1;
  fig.shieldFrontZ = bounds.min.z * scale - 0.04;
  return true;
}
