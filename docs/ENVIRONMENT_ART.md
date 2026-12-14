# Environment art spec (arena, stadium, wells)

Owner: Claude Code (art direction + integration). Models are produced in Blender
5.3 through the MCP for Blender addon, following this spec. Characters (creatures,
gods) are **not** covered here: they stay Ghibli-style and are Phase 1B.

## Direction

- **Realistic environment, readable gameplay.** The place should feel like a real
  open-air amphitheatre built of warm travertine on a calm sea, late afternoon.
  Materials are physically plausible (stone, bronze, oak, linen, glass), with
  weathering: worn edges, darker grime in crevices, slight colour variation per
  block. No toon shading, no outlines, no saturated "cartoon" colours.
- The **game pieces stay readable**: islets are clean hex footprints, and wells
  glow so you can tell charged from empty at a glance.
- Palette: travertine `#d9c7a5`–`#c2a77f`, shadowed stone `#8c7558`, bronze
  `#8a5a2b` with green-grey patina `#6f8a78` in recesses, oak `#6b4a2f`, linen
  `#e9e1cf`. Banners in the two player colours: gold `#e8c872` and purple `#b48ce8`.
  The elixir is a luminous cyan-teal `#5fe3e0`.

## Units and coordinates (must match the game)

- 1 Blender unit = 1 scene unit = hex radius (`HEX_R = 1`). Blender is Z-up;
  export glTF with **+Y up** (the default), so Blender X/−Y map to game X/Z.
- Sea level is **0**. The top of an islet is at **0.46** (`TOP_Y`).
- The board is 7×9 pointy-top hexes, centred on the origin, and spans about
  x ∈ [−6.1, 6.1], z ∈ [−6.8, 6.8] in game coordinates (Blender y = −game z).
- The stadium's **inner wall** is an ellipse with semi-axes **8.35 (x) × 10.35
  (game z)**, standing in the water. Nothing may enter that ellipse except the sea.
- The camera orbits about 20 units from the centre, 35–45° above the horizon,
  from either end (game ±z) and can yaw freely. So the stands must not block the
  board from any side: near-side seating must stay below the camera's line of sight.
  The inner podium wall is about 1.1 high, and seating rakes outward at about 28°.

## Technical rules

- Each asset is one `.glb`, with transforms applied (location/rotation/scale
  zeroed, origin as specified), triangulated on export, **no** cameras or lights.
- Materials: Principled BSDF with **baked image textures** only (base colour
  with ambient occlusion multiplied in, plus a normal map and a roughness/metal
  map). Procedural nodes must be baked before export. Bake with Cycles, 1 UV map
  (`UVMap`) without overlaps for the bake. Texture size is listed per asset.
- Mesh names are part of the contract (code looks them up), listed per asset.
- Triangle budgets are hard limits: this runs on phones.
- Output: `src/assets/models/<name>.glb`. Blender source files go in
  `assets/blender/<name>.blend`, with the textures packed into the file.
- After export, verify by re-importing the glb into an empty scene: check the
  size, the origin, the mesh names and the triangle count.

## Assets

### 1. `arena_stadium.glb` — the amphitheatre (≤ 70k tris, one 2048² texture set)
- Elliptical bowl around the inner ellipse above. Bottom: a stone **podium wall**
  rising from y=−0.3 to y=1.1 at the inner ellipse, with a bronze-capped
  balustrade. Above it, 6–7 rows of stone **seating steps** raking outward up to about
  y=4.8, outer ellipse about 15 × 17 (semi-axes). Then a **colonnade/arcade**
  ring on top (arches every ~2 units, height ~1.6) and the **outer façade**
  with two storeys of arches falling to the water on the outside.
- Two **monumental gates** on the game ±z axis (the players' ends): an arched
  opening in the podium with a carved lintel. Each gate has a small balcony above it, where the
  player's banner hangs.
- Stairs (vomitoria) cutting through the seating every ~45°.
- Seating surfaces must be flat and continuous so instanced spectators can sit
  on them. Put an empty named `SeatRows` with child empties `Row0..RowN` placed
  on the centre line of each row (their scale.x = row semi-axis x, scale.y = row
  semi-axis z, location.z = seat height). Code reads these to place the crowd.
- Mesh names: `Stadium_Stone`, `Stadium_Bronze` (caps, rings), `Stadium_Wood`
  (doors of the gates). Separate meshes so the code can tweak each material.
- Origin at the world origin. Stone weathering: subtle moss and dark water staining
  near y≈0 on the outer façade and on the podium.

### 2. `well_dome.glb` — the elixir well, a glass dome (≤ 5k tris, 1024²)
- Stands on top of an islet: origin at its base centre, base at y=0 (the code
  places it at TOP_Y). Footprint radius ≤ 0.62, total height ≈ 1.35.
- Octagonal stone **plinth** (h≈0.22) → bronze ring → hemispherical-ish **glass
  dome** (radius ≈ 0.42, slightly elongated, height ≈ 0.75) with a bronze
  armillary of 4 thin meridian ribs and a small finial on top.
- Inside the dome is a separate mesh, `Elixir`: the liquid volume, filling the dome
  up to about 85%. **Its origin must be at the bottom of the liquid**, so that scaling
  its y (game Y) from 1 to 0.05 lowers the level. Give it its own simple
  material (the code replaces it with an emissive shader).
- Mesh names: `Well_Plinth`, `Well_Bronze`, `Well_Glass` (own material, the code
  makes it physical glass), `Elixir`.

### 3. `islet_rock.glb` — the islet body (3 variants, ≤ 2.5k tris each, shared 1024²)
- Three objects `Islet_A`, `Islet_B`, `Islet_C`: a natural rock column whose
  **top face is a flat pointy-top hexagon**, circumradius 0.97 (vertices at
  angles 30°+k·60° in game XZ), at y=0.46. The sides fall into the water and
  widen slightly to y=−0.6, with irregular strata, cracks and wet darker rock
  below y≈0.08.
- The flat top is a **separate object** for each variant (`Islet_A_Top`, …): a
  flat hexagon with a radial UV layout, its own material. The code swaps the top
  material per land type (grass, lava rock, sand, shallow water, packed earth).
- Origin at the column's axis, y=0.

### 4. `arena_props.glb` (≤ 3k tris each, shared 1024²)
- `Brazier`: a bronze tripod brazier on a stone base, height ≈ 1.3. Add an empty named
  `Brazier_Flame` where the fire goes.
- `BannerPole`: an oak pole of height 3.2 with a bronze finial and crossbar, plus `Banner`: a
  linen banner 0.9 × 1.8 hanging from the crossbar, **subdivided 6×12** (the code waves
  it in a vertex shader). Banner UVs fill 0..1 (the code tints it with the
  player colour and draws the emblem).
- `Spectator`: one seated human figure, simple but well proportioned, ≤ 350 tris,
  no texture (vertex colour: skin, tunic, legs in distinct greys). The code tints it
  per instance. Origin at the seat contact point.

### 5. `land_props.glb` — decorations on the land islets (≤ 1.5k tris each, one shared 1024² set)
Small set pieces that sit on the flat top of an islet (y=0 = islet top, the
code places them at TOP_Y). Their footprint must fit inside a circle of radius
0.8. Realistic materials, a bit cleaner and more saturated than the stadium so the
land types read at a glance. Origin at the base centre, +Y up. Each is a separate
object with exactly this name:
- Nature: `Tree_Broadleaf_A` (h≈1.1), `Tree_Broadleaf_B` (h≈0.8), `Bush` (h≈0.3),
  `Mushrooms` (a cluster, h≈0.15), `Stump` (h≈0.2).
- Neutral: `Rock_Mossy` (h≈0.25), `PathStones` (3-4 flat stones, h≈0.04).
- Fire: `Tree_Charred` (dead, h≈0.9), `Obsidian` (sharp black glassy rocks, h≈0.3),
  `EmberCrystal` (h≈0.35; give it its own material named `Ember`, which the code makes emissive).
- Water: `Reeds` (a clump, h≈0.45), `LilyPad` (with a flower, flat), `Tree_Willow` (h≈1.1).
- Desert: `Cactus_A` (h≈0.7), `Cactus_B` (h≈0.45), `Palm` (h≈1.2), `Bones` (flat),
  `Rock_Desert` (h≈0.25).
Leaves and reeds may use alpha-tested cards (one alpha texture inside the set).
Name such a material with the suffix `_Cutout`, so the code turns on alphaTest.
