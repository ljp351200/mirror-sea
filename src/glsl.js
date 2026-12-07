export const noise = /* glsl */ `
float hash(vec2 p) {
  vec3 q = fract(p.xyx * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
             mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = .55 * noise2(p);
  p = mat2(1.64, 1.21, -1.21, 1.64) * p;
  v += .28 * noise2(p);
  p = mat2(1.7, 1.16, -1.16, 1.7) * p;
  return v + .13 * noise2(p);
}
`;

export const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export const environment = /* glsl */ `
vec3 studio(vec3 r) {
  float horizon = exp(-abs(r.y + .01) * 5.);
  float warm = pow(max(dot(r, normalize(vec3(-.55, .64, .58))), 0.), 13.);
  float cold = pow(max(dot(r, normalize(vec3(.52, .48, -.7))), 0.), 8.);
  float strip = exp(-abs(r.y - .26 + .27 * r.x) * 20.) * (.4 + .6 * abs(r.z));
  return vec3(.029, .048, .065) + horizon * vec3(.19, .24, .24)
    + warm * vec3(3.4, 1.95, .83) + cold * vec3(.40, 1.13, 1.40)
    + strip * vec3(1.03, .75, .44);
}
`;
