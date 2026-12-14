import * as THREE from 'three';
import type { FigureKit } from './kit';

/** Per-card figure details (fire). Returns false for unknown ids. */
export function buildFireFigure(kit: FigureKit, id: string): boolean {
  const {
    fig, pal, ownerColor, body, bodyMat, accentMat, darkMat, lightMat, glowMat, skinMat, eyeMat,
    rngFigure, M, noOl, ball, caps, cone, cyl, box, octa, ring, taper, limb, faceEyes, smile,
    cheeks, wingsPair, makeTail, tailCone, chibi, hairCap, beard, hood, wizardHat, wideHat,
    crown, horns, pointyEars, staff, sword, spear, bow, shieldRound, shieldKite, flameOrb,
    quadruped, roundEars, pointyAnimalEars, antlers, bird, golem, structureBase, mat, GEO, add,
  } = kit;
  if (id === 'f-imp') {
    fig.hover = true;
    chibi(M(0xd98a4e), M(0x8a4a2a), lightMat, { belly: 0xf2c79b, skin: 0xe8a86a, mood: 'happy' });
    fig.scaleBoost = 0.9;
    horns(0x6e2b1f);
    pointyEars(0xe8a86a);
    wingsPair(0.88, 0.14, M(0x8a3a2a), M(0x6e2b1f), 0.52, true);
    tailCone(M(0x8a4a2a), 0.55, 0.06, 2.2);
    flameOrb(0.52, 0.62, -0.24, 0.1);
  } else if (id === 'f-lanciere') {
    chibi(M(0x4a3436), M(0x2e201c), lightMat, { belly: 0x6e3a30, skin: 0xd9a066, mood: 'angry' });
    ball(M(0x3a2a2e), 0, 1.34, 0.04, 0.32, 0.26, 0.31); // dark helmet
    horns(0x2e201c, true);
    noOl(box(M(0xff7a2a, 0xff5a1a, 1.0), 0, 0.72, -0.28, 0.05, 0.34, 0.03)); // lava crack
    spear(0.52, 0xff8a3c);
    shieldKite(-0.36, 0x4a3436, 0xff7a2a);
  } else if (id === 'f-draghetto') {
    fig.hover = true;
    ball(M(0x5a7a8a), 0, 0.58, 0.02, 0.32, 0.34, 0.42);
    ball(M(0xf2c79b), 0, 0.5, -0.16, 0.21, 0.25, 0.28);
    ball(M(0x5a7a8a), 0, 0.98, -0.36, 0.28, 0.27, 0.3);
    ball(M(0x6e8fa0), 0, 0.88, -0.62, 0.18, 0.14, 0.18);
    noOl(ball(M(0x2b2118), -0.07, 0.94, -0.78, 0.03));
    noOl(ball(M(0x2b2118), 0.07, 0.94, -0.78, 0.03));
    faceEyes(1.06, -0.6, 0.13, 0.055);
    cheeks(0.92, -0.58, 0.2);
    horns(0xf2e3c4);
    for (let i = 0; i < 3; i++) cone(M(0xff8a3c, 0xff6a1a, 0.55), 0, 0.94 - i * 0.16, -0.12 + i * 0.24, 0.07, 0.2, [-0.4, 0, 0]);
    wingsPair(0.86, 0.08, M(0xd95f33, 0xff7a2a, 0.35), M(0xffb347, 0xff9a3c, 0.45), 0.68, true);
    tailCone(M(0x5a7a8a), 0.7, 0.1, 2.0);
    for (const side of [-1, 1]) caps(M(0x5a7a8a), side * 0.18, 0.2, -0.14, 0.09, 0.3);
    fig.badgeY = 1.68;
  } else if (id === 'f-fenice' || id === 'f-fenice-antica') {
    const ancient = id === 'f-fenice-antica';
    bird(M(0xf27a2a, 0xff7a2a, 0.45), M(0xd94b2a, 0xff5a1a, 0.5), M(0xffd98a, 0xffc93c, 0.55), {
      crest: 0xffc93c,
      beak: 0xf2c14e,
      wingLen: ancient ? 0.92 : 0.8,
    });
    if (ancient) {
      fig.scaleBoost = 1.22;
      cyl(M(0xf2c14e, 0xd9a83e, 0.4), 0, 1.3, -0.34, 0.19, 0.1);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        cone(M(0xf2c14e, 0xd9a83e, 0.4), Math.sin(a) * 0.16, 1.42, -0.34 + Math.cos(a) * 0.16, 0.05, 0.14);
      }
      ring(M(0xffc93c, 0xffb347, 0.8), 0, 1.05, 0.28, 0.42, [0.5, 0, 0]); // halo of flame
    }
  } else if (id === 'f-golem') {
    golem(M(0x4c342c), M(0x2e201c), 0xff7a2a, { cracks: true });
    fig.scaleBoost = 1.14;
    cone(M(0xff8a3c, 0xff6a1a, 0.8), -0.16, 1.52, 0, 0.09, 0.3, [0.2, 0, 0.3]); // little flame on the head
  } else if (id === 'f-forgia') {
    structureBase(0x6e5548, 0x4c342c);
    taper(M(0x7a5a48), 0, 1.2, 0, 0.44, 0.48, 0.6);
    ball(M(0x2e201c), 0, 1.18, -0.34, 0.3, 0.34, 0.18); // forge mouth
    flameOrb(0, 1.22, -0.46, 0.2);
    cyl(M(0x4c3833), 0.3, 1.72, 0.14, 0.11, 0.5); // chimney
    noOl(ball(M(0xb8b0a4, 0, 0, 0.7), 0.3, 2.08, 0.14, 0.13, 0.11, 0.13));
    box(M(0x8a8f96), 0, 0.18, -0.62, 0.44, 0.16, 0.24); // anvil
    box(M(0x6e747c), 0, 0.34, -0.62, 0.56, 0.1, 0.2);
    fig.badgeY = 2.3;
  } else if (id === 'f-salamandra') {
    quadruped(M(0xf27a3c), M(0xc94f2e), M(0xffd9a8), { belly: 0xffc98a, headY: 0.66, bodyY: 0.44, bulky: 1.15 });
    // signature spots on the back and head
    const spot = M(0xffe08a, 0xffc93c, 0.5);
    for (const [sx, sy, sz, sr] of [[-0.18, 0.78, -0.1, 0.07], [0.16, 0.8, 0.14, 0.08], [0, 0.76, 0.34, 0.06], [-0.2, 0.92, -0.5, 0.05], [0.2, 0.9, -0.44, 0.045]] as const) {
      noOl(ball(spot, sx, sy, sz, sr, sr * 0.55, sr));
    }
    cone(M(0xc94f2e), -0.14, 0.98, -0.46, 0.06, 0.18, [0, 0, 0.35]); // little horns
    cone(M(0xc94f2e), 0.14, 0.98, -0.46, 0.06, 0.18, [0, 0, -0.35]);
    makeTail(0, 0.44, 0.46, (t) => {
      add(t, GEO.cone, M(0xf27a3c), [0, -0.05, 0.42], [0.14, 0.95, 0.14], [1.75, 0, 0]);
      add(t, GEO.sphere, spot, [0, 0.02, 0.5], [0.06, 0.04, 0.06]);
    });
    fig.badgeY = 1.35;
  } else if (id === 'f-piromante') {
    chibi(M(0x7a2e2e), M(0x4c1f1f), lightMat, { robe: true, belly: 0xd9a83e, skin: 0xf2d5b8, mood: 'angry',
      handL: [-0.52, 0.82, -0.3], handR: [0.52, 0.82, -0.3] });
    hood(0x7a2e2e);
    hairCap(0x3a2a2a, true);
    flameOrb(-0.56, 0.86, -0.34, 0.13); // flames in the hands
    flameOrb(0.56, 0.86, -0.34, 0.13);
    flameOrb(0, 1.78, -0.1, 0.1); // third floating flame
  } else if (id === 'f-vulcano-vivo') {
    fig.idleAmp = 0;
    taper(M(0x5d4234), 0, 0.62, 0, 0.34, 0.62, 1.24);
    ring(M(0x4c342c), 0, 1.26, 0, 0.36);
    noOl(ball(M(0xff7a2a, 0xff5a1a, 1.15), 0, 1.3, 0, 0.3, 0.1, 0.3)); // lava lake
    flameOrb(0, 1.52, 0, 0.16);
    const crack = M(0xff8a3c, 0xff6a1a, 1.0);
    noOl(box(crack, -0.14, 0.85, -0.42, 0.045, 0.62, 0.04, [0.12, 0, 0.35])); // streams
    noOl(box(crack, 0.2, 0.7, -0.4, 0.045, 0.5, 0.04, [0.12, 0, -0.3]));
    faceEyes(0.98, -0.44, 0.14, 0.05, 'glow', 0xffb347); // face in the rock
    for (const side of [-1, 1]) limb(M(0x5d4234), [side * 0.42, 0.85, -0.05], [side * 0.66, 0.16, -0.08], 0.16);
    fig.badgeY = 2.15;
    fig.bubbleY = 0.85;
    fig.bubbleScale = [0.85, 1.0, 0.85];
    fig.scaleBoost = 1.12;
  } else {
    return false;
  }
  return true;
}
