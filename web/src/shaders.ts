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

export const backdropFragment = `${common}
in vec2 v; out vec4 o;
uniform sampler2D uTex; uniform vec2 uSize; uniform vec4 uGlass[4]; uniform int uPanes; uniform vec2 uSway; uniform float uTable;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  float aspect = uView.x / uView.y;
  vec2 w = uCam.xy + vec2((v.x - .5) * uCam.z * aspect, (.5 - v.y) * uCam.z);
  bool table = w.y > uTable;
  vec2 p = table ? w : w + uSway * 14.;
  vec2 uv = vec2(p.x / uSize.x + .5, p.y / uSize.y);
  float away = aside(w);
  vec3 c = textureLod(uTex, uv, table ? away * 2.5 : 1.2 + away * 2.).rgb;
  float glass = 0.;
  for (int i = 0; i < 4; i++) {
    if (i >= uPanes) break;
    vec4 g = uGlass[i];
    if (p.x > g.x && p.x < g.z && p.y > g.y && p.y < g.w) {
      // Drops gather, then run.
      vec2 q = vec2((p.x - g.x) / 9., p.y / 95.);
      float col = floor(q.x), run = 0.;
      for (int k = 0; k < 2; k++) {
        float speed = .25 + hash(vec2(col, float(k))) * .9;
        float y = fract(q.y * (.6 + .4 * hash(vec2(col, 9.))) - uTime * speed * (k == 0 ? 1. : .35) + hash(vec2(col, 3.)) * 7.);
        float x = fract(q.x) - .5 + .18 * sin(q.y * 3. + col);
        run += smoothstep(.34, .0, abs(x)) * smoothstep(.75, 1., y) * (.4 + .6 * hash(vec2(col, floor(uTime * speed))));
      }
      c += vec3(.16, .21, .27) * run * (1. - away * .6);
      glass = 1.;
    }
  }
  vec3 night = lit(c, w, 1. - away * .72);
  // Panes stay visible when the lamp is out, and brighten at dawn.
  if (glass > 0.) night = max(night, c * .55) + uDawn * vec3(.16, .21, .26);
  o = vec4(night, 1.);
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
uniform sampler2D uTex, uClip; uniform float uClipMix;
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
  // Mouth and jaw.
  vec2 d = q - uMouth.xy, n = vec2(-uMouth.w, uMouth.z);
  vec2 m = vec2(dot(d, uMouth.zw), dot(d, n));
  float mx = m.x / uLip.x, line = uLip.y * (1. - mx * mx);
  float ox = mx / .84, open = uJaw * 10. * pow(max(0., 1. - ox * ox), 1.4);
  float drop = uJaw * 10. * (1. - smoothstep(.9, 2.3, abs(mx)));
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
  if (uClipMix > 0.) c = mix(c, vec4(texture(uClip, p / uImage).rgb, c.a), uClipMix);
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
uniform vec2 uView; uniform float uTime, uFade, uGrain;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 c = (v - .5) * vec2(min(uView.x / uView.y, 1.6), 1.05);
  float vig = 1. - smoothstep(.35, .95, length(c)) * .75;
  vig *= 1. - smoothstep(.36, .0, v.y) * .5;
  float n = (hash(floor(gl_FragCoord.xy * .75) + fract(uTime * 24.) * 91.) - .5) * uGrain;
  o = vec4(vec3(max(n, 0.) * .5), clamp(vig * uFade + min(n, 0.), 0., 1.));
}`;
