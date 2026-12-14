import * as THREE from 'three';
import type { FigureKit } from './kit';

/** Per-card figure details (desert). Returns false for unknown ids. */
export function buildDesertFigure(kit: FigureKit, id: string): boolean {
  const {
    fig, pal, ownerColor, body, bodyMat, accentMat, darkMat, lightMat, glowMat, skinMat, eyeMat,
    rngFigure, M, noOl, ball, caps, cone, cyl, box, octa, ring, taper, limb, faceEyes, smile,
    cheeks, wingsPair, makeTail, tailCone, chibi, hairCap, beard, hood, wizardHat, wideHat,
    crown, horns, pointyEars, staff, sword, spear, bow, shieldRound, shieldKite, flameOrb,
    quadruped, roundEars, pointyAnimalEars, antlers, bird, golem, structureBase, mat, GEO, add,
  } = kit;
  if (id === 'd-scorpione') {
    ball(M(0xd9a83e), 0, 0.42, 0.05, 0.4, 0.3, 0.5);
    ball(M(0xc98d2e), 0, 0.52, -0.34, 0.3, 0.24, 0.3);
    faceEyes(0.62, -0.6, 0.13, 0.05, 'angry');
    for (const side of [-1, 1]) {
      caps(M(0xc98d2e), side * 0.44, 0.4, -0.44, 0.1, 0.42, [0.5, 0, side * -0.7]);
      ball(M(0xd9a83e), side * 0.58, 0.42, -0.66, 0.17, 0.13, 0.22); // claws
      cone(M(0xd9a83e), side * 0.66, 0.5, -0.86, 0.07, 0.24, [-1.2, 0, side * -0.3]);
      for (let i = 0; i < 3; i++) {
        caps(M(0xa87f2e), side * 0.44, 0.2, -0.2 + i * 0.26, 0.05, 0.42, [0, 0, side * -0.95]); // legs
      }
    }
    makeTail(0, 0.56, 0.48, (t) => {
      add(t, GEO.capsule, M(0xd9a83e), [0, 0.24, 0.14], [0.22, 0.36, 0.22], [0.75, 0, 0]);
      add(t, GEO.capsule, M(0xc98d2e), [0, 0.52, -0.02], [0.18, 0.3, 0.18], [1.5, 0, 0]);
      add(t, GEO.cone, M(0xff8a3c, 0xff6a1a, 0.8), [0, 0.62, -0.28], [0.09, 0.3, 0.09], [-0.9, 0, 0]);
    });
    fig.badgeY = 1.5;
    fig.bubbleY = 0.6;
    fig.bubbleScale = [0.85, 0.7, 0.9];
  } else if (id === 'd-nomade') {
    chibi(M(0xd9c9a8), M(0xa87f55), lightMat, { robe: true, belly: 0xf2e3c4, skin: 0xd9a066 });
    ball(M(0xf2e3c4), 0, 1.36, 0.04, 0.34, 0.28, 0.33); // turban or hood
    ring(M(0xc9a24d), 0, 1.3, 0.02, 0.3);
    bow(-0.48);
    ball(M(0xb4763b), 0.3, 0.5, 0.3, 0.18, 0.22, 0.14); // water flask
  } else if (id === 'd-predone') {
    chibi(M(0x54443a), M(0x362a24), lightMat, { belly: 0x7a6552, skin: 0xc98d5a, mood: 'angry' });
    hood(0x453723);
    box(M(0x2b2118), 0, 1.02, -0.28, 0.34, 0.16, 0.06); // mask
    sword(0.5, 0.62);
    sword(-0.5, 0.62);
    ball(M(0xc9a24d, 0xa87f2e, 0.4), 0.28, 0.44, 0.3, 0.14, 0.16, 0.12); // loot
  } else if (id === 'd-golem') {
    golem(M(0xd9b36a), M(0xa87f3e), 0xffb347);
    box(M(0xc9a24d), 0, 1.06, -0.3, 0.4, 0.1, 0.06); // engraved plate
    ring(M(0xa87f3e), -0.58, 0.32, -0.04, 0.16, [Math.PI / 2, 0, 0]); // bracelets
    ring(M(0xa87f3e), 0.58, 0.32, -0.04, 0.16, [Math.PI / 2, 0, 0]);
    cone(M(0x7ad84f), 0.16, 1.52, -0.08, 0.05, 0.18, [0, 0, -0.4]); // sprout between the stones
    fig.scaleBoost = 1.1;
  } else if (id === 'd-sfinge') {
    quadruped(M(0xd9b36a), M(0xa87f3e), M(0xf7e7bd), { belly: 0xf2dfba, headY: 0.84 });
    ball(M(0x2e5a8a), 0, 0.98, -0.4, 0.33, 0.3, 0.32); // blue nemes
    ball(M(0x2e5a8a), -0.3, 0.72, -0.42, 0.12, 0.3, 0.2);
    ball(M(0x2e5a8a), 0.3, 0.72, -0.42, 0.12, 0.3, 0.2);
    ring(M(0xf2c14e, 0xd9a83e, 0.4), 0, 1.08, -0.48, 0.28, [Math.PI / 2 - 0.35, 0, 0]);
    faceEyes(0.92, -0.74, 0.13, 0.05, 'sleepy');
    wingsPair(0.82, 0.1, M(0xf2dfba), M(0xd9b36a), 0.72);
    tailCone(M(0xa87f3e), 0.6, 0.08, 2.2);
    fig.badgeY = 1.72;
  } else if (id === 'd-oasi') {
    fig.idleAmp = 0;
    cyl(M(0x54c9d9, 0x35a8c9, 0.6), 0, 0.14, 0.1, 0.5, 0.06); // pond
    ring(M(0xe8d9ae), 0, 0.13, 0.1, 0.52);
    for (const [px, pz, ph, lean] of [[-0.3, -0.16, 1.25, 0.22], [0.34, -0.24, 1.45, -0.18], [0.05, 0.38, 1.0, 0.1]] as const) {
      caps(M(0xa87f55), px, ph / 2, pz, 0.07, ph, [0, 0, lean]);
      const topX = px - Math.sin(lean) * ph * 0.55;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cone(M(i % 2 ? 0x4f9e57 : 0x63b86a), topX + Math.cos(a) * 0.3, ph + 0.14, pz + Math.sin(a) * 0.3, 0.07, 0.62, [Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15]);
      }
      noOl(ball(M(0xd9a83e), topX + 0.08, ph - 0.08, pz, 0.06)); // dates
    }
    ball(M(0x7ad84f), -0.44, 0.24, 0.3, 0.16, 0.13, 0.16);
    fig.badgeY = 2.05;
    fig.bubbleY = 0.8;
    fig.bubbleScale = [0.85, 0.95, 0.85];
  } else if (id === 'd-ginn') {
    fig.hover = true;
    chibi(M(0xf2c14e, 0xd9a83e, 0.35), M(0xb8862a), lightMat, {
      robe: true, belly: 0xffe08a, skin: 0xf2c98a, mood: 'sleepy',
      handL: [-0.58, 0.95, -0.18], handR: [0.58, 0.95, -0.18],
    });
    hairCap(0xf7e7bd, true);
    beard(0xf7e7bd, 0.5);
    cone(M(0xf2c98a, 0xd9a83e, 0.3, 0.85), 0, 0.22, 0, 0.3, 0.6, [Math.PI, 0, 0]); // smoke fig.tail
    ball(M(0xc9a24d, 0xa87f2e, 0.5), 0, 0.08, -0.34, 0.2, 0.13, 0.26); // signature lamp
    cone(M(0xc9a24d, 0xa87f2e, 0.5), 0, 0.12, -0.62, 0.06, 0.3, [-Math.PI / 2 - 0.3, 0, 0]);
    ring(M(0xf2c14e, 0xd9a83e, 0.6), -0.58, 0.95, -0.18, 0.11, [0.4, 0.3, 0]); // gold bracelets
    ring(M(0xf2c14e, 0xd9a83e, 0.6), 0.58, 0.95, -0.18, 0.11, [0.4, -0.3, 0]);
    fig.scaleBoost = 1.12;
  } else if (id === 'd-custode') {
    chibi(M(0xb8862a), M(0x7a5a1d), lightMat, { robe: true, belly: 0xd9b36a, skin: 0xd9a066, mood: 'sleepy' });
    wideHat(0xc9a86a);
    beard(0xe8e2d4, 0.48);
    ring(M(0x8a8f96), 0.3, 0.52, -0.4, 0.14, [0.2, 0, 0]); // signature key ring
    for (let i = 0; i < 3; i++) {
      box(M(0xb8bcc4), 0.22 + i * 0.09, 0.3 - (i % 2) * 0.05, -0.42, 0.045, 0.24, 0.03, [0, 0, (i - 1) * 0.25]);
      box(M(0xb8bcc4), 0.25 + i * 0.09, 0.2 - (i % 2) * 0.05, -0.42, 0.09, 0.04, 0.03);
    }
    box(M(0x6b4a2f), -0.46, 0.3, -0.2, 0.3, 0.24, 0.22); // chest
    box(M(0xc9a24d, 0xa87f2e, 0.4), -0.46, 0.44, -0.2, 0.32, 0.06, 0.24);
  } else if (id === 'd-obelisco') {
    fig.idleAmp = 0;
    box(M(0xcbb086), 0, 0.14, 0, 0.92, 0.28, 0.92);
    box(M(0xd9bd8f), 0, 0.95, 0, 0.56, 1.42, 0.56);
    cone(M(0xf2c14e, 0xd9a83e, 0.45), 0, 1.86, 0, 0.42, 0.42); // gold pyramidion
    const crack = M(0xffb347, 0xff9a2a, 0.95);
    noOl(box(crack, -0.1, 1.1, -0.29, 0.04, 0.8, 0.03, [0, 0, 0.3])); // glowing cracks
    noOl(box(crack, 0.14, 0.7, -0.29, 0.04, 0.55, 0.03, [0, 0, -0.4]));
    noOl(octa(M(0xffd98a, 0xffc93c, 1.0), 0, 1.42, -0.3, 0.09, 0.14, 0.04)); // eye or rune
    for (const side of [-1, 1]) {
      box(M(0xd98a4e), side * 0.42, 1.15, 0, 0.16, 0.85, 0.03, [0, 0, side * 0.12]); // banners
      cyl(M(0x8a6238), side * 0.42, 1.62, 0, 0.025, 0.4, [0, 0, Math.PI / 2]);
    }
    fig.badgeY = 2.45;
    fig.bubbleY = 1.0;
    fig.bubbleScale = [0.8, 1.1, 0.8];
  } else {
    return false;
  }
  return true;
}
