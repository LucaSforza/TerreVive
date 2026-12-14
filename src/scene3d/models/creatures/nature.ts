import * as THREE from 'three';
import type { FigureKit } from './kit';

/** Per-card figure details (nature). Returns false for unknown ids. */
export function buildNatureFigure(kit: FigureKit, id: string): boolean {
  const {
    fig, pal, ownerColor, body, bodyMat, accentMat, darkMat, lightMat, glowMat, skinMat, eyeMat,
    rngFigure, M, noOl, ball, caps, cone, cyl, box, octa, ring, taper, limb, faceEyes, smile,
    cheeks, wingsPair, makeTail, tailCone, chibi, hairCap, beard, hood, wizardHat, wideHat,
    crown, horns, pointyEars, staff, sword, spear, bow, shieldRound, shieldKite, flameOrb,
    quadruped, roundEars, pointyAnimalEars, antlers, bird, golem, structureBase, mat, GEO, add,
  } = kit;
  if (id === 'v-orso') {
    quadruped(M(0xa87a52), M(0x7a5636), M(0xe8d0ae), { belly: 0xd9b98a, bulky: 1.15 });
    roundEars(M(0xa87a52), M(0xe8d0ae));
    tailCone(M(0x7a5636), 0.3, 0.1, 2.4);
  } else if (id === 'v-driade') {
    chibi(M(0x6db85a), M(0x4a7a3a), lightMat, { dress: true, belly: 0xa8d86e, skin: 0xe8f2d0, mood: 'sleepy' });
    hairCap(0x4f9e57, true);
    for (let i = 0; i < 3; i++) cone(M(0x7ad84f), -0.16 + i * 0.16, 1.52, -0.1, 0.06, 0.24, [0.3, 0, (i - 1) * -0.4]); // leaves on the head
    noOl(ball(M(0xffb7d5), 0.2, 1.44, -0.22, 0.05));
    staff(0.5, 0xb8e986, 1.25);
  } else if (id === 'v-cinghiale') {
    quadruped(M(0x7a5a48), M(0x54402f), M(0xc9a888), { belly: 0xa8886a, mood: 'angry', bulky: 1.18, headY: 0.74 });
    ball(M(0xd98a9a), 0, 0.62, -0.8, 0.13, 0.11, 0.08); // pink snout
    for (const side of [-1, 1]) cone(M(0xf7efdc), side * 0.17, 0.58, -0.74, 0.04, 0.2, [-0.5, 0, side * -0.35]); // tusks
    pointyAnimalEars(M(0x54402f), 1.02, 0.2, 0.22);
    for (let i = 0; i < 3; i++) cone(M(0x453723), 0, 0.92 - i * 0.05, -0.18 + i * 0.26, 0.09, 0.3, [-0.45, 0, 0]); // bristles
    tailCone(M(0x54402f), 0.4, 0.05, 2.3);
  } else if (id === 'v-lupo' || id === 'd-sciacallo') {
    const jackal = id === 'd-sciacallo';
    quadruped(M(jackal ? 0xd9b36a : 0x8a8f96), M(jackal ? 0xa87f3e : 0x5a6068), M(0xf2e8d4), {
      belly: 0xe8dcc0, mood: jackal ? 'happy' : 'angry',
    });
    pointyAnimalEars(M(jackal ? 0xd9b36a : 0x8a8f96), 1.14, 0.17, jackal ? 0.38 : 0.28);
    if (jackal) {
      ball(M(0xb85a32), 0.44, 0.34, -0.5, 0.16, 0.18, 0.16); // signature gold pouch
      cyl(M(0x8a5a1d), 0.44, 0.54, -0.5, 0.07, 0.1);
      noOl(ball(M(0xffd24d, 0xffb347, 0.8), 0.3, 0.12, -0.72, 0.05, 0.03, 0.05));
      noOl(ball(M(0xffd24d, 0xffb347, 0.8), 0.48, 0.1, -0.78, 0.045, 0.03, 0.045));
    }
    tailCone(M(jackal ? 0xa87f3e : 0x6e747c), 0.62, 0.11, 2.1);
  } else if (id === 'v-albero' || id === 'v-madre-foresta') {
    const mother = id === 'v-madre-foresta';
    taper(M(0x7a5230), 0, 0.55, 0, 0.26, 0.44, 1.1);
    faceEyes(0.78, -0.32, 0.12, 0.05, mother ? 'sleepy' : 'happy');
    beard(0x5da653, 0.5);
    for (const side of [-1, 1]) limb(M(0x7a5230), [side * 0.24, 0.95, -0.05], [side * 0.68, 1.18, -0.1], 0.085); // branch-arms
    ball(M(0x4f9e57), 0, 1.52, 0, 0.52, 0.46, 0.52); // canopy
    ball(M(0x6db85a), -0.42, 1.3, 0.12, 0.34, 0.3, 0.34);
    ball(M(0x5da653), 0.42, 1.34, -0.1, 0.32, 0.28, 0.32);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      cone(M(0x6b4a2f), Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4, 0.09, 0.32, [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7]); // roots
    }
    if (mother) {
      fig.scaleBoost = 1.22;
      noOl(ball(M(0xff8fab), -0.3, 1.78, -0.3, 0.07)); // flowers and little birds in the canopy
      noOl(ball(M(0xffd24d), 0.34, 1.84, -0.2, 0.06));
      ball(M(0x54a8d9), 0.1, 1.96, -0.28, 0.09, 0.08, 0.11);
      cone(M(0xf2a63c), 0.1, 1.95, -0.42, 0.035, 0.1, [-Math.PI / 2, 0, 0]);
    } else {
      noOl(ball(M(0xd94b4b), -0.34, 1.62, -0.34, 0.06)); // apples
      noOl(ball(M(0xd94b4b), 0.3, 1.48, -0.4, 0.055));
    }
    fig.badgeY = 2.3;
    fig.bubbleY = 0.95;
    fig.bubbleScale = [0.85, 1.05, 0.85];
  } else if (id === 'v-bosco') {
    fig.idleAmp = 0;
    cyl(M(0x8a9a86), 0, 0.12, 0, 0.54, 0.2);
    for (const [tx, tz, ts] of [[-0.34, 0.18, 0.9], [0.36, 0.1, 1.05], [0, -0.3, 0.75]] as const) {
      taper(M(0x7a5230), tx, 0.55 * ts, tz, 0.09 * ts, 0.15 * ts, 0.85 * ts);
      ball(M(0x4f9e57), tx, 1.18 * ts, tz, 0.36 * ts, 0.34 * ts, 0.36 * ts);
      ball(M(0x6db85a), tx + 0.2 * ts, 1.0 * ts, tz + 0.1, 0.24 * ts, 0.22 * ts, 0.24 * ts);
    }
    for (const [mx, mz] of [[-0.42, -0.3], [0.44, -0.34], [0.12, 0.44]] as const) {
      cyl(M(0xf2e3c4), mx, 0.28, mz, 0.05, 0.16);
      ball(M(0xd94b4b, 0xb83a3a, 0.35), mx, 0.4, mz, 0.12, 0.08, 0.12); // mushrooms
    }
    noOl(octa(M(0xb8e986, 0x8fd45a, 0.9), 0, 0.72, -0.1, 0.09, 0.14, 0.09)); // glowing seed
    fig.badgeY = 1.95;
    fig.bubbleY = 0.8;
    fig.bubbleScale = [0.85, 0.9, 0.85];
  } else if (id === 'v-cervo') {
    quadruped(M(0xb87a4e), M(0x8a5a36), M(0xf2e3c4), { belly: 0xe8d0ae, headY: 0.88 });
    antlers(0x8a6a42, 1.16);
    pointyAnimalEars(M(0xb87a4e), 1.12, 0.26, 0.24);
    for (const [sx, sy, sz] of [[-0.2, 0.82, 0.1], [0.18, 0.78, 0.3], [0.05, 0.86, -0.12]] as const) {
      noOl(ball(M(0xf7efdc), sx, sy, sz, 0.05, 0.03, 0.05)); // spots
    }
    noOl(ball(M(0x7ad84f), -0.3, 1.5, -0.4, 0.05, 0.07, 0.03)); // leaves between the antlers
    noOl(ball(M(0xa8d86e), 0.32, 1.56, -0.42, 0.045, 0.065, 0.03));
    tailCone(M(0xf2e3c4), 0.32, 0.09, 2.5);
    fig.badgeY = 1.95;
  } else if (id === 'v-spirito-foglia') {
    fig.hover = true;
    fig.scaleBoost = 0.85;
    chibi(M(0x7ad84f, 0x5db83a, 0.35), M(0x4f9e57), lightMat, { dress: true, belly: 0xd8f2a8, skin: 0xe8f7c8, mood: 'happy' });
    cone(M(0x4f9e57), 0, 1.56, -0.04, 0.24, 0.42, [0.35, 0, 0.15]); // leaf-hat
    wingsPair(0.92, 0.16, M(0xb8e986, 0x8fd45a, 0.4, 0.92), M(0xd8f2a8, 0xb8e986, 0.35, 0.92), 0.6);
    noOl(octa(M(0xfff2b8, 0xffd98a, 1.0), 0.5, 0.78, -0.3, 0.05, 0.09, 0.03)); // firefly
  } else if (id === 'v-tasso') {
    quadruped(M(0x6e6a66), M(0x45413e), M(0xf2ede0), { belly: 0xd8d2c4, mood: 'angry', bulky: 1.22, headY: 0.72 });
    ball(M(0xf2ede0), 0, 0.86, -0.52, 0.26, 0.2, 0.24); // white muzzle
    for (const side of [-1, 1]) box(M(0x2b2118), side * 0.14, 0.84, -0.7, 0.09, 0.3, 0.06, [0.2, 0, side * 0.25]); // black stripes
    faceEyes(0.84, -0.74, 0.13, 0.048, 'angry');
    roundEars(M(0x45413e), M(0xf2ede0), 0.98, 0.2);
    shieldKite(-0.44, 0xa87f55, 0x7ad84f);
    ball(M(0x8a5f3a), 0, 1.06, -0.48, 0.11, 0.09, 0.11); // acorn on the head
    cone(M(0x6b4a2f), 0, 1.18, -0.48, 0.05, 0.12, [0, 0, 0.3]);
    tailCone(M(0x45413e), 0.36, 0.1, 2.4);
  } else {
    return false;
  }
  return true;
}
