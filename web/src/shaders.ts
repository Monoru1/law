const common = `#version 300 es
precision highp float;
uniform vec3 uCam;      // x, y, visible height
uniform vec2 uView;     // canvas size
uniform float uLamp, uSwing, uDawn, uTime;
vec3 lit(vec3 c, vec2 w, float amount) {
  // One pendant lamp: a pool of light that slides a little when it swings.
  float d = length((w - vec2(uSwing * 260. + uCam.x * .0, 620.)) * vec2(.0, .00075));
  float side = 1. + uSwing * clamp((w.x - uCam.x) / 1100., -1., 1.);
  vec3 night = c * uLamp * side * (1.05 - .25 * d) * amount;
  float l = dot(c, vec3(.3, .55, .15));
  vec3 day = mix(vec3(l), c, .28) * vec3(.62, .8, 1.02) * 1.15 * mix(.45, 1., amount);
  return mix(night, day, uDawn);
}
// What the player is not looking at falls out of light and focus.
float aside(vec2 w) {
  float half_ = uCam.z * uView.x / uView.y * .5;
  return smoothstep(420., max(900., half_ * 1.05), abs(w.x - uCam.x));
}`;

export const quadVertex = `#version 300 es
in vec2 a; out vec2 v;
void main() { v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;

const noise = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float cloud(vec2 p) { return soft(p) * .55 + soft(p * 2.1 + 7.) * .3 + soft(p * 4.3 + 3.) * .15; }
// Falling drops, stretched by their speed.
float streaks(vec2 s, float t, float slant) {
  float sum = 0.;
  for (int i = 0; i < 3; i++) {
    float k = 1. + float(i) * .75;
    vec2 q = vec2((s.x + s.y * slant) * 120. * k, s.y * 5.5 * k + t * (6.5 + k));
    float col = floor(q.x), h = hash(vec2(col, float(i)));
    float y = fract(q.y + h * 9.), x = fract(q.x) - .5;
    sum += smoothstep(.34, .0, abs(x)) * smoothstep(.0, .5, y) * smoothstep(1., .82, y) * step(.7, h) / k;
  }
  return sum;
}`;

/** A place: relief, running panes, rain, mist, flames, breathing crowds. */
export const plateFragment = `${common}
in vec2 v; out vec4 o;
uniform sampler2D uTex, uPrev, uDepth;
uniform vec2 uSize, uSway; uniform vec4 uGlass[12]; uniform int uPanes;
uniform float uMix, uTable, uRelief, uRain, uMist, uWater, uDim, uSoft;
uniform vec4 uCrowd, uGlow[4];
${noise}
void main() {
  float aspect = uView.x / uView.y;
  vec2 w = uCam.xy + vec2((v.x - .5) * uCam.z * aspect, (.5 - v.y) * uCam.z);
  bool table = w.y > uTable;
  vec2 p = table ? w : w + uSway * 14. * uDim;
  if (uRelief > 0.) {
    float d = texture(uDepth, vec2(w.x / uSize.x + .5, w.y / uSize.y)).r;
    d = texture(uDepth, vec2(w.x / uSize.x + .5, w.y / uSize.y) - uSway * uRelief * (d - .4) / uSize).r;
    p = w - uSway * uRelief * (d - .4);
  }
  if (!table && p.x > uCrowd.x && p.x < uCrowd.z && p.y > uCrowd.y && p.y < uCrowd.w) {
    // Nobody breathes in step with anybody else.
    float f = smoothstep(uCrowd.w, mix(uCrowd.w, uCrowd.y, .5), p.y) * smoothstep(0., 30., min(p.x - uCrowd.x, uCrowd.z - p.x));
    float a = soft(vec2(p.x / 74., 3.)) * 21.;
    p += vec2(sin(uTime * .37 + a * 1.7) * 1.7, sin(uTime * 1.35 + a) * 1.5) * f;
  }
  if (uWater > 0. && p.y > uWater)
    p += vec2(sin(p.y * .16 + uTime * 2.3), sin(p.x * .05 + uTime * 1.7)) * smoothstep(uWater, uWater + 260., p.y) * 1.1;
  vec2 uv = vec2(p.x / uSize.x + .5, p.y / uSize.y);
  // The walls go on past the edges of the picture.
  uv.x = 1. - abs(1. - abs(uv.x));
  float away = aside(w) * uDim;
  float lod = uSoft + (table ? away * 2.5 : uDim * .7 + away * 2.);
  vec3 c = textureLod(uTex, uv, lod).rgb;
  if (uMix < 1.) c = mix(textureLod(uPrev, uv, lod).rgb, c, uMix);
  for (int i = 0; i < 4; i++) {
    if (uGlow[i].z <= 0.) break;
    float f = exp(-dot(p - uGlow[i].xy, p - uGlow[i].xy) / (uGlow[i].z * uGlow[i].z));
    float n = soft(vec2(uTime * 6.3 + float(i) * 9., float(i))) * .7 + soft(vec2(uTime * 17., float(i))) * .3 - .5;
    c *= 1. + f * n * uGlow[i].w;
  }
  float glass = 0.;
  for (int i = 0; i < 12; i++) {
    if (i >= uPanes) break;
    vec4 g = uGlass[i];
    if (p.x > g.x && p.x < g.z && p.y > g.y && p.y < g.w) {
      vec2 q = vec2((p.x - g.x) / 9., p.y / 95.);
      float col = floor(q.x), run = 0.;
      for (int k = 0; k < 2; k++) {
        float speed = .25 + hash(vec2(col, float(k))) * .9;
        float y = fract(q.y * (.6 + .4 * hash(vec2(col, 9.))) - uTime * speed * (k == 0 ? 1. : .35) + hash(vec2(col, 3.)) * 7.);
        float x = fract(q.x) - .5 + .18 * sin(q.y * 3. + col);
        run += smoothstep(.34, .0, abs(x)) * smoothstep(.75, 1., y) * (.4 + .6 * hash(vec2(col, floor(uTime * speed))));
      }
      c += vec3(.14, .2, .26) * run * uRain * (1. - away * .6);
      glass = 1.;
    }
  }
  if (uPanes == 0 && uDim < .5 && uRain > 0.) {
    vec3 near = textureLod(uTex, uv, 6.5).rgb;
    c += (near + .015) * streaks((w - uCam.xy) / uCam.z, uTime, .08) * uRain * .34;
  }
  if (uMist > 0.) {
    vec3 far_ = textureLod(uTex, uv, 7.).rgb;
    float m = cloud(vec2(p.x / 520. - uTime * .02, p.y / 260. + uTime * .006));
    c = mix(c, far_ * 1.15 + .02, clamp((m - .42) * 2., 0., 1.) * uMist);
  }
  vec3 night = lit(c, w, 1. - away * .72);
  if (glass > 0.) night = max(night, c * .5);
  o = vec4(night, 1.);
}`;

/** The road at night, computed: headlights, wet asphalt, trees, a man. */
export const roadFragment = `${common}
in vec2 v; out vec4 o;
uniform sampler2D uTex, uMan;
uniform vec2 uSize, uSway;
uniform float uDist, uSpeed, uManZ, uWipe, uRain, uBehind, uBrake;
${noise}
const float K = .017, A = .2, F = 1.15, EYE = 1.25;
float bend(float z) { return A * ((cos(uDist * K) - cos((uDist + z) * K)) / K - z * sin(uDist * K)); }
float beam(float z, float x) {
  // Two low beams, brighter towards the verge.
  float reach = exp(-z * .026) * smoothstep(1., 6., z);
  return 3.7 * reach * (exp(-pow((x - .1) * 1.35, 2.)) + .22 * exp(-pow(x * .7, 2.)));
}
vec4 man(vec2 s, float hor, float z, float light) {
  float sx = (3.15 - 1.35 + bend(z)) * F / z, tall = 1.8 * F / z, foot = hor - EYE * F / z;
  vec2 t = vec2((s.x - sx) / (tall * .4) + .5, 1. - (s.y - foot) / tall);
  if (t.x < 0. || t.x > 1. || t.y < 0. || t.y > 1.) return vec4(0.);
  vec4 c = texture(uMan, t);
  return vec4(c.rgb * min(light * .95 + .03, .95), c.a);
}
void main() {
  float aspect = uView.x / uView.y;
  vec2 w = uCam.xy + vec2((v.x - .5) * uCam.z * aspect, (.5 - v.y) * uCam.z);
  vec2 s = vec2(w.x + 230., 455. - w.y) / uSize.y;
  s += uSway * vec2(.004, -.003);
  float bump = (soft(vec2(uDist * .8, 1.)) - .5) * .006 * min(uSpeed * .1, 1.);
  // Water on the windscreen, swept away by the wipers.
  vec2 pivot = vec2(.02, -.36);
  vec2 q = s - pivot; float ang = atan(q.x, q.y);
  float sweep = mix(1.05, -.95, .5 - .5 * cos(min(uWipe, 1.) * 6.2832));
  float since = uWipe - (acos(clamp(1. - 2. * (1.05 - ang) / 2., -1., 1.)) / 6.2832);
  if (since < 0.) since += 1.7;
  float inside = step(length(q), .86) * step(-.95, ang) * step(ang, 1.05);
  float wet = mix(1., clamp(since * .75, 0., 1.), inside) * uRain;
  vec2 shift = vec2(0.); float shine = 0.;
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? 26. : 52.;
    vec2 cell = floor(s * k), f = fract(s * k) - .5;
    float h = hash(cell + float(i) * 31.);
    vec2 c = vec2(hash(cell + 5.), hash(cell + 11.)) * .5 - .25;
    float r = step(.66, h) * (.1 + .22 * hash(cell + 17.)) * smoothstep((h - .66) * 2.4, (h - .66) * 2.4 + .3, wet);
    vec2 d = (f - c) * vec2(1., .82);
    float in_ = r > 0. ? smoothstep(r, r * .55, length(d)) : 0.;
    shift -= d * in_ * (i == 0 ? .05 : .025);
    shine += in_ * smoothstep(.0, .6, -d.y / max(r, .01)) * .5;
  }
  s += shift;
  float hor = bump, y = hor - s.y;
  vec3 c = vec3(.0035, .005, .009) + vec3(.004, .006, .01) * smoothstep(.0, .3, s.y);
  if (y > .004) {
    float z = EYE * F / y, x = s.x * z / F, X = x + 1.35 - bend(z), D = uDist + z;
    float L = beam(z, s.x), fade = exp(-z * .03);
    float grain = mix(.5, soft(vec2(X * 90., D * 46.)) * .45 + soft(vec2(X * 31., D * 13.)) * .35 + soft(vec2(X * 5., D * 1.7)) * .3, fade);
    vec3 tar = vec3(.088, .084, .08) * (.35 + 1.25 * grain * grain * 1.6);
    // Two darker tracks, where everybody drives.
    tar *= 1. - .22 * exp(-pow((abs(X - 1.45) - .72) * 3.2, 2.));
    // Wet patches answer the headlights.
    float pool = smoothstep(.5, .75, cloud(vec2(X * .7, D * .16)));
    tar = mix(tar, vec3(.05, .055, .065), pool * .7);
    tar += vec3(.5, .47, .4) * pool * .17 * exp(-abs(s.x) * 2.5);
    float dash = smoothstep(.085, .05, abs(X)) * step(fract(D / 9.), .42);
    float side = smoothstep(.07, .04, abs(abs(X) - 2.72)) * .35;
    tar = mix(tar, vec3(.34, .33, .3) * (.45 + .8 * grain), max(dash, side) * (.55 + .4 * grain));
    float blades = soft(vec2(X * 31., D * 9.)) * .5 + soft(vec2(X * 85., D * 24.)) * .5;
    vec3 grass = mix(vec3(.018, .02, .009), vec3(.13, .125, .062), blades * blades * mix(.7, 1.3, fade));
    grass *= 1. - .5 * smoothstep(3.6, 4.6, abs(X)) + .35 * smoothstep(4.8, 6.4, abs(X));
    c += mix(tar, grass, smoothstep(2.9, 3.15, abs(X) + (blades - .5) * .3)) * L;
    // Haze in the beams.
    c += vec3(.014, .015, .016) * (1. - fade) * exp(-pow(s.x * 1.5, 2.));
  }
  bool met = uManZ <= .8;
  for (int i = 13; i >= 0; i--) {
    float step_ = 5.5, z = (float(i) + 1.) * step_ - mod(uDist, step_), id = floor(uDist / step_) + float(i);
    if (!met && z < uManZ) { vec4 m = man(s, hor, uManZ, beam(uManZ, s.x)); c = mix(c, m.rgb, m.a); met = true; }
    if (z < 1.6) continue;
    for (int k = 0; k < 2; k++) {
      float side = k == 0 ? -1. : 1., h = hash(vec2(id, side)), h2 = hash(vec2(id * 1.7, side + 4.));
      float X = side * (6.2 + h * 7.), sx = (X - 1.35 + bend(z)) * F / z;
      float up = (s.y - hor) * z / F + EYE;
      float wide = (.1 + .16 * h2) * F / z * (1. + .25 * exp(-up * 1.6));
      float dx = s.x - sx + (up * .012 * (h - .5)) * F / z;
      float L = beam(z, s.x) * exp(-max(up - 1.2, 0.) * .42);
      float trunk = smoothstep(wide, wide * .8, abs(dx)) * smoothstep(-.1, .9, up);
      vec3 bark = vec3(.1, .088, .072) * (.5 + soft(vec2(dx * z * 26., up * 5. + id)) * .9) * (.55 + .45 * (dx * -side / wide + .5));
      c = mix(c, bark * L + vec3(.002, .003, .004), trunk);
      float leaves = smoothstep(.52, .7, cloud(vec2(dx * z * .75 + id * 3., up * .7 + h * 9.))) * smoothstep(1.7, 4.2, up) * smoothstep(5.2, 1.5, abs(dx) * z / F);
      c = mix(c, vec3(.05, .062, .03) * (.5 + soft(vec2(dx * z * 9., up * 9.))) * L + vec3(.0015, .0025, .003), leaves * .93);
      float low = smoothstep(.45, .7, soft(vec2(dx * z * 2.2 + id, 1.)) * 1.1 - up * .5) * smoothstep(3.4, 1., abs(dx) * z / F) * step(0., up + .3);
      c = mix(c, vec3(.06, .06, .03) * (.25 + soft(vec2(dx * z * 22., up * 24.)) * 1.) * L, low * .9);
    }
    // A reflector post every few metres.
    if (mod(id, 4.) < 1.) {
      float sx = (3.35 - 1.35 + bend(z)) * F / z, up = (s.y - hor) * z / F + EYE, dx = abs(s.x - sx) * z / F;
      float post = smoothstep(.05, .042, dx) * step(0., up) * step(up, .95);
      c = mix(c, vec3(.2, .195, .18) * beam(z, s.x) * (1. - .85 * step(.62, up) * step(up, .8)) * (.7 + .5 * soft(vec2(dx * 90., up * 30.))), post);
      c += vec3(.9, .13, .05) * smoothstep(.05, .02, max(dx, abs(up - .78) * .7)) * exp(-z * .02) * .8;
    }
  }
  if (!met) { vec4 m = man(s, hor, uManZ, beam(uManZ, s.x)); c = mix(c, m.rgb, m.a); }
  c *= vec3(1.04, 1., .92);
  // Rain in the beams rushes at the windscreen.
  vec2 rush = s / (1. + uSpeed * .02);
  float fall = streaks(vec2(rush.x, rush.y) * .9, uTime * 1.2, -s.x * uSpeed * .09);
  c += vec3(.5, .52, .55) * fall * .085 * uRain * exp(-dot(s - vec2(.05, -.05), s - vec2(.05, -.05)) * 5.);
  c += vec3(.55, .58, .6) * shine * (.035 + dot(c, vec3(.4)) * .5);
  c += vec3(.03, .032, .036) * wet * .22;
  float arm = abs(ang - sweep) * length(q);
  if (uWipe < 1. && length(q) < .86) c = mix(c, vec3(.004), smoothstep(.011, .006, arm));
  // The car itself, over everything.
  vec2 p = w + uSway * 9. + vec2(0., bump * 500.);
  vec2 uv = vec2(p.x / uSize.x + .5, p.y / uSize.y);
  vec4 car = texture(uTex, uv);
  car.rgb *= .8 + .06 * soft(vec2(uTime * 7., 2.));
  // Rear-view mirror: the road behind, red with our own lights.
  vec2 r = (uv - vec2(.5415, .193)) / vec2(.0745, .032);
  float mirror = smoothstep(1., .86, max(abs(r.x), abs(r.y)));
  if (uBehind > 0.) {
    float red = exp(-pow(r.x * 1.1, 2.)) * smoothstep(-1.1, .9, r.y) * (.55 + .45 * uBrake);
    vec3 back = vec3(.5, .02, .01) * red * (.35 + .65 * cloud(vec2(r.x * 3., r.y * 2. - uDist * .1)));
    float size = clamp(11. / uBehind, .25, 1.5);
    vec2 t = vec2((r.x + .12) / (size * .28) + .5, (r.y - .35) / size + .98);
    if (t.x > 0. && t.x < 1. && t.y > 0. && t.y < 1. && uBehind < 60.) { vec4 m = texture(uMan, t); back = mix(back, m.rgb * vec3(1.5, .1, .07) * exp(-uBehind * .02), m.a * .95); }
    car.rgb = mix(car.rgb, back * car.a, mirror);
    car.rgb += vec3(.1, .004, .002) * uBrake * car.a * smoothstep(1., .4, uv.y) * .25;
  }
  o = vec4(c * (1. - car.a) + car.rgb, 1.);
}`;

export const personVertex = `#version 300 es
in vec2 a; out vec2 p; out vec2 w;
uniform vec3 uCam; uniform vec2 uView, uImage, uSway; uniform vec4 uPlace; uniform float uDepth;
void main() {
  vec2 t = a * .5 + .5;
  p = t * uImage;
  float side = uPlace.w < 0. ? -1. : 1.;
  w = vec2(uPlace.x + (t.x - .5) * uImage.x * uPlace.z * side, uPlace.y + t.y * uImage.y * uPlace.z);
  vec2 s = w - uSway * uDepth * 14. - uCam.xy;
  gl_Position = vec4(s.x / (uCam.z * uView.x / uView.y * .5), -s.y / (uCam.z * .5), 0., 1.);
}`;

export const personFragment = `${common}
in vec2 p; in vec2 w; out vec4 o;
uniform sampler2D uTex, uClip, uTiles; uniform float uClipMix;
uniform vec4 uTileBox;    // corner, size, count
uniform vec4 uTile;       // eyes, how much, open mouth, how much
uniform vec2 uImage;
uniform float uLight, uBlur, uShow, uSeated;
uniform vec4 uEye[2];     // centre, axis
uniform vec4 uLid[2];     // half width, up, low, top
uniform vec2 uBrow[2], uInner[2], uNose, uChin, uGazePx;
uniform vec4 uHead, uMouth; // head: centre, radii. mouth: centre, axis
uniform vec3 uLip;        // half width, sag, chin
uniform vec4 uHands, uProp; // prop: centre, radius, turn
uniform vec4 uPropMove;   // pivot, slide
uniform float uBreath, uRoll, uLids, uBrowUp, uJaw, uSmile, uSwallow, uLean, uTremor, uPress, uHeld;
uniform vec2 uHeadMove, uGaze;
vec4 tile(vec2 q, float i, float lod) {
  vec2 t = (q - uTileBox.xy) / uTileBox.z;
  if (i < 0. || t.x < 0. || t.y < 0. || t.x > 1. || t.y > 1.) return vec4(0.);
  return textureLod(uTiles, vec2((clamp(t.x, .004, .996) + i) / uTileBox.w, t.y), min(lod, 2.));
}
float g(vec2 d, float r) { return exp(-dot(d, d) / (r * r)); }
vec2 turn(vec2 d, float a) { float s = sin(a), c = cos(a); return vec2(c * d.x - s * d.y, s * d.x + c * d.y); }
vec2 eye(vec2 q, vec4 e, vec4 l) {
  vec2 d = q - e.xy, n = vec2(-e.w, e.z);
  vec2 r = vec2(dot(d, e.zw), dot(d, n));
  float x = r.x / (l.x * 1.12);
  if (abs(x) > 1.) return q;
  float k = 1. - x * x, up = -l.y * k, low = l.z * k, top = -l.w * (.35 + .65 * k);
  float close = uLids + max(uGaze.y, 0.) * .32;
  float edge = close > 0. ? mix(up, low, min(close, 1.) * .97) : up + close * 4.5 * k;
  if (r.y > top && r.y < edge) r.y = top + (r.y - top) * (up - top) / max(edge - top, .001);
  else if (r.y >= edge && r.y < low) {
    if (close < 0.) r.y = up + (r.y - edge) * (low - up) / (low - edge);
    float in_ = smoothstep(0., .45, k) * smoothstep(0., 2.5, low - r.y);
    r -= uGaze * uGazePx * in_;
    r.y = clamp(r.y, up, low);
  }
  return e.xy + e.zw * r.x + n * r.y;
}
void main() {
  vec2 q = p;
  float mid = uImage.x * .5;
  // Torso: rises with the breath, leans from the table edge.
  float body = smoothstep(1130., 720., q.y);
  float chest = body * smoothstep(420., 760., q.y);
  q.y += uBreath * 6.5 * body;
  q.x = mid + (q.x - mid) * (1. - uBreath * .008 * chest);
  q = mix(q, vec2(mid, 1150.) + (q - vec2(mid, 1150.)) / (1. + uLean * .03), body);
  // Head: follows the neck, with the nose moving more than the ears.
  float h = 1. - smoothstep(.85, 1.7, length((q - uHead.xy) / uHead.zw));
  vec2 neck = vec2(uChin.x, uChin.y + 60.);
  q = mix(q, neck + turn(q - neck, -uRoll * .028), h);
  q -= uHeadMove * vec2(11., 9.) * h;
  q -= uHeadMove * vec2(9., 8.) * g(q - uNose, 105.);
  q.y += uHeadMove.y * 5. * g(q - uHead.xy + vec2(0., uHead.w * .7), 120.);
  // Brows.
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? 1. : -1.;
    q.y += max(uBrowUp, 0.) * 7. * g((q - uBrow[i]) * vec2(.8, 1.5), 42.);
    q += min(uBrowUp, 0.) * vec2(side * 4.5, 3.5) * g(q - uInner[i], 30.);
  }
  q = eye(eye(q, uEye[0], uLid[0]), uEye[1], uLid[1]);
  vec2 face = q;
  // Mouth and jaw.
  vec2 d = q - uMouth.xy, n = vec2(-uMouth.w, uMouth.z);
  vec2 m = vec2(dot(d, uMouth.zw), dot(d, n));
  float mx = m.x / uLip.x, line = uLip.y * (1. - mx * mx);
  float painted = uTile.z >= 0. ? 0. : 1.;
  float ox = mx / .84, open = painted * uJaw * 10. * pow(max(0., 1. - ox * ox), 1.4);
  float drop = uJaw * mix(5., 10., painted) * (1. - smoothstep(.9, 2.3, abs(mx)));
  float dark = 0.;
  if (m.y > line) {
    if (m.y < line + open) { dark = smoothstep(0., 3., m.y - line) * smoothstep(0., 3.5, line + open - m.y); m.y = line; }
    else m.y -= drop * (1. - smoothstep(uLip.z * .75, uLip.z * 1.7, m.y));
  }
  float corner = g(vec2(abs(m.x) - uLip.x, m.y) , 24.);
  m.y += uSmile * 4. * corner;
  m.x -= sign(m.x) * uSmile * 3. * corner;
  m.y = mix(m.y, line + (m.y - line) * (1. + max(-uSmile, 0.) * .22), g(vec2(m.x, m.y - line) * vec2(.5, 1.), 20.));
  q = uMouth.xy + uMouth.zw * m.x + n * m.y;
  q.y += uSwallow * 9. * g(q - vec2(uChin.x, uChin.y + 52.), 30.);
  // Hands: they never leave the table.
  float shake = uTremor * sin(uTime * 47.) * .5;
  for (int i = 0; i < 2; i++) {
    vec2 c = i == 0 ? uHands.xy : uHands.zw;
    float f = g((p - c) * vec2(.8, 1.), 78.);
    q += vec2(shake + uPress * (i == 0 ? -1.6 : 1.6), -uPress * 2.6 + shake * .6) * f;
  }
  if (uProp.z > 0.) {
    float f = 1. - smoothstep(.45, 1., length(p - uProp.xy) / uProp.z);
    q = mix(q, uPropMove.xy + turn(q - uPropMove.xy, -uHeld * uProp.w), f);
    q -= uPropMove.zw * uHeld * f;
  }
  float away = aside(w), lod = uBlur + away * 2.6;
  vec4 c = textureLod(uTex, q / uImage, lod);
  vec4 eyes = tile(q, uTile.x, lod) * uTile.y;
  c.rgb = c.rgb * (1. - eyes.a) + eyes.rgb * c.a;
  vec4 lips = tile(face, uTile.z, lod) * uTile.w;
  c.rgb = c.rgb * (1. - lips.a) + lips.rgb * c.a;
  if (uClipMix > 0.) {
    // Colour on the left half of the film, cut-out on the right half.
    vec2 f = p / uImage * vec2(.5, 1.);
    float cut = texture(uClip, f + vec2(.5, 0.)).r;
    c = mix(c, vec4(texture(uClip, f).rgb * cut, cut), uClipMix);
  }
  vec3 rgb = c.rgb / max(c.a, .001);
  rgb = mix(rgb, rgb * vec3(.2, .1, .09) + vec3(.02, .006, .004), dark);
  float edge = smoothstep(0., 96., p.x) * smoothstep(0., 96., uImage.x - p.x);
  float a = c.a * edge * uShow;
  // Nobody at the back has a table: their body sinks into the dark.
  float sink = uSeated > .5 ? 1. : smoothstep(1080., 560., p.y);
  a *= smoothstep(0., .35, sink);
  // The lamp hangs above: faces are lit, bodies at the back are not.
  rgb = lit(rgb, w, uLight * (1. - away * .7) * sink);
  o = vec4(rgb * a, a);
}`;

export const dustVertex = `#version 300 es
in vec3 a; out float v;
uniform vec3 uCam; uniform vec2 uView; uniform float uTime; uniform vec2 uSway;
void main() {
  float t = uTime * (.4 + a.z * .5);
  vec2 w = vec2((fract(a.x + t * .006 + .02 * sin(t * .21 + a.y * 20.)) - .5) * 1900. + uCam.x * .9,
                fract(a.y + t * .004 + .012 * sin(t * .3 + a.x * 30.)) * 1150. + 60.);
  vec2 s = w - uSway * a.z * 40. - uCam.xy;
  gl_Position = vec4(s.x / (uCam.z * uView.x / uView.y * .5), -s.y / (uCam.z * .5), 0., 1.);
  gl_PointSize = (1.2 + a.z * 2.6) * uView.y / 900.;
  v = (.35 + .65 * sin(t * 1.3 + a.x * 60.)) * smoothstep(1250., 300., w.y) * smoothstep(900., 200., abs(w.x - uCam.x));
}`;

export const dustFragment = `#version 300 es
precision highp float; in float v; out vec4 o; uniform float uLamp;
void main() { float d = length(gl_PointCoord - .5); o = vec4(vec3(1., .82, .58) * smoothstep(.5, .0, d) * max(v, 0.) * .16 * uLamp, 0.); }`;

/** Multiplies the picture by a vignette and adds grain in one blended pass. */
export const finishFragment = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform vec2 uView; uniform float uTime, uFade, uGrain, uEdge;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 c = (v - .5) * vec2(min(uView.x / uView.y, 1.6), 1.05);
  float vig = 1. - smoothstep(.35, .95, length(c)) * .75 * uEdge;
  vig *= 1. - smoothstep(.36, .0, v.y) * .5;
  float n = (hash(floor(gl_FragCoord.xy * .75) + fract(uTime * 24.) * 91.) - .5) * uGrain;
  o = vec4(vec3(max(n, 0.) * .5), clamp(vig * uFade + min(n, 0.), 0., 1.));
}`;
