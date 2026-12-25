// The ions, the paths, the wire grids and the film look.
export const ION_VERT = /* glsl */`
varying vec2 vUv; uniform float uSize;
void main() { vUv = position.xy*2.; vec4 c = modelViewMatrix*vec4(0.,0.,0.,1.); c.xy += position.xy*2.*uSize; gl_Position = projectionMatrix*c; }`;
export const ION_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uPower, uRing;
void main() {
  float r = length(vUv)*6.; if (r > 6.) discard;
  float z = sqrt(max(0.,1.-r*r)), body = smoothstep(1.,1.-fwidth(r)*1.5,r);
  vec3 n = vec3(vUv*6., z);
  float lit = max(dot(n, normalize(vec3(-.5,.75,.55))),0.), rim = pow(1.-z,2.5);
  vec3 c = uColor*(.38 + .55*lit + .55*rim) + vec3(1.)*pow(max(dot(reflect(vec3(0.,0.,-1.),n), normalize(vec3(-.5,.75,.55))),0.),40.)*1.6;
  c = mix(c, vec3(1.7), uRing*smoothstep(.62,.72,r));                    // fast ions have a white rim
  float halo = (.30/(1.+r*r*.9))*smoothstep(6.,1.,r)*(1.-body);
  float a = min(uPower,1.);
  gl_FragColor = vec4((c*body + uColor*halo)*uPower, body*a);
}`;

export const POST_VERT = `varying vec2 vUv; void main() { vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;
export const DOWN = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o) { vec3 c = min(texture2D(tSrc, vUv+o*uPx).rgb, vec3(40.)); if (uFirst > .5) { float l = max(c.r,max(c.g,c.b)); c *= smoothstep(.7,2.2,l); c /= 1.+l*.08; } return c; }
void main() { vec3 c = s(vec2(0.))*4. + s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.)); gl_FragColor = vec4(c/8., 1.); }`;
export const UP = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc, tAdd; uniform vec2 uPx;
vec3 s(vec2 o) { return texture2D(tSrc, vUv+o*uPx).rgb; }
void main() {
  vec3 c = (s(vec2(-1.,0.))+s(vec2(1.,0.))+s(vec2(0.,1.))+s(vec2(0.,-1.)))*2. + s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)) + s(vec2(0.))*4.;
  gl_FragColor = vec4(c/16.*.95 + texture2D(tAdd, vUv).rgb, 1.);
}`;
export const FINAL = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc, tBloom; uniform float uExposure, uTime, uFade; uniform vec2 uRes;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 aces(vec3 v) {     // Stephen Hill's fit of the ACES film curve
  v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;
  vec3 a = v*(v+.0245786)-.000090537, b = v*(.983729*v+.4329510)+.238081;
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b), 0., 1.);
}
void main() {
  vec2 q = vUv-.5; float d = dot(q,q);
  vec3 c = vec3(texture2D(tSrc, vUv+q*d*.006).r, texture2D(tSrc, vUv).g, texture2D(tSrc, vUv-q*d*.006).b);
  c += texture2D(tBloom, vUv).rgb*.085;
  c *= uExposure*(1.-smoothstep(.10,.62,d)*.62)*uFade;
  c = aces(c);
  c = mix(12.92*c, 1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055, step(.0031308,c));
  c += (h(vUv*uRes+fract(uTime)*61.)-.5)*.016;
  gl_FragColor = vec4(c, 1.);
}`;

export const PATH_VERT = /* glsl */`
attribute float time, along; uniform float uR; varying float vT, vS; varying vec3 vN;
void main() { vT = time; vS = along; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * uR, 1.); }`;
export const PATH_FRAG = /* glsl */`
precision highp float; uniform vec3 uColor; uniform float uNow, uDash; varying float vT, vS; varying vec3 vN;
void main() {                                 // bright as far as the first ion has come, faint ahead of it
  if (uDash > 0. && fract(vS/uDash) > .55) discard;
  gl_FragColor = vec4(uColor*(.6 + .4*max(normalize(vN).y, 0.)), vT <= uNow ? 1. : .32);
}`;
export const GRID_VERT = 'varying vec2 vQ; void main() { vQ = position.zy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
export const GRID_FRAG = /* glsl */`
precision highp float; varying vec2 vQ; uniform float uPitch;
void main() {                                 // fine wires, fading to an even veil where they are too small to draw
  vec2 q = vQ/uPitch, w = fwidth(q), d = abs(fract(q)-.5), l = smoothstep(.06+w, vec2(.06), .5-d);
  float a = mix(max(l.x,l.y), .22, clamp(max(w.x,w.y)*1.6, 0., 1.));
  gl_FragColor = vec4(vec3(.62,.60,.55), a*.75);
}`;
