# Partial Sea View — Locked Layout (Approved M1)

This document freezes the camera, breakable wall grid, object names, and anchor coordinates approved at the end of M1. M5 Blender dressing must replace each grey object with a finished asset matching the same name, bounds, and origin.

## Coordinate Convention
- Blender source (`tools/blender/blockout.py`): **Z-up** `(X, Y, Z)`
- glTF / Three.js runtime (`export_yup=True`): **Y-up** `(X, Z, -Y)`
- Ground/sea level (Three.js): `y = -0.60`

## Camera
| Anchor | Three.js Y-up Position | Blender Z-up Position |
| --- | --- | --- |
| `ANCHOR_camera` | `(-4.60, 7.70, 14.20)` | `(-4.60, -14.20, 7.70)` |
| `ANCHOR_camera_target` | `(0.70, 7.15, 0.00)` | `(0.70, 0.00, 7.15)` |

- Landscape FOV (`aspect >= 1.35`): `44.1°`
- Portrait FOV (interpolated down to `aspect = 0.45`): up to `74.0°`
- Mouse parallax max offset: `(±0.16 m, ±0.09 m)`, smoothing `8.0`
- Near / Far clip: `0.15 m` / `4000 m`

## Breakable Wall Grid
- Dimensions: `32 × 20` (`640` cells)
- Bounds: `ANCHOR_wall_origin` `(-4.80, 3.05, -0.11)` to `ANCHOR_wall_extent` `(8.00, 11.05, -0.11)`
- Total opening: `12.80 m` wide × `8.00 m` tall
- Cell size: `0.40 m × 0.40 m`
- Cell depth: `0.44 m` (`concrete_slab` / `column`: `0.56 m`)
- Structural slab rows (0-indexed from bottom): `[7, 15]`
- Structural column cols (0-indexed from left): `[9, 17, 25]`
- Support roots: `row === 0` (bottom slab), `col === 0` (left shear wall), `col === 31` (right shear wall). Top row (`row === 19`) is NOT anchored.

## Static & Animated Object Names (`public/assets/blockout.glb`)
| Object Name | Purpose | Shadows | Notes |
| --- | --- | --- | --- |
| `HOTEL_facade` | 5-story hotel frame surrounding the cutout | Cast & Receive | Lower slab at `y = 3.05` stays solid under cutout |
| `HOTEL_balconies` | Railings, towels, AC units, awnings on intact bays | Cast & Receive | Finished-hotel silhouette |
| `BALCONY_wall` | Player foreground balcony parapet & left column | Cast & Receive | Occludes raycasts |
| `BALCONY_shutter` | Left-side louvered shutter | Cast & Receive | Occludes raycasts |
| `BALCONY_plant` | Bottom-left pot and foliage cluster | Cast & Receive | Strictly left of wall (`fx + rad * sx <= -0.72` at `z = -1.60`); occludes raycasts |
| `BEACH_sand` | Sloped beach strip | Receive | `y` slopes into sea at `y = -0.60` |
| `BEACH_props` | 9 umbrellas, 18 sunbeds, 3 cypresses | Cast & Receive | Exact coordinates from `reference/blender/build_scene.py` |
| `SEA_plane` | Aegean sea plane | Receive | Double-sided |
| `ISLANDS_mesh` | 3 distant ridged islands | Receive | Smooth shaded |
| `GULET_hull` | Hero two-mast wooden gulet | Cast & Receive | Sails bow-first from `ANCHOR_gulet_path_01` to `ANCHOR_gulet_path_02` |
| `BOATS_distant` | 3 distant sailboat silhouettes | None | Double-sided |
| `HAMMER_model` | Starter hammer + gloved hand & forearm | Cast | Mounted to camera rig at `ANCHOR_hammer` |

## Anchor Empties (`ANCHOR_*`)
| Anchor Name | Three.js Y-up Position | Purpose |
| --- | --- | --- |
| `ANCHOR_camera` | `(-4.60, 7.70, 14.20)` | Fixed balcony camera origin |
| `ANCHOR_camera_target` | `(0.70, 7.15, 0.00)` | Camera look target |
| `ANCHOR_wall_origin` | `(-4.80, 3.05, -0.11)` | Breakable grid min corner (`col 0, row 0`) |
| `ANCHOR_wall_extent` | `(8.00, 11.05, -0.11)` | Breakable grid max corner (`col 31, row 19`) |
| `ANCHOR_hammer` | camera-local `(0.74, -0.52, -1.62)` | First-person tool mount (converted via `camera.worldToLocal`) |
| `ANCHOR_debris_floor` | `(1.60, 3.05, -1.975)` | Center of lower slab collider (`halfDepth = 3.22 m`) |
| `ANCHOR_gulet_path_01` | `(-22.00, -0.62, -58.00)` | Gulet entry behind left hotel wing |
| `ANCHOR_gulet_path_02` | `(74.00, -0.62, -58.00)` | Gulet exit behind right hotel wing |
