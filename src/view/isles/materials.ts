// The one painted look of the isles view: toon shading over vertex
// colours. Vertex alpha carries the glow (1 = matte, 0 = fully luminous),
// so lava, crystals and lanterns need no extra material or texture.
import * as THREE from 'three';

export interface PaintMaterial extends THREE.MeshToonMaterial {
  /** Multiplier of the painted glow (0 = lights off). */
  glow: { value: number };
}

let ramp: THREE.DataTexture | null = null;
function toonRamp(): THREE.DataTexture {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([120, 178, 226, 255]), 4, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  return ramp;
}

/** `ink`: darkens the silhouette edge (figures), a free replacement for outlines. */
export function paintMaterial(ink = false): PaintMaterial {
  const material = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: toonRamp(),
  }) as PaintMaterial;
  material.glow = { value: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = material.glow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_COLOR_ALPHA
          totalEmissiveRadiance += diffuseColor.rgb * (1.0 - vColor.a) * uGlow;
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `${ink ? 'outgoingLight *= mix(0.42, 1.0, smoothstep(0.12, 0.34, abs(dot(normalize(normal), normalize(vViewPosition)))));' : ''}
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => (ink ? 'isles-ink' : 'isles-paint');
  return material;
}
