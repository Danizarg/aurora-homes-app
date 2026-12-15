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
// Full precision where the phone has it: at mediump the 4096 textures turn blocky.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTexture;
uniform sampler2D uLights;
uniform sampler2D uClouds;
uniform vec2 uLightsTexel;
uniform float uCloudShift;
uniform vec3 uCameraPos;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCameraPos - vWorldPos);
  float facing = max(dot(n, v), 0.0);
  vec3 albedo = texture2D(uTexture, vUv).rgb;
  float cloud = smoothstep(0.10, 0.95, texture2D(uClouds, vec2(vUv.x + uCloudShift, vUv.y)).r);
  float water = smoothstep(0.02, 0.12, albedo.b - albedo.r);

  // Night seen from orbit: deep navy seas, land just readable, clouds a faint veil.
  // Ice and desert are far brighter than forest by day; squeeze them so the poles stay dim.
  vec3 ground = albedo / (1.0 + 1.3 * max(dot(albedo, vec3(0.299, 0.587, 0.114)) - 0.22, 0.0));
  vec3 land = ground * vec3(0.21, 0.22, 0.22) + vec3(0.006, 0.010, 0.020);
  vec3 sea = albedo * vec3(0.16, 0.22, 0.30) + vec3(0.010, 0.026, 0.052);
  vec3 color = mix(land, sea, water);
  color += vec3(0.060, 0.076, 0.100) * cloud;
  color *= 0.62 + 0.38 * facing;

  // City lights from NASA's night-lights raster: a sharp golden core and a soft
  // glow from four offset taps, the densest cities burning towards white.
  vec2 px = uLightsTexel * 1.6;
  float core = texture2D(uLights, vUv).r;
  float glow = texture2D(uLights, vUv + vec2(px.x, 0.0)).r + texture2D(uLights, vUv - vec2(px.x, 0.0)).r
             + texture2D(uLights, vUv + vec2(0.0, px.y)).r + texture2D(uLights, vUv - vec2(0.0, px.y)).r;
  float lights = min(1.0, pow(core, 0.82) * 1.7 + glow * 0.24) * (1.0 - 0.45 * cloud) * (0.45 + 0.55 * facing);
  vec3 gold = mix(vec3(1.0, 0.56, 0.08), vec3(1.0, 0.80, 0.38), smoothstep(0.65, 1.0, lights));
  color += gold * lights * 1.15;
  color += vec3(1.0, 0.55, 0.10) * glow * 0.045;

  // The atmosphere seen edge-on, the same all the way round.
  float edge = 1.0 - facing;
  color += vec3(0.16, 0.30, 0.46) * pow(edge, 3.0) * 0.55;
  color += vec3(0.50, 0.66, 0.78) * pow(edge, 6.0) * 0.70;
  gl_FragColor = vec4(color, 1.0);
}`;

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
  float line = exp(-height / 0.017);
  float a = (line * 0.60 + exp(-height / 0.048) * 0.24) * (1.0 - smoothstep(0.09, 0.15, height));
  vec3 color = mix(vec3(0.22, 0.38, 0.56), vec3(0.62, 0.76, 0.86), line);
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
  gl_PointSize = aStar.w * tw;
}`;

export const starsFragment = `
precision mediump float;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c);
  float a = smoothstep(0.5, 0.2, d) * 0.55;
  gl_FragColor = vec4(vec3(0.85, 0.93, 1.0) * a, a);
}`;
