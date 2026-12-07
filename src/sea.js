import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { output } from './glsl.js';
import { skyLight } from './atmosphere.js';

const rippleCount = 7;

export function createSea(scene, hdrReflection) {
  const surface = new Reflector(new THREE.PlaneGeometry(820, 820), {
    textureWidth: 64,
    textureHeight: 64,
    multisample: 0,
    clipBias: .001,
    shader: {
      name: 'MirrorSea',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        time: { value: 0 },
        interactionTime: { value: 0 },
        ripples: { value: Array.from({ length: rippleCount }, () => new THREE.Vector4(0, 0, -100, 0)) },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 reflection;
        varying vec3 world;
        void main() {
          reflection = textureMatrix * vec4(position, 1.);
          world = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float time, interactionTime;
        uniform vec4 ripples[${rippleCount}];
        varying vec4 reflection;
        varying vec3 world;
        ${skyLight}
        void main() {
          vec2 p = world.xz;
          vec3 v = normalize(cameraPosition - world);
          float depth = length(cameraPosition - world);
          float distanceFade = 1. - exp(-depth * .050);
          float a = 2.8 * p.y + .83 * p.x + sin(p.x*.50 + time*.30) - time*1.36;
          float b = 5.6 * p.y - 2.1 * p.x + sin(p.y*.80) + time*1.20;
          float c = 1.22 * p.y + .31 * p.x + time*.86;
          float fine = clamp(1. - depth * .024, .0, 1.);
          float slope = (cos(a)*.62 + sin(c)*.49 + cos(b)*.38*fine);
          vec2 distortion = vec2(cos(a)*.0014 + sin(b)*.0008, slope*.007);
          distortion *= .43 + distanceFade*.65;
          float distanceFromCore = length(p);
          float wake = sin(distanceFromCore*6.5 - time*2.2 + sin(p.x*.86)*.5);
          float wakeFade = smoothstep(.3,1.8,distanceFromCore) * (1. - smoothstep(2.2,8.,distanceFromCore));
          distortion.y += wake * wakeFade * .0014;
          float rings = 0.;
          for (int i = 0; i < ${rippleCount}; ++i) {
            vec4 ripple = ripples[i];
            float age = max(0., interactionTime - ripple.z);
            if (age < 5.4) {
              vec2 away = p - ripple.xy;
              float r = length(away);
              float spread = r - age * 3.9;
              float wave = sin(spread * 9. - age * 3.);
              float envelope = exp(-spread * spread * 1.25) * exp(-age * .60) * ripple.w;
              distortion += away / max(.1,r) * wave * envelope * vec2(.025,.045);
              rings += envelope * pow(.5 + .5 * wave, 4.);
            }
          }
          vec2 uv = clamp(reflection.xy / reflection.w + distortion, .002, .998);
          vec3 mirror = texture2D(tDiffuse, uv).rgb * .56
                      + texture2D(tDiffuse, clamp(uv + vec2(.0019,.0013), .002, .998)).rgb * .22
                      + texture2D(tDiffuse, clamp(uv - vec2(.0019,.0013), .002, .998)).rgb * .22;
          float fresnel = .28 + .69 * pow(1. - clamp(v.y + slope * .015, 0., 1.), 3.8);
          vec3 water = mix(vec3(.008,.019,.030), vec3(.034,.064,.077), distanceFade);
          float sheen = pow(max(slope * .51,0.), 3.);
          water += sheen * (vec3(.015,.027,.032) + mirror*.16) * (.28 + .72 * fine);
          water += mirror * fresnel * vec3(.73,.85,.87);
          water += (rings + pow(.5+.5*wake, 5.) * wakeFade * .11) * vec3(.23,.38,.40);
          if (depth > 49.) {
            float haze = smoothstep(49., 165., depth);
            water = mix(water, atmosphere(-v, time), haze);
          }
          gl_FragColor = vec4(water, 1.);
          ${output}
        }
      `,
    },
  });
  if (!hdrReflection) surface.getRenderTarget().texture.type = THREE.UnsignedByteType;
  surface.rotation.x = -Math.PI / 2;
  scene.add(surface);
  let cursor = 0;

  return {
    surface,
    update(time, elapsed) {
      surface.material.uniforms.time.value = time;
      surface.material.uniforms.interactionTime.value = elapsed;
    },
    splash(point, time, strength) {
      surface.material.uniforms.ripples.value[cursor].set(point.x, point.z, time, strength);
      cursor = (cursor + 1) % rippleCount;
    },
    resize(width, height, ratio) {
      const scale = Math.min(ratio * .53, 950 / Math.max(width, height));
      surface.getRenderTarget().setSize(Math.max(32, Math.round(width * scale)), Math.max(32, Math.round(height * scale)));
    },
    dispose() { surface.dispose(); },
  };
}
