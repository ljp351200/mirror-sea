import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { environment, noise, output } from './glsl.js';

const tau = Math.PI * 2;
const coreHeight = 4.65;
const surfaceVertex = /* glsl */ `
  varying vec3 world, local, nWorld;
  varying vec2 metalUV;
  void main() {
    local = position;
    world = (modelMatrix * vec4(position, 1.)).xyz;
    nWorld = normalize(mat3(modelMatrix) * normal);
    metalUV = uv;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }
`;

function mineral(time, layer) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time, layer: { value: layer } },
    vertexShader: surfaceVertex,
    fragmentShader: /* glsl */ `
      varying vec3 world, local, nWorld;
      uniform float time, layer;
      ${noise}
      ${environment}
      float fissure(vec2 p) {
        float nearest = 10., second = 10.;
        vec2 tile = floor(p), off = fract(p);
        for (int i = -1; i <= 1; ++i) {
          for (int j = -1; j <= 1; ++j) {
            vec2 cell = vec2(float(i), float(j));
            vec2 seed = vec2(hash(tile + cell), hash(tile + cell + 37.8));
            vec2 d = cell + .12 + seed * .76 - off;
            float a = dot(d,d);
            second = min(second, max(a,nearest));
            nearest = min(nearest,a);
          }
        }
        return second - nearest;
      }
      void main() {
        vec3 q = normalize(local);
        vec2 tex = vec2(atan(q.x, q.z), asin(clamp(q.y, -.9999,.9999)));
        float damaged = dot(q, normalize(vec3(.73,.63,.43)));
        float bite = .52 + .39 * fbm(tex*8.6) + .095 * sin(tex.x*23. + tex.y*16.);
        if (layer == 0. && damaged > bite) discard;
        vec3 n = normalize(nWorld) * (gl_FrontFacing ? 1. : -1.);
        vec3 v = normalize(cameraPosition-world);
        float fresnel = pow(1. - max(dot(n,v),0.), 3.2);
        float key = max(dot(n, normalize(vec3(-.59,.77,.45))),0.);
        float kick = max(dot(n, normalize(vec3(.62,.10,-.79))),0.);
        vec3 reflectLight = studio(reflect(-v,n));
        vec3 refractLight = studio(refract(-v,n,.71));
        vec2 drift = vec2(fbm(tex*8.7 + q.y), fbm(tex*9.2 - q.z*8.));
        float rock = fbm(tex*vec2(27.,39.) + drift*4.5);
        float ridges = fissure(tex*5.3 + drift*1.58);
        float channels = exp(-ridges * (37. + rock*33.));
        float vein = exp(-ridges*10.) * .44;
        float pulse = .72 + .28 * sin(time*1.7 + rock*7. + tex.y*7.);
        float plate = smoothstep(.21,.73, rock);
        vec3 color = mix(vec3(.012,.019,.027), vec3(.093,.102,.106), plate);
        color *= .34 + key * .79 + kick * .57;
        color += reflectLight * (.085 + fresnel*.62) * (.37 + .63 * plate);
        color += refractLight * (.015 + rock*.21) * (1. - fresnel) * vec3(.65,.93,1.);
        color += vec3(3.9,1.18,.28) * (channels * (.25 + pulse * .49) + vein*.31) * (.41 + rock*1.08);
        color += vec3(.32,.65,.72) * pow(rock, 4.) * kick * 1.4;
        if (layer == 0.) {
          float edge = exp(-abs(damaged - bite)*74.);
          color += vec3(3.2,1.35,.46)*edge*(.56+.44*pulse);
          if (!gl_FrontFacing) color += vec3(.82,.19,.044)*(1. + channels);
        }
        if (layer == 1.) {
          float flow = fbm(tex*8. + drift*3. + vec2(time*.12,-time*.21));
          float flare = pow(.5 + .5 * sin(tex.y*11. + tex.x*7. + flow*5. + time*.50), 3.);
          float strata = smoothstep(.29,.76,flow + flare*.23);
          color = vec3(.47,.095,.024) + vec3(5.3,2.20,.91) * strata
                + vec3(2.1,1.37,.74)*channels - fresnel*vec3(.30,.10,.02);
        }
        if (layer == 2.) color = color*.77 + reflectLight*.14;
        gl_FragColor = vec4(color,1.);
        ${output}
      }
    `,
  });
}

function brokenSphere(radius, detail, seed) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / radius;
    const y = position.getY(i) / radius;
    const z = position.getZ(i) / radius;
    const rough = 1 + .054 * Math.sin(x * 12.7 + z * 7.2 + seed) * Math.cos(y * 8.3 - z * 4.8)
      + .061 * Math.sin(y * 5.8 + seed) * Math.cos(z * 6.1 + x * 4.1)
      + .024 * Math.cos(x * 33 + y * 27) * Math.sin(z * 24 - x * 14);
    position.setXYZ(i, x * radius * rough, y * radius * rough * 1.07, z * radius * rough * .96);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function shardField(random) {
  const pieces = [];
  const direction = new THREE.Vector3();
  for (let i = 0; i < 64; i++) {
    const angle = random() * tau;
    const y = random() * 2 - 1;
    const spread = Math.sqrt(1 - y * y);
    direction.set(Math.cos(angle) * spread, y, Math.sin(angle) * spread);
    const escape = Math.max(0, direction.x * .63 + direction.y * .61 + direction.z * .47);
    const size = .045 + Math.pow(random(), 3.4) * (.40 + escape * .32);
    const radius = 2.62 + random() * random() * (1.05 + escape * 2);
    const shard = new THREE.IcosahedronGeometry(size, 0);
    shard.scale(1.05 + random() * 1.0, .53 + random(), .36 + random() * .49);
    shard.rotateX(random() * tau);
    shard.rotateY(random() * tau);
    shard.rotateZ(random() * tau);
    shard.translate(direction.x * radius, direction.y * radius, direction.z * radius);
    pieces.push(shard);
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  return geometry;
}

function metalMaterial(time) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time },
    vertexShader: surfaceVertex,
    fragmentShader: /* glsl */ `
      uniform float time;
      varying vec3 world, nWorld;
      varying vec2 metalUV;
      ${noise}
      ${environment}
      void main() {
        vec3 n = normalize(nWorld) * (gl_FrontFacing ? 1. : -1.);
        vec3 v = normalize(cameraPosition-world);
        vec2 uv = metalUV;
        float oxidation = fbm(uv * vec2(2.6,14.));
        float brush = noise2(uv*vec2(7.,201.)) * .61 + noise2(uv*vec2(19.,483.)) * .39;
        float gouge = smoothstep(.22,.66,noise2(uv * vec2(43.,6.)));
        float wear = smoothstep(.22,.70,oxidation) * (.4 + .6 * gouge);
        float edge = pow(abs(2. * fract(uv.y) - 1.), 12.);
        float engraving = smoothstep(.8,.98,cos(uv.y*75. + .09*sin(uv.x*11.)));
        vec3 gold = mix(vec3(.36,.148,.051),vec3(.89,.54,.24), wear);
        vec3 r = reflect(-v,n);
        vec3 reflected = studio(normalize(r + vec3(0., (brush-.5)*.096,0.)));
        float centerLight = max(dot(n, normalize(vec3(0.,4.65,0.)-world)), 0.);
        vec3 color = gold * (vec3(.27,.31,.34) + reflected*(.49 + .74*brush) + centerLight*.55);
        color += gold * (.12*engraving + edge*(.29+.39*wear));
        float shimmer = pow(.5 + .5 * sin(uv.x*3.9 - time*.36), 24.);
        color += vec3(1.1,.59,.22) * shimmer * edge * .35;
        gl_FragColor = vec4(color,1.);
        ${output}
      }
    `,
  });
}

function band(radius, width, start, end, phase, thickness) {
  const positions = [], uvs = [], indices = [];
  const rows = Math.max(4, Math.ceil((end - start) * 34));
  // The eight sides form a beveled, asymmetrical cross-section through the band.
  const contour = [[-.5,0],[-.40,.5],[.37,.48],[.5,.06],[.49,-.30],[.34,-.48],[-.42,-.46],[-.5,-.28]];
  const sides = contour.length;
  for (let row = 0; row <= rows; row++) {
    const f = row / rows;
    const a = THREE.MathUtils.lerp(start, end, f);
    const variation = .72 + .23 * Math.sin(a * 7.3 + phase) + .11 * Math.sin(a * 27 - phase * 2);
    for (let j = 0; j <= sides; j++) {
      const [w, h] = contour[j % sides];
      const breakAngle = (w*.16 + h*.04) * (Math.pow(1 - f, 8) - Math.pow(f, 8));
      const r = radius + w * width * variation + .075 * Math.sin(a * 5 + phase);
      const y = h * thickness + .085 * Math.sin(a * 6. + phase) + w * .13;
      positions.push(r * Math.cos(a + breakAngle), y, r * Math.sin(a + breakAngle));
      uvs.push(a * radius, j / sides);
      if (row < rows && j < sides) {
        const a0 = row * (sides + 1) + j;
        const b0 = a0 + sides + 1;
        indices.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
      }
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const last = rows * (sides + 1);
    indices.push(0, j + 1, j, last, last + j, last + j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function ringField(random) {
  const pieces = [];
  const belts = [
    { radius: 4.40, width: .16, thickness: .06, arcs: [[-.28,.79],[.86,2.33],[2.41,4.88],[5.1,5.69]] },
    { radius: 5.15, width: .69, thickness: .16, arcs: [[-.69,.21],[.31,.65],[.78,1.52],[1.71,2.18],[2.51,3.73],[3.85,4.14],[4.39,5.04],[5.25,5.47]] },
    { radius: 5.91, width: .30, thickness: .094, arcs: [[-.58,.11],[.20,.89],[1.12,2.02],[2.29,2.55],[2.70,3.76],[3.98,4.32],[4.53,5.41]] },
    { radius: 6.56, width: .067, thickness: .03, arcs: [[-.95,1.52],[1.76,3.32],[3.69,5.03],[5.22,5.30]] },
    { radius: 6.95, width: .029, thickness: .019, arcs: [[.04,.86],[1.28,2.78],[2.89,3.57],[4.57,5.07]] },
  ];
  for (const { radius, width, thickness, arcs } of belts) {
    for (const [start, end] of arcs) pieces.push(band(radius, width, start, end, random() * tau, thickness));
  }
  for (let i = 0; i < 72; i++) {
    const angle = random() * tau;
    const radius = 4.26 + random() * 3.18;
    const length = .015 + Math.pow(random(), 2.3) * .16;
    const piece = band(radius, .03 + random()*.11, angle, angle + length, random()*tau, .041);
    piece.translate(0, (random() - .5) * .68, 0);
    pieces.push(piece);
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  return geometry;
}

function glow(time) {
  const material = new THREE.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 st;
      void main() {
        st = uv * 2. - 1.;
        vec4 center = modelViewMatrix * vec4(0.,0.,0.,1.);
        gl_Position = projectionMatrix * (center + vec4(position.xy,0.,0.));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      varying vec2 st;
      ${noise}
      void main() {
        vec2 p = st;
        float radius = length(p);
        float fade = 1. - smoothstep(.62, .99, radius);
        vec2 clouds = p * vec2(5.,7.) + vec2(time*.043,-time*.033);
        float fog = (.4 + .6 * fbm(clouds + fbm(clouds*2.) * 1.21)) * exp(-radius*radius*3.1);
        float close = exp(-radius*radius*12.) * .34;
        float streak = exp(-abs(p.y + .024 - .12*p.x)*46.) * exp(-abs(p.x)*2.5) * .067;
        float rays = (.5 + .5*sin(atan(p.y,p.x)*11. + fbm(clouds)*4.));
        vec3 tint = mix(vec3(.23,.42,.49), vec3(.90,.52,.22), exp(-radius*radius*5.));
        gl_FragColor = vec4(tint, (fog*(.21+rays*.11)+close+streak)*fade);
        ${output}
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(19, 14), material);
  mesh.position.set(0, coreHeight + .10, -1.8);
  mesh.frustumCulled = false;
  return mesh;
}

export function createRelic(scene, random) {
  const time = { value: 0 };
  const body = new THREE.Group();
  const rings = new THREE.Group();
  const shards = new THREE.Mesh(shardField(random), mineral(time, 2));
  const shell = new THREE.Mesh(brokenSphere(2.40, 14, 1.2), mineral(time, 0));
  const heart = new THREE.Mesh(brokenSphere(1.74, 10, .53), mineral(time, 1));
  heart.position.set(.26,.17,.14);
  body.add(shell, heart, shards);
  rings.add(new THREE.Mesh(ringField(random), metalMaterial(time)));
  scene.add(glow(time), body, rings);
  return {
    update(elapsed) {
      time.value = elapsed;
      const buoyancy = Math.sin(elapsed * .62) * .107;
      body.position.y = coreHeight + buoyancy;
      body.rotation.set(-.11 + Math.sin(elapsed*.29)*.052, -.16 + elapsed*.084, -.14);
      shards.rotation.y = elapsed * -.036;
      shards.rotation.z = Math.sin(elapsed*.23)*.11;
      rings.position.y = coreHeight - .17 + buoyancy*.65;
      rings.rotation.set(.39 + Math.sin(elapsed*.29)*.045, elapsed*.056, .25 + Math.sin(elapsed*.21)*.077);
    },
  };
}
