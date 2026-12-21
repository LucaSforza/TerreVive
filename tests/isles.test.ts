import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLS, ROWS } from '../src/model/engine';
import { boardViewPref } from '../src/net/protocol';
import {
  dragTo, hitPlane, homeCamera, limit, project, screenRay, zoomAt, type Viewport,
} from '../src/view/isles/camera';
import { cellAt, cellPos, TOP_Y } from '../src/view/isles/grid';
import { pickCell } from '../src/view/isles/pick';

const desktop: Viewport = { w: 1540, h: 784, top: 95, bottom: 190 };
const phone: Viewport = { w: 390, h: 844, top: 90, bottom: 260 };

describe('isles view: independence', () => {
  it('never imports the arena scene', () => {
    const dir = join(process.cwd(), 'src/view/isles');
    for (const file of readdirSync(dir)) {
      expect(readFileSync(join(dir, file), 'utf8'), file).not.toMatch(/from\s+['"][^'"]*scene3d/);
    }
  });

  it('is a valid view preference in the handshake; unknown values are ignored', () => {
    expect(boardViewPref('isles')).toBe('isles');
    expect(boardViewPref('hologram')).toBeUndefined();
  });
});

describe('isles view: camera', () => {
  it.each([['desktop', desktop], ['phone', phone]])('home framing shows every cell between the HUD bands (%s)', (_n, vp) => {
    for (const yaw of [0, Math.PI]) {
      const cam = homeCamera(vp, yaw);
      for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
          const c = cellPos(col, row);
          const p = project(cam, vp, { x: c.x, y: 0, z: c.z });
          expect(p.x).toBeGreaterThan(0);
          expect(p.x).toBeLessThan(vp.w);
          expect(p.y).toBeGreaterThan(vp.top);
          expect(p.y).toBeLessThan(vp.h - vp.bottom);
        }
      }
    }
  });

  it('player 2 sees their own side at the bottom', () => {
    const near = cellPos(3, 0);
    const far = cellPos(3, 8);
    const cam = homeCamera(desktop, Math.PI);
    expect(project(cam, desktop, { ...near, y: 0 }).y).toBeGreaterThan(project(cam, desktop, { ...far, y: 0 }).y);
  });

  it('a screen ray and a projection are inverse operations', () => {
    const cam = { ...homeCamera(desktop, 0.4), tilt: 0.9 };
    const hit = hitPlane(screenRay(cam, desktop, 500, 420))!;
    const back = project(cam, desktop, { x: hit.x, y: 0, z: hit.z });
    expect(back.x).toBeCloseTo(500, 4);
    expect(back.y).toBeCloseTo(420, 4);
  });

  it('dragging keeps the grabbed point under the pointer', () => {
    const cam = homeCamera(desktop, 0);
    const grabbed = hitPlane(screenRay(cam, desktop, 700, 400))!;
    const moved = dragTo(cam, desktop, grabbed, 820, 350);
    const p = project(moved, desktop, { ...grabbed, y: 0 });
    expect(p.x).toBeCloseTo(820, 4);
    expect(p.y).toBeCloseTo(350, 4);
  });

  it('zoom keeps the point under the pointer and respects the limits', () => {
    const home = homeCamera(desktop, 0);
    const spot = hitPlane(screenRay(home, desktop, 820, 380))!;
    const closer = zoomAt(home, desktop, 0.7, 820, 380, home.dist);
    const p = project(closer, desktop, { ...spot, y: 0 });
    expect(p.x).toBeCloseTo(820, 3);
    expect(p.y).toBeCloseTo(380, 3);
    expect(zoomAt(home, desktop, 0.001, 820, 380, home.dist).dist).toBeGreaterThan(home.dist * 0.3);
    expect(zoomAt(home, desktop, 1000, 820, 380, home.dist).dist).toBeLessThan(home.dist * 1.4);
  });

  it('the board can never be dragged off screen', () => {
    const cam = limit({ ...homeCamera(desktop, 0), x: 500, z: -500 }, 60);
    expect(cellAt(cam.x, cam.z)).not.toBeNull();
  });
});

describe('isles view: picking', () => {
  it('finds the cell at every cell centre and nothing out at sea', () => {
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const p = cellPos(col, row);
        expect(cellAt(p.x, p.z)).toEqual({ col, row });
      }
    }
    expect(cellAt(12, 0)).toBeNull();
  });

  it("a tap on the head of a tall piece picks its cell, not the one behind", () => {
    const cam = homeCamera(desktop, 0);
    const c = cellPos(3, 4);
    const head = project(cam, desktop, { x: c.x, y: TOP_Y + 1.5, z: c.z });
    const ray = screenRay(cam, desktop, head.x, head.y);
    const upright = { col: 3, row: 4, ...c, top: TOP_Y + 1.6 };
    expect(pickCell(ray, [upright], () => true)).toEqual({ col: 3, row: 4 });
    expect(pickCell(ray, [], () => true)).not.toEqual({ col: 3, row: 4 });
  });
});
