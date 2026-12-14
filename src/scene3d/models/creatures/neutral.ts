import * as THREE from 'three';
import type { FigureKit } from './kit';

/** Per-card figure details (neutral). Returns false for unknown ids. */
export function buildNeutralFigure(kit: FigureKit, id: string): boolean {
  const {
    fig, pal, ownerColor, body, bodyMat, accentMat, darkMat, lightMat, glowMat, skinMat, eyeMat,
    rngFigure, M, noOl, ball, caps, cone, cyl, box, octa, ring, taper, limb, faceEyes, smile,
    cheeks, wingsPair, makeTail, tailCone, chibi, hairCap, beard, hood, wizardHat, wideHat,
    crown, horns, pointyEars, staff, sword, spear, bow, shieldRound, shieldKite, flameOrb,
    quadruped, roundEars, pointyAnimalEars, antlers, bird, golem, structureBase, mat, GEO, add,
  } = kit;
  if (id === 'n-recluta') {
    chibi(M(0x9a7a52), M(0x6b4a2f), lightMat, { belly: 0xcbb086 });
    hairCap(0x6b4429);
    ball(M(0x7d9b5a), 0, 0.72, 0.3, 0.24, 0.3, 0.16); // backpack
    cyl(M(0xb8a888), 0, 1.0, 0.34, 0.09, 0.4, [0, 0, Math.PI / 2]); // rolled blanket
    sword(0.5, 0.5);
  } else if (id === 'n-guardiano') {
    chibi(M(0x8a6238), M(0x5b3d28), lightMat, { belly: 0xa87f55 });
    ball(M(0x7a7f8a), 0, 1.38, 0.02, 0.3, 0.18, 0.29); // dome helmet
    beard(0x8a6a4a, 0.34);
    shieldRound(-0.34, 0xa87f55, 0xe8c872);
    // signature lantern in the right hand
    cyl(M(0x4c3833), 0.52, 0.62, -0.2, 0.09, 0.2);
    noOl(ball(M(0xffd98a, 0xffc93c, 1.1), 0.52, 0.62, -0.2, 0.065));
    cone(M(0x4c3833), 0.52, 0.78, -0.2, 0.11, 0.12);
  } else if (id === 'n-falco') {
    bird(M(0x9a7a5c), M(0x6b4a2f), M(0xf2e3c4), { beak: 0x4c3833, wingLen: 0.78 });
    ball(M(0x6b4a2f), 0, 1.14, -0.3, 0.28, 0.2, 0.28); // dark hood
    faceEyes(1.08, -0.58, 0.12, 0.052, 'angry');
  } else if (id === 'n-arciere') {
    chibi(M(0x4f7a3e), M(0x35522a), lightMat, { belly: 0x6da653 });
    hood(0x4f7a3e);
    bow(-0.48);
    cyl(M(0x7a5230), 0.18, 0.92, 0.3, 0.09, 0.42, [0.3, 0, -0.35]); // quiver
    cone(M(0xd8dde6), 0.26, 1.16, 0.36, 0.04, 0.16, [0.3, 0, -0.35]);
  } else if (id === 'n-bruto') {
    chibi(M(0x7d9b5a), M(0x5b4632), lightMat, { belly: 0xa8c686, mood: 'happy' });
    fig.scaleBoost = 1.12;
    ball(M(0x5b4632), 0, 1.4, 0.06, 0.24, 0.14, 0.24); // tuft
    noOl(ball(M(0xffb7d5), 0.16, 1.48, -0.1, 0.05)); // signature small flower
    ring(M(0x8a5f3a), 0, 0.44, 0, 0.3); // belt
  } else if (id === 'n-saggia') {
    chibi(M(0x8a7a68), M(0x5b4a3a), lightMat, { robe: true, skin: 0xecc39b });
    hairCap(0xe8e2d4);
    beard(0xf2ede0, 0.55);
    staff(0.5, 0xbfe8dd);
    cyl(M(0xf2dfba), -0.42, 0.52, -0.18, 0.07, 0.34, [0.5, 0, 0.4]); // scroll
  } else if (id === 'n-cavaliere') {
    quadruped(M(0x8a5f3a), M(0x5b3d28), M(0xc9a06b), { belly: 0xa87f55 });
    ball(M(0x4c3833), 0, 0.92, -0.42, 0.16, 0.3, 0.3); // mane
    box(M(0xb48ce8), 0, 0.86, 0.08, 0.52, 0.1, 0.5); // saddle cloth
    // chibi knight in the saddle
    const rider = new THREE.Group();
    rider.position.set(0, 0.62, 0.08);
    rider.scale.setScalar(0.72);
    body.add(rider);
    const savedBody = body;
    void savedBody;
    add(rider, GEO.capsule, M(0xb8bcc4), [0, 0.62, 0], [0.56, 0.42, 0.5]);
    add(rider, GEO.sphere, skinMat, [0, 1.16, -0.02], [0.3, 0.3, 0.28]);
    add(rider, GEO.sphere, M(0xd8dde6), [0, 1.32, 0.04], [0.32, 0.26, 0.31]);
    add(rider, GEO.box, M(0xd94b4b), [0, 1.58, 0.08], [0.07, 0.2, 0.42], [0.3, 0, 0]);
    add(rider, GEO.sphere, eyeMat, [-0.11, 1.2, -0.29], [0.05, 0.06, 0.03], [0, 0, 0], false);
    add(rider, GEO.sphere, eyeMat, [0.11, 1.2, -0.29], [0.05, 0.06, 0.03], [0, 0, 0], false);
    add(rider, GEO.capsule, M(0xb8bcc4), [0.36, 0.66, -0.06], [0.17, 0.24, 0.17], [-0.7, 0, -0.4]);
    spear(0.52);
    fig.badgeY = 2.05;
    fig.bubbleScale = [0.8, 0.95, 0.95];
  } else if (id === 'n-colosso') {
    golem(M(0x7d8a7a), M(0x55634f), 0xb8e986);
    fig.scaleBoost = 1.18;
    ball(M(0x5da653), -0.3, 1.42, 0.05, 0.24, 0.16, 0.24); // moss on the head
    ball(M(0x6db85a), 0.42, 1.05, -0.2, 0.18, 0.14, 0.18);
    cone(M(0x4f9e57), 0.18, 1.52, -0.1, 0.07, 0.24, [0, 0, -0.4]); // sprout
  } else if (id === 'n-torre') {
    structureBase(0xcbb894, 0xa87f55);
    taper(M(0xd9c9a8), 0, 1.28, 0, 0.42, 0.46, 0.72);
    cyl(M(0xa87f55), 0, 1.68, 0, 0.5, 0.1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      box(M(0xcbb894), Math.cos(a) * 0.42, 1.82, Math.sin(a) * 0.42, 0.16, 0.2, 0.16, [0, -a, 0]);
    }
    cone(M(0xc96f4b), 0, 2.06, 0, 0.44, 0.5);
    cyl(M(0x5b4632), 0, 2.42, 0, 0.025, 0.5);
    box(M(ownerColor, ownerColor, 0.3), 0.16, 2.56, 0, 0.32, 0.16, 0.02);
    fig.badgeY = 2.95;
  } else if (id === 'n-alchimista') {
    chibi(M(0x8a6a42), M(0x5b4632), lightMat, { belly: 0xb08d5a });
    wideHat(0x6b5232);
    noOl(ball(M(0x54e0d2, 0x35c4b2, 0.9), -0.18, 1.58, -0.18, 0.07)); // little vials on the hat
    noOl(ball(M(0xb48ce8, 0x9a6ae0, 0.9), 0.02, 1.64, -0.2, 0.06));
    ball(M(0x7a5a38), 0, 0.74, 0.3, 0.27, 0.32, 0.18); // alchemist's backpack
    noOl(ball(M(0x7ad84f, 0x5db83a, 0.9), -0.2, 0.98, 0.34, 0.1, 0.13, 0.1));
    noOl(ball(M(0x9a6ae0, 0x7a4fc9, 0.9), 0.18, 1.02, 0.32, 0.09, 0.12, 0.09));
    noOl(ball(M(0xffd24d, 0xffb347, 1.0), 0.5, 0.56, -0.22, 0.09, 0.12, 0.09)); // flask in hand
    cyl(M(0x8a6238), 0.5, 0.72, -0.22, 0.035, 0.12);
  } else if (id === 'n-bardo') {
    chibi(M(0x3e7a8a), M(0x8a4a3a), lightMat, { belly: 0xd9a86a, mood: 'happy' });
    hairCap(0xb85a32);
    ball(M(0x4f7a3e), 0, 1.42, 0.02, 0.3, 0.15, 0.29); // cap
    cone(M(0xf2f2f2), 0.24, 1.62, 0.05, 0.05, 0.34, [0, 0, -0.7]); // feather
    // signature lute held in front
    ball(M(0xc98d4e), 0.05, 0.52, -0.4, 0.3, 0.34, 0.13);
    noOl(ball(M(0x5b3d28), 0.05, 0.56, -0.52, 0.09, 0.09, 0.03));
    box(M(0x8a5f3a), 0.42, 0.92, -0.42, 0.09, 0.62, 0.05, [0, 0, -0.65]);
    noOl(octa(M(0xffd98a, 0xffc93c, 0.9), -0.42, 1.05, -0.3, 0.05, 0.09, 0.03)); // musical note
  } else if (id === 'n-cacciatore') {
    chibi(M(0x6b5a44), M(0x453723), lightMat, { belly: 0x8a7a5c, mood: 'angry' });
    hairCap(0x453723, true);
    ring(M(0xa89a86), 0, 0.92, 0, 0.3); // fur collar
    ball(M(0xa89a86), 0, 0.86, 0.12, 0.34, 0.22, 0.3);
    // signature crossbow
    box(M(0x7a5230), 0.1, 0.66, -0.48, 0.1, 0.12, 0.62);
    box(M(0x5b3d28), 0.1, 0.7, -0.72, 0.72, 0.06, 0.08, [0, 0.15, 0]);
    cone(M(0xd8dde6), 0.1, 0.68, -0.86, 0.04, 0.16, [-Math.PI / 2, 0, 0]);
    cyl(M(0x5b4632), -0.2, 0.95, 0.3, 0.09, 0.4, [0.3, 0, 0.35]); // quiver
  } else if (id === 'n-regina') {
    fig.hover = true;
    chibi(M(0x2e6f9e), M(0x1d4d6e), lightMat, { dress: true, belly: 0x54a8c9, skin: 0xf6dcc4 });
    hairCap(0x3a2a3a, true);
    crown(0x54e0d2);
    noOl(ball(M(0xff8fab, 0xff6a8a, 0.5), -0.24, 1.52, -0.14, 0.07)); // shells and corals as a crown
    noOl(ball(M(0xffb7d5, 0xff8fab, 0.5), 0.24, 1.5, -0.12, 0.06));
    wingsPair(0.92, 0.16, M(0xbfe8f2, 0x8fd4e8, 0.35, 0.92), M(0xe8f7fb, 0xbfe8f2, 0.3, 0.92), 0.72);
    staff(0.52, 0x54e0d2, 1.35);
    fig.scaleBoost = 1.08;
  } else {
    return false;
  }
  return true;
}
