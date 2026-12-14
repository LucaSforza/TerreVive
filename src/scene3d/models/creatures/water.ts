import * as THREE from 'three';
import type { FigureKit } from './kit';

/** Per-card figure details (water). Returns false for unknown ids. */
export function buildWaterFigure(kit: FigureKit, id: string): boolean {
  const {
    fig, pal, ownerColor, body, bodyMat, accentMat, darkMat, lightMat, glowMat, skinMat, eyeMat,
    rngFigure, M, noOl, ball, caps, cone, cyl, box, octa, ring, taper, limb, faceEyes, smile,
    cheeks, wingsPair, makeTail, tailCone, chibi, hairCap, beard, hood, wizardHat, wideHat,
    crown, horns, pointyEars, staff, sword, spear, bow, shieldRound, shieldKite, flameOrb,
    quadruped, roundEars, pointyAnimalEars, antlers, bird, golem, structureBase, mat, GEO, add,
  } = kit;
  if (id === 'a-ondina') {
    fig.hover = true;
    chibi(M(0x54b8d9), M(0x2e7fa8), lightMat, { dress: true, belly: 0xbfeef7, skin: 0xd8f4f2 });
    hairCap(0x35a8d9, true);
    noOl(ball(M(0xbfeef7, 0x8fe3dd, 0.7), -0.3, 1.44, -0.16, 0.07)); // drops in the hair
    noOl(ball(M(0xbfeef7, 0x8fe3dd, 0.7), 0.28, 1.36, -0.2, 0.055));
    wingsPair(0.9, 0.16, M(0xbfeef7, 0x8fe3dd, 0.4, 0.9), M(0xe8fbff, 0xbfeef7, 0.35, 0.9), 0.55);
    ring(M(0x8fe3dd, 0x54e0d2, 0.7), 0, 0.1, 0, 0.42); // ripple at the feet
  } else if (id === 'a-tartaruga') {
    quadruped(M(0x6da87a), M(0x4a7a56), M(0xd8e8c4), { belly: 0xe4f2c4, headY: 0.68, bodyY: 0.46, bulky: 1.2 });
    ball(M(0x3e7a5a), 0, 0.72, 0.08, 0.48, 0.3, 0.54); // carapace
    ball(M(0x54a87a), 0, 0.86, 0.08, 0.34, 0.2, 0.4);
    noOl(ball(M(0xff8fab), -0.18, 1.02, -0.05, 0.07)); // signature corals
    noOl(ball(M(0xffb347), 0.14, 1.06, 0.16, 0.06));
    cone(M(0xff8a7a), 0.02, 1.1, -0.18, 0.05, 0.18, [0, 0, 0.3]);
    fig.badgeY = 1.55;
  } else if (id === 'a-serpente' || id === 'a-leviatano') {
    const big = id === 'a-leviatano';
    fig.hover = true;
    const sea = M(big ? 0x2e7fc4 : 0x2ea89e);
    const seaLight = M(0xbfe8dd);
    ring(sea, 0, 0.18, 0.06, 0.36);
    ring(sea, 0, 0.38, 0.02, 0.27);
    caps(sea, 0, 0.72, -0.16, 0.14, 0.62, [0.42, 0, 0]);
    ball(seaLight, 0, 0.66, -0.3, 0.11, 0.26, 0.1);
    ball(sea, 0, 1.08, -0.42, 0.27, 0.25, 0.3);
    ball(sea, 0, 0.98, -0.68, 0.19, 0.15, 0.2);
    faceEyes(1.16, -0.64, 0.13, 0.052, big ? 'angry' : 'happy');
    for (const side of [-1, 1]) cone(M(0x8fe3dd, 0x54e0d2, 0.4), side * 0.3, 1.12, -0.34, 0.05, 0.3, [0, 0, side * -1.1]); // fin-horns
    cone(M(0x8fe3dd, 0x54e0d2, 0.4), 0, 1.38, -0.36, 0.06, 0.3, [-0.4, 0, 0]); // crest
    if (big) {
      for (const side of [-1, 1]) cone(M(0xffffff), side * 0.1, 0.84, -0.8, 0.035, 0.14, [Math.PI, 0, 0]); // tusks
      fig.scaleBoost = 1.2;
    }
    makeTail(0.34, 0.16, 0.3, (t) => {
      add(t, GEO.cone, sea, [0.14, 0.1, 0.1], [0.09, 0.5, 0.04], [1.1, 0, -0.9]);
    });
    fig.badgeY = 1.72;
    fig.bubbleY = 0.8;
  } else if (id === 'a-maga') {
    chibi(M(0x2e6fc9), M(0x1d4d8a), lightMat, { robe: true, belly: 0x8fc9e8, skin: 0xf6dcc4 });
    hairCap(0x2a3a6e, true);
    ring(M(0x8fe3dd, 0x54e0d2, 0.6), 0, 1.44, -0.06, 0.24, [Math.PI / 2 - 0.25, 0, 0]); // diadem
    staff(0.52, 0xbfeaff);
    noOl(ball(M(0x8fe3dd, 0x54e0d2, 0.8), -0.5, 0.72, -0.3, 0.08)); // water orb in hand
  } else if (id === 'a-faro') {
    structureBase(0xe8e2d4, 0xb85a4a);
    taper(M(0xf2ede0), 0, 1.3, 0, 0.3, 0.42, 0.85);
    cyl(M(0xc94f3a), 0, 1.18, 0, 0.38, 0.2);
    cyl(M(0x4c3833), 0, 1.82, 0, 0.3, 0.12);
    noOl(ball(M(0xfff2b8, 0xffd98a, 1.2), 0, 2.02, 0, 0.2)); // lamp
    cone(M(0xb85a4a), 0, 2.32, 0, 0.34, 0.36);
    fig.badgeY = 2.85;
  } else if (id === 'a-sirena') {
    fig.hover = true;
    chibi(M(0x3aa88f), M(0x2e7a6e), lightMat, { dress: true, belly: 0xbfe8dd, skin: 0xf6dcc4, mood: 'sleepy' });
    hairCap(0x2e8fc4, true);
    noOl(ball(M(0xfff2f7), -0.24, 1.46, -0.16, 0.06)); // shell in the hair
    noOl(ball(M(0xffb7d5), 0.22, 1.4, -0.2, 0.05));
    cone(M(0x3aa88f), 0, 0.16, 0.3, 0.2, 0.55, [1.9, 0, 0]); // mermaid fig.tail behind the skirt
    cone(M(0x54c9a8), -0.12, 0.1, 0.52, 0.1, 0.34, [2.2, 0, 0.6]);
    cone(M(0x54c9a8), 0.12, 0.1, 0.52, 0.1, 0.34, [2.2, 0, -0.6]);
    noOl(octa(M(0xbfeaff, 0x8fd4ff, 0.9), 0.48, 1.3, -0.3, 0.05, 0.1, 0.03)); // musical note
    noOl(octa(M(0xbfeaff, 0x8fd4ff, 0.9), -0.44, 1.44, -0.26, 0.04, 0.08, 0.03));
  } else if (id === 'a-kraken') {
    fig.hover = true;
    ball(M(0x4a7a9e), 0, 0.86, 0.02, 0.46, 0.52, 0.44); // hood-head
    ball(M(0x6ea8c9), 0, 0.72, -0.24, 0.34, 0.36, 0.26);
    faceEyes(0.98, -0.46, 0.17, 0.075, 'angry');
    cheeks(0.8, -0.44, 0.28);
    smile(0.72, -0.5, 0.09);
    cone(M(0x4a7a9e), 0, 1.48, 0.06, 0.3, 0.44, [0.25, 0, 0]); // tip of the cloak
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const tx = Math.cos(a) * 0.42;
      const tz = Math.sin(a) * 0.42;
      caps(M(i % 2 ? 0x4a7a9e : 0x5a8ab0), tx, 0.3, tz, 0.11, 0.62, [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55]);
      ball(M(0x6ea8c9), tx * 1.35, 0.1, tz * 1.35, 0.1, 0.09, 0.1);
    }
    makeTail(0.5, 0.42, -0.3, (t) => {
      add(t, GEO.capsule, M(0x4a7a9e), [0.16, 0.22, 0], [0.2, 0.34, 0.2], [0, 0, -0.7]);
      add(t, GEO.sphere, M(0x6ea8c9), [0.34, 0.48, 0], [0.11, 0.11, 0.11]);
    });
    fig.badgeY = 1.95;
    fig.bubbleY = 0.85;
    fig.bubbleScale = [0.85, 0.95, 0.85];
    fig.scaleBoost = 1.24;
  } else if (id === 'a-guardiano-marea') {
    chibi(M(0x8a9aa8), M(0x5a6a7a), lightMat, { belly: 0xb8c9d4, skin: 0xd9c9b8, mood: 'angry' });
    ball(M(0xb8c9d4), 0, 1.36, 0.03, 0.32, 0.27, 0.31); // helmet
    box(M(0x5a6a7a), 0, 1.16, -0.3, 0.3, 0.1, 0.05); // visor
    noOl(ball(M(0xff8fab), -0.26, 1.56, -0.08, 0.07)); // corals on the helmet
    noOl(ball(M(0xffb347), 0.24, 1.52, -0.14, 0.06));
    // signature wave shield
    fig.hasShield = true;
    ball(M(0x2e8fc4), -0.36, 0.6, -0.38, 0.32, 0.44, 0.1);
    ball(M(0xe8fbff), -0.36, 0.94, -0.44, 0.24, 0.14, 0.08);
    ring(M(0x8fe3dd, 0x54e0d2, 0.5), -0.36, 0.58, -0.48, 0.18, [0, 0, 0]);
    spear(0.52, 0x8fe3dd);
    fig.scaleBoost = 1.1;
  } else if (id === 'a-fontana') {
    fig.idleAmp = 0;
    cyl(M(0xb8c4c8), 0, 0.22, 0, 0.56, 0.3); // basin
    cyl(M(0x54d8f2, 0x35c4ee, 0.8), 0, 0.38, 0, 0.48, 0.05);
    taper(M(0xc9d4d8), 0, 0.72, 0, 0.2, 0.3, 0.62);
    cyl(M(0xb8c4c8), 0, 1.08, 0, 0.38, 0.14); // upper bowl
    cyl(M(0x54d8f2, 0x35c4ee, 0.8), 0, 1.17, 0, 0.32, 0.04);
    ball(M(0x8fa8b8), 0, 1.36, 0, 0.16, 0.2, 0.16); // central fish
    cone(M(0x8fa8b8), 0, 1.58, 0.08, 0.12, 0.3, [0.5, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const fx = Math.cos(a) * 0.34;
      const fz = Math.sin(a) * 0.34;
      ball(M(0x9ab8c4), fx, 0.92, fz, 0.11, 0.09, 0.13); // side fish
      cyl(M(0xbfeaff, 0x8fd4ff, 0.7, 0.85), fx * 1.25, 0.62, fz * 1.25, 0.028, 0.52); // jets
    }
    noOl(ball(M(0xe8fbff, 0xbfeaff, 0.9), 0, 1.72, -0.08, 0.07)); // drop on top
    fig.badgeY = 2.1;
    fig.bubbleY = 0.85;
    fig.bubbleScale = [0.85, 0.95, 0.85];
  } else {
    return false;
  }
  return true;
}
