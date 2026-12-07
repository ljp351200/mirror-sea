import * as THREE from 'three';
import { noise, output } from './glsl.js';

export const skyLight = /* glsl */ `
  ${noise}
  vec3 atmosphere(vec3 d, float time) {
    float y = max(d.y, 0.);
    vec2 field = vec2(d.x * 5.1 + d.z * 2.4, d.z * 3.3 - d.x * 1.8);
    vec3 color = mix(vec3(.058,.087,.110), vec3(.009,.017,.037), smoothstep(0.,.57,y));
    vec2 p = vec2(field.x, y*7. + field.y);
    float flow = fbm(p*.72 + vec2(time*.009,-time*.015));
    float cloud = pow(smoothstep(.17,.76,fbm(p + flow*2.6)), 1.55);
    float arc = d.y - .32 - .34*d.x + .175*d.z;
    float belt = exp(-arc*arc*6.);
    vec2 filaments = vec2(field.x*2., (arc + flow*.11)*18. + field.y);
    float strands = smoothstep(.39,.78,fbm(filaments + cloud*2.));
    color += (cloud*.65 + strands*.35) * belt * vec3(.055,.140,.149);
    float lowerClouds = smoothstep(.30,.68,fbm(field*1.15 + vec2(y*5.,y*19.)));
    float mist = exp(-abs(d.y - .013)*18.);
    color += mist * (vec3(.056,.069,.079) + lowerClouds * vec3(.052,.071,.067));
    float amber = pow(max(dot(d, normalize(vec3(-.43,.055,-.894))),0.),9.);
    color += amber * exp(-y*5.) * (cloud+.22) * vec3(.094,.038,.024);
    return color * (1. - smoothstep(.32,.96,d.y)*.49);
  }
`;

export function createAtmosphere(scene, random) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(220, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { time: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 positionWorld;
        void main() {
          positionWorld = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 positionWorld;
        uniform float time;
        ${skyLight}
        void main() {
          gl_FragColor = vec4(atmosphere(normalize(positionWorld-cameraPosition), time), 1.);
          ${output}
        }
      `,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const count = 3800;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const azimuth = random() * Math.PI * 2;
    const y = .008 + random() * .992;
    const radius = Math.sqrt(1 - y * y) * 173;
    positions.set([Math.sin(azimuth) * radius, y * 173, Math.cos(azimuth) * radius], i * 3);
    seeds[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float seed;
      varying float bright;
      varying float kind;
      uniform float time, pixelRatio;
      void main() {
        kind = seed;
        bright = (.11 + pow(seed, 3.) * .68) * (.83 + .17 * sin(seed * 234. + time * .72));
        bright *= smoothstep(1., 21., position.y);
        gl_PointSize = (.90 + pow(seed, 9.) * 2.55 + smoothstep(.975,1.,seed)*7.5) * pixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float bright, kind;
      void main() {
        vec2 p = abs(gl_PointCoord - .5);
        float r = length(p);
        float cross = exp(-min(p.x,p.y)*70. - max(p.x,p.y)*6.);
        float beacon = smoothstep(.975,1.,kind);
        float light = (exp(-r*r*mix(22.,91.,beacon)) + cross*beacon*.63) * (1.-smoothstep(.36,.5,r));
        vec3 tint = mix(vec3(.31,.56,.77), vec3(.91,.77,.54), kind);
        gl_FragColor = vec4(tint, light * bright);
        ${output}
      }
    `,
  }));
  stars.renderOrder = -5;
  scene.add(stars);

  return {
    update(time) {
      sky.material.uniforms.time.value = time;
      stars.material.uniforms.time.value = time;
    },
    resize(ratio) { stars.material.uniforms.pixelRatio.value = ratio; },
  };
}
