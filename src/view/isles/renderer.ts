// Stage of the isles view: WebGL renderer, light, sea, camera and an
// on-demand loop. Nothing is drawn while nothing changes; the sea and the
// idle motion tick at ~30 fps, and only in Medium/High with animations on.
import * as THREE from 'three';
import {
  band, FOV, homeCamera, cameraBasis, project, screenRay,
  type CameraState, type Ray, type Viewport,
} from './camera';
import type { CameraRig } from './input';

export type Quality = 'bassa' | 'media' | 'alta';

/** Upper bound of shaded pixels per frame, whatever the screen density. */
const MAX_PIXELS: Record<Quality, number> = { bassa: 1.2e6, media: 2.5e6, alta: 4e6 };
const AMBIENT_MS = 31;
const HORIZON = 0xf6d9ae;

export interface Stage extends CameraRig {
  scene: THREE.Scene;
  canvas: HTMLCanvasElement;
  /** Requests a redraw; `shadows` when something that casts one moved. */
  invalidate(shadows?: boolean): void;
  /** Called before each frame; returns true while it needs more frames. */
  onStep(step: (dt: number, time: number) => boolean): void;
  setAnimations(on: boolean): void;
  setQuality(quality: Quality): void;
  setInsets(top: number, bottom: number): void;
  setFlipped(flipped: boolean): void;
  resize(): void;
  goHome(): void;
  onMoved(cb: (moved: boolean) => void): void;
  ray(clientX: number, clientY: number): Ray | null;
  toClient(x: number, y: number, z: number): { x: number; y: number };
  ambient(): boolean;
  /** Current distance relative to the opening framing (1 = home). */
  zoom(): number;
  dispose(): void;
}

/** Tileable web of light lines (cellular noise), computed once. */
function causticsTexture(): THREE.DataTexture {
  const N = 128;
  const pts: Array<[number, number]> = [];
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 22; i++) pts.push([rnd(), rnd()]);
  const data = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let a = 9;
      let b = 9;
      for (const [px, py] of pts) {
        let dx = Math.abs(px - x / N);
        let dy = Math.abs(py - y / N);
        dx = Math.min(dx, 1 - dx);
        dy = Math.min(dy, 1 - dy);
        const d = Math.hypot(dx, dy);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
      data[y * N + x] = Math.max(0, 1 - (b - a) * 16) * 255;
    }
  }
  const texture = new THREE.DataTexture(data, N, N, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createStage(host: HTMLElement, initialQuality: Quality): Stage | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HORIZON);
  scene.fog = new THREE.Fog(HORIZON, 110, 230);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 2, 420);

  scene.add(new THREE.HemisphereLight(0xe3eeff, 0x4f8088, 1.5));
  const sun = new THREE.DirectionalLight(0xffdba6, 2.9);
  sun.position.set(-11, 19, 7);
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0015;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -10.5, right: 10.5, top: 10.5, bottom: -10.5, near: 4, far: 44 });
  scene.add(sun);

  // ----- sea: one plane, two scrolling reads of one small texture -----
  const caustics = causticsTexture();
  const uTime = { value: 0 };
  const seaMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  seaMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime, uCaustics: { value: caustics } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;\nuniform float uTime;\nuniform sampler2D uCaustics;')
      .replace(
        '#include <color_fragment>',
        `float far = smoothstep(4.0, 26.0, length(vSea * vec2(1.12, 1.0)));
        vec3 sea = mix(vec3(0.045, 0.36, 0.43), vec3(0.012, 0.13, 0.25), far);
        float w1 = texture2D(uCaustics, vSea * 0.15 + vec2(uTime * 0.008, uTime * 0.005)).r;
        float w2 = texture2D(uCaustics, vSea * 0.11 - vec2(uTime * 0.006, uTime * 0.009) + 0.37).r;
        float web = min(w1, w2);
        sea += vec3(0.09, 0.20, 0.19) * smoothstep(0.15, 0.75, web) * (1.0 - 0.6 * far);
        diffuseColor.rgb = sea;`,
      );
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.receiveShadow = true;
  scene.add(sea);

  // ----- camera -----
  const vp: Viewport = { w: 1, h: 1, top: 0, bottom: 0 };
  let homeYaw = 0;
  let home = homeCamera({ w: 800, h: 600, top: 0, bottom: 0 }, 0);
  let goal: CameraState = { ...home };
  let view: CameraState = { ...home };
  let moved = false;
  let movedCb: (moved: boolean) => void = () => undefined;

  let quality = initialQuality;
  let animations = true;
  let disposed = false;
  let dirty = true;
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let time = 0;
  const steps: Array<(dt: number, time: number) => boolean> = [];

  const ambient = (): boolean => animations && quality !== 'bassa';

  function setMoved(next: boolean): void {
    if (moved === next) return;
    moved = next;
    movedCb(moved);
  }

  function easeCamera(dt: number): boolean {
    const k = animations ? 1 - Math.exp(-dt * 9) : 1;
    let rest = 0;
    for (const key of ['x', 'z', 'dist', 'yaw', 'tilt'] as const) {
      const d = goal[key] - view[key];
      rest = Math.max(rest, Math.abs(d));
      view[key] = Math.abs(d) < 0.0008 ? goal[key] : view[key] + d * k;
    }
    return rest >= 0.0008;
  }

  function applyCamera(): void {
    const { eye, up, forward } = cameraBasis(view);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.up.set(up.x, up.y, up.z);
    camera.lookAt(eye.x + forward.x, eye.y + forward.y, eye.z + forward.z);
  }

  // Steps call invalidate() while a frame runs: it must only mark the
  // frame dirty, or every frame would schedule two more.
  let inFrame = false;
  function request(): void {
    if (!raf && !inFrame && !disposed) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function frame(now: number): void {
    raf = 0;
    // Another screen is showing: sleep until the shell mounts us again.
    if (disposed || !canvas.isConnected) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (ambient()) time += dt;
    inFrame = true;
    let active = easeCamera(dt);
    for (const step of steps) active = step(dt, time) || active;
    inFrame = false;
    if (active || dirty || (ambient() && now - lastDraw >= AMBIENT_MS)) {
      dirty = false;
      lastDraw = now;
      uTime.value = time;
      applyCamera();
      renderer.render(scene, camera);
    }
    if (active || ambient()) {
      raf = requestAnimationFrame(frame);
    }
  }

  function invalidate(shadows = false): void {
    if (shadows) renderer.shadowMap.needsUpdate = true;
    dirty = true;
    request();
  }

  function reframe(): void {
    const next = homeCamera(vp, homeYaw);
    const ratio = next.dist / home.dist;
    home = next;
    if (moved) goal = { ...goal, dist: goal.dist * ratio };
    else goal = { ...home };
  }

  function resize(): void {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (disposed || w < 2 || h < 2) return;
    const first = vp.w === 1;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS[quality] / (w * h)));
    const resized = w !== vp.w || h !== vp.h || Math.abs(ratio - renderer.getPixelRatio()) > 0.001;
    vp.w = w;
    vp.h = h;
    if (resized) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
    }
    const b = band(vp);
    camera.aspect = w / b.height;
    camera.setViewOffset(w, b.height, 0, -b.top, w, h);
    camera.updateProjectionMatrix();
    reframe();
    if (first) view = { ...goal };
    invalidate();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);

  function setQuality(next: Quality): void {
    quality = next;
    const shadows = quality !== 'bassa';
    renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows;
    resize();
    invalidate(true);
  }
  setQuality(initialQuality);

  return {
    scene,
    canvas,
    invalidate,
    onStep: (step) => void steps.push(step),
    setAnimations(on) {
      if (on !== animations) {
        animations = on;
        invalidate(true);
      }
    },
    setQuality,
    setInsets(top, bottom) {
      // The HUD grows and shrinks by a line during play: do not reframe for that.
      if (Math.abs(top - vp.top) < 28 && Math.abs(bottom - vp.bottom) < 28) return;
      vp.top = top;
      vp.bottom = bottom;
      resize();
    },
    setFlipped(flipped) {
      const yaw = flipped ? Math.PI : 0;
      if (yaw === homeYaw) return;
      homeYaw = yaw;
      home = homeCamera(vp, yaw);
      goal = { ...home };
      setMoved(false);
      if (!animations) view = { ...goal };
      invalidate();
    },
    resize,
    goHome() {
      // Unwind full turns so the camera takes the short way back.
      const turn = Math.PI * 2;
      view.yaw -= Math.round((view.yaw - home.yaw) / turn) * turn;
      goal = { ...home };
      setMoved(false);
      invalidate();
    },
    onMoved(cb) {
      movedCb = cb;
    },
    viewport: () => vp,
    homeDist: () => home.dist,
    goal: () => goal,
    steer(next, snap) {
      goal = next;
      if (snap) view = { ...next };
      setMoved(
        Math.hypot(goal.x - home.x, goal.z - home.z) > 0.15 ||
          Math.abs(goal.dist / home.dist - 1) > 0.02 ||
          Math.abs(goal.yaw - home.yaw) > 0.02 ||
          Math.abs(goal.tilt - home.tilt) > 0.02,
      );
      invalidate();
    },
    ray(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (rect.width < 2 || x < 0 || y < 0 || x > rect.width || y > rect.height) return null;
      return screenRay(view, vp, x, y);
    },
    toClient(x, y, z) {
      const rect = canvas.getBoundingClientRect();
      const p = project(view, vp, { x, y, z });
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    ambient,
    zoom: () => view.dist / home.dist,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        for (const m of mats) {
          (m as THREE.SpriteMaterial).map?.dispose();
          m.dispose();
        }
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      caustics.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      // Views can be switched mid-match: free the GL context right away.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
