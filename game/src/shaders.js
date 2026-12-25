// Custom WebGL2 GLSL ES 3.00 shaders for stylized coastal terrain, landmarks, dynamic water, and sky dome.

export const SKY_VERT = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}
`;

export const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float cloudFbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.07;
    a *= 0.48;
  }
  return v;
}

void main() {
  vec4 farClip = uInvViewProj * vec4(vUv, 1.0, 1.0);
  vec3 dir = normalize(farClip.xyz / farClip.w - uCamPos);
  float h = clamp(dir.y, -0.15, 1.0);

  float sunset = 1.0 - smoothstep(0.18, 0.44, normalize(uSunDir).y);
  vec3 zenith = mix(vec3(0.14, 0.37, 0.56), vec3(0.18, 0.25, 0.44), sunset);
  vec3 mid = mix(vec3(0.45, 0.69, 0.79), vec3(0.66, 0.52, 0.54), sunset);
  vec3 horizon = mix(vec3(0.91, 0.88, 0.78), vec3(0.98, 0.73, 0.52), sunset);
  vec3 below = mix(vec3(0.55, 0.70, 0.73), vec3(0.68, 0.55, 0.48), sunset);

  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, max(h, 0.0)));
  col = mix(col, zenith, smoothstep(0.24, 0.85, max(h, 0.0)));
  if (h < 0.0) {
    col = mix(horizon, below, smoothstep(0.0, -0.15, h));
  }

  // Warm solar scattering & sun disc
  float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
  col += vec3(1.0, 0.76, 0.46) * pow(sunAmt, 5.0) * 0.42;
  col += vec3(1.0, 0.93, 0.78) * pow(sunAmt, 42.0) * 0.55;
  col += vec3(1.0, 0.98, 0.90) * smoothstep(0.9982, 0.9994, sunAmt) * 1.4;

  // Stylized drifting coastal clouds in the upper hemisphere
  if (dir.y > 0.025) {
    vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.008, -uTime * 0.004);
    float c = cloudFbm(cloudUv);
    float mask = smoothstep(0.50, 0.74, c) * smoothstep(0.03, 0.22, dir.y) * (1.0 - smoothstep(0.72, 0.96, dir.y));
    vec3 cloudLit = mix(vec3(0.96, 0.95, 0.91), vec3(1.0, 0.91, 0.76), pow(sunAmt, 2.0) * 0.65);
    vec3 cloudShadow = vec3(0.67, 0.76, 0.80);
    float edge = smoothstep(0.50, 0.66, c);
    vec3 cloudCol = mix(cloudShadow, cloudLit, edge);
    col = mix(col, cloudCol, mask * 0.82);
  }

  outColor = vec4(col, 1.0);
}
`;

export const TERRAIN_VERT = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNorm;
in vec3 aCol;
in vec2 aMeta; // x: roadMask, y: causewayMask

uniform mat4 uViewProj;
out vec3 vWorldPos;
out vec3 vNorm;
out vec3 vCol;
out vec2 vMeta;

void main() {
  vWorldPos = aPos;
  vNorm = aNorm;
  vCol = aCol;
  vMeta = aMeta;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const TERRAIN_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec3 vCol;
in vec2 vMeta;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uWaterY;
uniform float uTime;
out vec4 outColor;

void main() {
  vec3 N = normalize(vNorm);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float dist = length(uCamPos - vWorldPos);

  vec3 base = vCol;

  // Organic multi-octave surface detail: sunlit grass tufts, limestone speckles, and coastal soil variation
  float n1 = sin(vWorldPos.x * 0.17 + cos(vWorldPos.z * 0.19) * 2.1) * cos(vWorldPos.z * 0.15 - sin(vWorldPos.x * 0.13) * 1.9);
  float n2 = sin(vWorldPos.x * 0.58 + vWorldPos.z * 0.43) * cos(vWorldPos.z * 0.61 - vWorldPos.x * 0.51);
  float micro = sin(vWorldPos.x * 1.65 + cos(vWorldPos.z * 1.45)) * 0.5 + 0.5;
  base *= 0.91 + 0.08 * n1 + 0.05 * n2 + 0.03 * micro;
  // Warm sunlit wildflowers & dry grass patches on rolling coastal meadows
  float meadowMask = smoothstep(5.0, 14.0, vWorldPos.y) * (1.0 - smoothstep(0.18, 0.42, 1.0 - N.y)) * (1.0 - vMeta.x) * (1.0 - vMeta.y);
  base = mix(base, vec3(0.62, 0.67, 0.36), smoothstep(0.25, 0.78, n1) * meadowMask * 0.34);

  // Sculpted geological cliff strata & shadowed crevices
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float strata = sin(vWorldPos.y * 1.45 + sin(vWorldPos.x * 0.028) * 1.6) * 0.5 + 0.5;
  base *= mix(1.0, 0.80 + 0.28 * strata, smoothstep(0.16, 0.48, slope));

  // Fine topographic contour cadence on dry slopes
  float contour = abs(fract(vWorldPos.y * 0.125) - 0.5);
  float contourLine = 1.0 - smoothstep(0.015, 0.045, contour);
  base = mix(base, base * 0.91, contourLine * 0.15 * smoothstep(2.5, 12.0, vWorldPos.y));

  // Wet shoreline tidemark darkening & shallow glistening tide pools on mudflats
  float aboveWater = vWorldPos.y - uWaterY;
  float wetBand = 1.0 - smoothstep(-0.15, 1.65, aboveWater);
  float tidePool = smoothstep(0.25, 0.65, n1) * (1.0 - smoothstep(0.0, 1.4, aboveWater)) * (1.0 - vMeta.y);
  vec3 wetCol = mix(base * vec3(0.58, 0.63, 0.62), vec3(0.22, 0.54, 0.56), tidePool * 0.65);
  base = mix(base, wetCol, wetBand * 0.76);

  // Refined limestone flagstone paving on the Sunken Causeways
  if (vMeta.y > 0.35) {
    vec2 tile = fract(vWorldPos.xz * 0.34);
    float seam = smoothstep(0.03, 0.07, tile.x) * smoothstep(0.03, 0.07, tile.y);
    float stoneTint = 0.93 + 0.10 * sin(floor(vWorldPos.x * 0.34) * 3.1 + floor(vWorldPos.z * 0.34) * 5.7);
    base *= mix(0.89, 1.04, seam) * stoneTint;
  }

  // Stylized sunlit shading + luminous coastal sky/ground bounce (warms naturally at golden hour)
  float ndl = dot(N, L);
  float diff = clamp(ndl, 0.0, 1.0);
  float lit = mix(diff, smoothstep(-0.15, 0.68, ndl), 0.38);

  float sunsetFactor = 1.0 - smoothstep(0.18, 0.44, L.y);
  vec3 skyAmb = mix(vec3(0.50, 0.66, 0.78), vec3(0.56, 0.48, 0.62), sunsetFactor);
  vec3 groundAmb = mix(vec3(0.42, 0.39, 0.33), vec3(0.46, 0.34, 0.28), sunsetFactor);
  vec3 hemi = mix(groundAmb, skyAmb, N.y * 0.5 + 0.5);
  vec3 sunTint = mix(vec3(1.06, 0.97, 0.85), vec3(1.22, 0.78, 0.52), sunsetFactor);

  vec3 col = base * (hemi * 0.70 + sunTint * lit * 0.92);

  // Wet shoreline sun glint
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * wetBand * 0.45;
  col += vec3(1.0, 0.95, 0.82) * spec;

  // Underwater tinting for submerged terrain visible through clear shallow tide
  if (aboveWater < 0.0) {
    float depthFade = smoothstep(0.0, -5.0, aboveWater);
    col = mix(col, vec3(0.11, 0.42, 0.48), depthFade * 0.75);
  }

  // Crisp aerial perspective haze (preserves landmark silhouettes while giving huge scale)
  float fogT = 1.0 - exp(-pow(dist * 0.00058, 1.55));
  float sunAlign = max(dot(-V, L), 0.0);
  vec3 fogCol = mix(vec3(0.76, 0.84, 0.82), vec3(0.95, 0.87, 0.73), pow(sunAlign, 3.0) * 0.55);
  col = mix(col, fogCol, clamp(fogT, 0.0, 0.82));

  outColor = vec4(col, 1.0);
}
`;

export const PROP_VERT = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNorm;
in vec3 aCol;
in float aEmissive;

uniform mat4 uViewProj;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vNorm;
out vec3 vCol;
out float vEmissive;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNorm = mat3(uModel) * aNorm;
  vCol = aCol;
  vEmissive = aEmissive;
  gl_Position = uViewProj * wp;
}
`;

export const PROP_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec3 vCol;
in float vEmissive;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
out vec4 outColor;

void main() {
  vec3 N = normalize(vNorm);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float dist = length(uCamPos - vWorldPos);

  float ndl = dot(N, L);
  float lit = mix(clamp(ndl, 0.0, 1.0), smoothstep(-0.18, 0.68, ndl), 0.42);
  // Luminous Mediterranean bounce light so shadowed architectural faces keep rich color & readability
  float backFill = clamp(dot(N, normalize(vec3(-L.x, 0.45, -L.z))), 0.0, 1.0);
  vec3 hemi = mix(vec3(0.44, 0.43, 0.40), vec3(0.58, 0.72, 0.82), N.y * 0.5 + 0.5);
  vec3 col = vCol * (hemi * 0.74 + vec3(1.06, 0.97, 0.85) * lit * 0.86 + vec3(0.55, 0.68, 0.76) * backFill * 0.22);

  // Subtle rim light so characters, vehicles, and distant towers pop off the horizon
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  col += vec3(0.98, 0.91, 0.78) * rim * 0.26;

  // Emissive beacons, lighthouse lantern, route markers, and relics
  if (vEmissive > 0.01) {
    float pulse = 0.88 + 0.16 * sin(uTime * 3.5 + vWorldPos.x * 0.05);
    col = mix(col, vCol * 1.45 * pulse, clamp(vEmissive, 0.0, 1.0));
  }

  // Distance fog (slightly less fog on high emissive beacons so horizon landmarks pull you forward!)
  float fogT = 1.0 - exp(-pow(dist * 0.00054, 1.55));
  fogT *= (1.0 - clamp(vEmissive, 0.0, 0.7) * 0.65);
  float sunAlign = max(dot(-V, L), 0.0);
  vec3 fogCol = mix(vec3(0.76, 0.84, 0.82), vec3(0.95, 0.87, 0.73), pow(sunAlign, 3.0) * 0.55);
  col = mix(col, fogCol, clamp(fogT, 0.0, 0.78));

  outColor = vec4(col, 1.0);
}
`;

export const WATER_VERT = `#version 300 es
precision highp float;
in vec2 aXZ;
in float aBedY;

uniform mat4 uViewProj;
uniform float uWaterY;
uniform float uTime;

out vec3 vWorldPos;
out float vDepth;

void main() {
  float wave = sin(aXZ.x * 0.065 + uTime * 1.65) * 0.14
             + cos(aXZ.y * 0.075 - uTime * 1.25) * 0.12;
  float y = uWaterY + wave;
  vWorldPos = vec3(aXZ.x, y, aXZ.y);
  vDepth = y - aBedY;
  gl_Position = uViewProj * vec4(vWorldPos, 1.0);
}
`;

export const WATER_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in float vDepth;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
out vec4 outColor;

void main() {
  if (vDepth < -0.18) discard;

  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float dist = length(uCamPos - vWorldPos);

  // Analytic normal ripples
  float wx = cos(vWorldPos.x * 0.16 + uTime * 2.1) * 0.07 + sin((vWorldPos.x + vWorldPos.z) * 0.09 - uTime * 1.5) * 0.05;
  float wz = sin(vWorldPos.z * 0.18 - uTime * 1.8) * 0.07 + cos((vWorldPos.x - vWorldPos.z) * 0.11 + uTime * 1.4) * 0.05;
  vec3 N = normalize(vec3(-wx, 1.0, -wz));

  vec3 shallow = vec3(0.20, 0.66, 0.65);
  vec3 deep = vec3(0.07, 0.30, 0.42);
  float depthMix = smoothstep(0.15, 5.2, vDepth);
  vec3 waterCol = mix(shallow, deep, depthMix);

  // Sky Fresnel reflection
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 skyRefl = vec3(0.62, 0.80, 0.84);
  waterCol = mix(waterCol, skyRefl, clamp(fresnel * 0.72, 0.0, 0.72));

  // Crisp sun sparkle ribbon across the tide
  vec3 H = normalize(L + V);
  float sparkle = pow(max(dot(N, H), 0.0), 96.0);
  waterCol += vec3(1.0, 0.94, 0.76) * sparkle * 1.15;

  // Animated shoreline foam ring where tide meets cliffs, beaches, and sunken causeways
  float foamWave = sin(vDepth * 9.0 - uTime * 3.0) * 0.5 + 0.5;
  float foamEdge = (1.0 - smoothstep(0.0, 0.78, vDepth)) * (0.65 + 0.35 * foamWave);
  waterCol = mix(waterCol, vec3(0.95, 0.97, 0.96), clamp(foamEdge, 0.0, 0.92));

  // Aerial perspective matching terrain
  float fogT = 1.0 - exp(-pow(dist * 0.00056, 1.55));
  float sunAlign = max(dot(-V, L), 0.0);
  vec3 fogCol = mix(vec3(0.76, 0.84, 0.82), vec3(0.95, 0.87, 0.73), pow(sunAlign, 3.0) * 0.55);
  waterCol = mix(waterCol, fogCol, clamp(fogT, 0.0, 0.82));

  float alpha = smoothstep(-0.08, 0.35, vDepth) * 0.88 + foamEdge * 0.12;
  outColor = vec4(waterCol, clamp(alpha, 0.0, 0.96));
}
`;
