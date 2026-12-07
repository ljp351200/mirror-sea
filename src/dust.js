import * as THREE from 'three';
import { output } from './glsl.js';

export function createDust(scene, random) {
  const count = 4600;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const kind = i < 3250 ? 0 : i < 4110 ? 1 : 2;
    const angle = random() * Math.PI * 2;
    const radius = kind === 0 ? Math.pow(random(),2.1)*9 + .7
      : kind === 1 ? 4.1 + random()*3.6 : 15 + random()*33;
    const height = kind === 0 ? random()*15 : kind === 1 ? random()*.9 : random()*9;
    positions.set([radius, height, angle], i * 3);
    seeds.set([random(), random(), kind], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const uniforms = {
    time: { value: 0 },
    interactionTime: { value: 0 },
    pixelRatio: { value: 1 },
    strike: { value: new THREE.Vector4(0, 0, -100, 0) },
  };
  const particles = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 seed;
      uniform float time, interactionTime, pixelRatio;
      uniform vec4 strike;
      varying float visibility, tint, shine;
      void main() {
        float radius = position.x;
        float angle = position.z + time * (.09 - seed.x*.052);
        float orbit = 1. - step(.5, abs(seed.z - 1.));
        float distant = step(1.5, seed.z);
        float lift = mix(.25, .98, seed.x) * (1. - distant*.89);
        float height = mod(position.y + time*lift, mix(15.,10.,distant));
        vec3 p = vec3(cos(angle)*radius, height+.09, sin(angle)*radius);
        p.x += sin(height*.45 + time*.27 + seed.y*6.28) * .64;
        vec3 ring = vec3(cos(angle*.98)*radius, 4.49 + sin(angle)*radius*.37 + cos(angle)*radius*.25 + position.y-.40, sin(angle*.98)*radius);
        p = mix(p, ring, orbit);
        float age = interactionTime - strike.z;
        float wave = length(p.xz - strike.xy) - age*4.2;
        float impact = exp(-max(age,0.)*1.5) * exp(-wave*wave*.82) * exp(-p.y*.40) * strike.w;
        p.y += impact*.93;
        vec4 mv = modelViewMatrix * vec4(p,1.);
        float life = smoothstep(0.,.62,height)*(1.-smoothstep(10.,15.,height));
        visibility = mix(life, .72, orbit) * (.23 + seed.y*.77);
        visibility *= smoothstep(1.7,4., -mv.z) * (.46 + .54 * sin(seed.x*50. + time*(.4+seed.y)) * sin(seed.x*50. + time*(.4+seed.y)));
        float size = .50 + pow(seed.y, 5.) * 1.62 + impact*.78;
        shine = pow(seed.y, 20.);
        tint = seed.x*.55 + orbit*.38 + (1.-distant)*.19;
        gl_PointSize = clamp(size * 23. / max(-mv.z, .5), .70, 9.) * pixelRatio;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float visibility, tint, shine;
      void main() {
        vec2 p = abs(gl_PointCoord - .5);
        float r = dot(p,p);
        float center = exp(-r * 28.);
        float arms = exp(-min(p.x,p.y)*47. - max(p.x,p.y)*8.) * shine;
        vec3 color = mix(vec3(.33,.63,.73), vec3(1.35,.76,.31), tint);
        gl_FragColor = vec4(color, (center + arms*.60) * visibility * (1. - smoothstep(.17,.25,r)));
        ${output}
      }
    `,
  }));
  particles.frustumCulled = false;
  particles.renderOrder = 3;
  scene.add(particles);
  return {
    update(time, elapsed) {
      uniforms.time.value = time;
      uniforms.interactionTime.value = elapsed;
    },
    resize(ratio) { uniforms.pixelRatio.value = ratio; },
    splash(point, time, strength) { uniforms.strike.value.set(point.x, point.z, time, strength); },
  };
}
