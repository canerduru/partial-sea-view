/**
 * Procedural Aegean sky dome shader ported from reference/shaders/sky.gdshader.
 * Transitions smoothly from crisp morning sky to golden-amber sunset via uEvening.
 */

import * as THREE from 'three';

export interface SkyController {
  mesh: THREE.Mesh;
  update(cameraPosition: THREE.Vector3, time: number, evening: number): void;
  getHorizonColor(evening: number, out: THREE.Color): THREE.Color;
  dispose(): void;
}

const DAY_HORIZON = new THREE.Color('#a8c4d4');
const EVENING_HORIZON = new THREE.Color('#f0a272');

export function createSkyDome(isMobile: boolean): SkyController {
  const octaves = isMobile ? 3 : 5;

  const geometry = new THREE.SphereGeometry(2800, isMobile ? 24 : 32, isMobile ? 12 : 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uEvening: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.68, 0.53, 0.53).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #define CLOUD_OCTAVES ${octaves}
      uniform float uTime;
      uniform float uEvening;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      float hash21(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < CLOUD_OCTAVES; i++) {
          s += a * noise2(p);
          p = p * 2.07 + vec2(3.1, 1.7);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float y = max(dir.y, 0.0);

        // Day Aegean gradient (linear space values matched to reference/shaders/sky.gdshader).
        vec3 dayH = vec3(0.42, 0.58, 0.68);
        vec3 dayM = vec3(0.068, 0.23, 0.58);
        vec3 dayZ = vec3(0.014, 0.075, 0.30);

        // Golden-amber Mediterranean evening gradient.
        vec3 eveH = vec3(0.86, 0.35, 0.16);
        vec3 eveM = vec3(0.32, 0.15, 0.24);
        vec3 eveZ = vec3(0.025, 0.035, 0.13);

        vec3 horizon = mix(dayH, eveH, uEvening);
        vec3 mid = mix(dayM, eveM, uEvening);
        vec3 zenith = mix(dayZ, eveZ, uEvening);

        vec3 c = mix(horizon, mid, pow(smoothstep(0.0, 0.32, y), 0.7));
        c = mix(c, zenith, smoothstep(0.18, 0.95, y));

        // Soft sun glow (warms and intensifies near the horizon at sunset).
        vec3 sunDir = normalize(mix(uSunDir, normalize(vec3(-0.78, 0.14, 0.38)), uEvening));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        vec3 glowCol = mix(vec3(1.0, 0.92, 0.76), vec3(1.0, 0.48, 0.20), uEvening);
        c += glowCol * pow(sunAmt, 14.0) * mix(0.22, 0.52, uEvening);
        c += glowCol * pow(sunAmt, 260.0) * mix(0.9, 1.35, uEvening);

        // Gentle drifting cumulus clouds.
        vec2 p = dir.xz / (y + 0.10);
        vec2 drift = vec2(uTime * 0.0045, uTime * 0.0018);
        float d = fbm(p * vec2(0.55, 0.75) + 4.0 + drift);
        float d2 = fbm(p * vec2(0.55, 0.75) + 4.0 + drift + vec2(-0.09, 0.07));
        float m = smoothstep(0.53, 0.75, d) * smoothstep(0.015, 0.09, y);
        float lit = clamp(0.62 + (d - d2) * 4.5, 0.0, 1.0);

        vec3 cloudShadow = mix(vec3(0.38, 0.45, 0.54), vec3(0.36, 0.20, 0.24), uEvening);
        vec3 cloudLit = mix(vec3(1.0, 0.95, 0.86), vec3(1.0, 0.62, 0.34), uEvening);
        c = mix(c, mix(cloudShadow, cloudLit, lit), m * 0.8);

        if (dir.y < 0.0) {
          vec3 lower = mix(vec3(0.36, 0.48, 0.54), vec3(0.34, 0.18, 0.16), uEvening);
          vec3 ground = mix(vec3(0.18, 0.15, 0.10), vec3(0.12, 0.08, 0.07), uEvening);
          c = mix(lower, ground, smoothstep(0.0, -0.35, dir.y));
        }

        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SKY_dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    update(cameraPosition: THREE.Vector3, time: number, evening: number): void {
      mesh.position.copy(cameraPosition);
      material.uniforms.uTime!.value = time;
      material.uniforms.uEvening!.value = evening;
    },
    getHorizonColor(evening: number, out: THREE.Color): THREE.Color {
      return out.lerpColors(DAY_HORIZON, EVENING_HORIZON, evening);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
