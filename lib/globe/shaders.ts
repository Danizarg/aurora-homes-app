export const globeVertex = `
attribute vec3 aPosition;
attribute vec2 aUv;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(uModel) * aPosition);
  vUv = aUv;
  gl_Position = uProjection * uView * world;
}`;

export const globeFragment = `
// Full precision where the phone has it: at mediump the 4096 texture turns blocky.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTexture;
uniform sampler2D uClouds;
uniform vec3 uLightDir;
uniform float uCloudShift;
uniform vec3 uCameraPos;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCameraPos - vWorldPos);
  float facing = max(dot(n, v), 0.0);
  vec3 c = texture2D(uTexture, vUv).rgb;
  // Friendly grade: brighter, a little more colour, seas a touch bluer.
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.28);
  c = pow(c, vec3(0.86)) * 1.06;
  float water = smoothstep(0.02, 0.12, c.b - c.r);
  c = mix(c, c * vec3(0.85, 1.12, 1.45) + vec3(0.02, 0.06, 0.12), water * 0.55);
  // Gentle light from the upper left, a soft falloff and no dark side.
  float ndl = dot(n, normalize(uLightDir));
  float lit = smoothstep(-0.55, 0.65, ndl);
  vec3 color = c * mix(0.50, 1.08, lit);
  // Soft clouds, as in the photo, only a little thinner.
  float cloud = smoothstep(0.30, 0.95, texture2D(uClouds, vec2(vUv.x + uCloudShift, vUv.y)).r) * 0.80;
  color = mix(color, vec3(1.0) * mix(0.84, 1.0, lit), cloud);
  // A thin, soft blue haze at the edge.
  float edge = 1.0 - facing;
  color += vec3(0.28, 0.52, 0.95) * pow(edge, 3.2) * 0.75;
  gl_FragColor = vec4(color, 1.0);
}
`;

export const haloVertex = `
attribute vec3 aPosition;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(uModel) * aPosition);
  gl_Position = uProjection * uView * world;
}`;

export const haloFragment = `
precision mediump float;
uniform vec3 uCameraPos;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  // How high above the surface this line of sight passes: a bright thin line of
  // air right at the edge, fading softly into space.
  vec3 ray = normalize(vWorldPos - uCameraPos);
  vec3 closest = uCameraPos - ray * dot(uCameraPos, ray);
  float height = max(length(closest) - 1.0, 0.0);
  float line = exp(-height / 0.026);
  float a = (line * 0.55 + exp(-height / 0.075) * 0.30) * (1.0 - smoothstep(0.10, 0.16, height));
  vec3 color = mix(vec3(0.30, 0.55, 0.95), vec3(0.62, 0.86, 1.0), line);
  gl_FragColor = vec4(color, a);
}`;

export const starsVertex = `
attribute vec4 aStar;
uniform mat4 uProjection;
uniform mat4 uView;
uniform float uTwinkle;
void main() {
  gl_Position = uProjection * uView * vec4(aStar.xyz, 1.0);
  float tw = 0.75 + 0.25 * sin(uTwinkle + aStar.x * 3.1 + aStar.y * 1.7);
  gl_PointSize = aStar.w * tw * 1.35;
}`;

export const starsFragment = `
precision mediump float;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c);
  float a = smoothstep(0.5, 0.18, d) * 0.85;
  gl_FragColor = vec4(vec3(1.0, 0.97, 0.88) * a, a);
}`;
