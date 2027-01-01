# Credits & Third-Party Licences

Every third-party library or asset used in Partial Sea View must allow commercial use and be logged here.

## Runtime Libraries

| Name | Licence | Source | Notes |
| --- | --- | --- | --- |
| three | MIT | https://github.com/mrdoob/three.js | WebGL2 renderer and 3D scene graph |
| @dimforge/rapier3d-compat | Apache-2.0 | https://github.com/dimforge/rapier.js | Rigid-body physics for falling debris only |
| posthog-js | MIT | https://github.com/PostHog/posthog-js | Lazy-loaded EU analytics SDK behind `src/analytics/` interface |

## Development & Test Tools

| Name | Licence | Source | Notes |
| --- | --- | --- | --- |
| vite | MIT | https://github.com/vitejs/vite | Dev server and bundler |
| typescript | Apache-2.0 | https://github.com/microsoft/TypeScript | Type checking |
| @types/three | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped | TypeScript definitions for three.js |
| @types/node | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped | TypeScript definitions for Node.js (tests and config) |
| vitest | MIT | https://github.com/vitest-dev/vitest | Simulation unit tests |
| @playwright/test | Apache-2.0 | https://github.com/microsoft/playwright | Browser end-to-end tests |

## 3D Assets, Shaders & Audio

- **3D Models (`public/assets/blockout.glb`, `public/assets/scene.glb`):** Original procedural geometry generated via project Blender scripts (`tools/blender/blockout.py`, `tools/blender/dress_scene.py`). Zero external third-party 3D meshes or textures.
- **Shaders (`src/render/shaders/`):** Original procedural GLSL sky, sea, and PBR surface shaders authored for Partial Sea View.
- **Audio (`src/audio/index.ts`):** Original procedural Web Audio synthesizer (impacts, collapses, ambient Aegean waves/breeze). Zero external audio files.
