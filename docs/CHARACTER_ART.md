# Character art — creatures and gods (Blender → glTF)

Spec for the 3D figures that stand on the board: one per creature/structure card,
plus the two gods. Companion of `ENVIRONMENT_ART.md`. The environment is realistic,
but **the characters are Ghibli-style**. They are the hand-painted, warm, readable
cast of the card illustrations, not realistic people.

## Reference art (the source of truth)
- `src/assets/cards/<card-id>.webp` is the illustration of each card (480×600).
  **Each figure must be recognisably the character in its card**: silhouette,
  palette, costume, signature props.
- `assets/art-sheets/*.jpg` are character sheets and style explorations.
- `assets/concept/*.jpg` holds the overall arena, card and tile mood.
- The list of figures is every entry in `src/cards.ts` with `type: 'creature'` or
  `type: 'structure'`: 54 cards. Their names and flavour text (EN) are in
  `src/i18n.ts`. Events and spells have no figure.

## Style
- **Proportions:** Ghibli/chibi, with a big head (about 35–40% of the height for
  humanoids), a compact body and soft rounded volumes. The silhouette must read
  at about 60 px tall on screen (camera about 20 units away).
- **Shading:** flat painted colour. The code renders with a toon ramp and an
  outline pass, so:
  - no baked lighting or AO in the colours;
  - only 3–5 colours per character, taken from its card;
  - eyes are big and dark with a white highlight, modelled or painted.
- **Materials:** simple Principled BSDF materials with a base colour, plus
  optionally a small shared painted texture per element file for faces and
  patterns (≤ 512²).
  - Name materials by role. Use `Skin`, `Cloth`, `Metal`, `Hair`, `Eye`, `Glow`, etc.
  - Name the emissive parts `Glow` (fire, magic, crystals); the code makes them glow.
  - The material named **`OwnerAccent`** is recoloured by the code with the
    player colour (a sash, a cape trim or a banner). Every figure should have one
    small `OwnerAccent` part.
- **Budget:** ≤ 3k tris per creature, ≤ 5k for the big ones (colossi,
  leviathan, forest mother) and ≤ 8k per god. Smooth shading, no subdivision
  modifiers left unapplied.

## Units, origin, orientation
- **Units and origin:** 1 unit = hex circumradius. The figure stands on an
  islet top, so its origin is at the **feet centre** (y = 0 = ground).
- **Height:**
  - regular creatures: 0.8–1.0 tall;
  - small ones (imp, falcon, salamander): about 0.6;
  - big ones: up to 1.5;
  - structures: up to 1.4.
- **Footprint:** keep it within a radius of 0.6. Flyers hover in code, so model
  them at rest with their feet at y = 0.
- **Orientation:** the figure faces **−Z in three.js**, which means it looks
  toward **+Y in Blender** (the glTF exporter maps Blender +Y to −Z). Re-import
  the file to check.

## Hierarchy (the contract with the code)
For each card, one root empty named exactly the **card id** (e.g. `f-draghetto`),
with children:
- `Body`: every mesh of the figure goes here or below it. The code bobs and
  breathes this node.
- `Wing_L` and `Wing_R` (flyers only): the wing meshes, each with its **origin at
  the shoulder joint**. The code flaps them around their local Z.
- `Tail` (optional): origin at the tail root. The code sways it around its local Y.
- `Head` (optional): origin at the neck. The code may turn it toward targets.
- `Weapon` (optional): the main held prop.

Gods: root empties `God_A` and `God_B`, two distinct deities, each 2.0–2.4 tall.
They stand on the large god islet (the code places them).
- Their silhouettes are regal and benevolent: the robed guardian spirits of the arena.
- Each god has a `Body`, a raised hand holding an `Orb` (a mesh with its origin
  at the orb centre), and `OwnerAccent` parts.

## Output
One file per element. Each file holds all the roots of that element:
`src/assets/models/units_neutra.glb`, `units_fuoco.glb`, `units_acqua.glb`,
`units_natura.glb`, `units_deserto.glb`, and `gods.glb`.

Element by card-id prefix: `n-` neutra, `f-` fuoco, `a-` acqua, `v-` natura,
`d-` deserto.

Sources go in `assets/blender/units_<element>.blend` and `assets/blender/gods.blend`.

Export: glTF binary, +Y up, apply modifiers, include custom properties off, no
animations, JPEG or PNG textures. Target size: ≤ 1.5 MB per file.
