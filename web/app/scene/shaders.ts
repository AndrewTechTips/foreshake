/** Where the ground is pushed at a given second. Arrival times come from the Earth model, not from a constant speed. */
const wave = /* glsl */ `
uniform float uSeconds, uDeepest, uFarthest, uRatio;
uniform vec2 uCells;
uniform vec3 uSource;
uniform sampler2D uTravel;

vec3 wave(vec3 p, out float first, out float strong) {
  vec3 ray = p - uSource;
  vec2 at = clamp(vec2(length(ray.xz) * 100. / uFarthest, -p.y * 100. / uDeepest), 0., 1.);
  float arrives = texture2D(uTravel, (at * (uCells - 1.) + .5) / uCells).r;
  float sinceP = uSeconds - arrives, sinceS = uSeconds - arrives * uRatio;
  first = smoothstep(0., .4, sinceP) * exp(-max(sinceP, 0.) / 1.3);
  strong = smoothstep(0., .6, sinceS) * exp(-max(sinceS, 0.) / 2.4);
  vec3 along = ray / (length(ray) + 1e-4);
  vec3 across = normalize(cross(along, vec3(.13, 1., .21)));
  float fade = 1. / (1. + length(ray) * .35);
  return fade * (along * first * .07 * sin(sinceP * 5.) + across * strong * .13 * sin(sinceS * 3.4));
}
`

export const particleVertex = /* glsl */ `
${wave}
attribute vec3 letter;
attribute vec2 seed;
attribute vec4 romania, alaska; // measured, classical answer, the model's answer: 0 to 1 over the plotted range
uniform float uTitle, uSize, uInk, uCloud, uRegion, uBetter, uPlot, uPush;
uniform vec4 uRun; // seconds since it began, where in the recording it starts, the row of the station, when it is over
uniform vec2 uPointer;
uniform mat4 uFacing;
uniform sampler2D uSignal;
varying vec3 vColor;
varying float vAlpha;

// every particle goes in its own time, between 0 and 1
float turn(float all, float own) { return smoothstep(0., 1., clamp(all * 1.7 - own * .7, 0., 1.)); }

// the word and the plot move out of the way of the pointer
vec3 pushed(vec3 p) {
  vec2 off = p.xy - uPointer;
  float near = exp(-dot(off, off) * 9.) * uPush;
  return p + vec3(normalize(off + 1e-4) * near * .3, near * .5 * (seed.y - .3));
}

void main() {
  float first, strong;
  vec3 ground = position + wave(position, first, strong);

  // a real recording runs through the word from left to right
  float moment = uRun.x - (letter.x + 2.5) * .088;
  float shake = texture2D(uSignal, vec2((uRun.y + moment * FASTER) / LONG, uRun.z)).r;
  shake *= smoothstep(0., .15, moment) * (1. - smoothstep(uRun.w - 2.6, uRun.w - .5, moment));
  vec3 word = (uFacing * vec4(pushed(letter + vec3(0., shake * .34, 0.)), 1.)).xyz;

  float inWord = turn(uTitle, seed.x);
  vec3 p = mix(ground, word, inWord);

  vec3 answer = mix(romania.xyz, alaska.xyz, turn(uRegion, seed.x));
  float guess = mix(answer.y, answer.z, turn(uBetter, seed.y));
  float spin = fract(seed.x * 91.7) * 6.2832, far = sqrt(-log(max(fract(seed.y * 47.3), .02)));
  vec2 blur = vec2(cos(spin), sin(spin)) * far * .034; // a small cloud for each answer
  vec3 dot3 = vec3((vec2(answer.x, guess) - .5) * uPlot + blur, (fract(seed.x * 9.7) - .5) * .12);
  float inPlot = turn(uCloud, seed.y);
  p = mix(p, (uFacing * vec4(pushed(dot3), 1.)).xyz, inPlot);

  float between = sin(inWord * 3.1416) + sin(inPlot * 3.1416);
  p += between * .32 * vec3(sin(seed.y * 40. + p.y * 2.), cos(seed.x * 50. + p.x), sin(seed.x * 30.));

  float deep = clamp(-position.y / 1.6, 0., 1.);
  float inGround = (1. - inWord) * (1. - inPlot);
  vec3 color = mix(vec3(.74, .58, .31), vec3(.44, .48, .34), smoothstep(0., .16, deep));
  color = mix(color, vec3(.25, .34, .22), smoothstep(.16, .75, deep));
  color = mix(color, vec3(.89, .91, .89), inWord);
  color = mix(color, mix(vec3(.86, .62, .28), vec3(.78, .9, .95), turn(uBetter, seed.y)), inPlot);
  color = mix(color, vec3(.81, .91, .95), first * inGround);
  vColor = mix(color, vec3(1., .48, .23), strong * inGround);
  vAlpha = mix(mix(mix(.6, .42, deep), .26 * uInk, inWord), .3 * uInk, inPlot) + inGround * (first * .7 + strong * .9) + between * .18;

  vec4 view = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * view;
  gl_PointSize = uSize * (1.15 + seed.y + inGround * (first * 1.5 + strong * 2.)) * 9.5 / -view.z;
}
`

export const particleFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float a = smoothstep(.5, .08, length(gl_PointCoord - .5));
  gl_FragColor = vec4(vColor, a * vAlpha);
}
`

export const surfaceVertex = /* glsl */ `
${wave}
attribute float height; // km
uniform float uTaller;
varying vec3 vAt;
varying vec2 vFlat, vUv;
void main() {
  float first, strong;
  vec3 p = position;
  vFlat = position.xz;
  vUv = uv;
  p += wave(position, first, strong) * vec3(.5, 1.2, .5);
  p.y += max(height, 0.) * .01 * uTaller;
  vAt = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
`

export const surfaceFragment = /* glsl */ `
${wave}
uniform float uShown, uTime, uGrid, uPictures;
uniform vec2 uHalf;
uniform vec3 uSun; // where it really is; under the horizon at night
uniform sampler2D uShape, uColour, uLights; // slopes; the ground from above; lamps in the upper half and water in the lower
varying vec3 vAt;
varying vec2 vFlat, vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float ripple(vec2 q) {
  return noise(q + uTime * vec2(.5, .3)) + .5 * noise(q * 2.3 - uTime * vec2(.6, .2));
}
float lamps(vec2 at, float blur) { return texture2D(uLights, vec2(at.x, .5 + clamp(at.y, .012, .988) * .5), blur).r; }

void main() {
  // the wave is worked out again for every pixel, so its rings stay smooth between the corners of the mesh
  vec3 flat3 = vec3(vFlat.x, 0., vFlat.y);
  float first, strong, later1, later2;
  float lift = wave(flat3, first, strong).y;
  vec2 out2 = normalize(vFlat - uSource.xz + 1e-4);
  float rise = (wave(flat3 + vec3(out2.x, 0., out2.y) * .012, later1, later2).y - lift) / .012;

  vec3 n = vec3(texture2D(uShape, vUv).rg * 2. - 1., 0.).xzy;
  n.y = sqrt(max(1. - dot(n.xz, n.xz), .02));
  n = normalize(n - vec3(out2.x, 0., out2.y) * rise * 1.6);

  float high = uSun.y;
  float day = smoothstep(-.13, .07, high), dusk = exp(-pow((high - .015) / .085, 2.));
  vec3 beam = normalize(vec3(uSun.x, max(high, 0.) + .2, uSun.z));
  float lit = max(dot(n, beam), 0.) * smoothstep(-.035, .05, high);
  float low = 1. - smoothstep(.03, .4, high);
  vec3 sunlight = mix(vec3(1.5, 1.42, 1.28), vec3(3.3, 2.05, 1.2), low) * lit;
  vec3 sky = mix(vec3(.23, .33, .43), vec3(.42, .5, .58), day) * (.55 + .45 * n.y);
  float side = max(dot(n, normalize(vec3(-.62, .42, -.5))), 0.); // a faint light from the north-west, as on printed maps
  vec3 starlight = vec3(1., 1.4, 1.8) * side * side * (1. - day);
  float towards = max(dot(n, normalize(vec3(uSun.x, .3, uSun.z))), 0.);
  vec3 glow = vec3(.62, .33, .22) * dusk * towards;

  vec3 ground = texture2D(uColour, vUv).rgb;
  ground *= ground * .55 + .5;
  vec3 color = ground * (sunlight + sky + starlight + glow);

  float dark = 1. - smoothstep(-.07, .03, high);
  float each = hash(floor(vUv * vec2(470., 270.)));
  float shiver = 1. - clamp(strong * 1.3 + first * .3, 0., .85) * (.5 + .5 * sin(uTime * (17. + each * 16.) + each * 40.));
  float idle = .94 + .06 * sin(uTime * (.8 + each * 1.7) + each * 6.28);
  float wet = texture2D(uLights, vec2(vUv.x, clamp(vUv.y, .002, .998) * .5)).r;
  float water = smoothstep(.12, .3, wet);

  if (water > .003) {
    vec3 eye = normalize(cameraPosition - vAt);
    float deep = smoothstep(.36, .95, wet);
    vec2 q = vFlat * 34.;
    float at = ripple(q);
    vec3 w = normalize(vec3(at - ripple(q + vec2(.2, 0.)), .55, at - ripple(q + vec2(0., .2))));
    float glance = pow(1. - max(dot(w, eye), 0.), 3.);
    vec3 body = mix(vec3(.12, .30, .31), vec3(.02, .085, .13), deep);
    float glint = .5 * pow(max(dot(reflect(-beam, w), eye), 0.), 24.) * smoothstep(-.03, .05, high);
    vec3 sea = body * mix(.42, 1.25, day) + mix(vec3(.10, .15, .20), vec3(.45, .54, .6), day) * glance * 1.1;
    sea += glint * mix(vec3(1.1, 1.05, .95), vec3(1.7, 1., .55), low) + vec3(.9, .5, .3) * dusk * glance * .55;
    // the lamps on the shore, drawn out towards the eye
    vec2 to = normalize(eye.xz + 1e-4) * vec2(1., -1.) * .008;
    float shine = lamps(vUv - to + w.xz * .006, 2.) + .7 * lamps(vUv - to * 2.6 + w.xz * .012, 3.5);
    color = mix(color, sea + shine * dark * shiver * vec3(1., .66, .34) * .6, water);
  }

  float lamp = lamps(vUv, -.5), halo = lamps(vUv, 3.2);
  color += (pow(lamp, 1.6) * 1.2 * idle * vec3(1., .80, .50) + halo * vec3(1., .55, .22) * .5) * shiver * dark * (1. - water * .8);

  color = mix(vec3(.13, .17, .1), color, uPictures);
  if (uGrid > 0.) { // no pictures for this region, so a line every 50 km gives the scale
    vec2 line = abs(fract(vFlat * 2. + .5) - .5) / fwidth(vFlat * 2.);
    color = vec3(.13, .17, .1) + vec3(.2, .24, .17) * (1. - min(min(line.x, line.y), 1.));
  }
  color += (first * vec3(.36, .52, .6) * .62 + strong * vec3(1., .4, .14) * .85) * (1. - water * .6);
  vec2 edge = abs(vFlat) / uHalf;
  gl_FragColor = vec4(color, uShown * mix(.3, .97, smoothstep(1., .93, max(edge.x, edge.y))));
}
`

export const stationVertex = /* glsl */ `
attribute float top, felt, sway, off;
uniform float uSize, uBars;
varying float vFelt, vTop, vOff;
void main() {
  vFelt = felt * (1. - off);
  vTop = top;
  vOff = off;
  vec3 p = position + top * vec3(sway * .16 * (1. - off), (.22 + vFelt * .16) * (1. - uBars) * (1. - .6 * off), 0.);
  vec4 view = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * view;
  gl_PointSize = top * uSize * mix(3., 6.5, vFelt) * 9. / -view.z;
}
`

export const stationFragment = /* glsl */ `
uniform float uShown, uBars;
varying float vFelt, vTop, vOff;
void main() {
  vec3 color = mix(vec3(.62, .67, .54), vec3(.81, .91, .95), vFelt);
  float shape = 1.;
#ifdef HEAD
  float away = length(gl_PointCoord - .5);
  shape = smoothstep(.5, .36, away) * mix(1., smoothstep(.2, .3, away), vOff); // switched off: a ring
#endif
  gl_FragColor = vec4(color, shape * uShown * (1. - uBars) * mix(.7, 1., vFelt) * mix(.25, 1., vTop));
}
`

export const columnVertex = /* glsl */ `
attribute vec3 corner;
attribute vec2 levels; // predicted and measured, log10 cm/s2
uniform float uBars, uDivide;
varying float vMeasured, vUp;
varying vec3 vAt;
void main() {
  vec4 foot = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  vMeasured = step(uDivide, foot.x / foot.w);
  float level = max(mix(levels.x, levels.y, vMeasured) + .5, .06) * .44;
  vUp = corner.y;
  vAt = position + vec3(corner.x * .034, corner.y * level * uBars, corner.z * .034);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.);
}
`

export const columnFragment = /* glsl */ `
uniform float uBars, uShown;
varying float vMeasured, vUp;
varying vec3 vAt;
void main() {
  vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
  float light = .62 + .38 * abs(dot(n, normalize(vec3(-.5, .75, .45))));
  vec3 color = mix(vec3(.75, .88, .94), vec3(1., .5, .25), vMeasured);
  gl_FragColor = vec4(color * light * mix(.55, 1., vUp), uShown * smoothstep(0., .25, uBars));
}
`

export const beamVertex = /* glsl */ `
attribute float along, strength;
varying float vAlong, vStrength;
void main() {
  vAlong = along;
  vStrength = strength;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`

export const beamFragment = /* glsl */ `
uniform float uBeams, uShown, uSeconds;
varying float vAlong, vStrength;
void main() {
  // the arcs grow out of the station that is listened to, and light keeps running along them as the seconds pass
  float drawn = step(vAlong, uBeams * 1.02);
  float pulse = pow(1. - abs(fract(vAlong * .8 - uSeconds * .7 + vStrength * 3.) - .5) * 2., 6.);
  gl_FragColor = vec4(vec3(.81, .92, .97), drawn * uShown * min(uBeams * 3., 1.) * vStrength * (.42 + pulse * .6));
}
`

export const ruleVertex = /* glsl */ `
uniform mat4 uFacing;
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4((uFacing * vec4(position, 1.)).xyz, 1.); }
`

/** The diagonal of the plot, where a perfect answer would be. */
export const ruleFragment = /* glsl */ `
uniform float uCloud;
void main() { gl_FragColor = vec4(.89, .91, .89, .55 * smoothstep(.6, 1., uCloud)); }
`
