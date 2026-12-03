# Bear character asset contract

This folder is reserved for original Blender-authored character assets. Do not add
third-party game rips, commercial-game models, or unlicensed textures.

## Expected files

- `bear-player.glb`: main player model and animation clips
- `bear-companion.glb`: companion variant using the same skeleton and clip names
- `bear-accessories.glb`: optional standalone accessory meshes (later stage)

The current procedural bear remains the active model until a complete, reviewed
GLB is added. A missing or invalid asset must never make the existing game fail
to start.

## Blender authoring and export contract

- Use a single armature with a stable, humanoid-bear bone hierarchy.
- Apply object transforms; use metres and the game's approximate 2.5-unit bear height.
- Place the origin on the ground plane between the feet.
- Orient the bear's forward direction along local +Z; local +Y is up.
- Keep all locomotion clips in-place. PlayerPhysics remains authoritative for
  world movement, jump height, collisions and ground contact.
- Name clips exactly: `idle`, `walk`, `run`, `jump`, `fall`, `land`.
- Keep clip roots free of translation/rotation root motion.
- Add empty attachment nodes named `attachment-headwear`,
  `attachment-neckwear` and `attachment-backpack`.
- Use PBR materials, packed image textures, sensible texture dimensions and
  weighted normals/smoothing. Avoid dense strand geometry for fur.
- Export glTF 2.0 as GLB, include mesh, armature, skin, materials and animations,
  and exclude cameras, lights and unused objects.
- Check the exported GLB in a clean viewer before integrating it.

## Runtime integration

`src/characters/GLBCharacter.js` provides cached GLTF loading, skeleton-safe
instance cloning, shadow setup and named animation playback with crossfades.
The asset is not loaded automatically until the reviewed GLB files exist. This
keeps startup reliable and avoids adding 404 requests or silently replacing the
working character with an incomplete asset.
