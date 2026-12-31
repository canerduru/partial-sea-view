/**
 * Procedural Aegean sea shader ported from reference/shaders/sea.gdshader.
 * Brightens sand shallows relative to the target render and adds golden-amber
 * sunset reflections controlled by uEvening.
 */

import * as THREE from 'three';

export interface SeaShaderController {
  material: THREE.ShaderMaterial;
  update(time: number, evening: number, fogColor: THREE.Color): void;
  dispose(): void;
}

export function createSeaMaterial(isMobile: boolean): SeaShaderController {
  const waveOctaves = isMobile ? 4 : 8;

  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uEvening: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.68, 0.53, 0.53).normalize() },
      uFogColor: { value: new THREE.Color('#a9c0cc') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying float vViewDist;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewDist = length(mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      #define WAVE_OCTAVES ${waveOctaves}
      uniform float uTime;
      uniform float uEvening;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      varying vec3 vWorldPos;
      varying float vViewDist;

      float hash21(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbm(vec2 p) {
        return noise2(p) * 0.56
          + noise2(p * 2.13 + 3.1) * 0.29
          + noise2(p * 4.35 + 9.2) * 0.15;
      }

      float waves(vec2 p, float farDist, out vec2 g) {
        float H = 0.0;
        g = vec2(0.0);
        float a = 0.10;
        float k = 0.55;
        float ang = 0.35;
        p += (vec2(fbm(p * 0.11), fbm(p * 0.11 + 40.0)) - 0.5) * 7.0;
        for (int i = 0; i < WAVE_OCTAVES; i++) {
          vec2 d = vec2(cos(ang), sin(ang));
          float ph = dot(p, d) * k + uTime * sqrt(9.8 * k) * 0.8 + float(i) * 1.7;
          float s = exp(sin(ph) - 1.0);
          float fade = clamp(1.6 - k * farDist * 0.018, 0.0, 1.0);
          H += a * s * fade;
          g += d * (a * k * s * cos(ph) * fade);
          p += d * s * cos(ph) * -0.05;
          ang += 2.39996 * 0.42 * (mod(float(i), 2.0) * 2.0 - 1.0) + 0.12;
          k *= 1.42;
          a *= 0.735;
        }
        return H;
      }

      void main() {
        vec2 g;
        float H = waves(vWorldPos.xz, vViewDist, g);
        vec3 N = normalize(vec3(-g.x * 1.75, 1.0, -g.y * 1.75));
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Distance from beach shoreline (Three.js sea runs toward -Z from z = -20).
        float d = -vWorldPos.z;
        float shore = d + 3.5 * (fbm(vWorldPos.xz * vec2(0.09, 0.05)) - 0.5) * 2.0;
        float t = clamp((shore - 21.0) / 155.0, 0.0, 1.0);

        // Brightened turquoise sand shallows -> rich jewel-blue Aegean deep (linear space).
        vec3 shallowSand = vec3(0.18, 0.60, 0.54);
        vec3 shallowTurq = vec3(0.032, 0.36, 0.44);
        vec3 midAegean = vec3(0.006, 0.14, 0.27);
        vec3 deepAegean = vec3(0.004, 0.052, 0.155);

        vec3 c = mix(shallowSand, shallowTurq, smoothstep(0.0, 0.20, t));
        c = mix(c, midAegean, smoothstep(0.14, 0.48, t));
        c = mix(c, deepAegean, smoothstep(0.38, 1.0, t));

        // Dark posidonia seagrass meadows peeking through clear shallows.
        float grass = smoothstep(0.50, 0.60, fbm(vWorldPos.xz * vec2(0.055, 0.10) + 3.0))
          * smoothstep(26.0, 34.0, shore)
          * (1.0 - smoothstep(90.0, 175.0, shore));
        c = mix(c, vec3(0.006, 0.075, 0.088), grass * 0.62);

        // Sunlit translucent wave crests in shallow water.
        c += vec3(0.015, 0.13, 0.12) * smoothstep(0.12, 0.34, H) * (1.0 - t * 0.68);

        // Warm sunset attenuation on water body color.
        c = mix(c, c * vec3(0.76, 0.62, 0.72), uEvening * 0.65);

        // Wind streaks and Fresnel sky reflection.
        float wind = fbm(vWorldPos.xz * vec2(0.0035, 0.014) + 11.0);
        float streak = smoothstep(0.35, 0.68, wind);
        float fr = 0.025 + 0.975 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        fr *= mix(1.0, 0.56, smoothstep(80.0, 620.0, vViewDist));

        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        vec3 skyDay = mix(vec3(0.24, 0.42, 0.56), vec3(0.018, 0.085, 0.28), pow(clamp(R.y, 0.0, 1.0), 0.42));
        vec3 skyEve = mix(vec3(0.82, 0.34, 0.16), vec3(0.10, 0.08, 0.20), pow(clamp(R.y, 0.0, 1.0), 0.45));
        vec3 skyRefl = mix(skyDay, skyEve, uEvening);

        vec3 col = mix(c, skyRefl, clamp(fr, 0.0, 0.44));
        col *= mix(0.86, 1.12, streak);

        // Crisp shore foam bands + distant whitecaps.
        float foam = 0.0;
        float ln = fbm(vWorldPos.xz * vec2(0.35, 0.9) + uTime * 0.05);
        foam += smoothstep(0.10, 0.0, abs(shore - 20.9 - ln * 2.2) - 0.12)
          * smoothstep(0.36, 0.60, noise2(vWorldPos.xz * vec2(2.0, 3.5)));
        foam += smoothstep(0.10, 0.0, abs(shore - 23.6 - ln * 3.0) - 0.03)
          * 0.58 * smoothstep(0.45, 0.65, noise2(vWorldPos.xz * 2.6));
        float cap = smoothstep(0.70, 0.76, noise2(vWorldPos.xz * vec2(0.10, 0.34) + uTime * 0.1))
          * smoothstep(0.42, 0.60, noise2(vWorldPos.xz * vec2(1.1, 2.6)))
          * smoothstep(38.0, 70.0, vViewDist)
          * (1.0 - smoothstep(500.0, 1100.0, vViewDist));
        foam += cap * 0.72 * streak;

        vec3 foamColor = mix(vec3(0.82, 0.88, 0.90), vec3(0.95, 0.76, 0.62), uEvening * 0.65);
        col = mix(col, foamColor, clamp(foam, 0.0, 1.0) * 0.88);

        // Sun sparkle glitter path.
        vec3 sunDir = normalize(mix(uSunDir, normalize(vec3(-0.78, 0.18, 0.38)), uEvening));
        float sp = pow(max(dot(N, normalize(sunDir + V)), 0.0), mix(220.0, 110.0, uEvening))
          * mix(1.15, 1.45, uEvening);
        vec3 specColor = mix(vec3(1.0, 0.92, 0.74), vec3(1.0, 0.56, 0.24), uEvening);
        col += specColor * sp;

        // Aerial haze toward horizon.
        float haze = 1.0 - exp(-max(vViewDist - 160.0, 0.0) * 0.00048);
        col = mix(col, uFogColor, haze * 0.50);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  return {
    material,
    update(time: number, evening: number, fogColor: THREE.Color): void {
      material.uniforms.uTime!.value = time;
      material.uniforms.uEvening!.value = evening;
      material.uniforms.uFogColor!.value.copy(fogColor);
    },
    dispose(): void {
      material.dispose();
    },
  };
}
