const PALETTES = {
  classic: {
    name: "经典红白",
    top: "#E0141A",
    bottom: "#F5F4F0",
    band: "#181515",
    ring: "#F8F7F4",
    core: "#F2F1ED",
    groove: "#221E1E",
    sheen: 0.9,
  },
  crimson: {
    name: "暗红陶瓷",
    top: "#B2121B",
    bottom: "#F6F2EC",
    band: "#141010",
    ring: "#FAF8F5",
    core: "#F2EEE8",
    groove: "#201919",
    sheen: 0.95,
  },
  obsidian: {
    name: "暗夜红核",
    top: "#252A36",
    bottom: "#394050",
    band: "#0B0C10",
    ring: "#E3E7F0",
    core: "#E61E34",
    groove: "#13151C",
    sheen: 0.85,
  },
  premier: {
    name: "纪念纯白",
    top: "#F7F6F3",
    bottom: "#F2F1ED",
    band: "#D61826",
    ring: "#FFFFFF",
    core: "#F5F4F0",
    groove: "#9E101A",
    sheen: 0.88,
  },
  ultra: {
    name: "高级黑金",
    top: "#232832",
    bottom: "#F4F3EF",
    band: "#0F1116",
    ring: "#F0BA2C",
    core: "#F7F6F2",
    groove: "#261E0E",
    sheen: 0.9,
  },
  cobalt: {
    name: "钛蓝白",
    top: "#1D54D4",
    bottom: "#F3F6FA",
    band: "#141924",
    ring: "#FFFFFF",
    core: "#E02A3D",
    groove: "#1F283A",
    sheen: 0.92,
  },
};

const DEFAULT_OPTIONS = {
  shape: "sphere",
  finish: "velvet",
  palette: "classic",
  pitchDeg: 22,
  transparent: false,
  size: 1024,
  supersample: 1,
};

function hexToLinear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [
    Math.pow(((n >> 16) & 255) / 255, 2.2),
    Math.pow(((n >> 8) & 255) / 255, 2.2),
    Math.pow((n & 255) / 255, 2.2),
  ];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function roundedBoxSdf(x, y, halfSize, cornerR) {
  const qx = Math.abs(x) - (halfSize - cornerR);
  const qy = Math.abs(y) - (halfSize - cornerR);
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    cornerR
  );
}

function acesToneMap(x) {
  const a = 2.51;
  const b = 0.03;
  const c = 2.43;
  const d = 0.59;
  const e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1);
}

// Broad continuous velvet studio dome lighting (no hard window patches or pinpoint plastic dots).
const CROWN_DIR = norm3(-0.32, 0.78, 0.54);
const RIM_TOP_DIR = norm3(0.42, 0.82, -0.39);
const RIM_SIDE_DIR = norm3(-0.74, -0.24, -0.63);

// Orthonormal studio softbox frame for the glossy clearcoat finish.
const SOFTBOX_DIR = norm3(-0.4, 0.68, 0.61);
const SOFTBOX_U = norm3(...cross3([0, 1, 0], SOFTBOX_DIR));
const SOFTBOX_V = norm3(...cross3(SOFTBOX_DIR, SOFTBOX_U));
const GLOSS_RIM_RIGHT = norm3(0.72, 0.44, -0.54);
const GLOSS_RIM_LEFT = norm3(-0.74, -0.34, -0.58);

function sampleGlossStudio(rx, ry, rz, rough) {
  const up = ry * 0.5 + 0.5;
  let er = 0.042 + 0.088 * smoothstep(0.16, 0.86, up);
  let eg = 0.046 + 0.092 * smoothstep(0.16, 0.86, up);
  let eb = 0.062 + 0.112 * smoothstep(0.16, 0.86, up);

  const floorBounce = Math.exp(-Math.pow((ry + 0.52) / (0.28 + rough * 0.36), 2)) * 0.22;
  er += floorBounce * 0.96;
  eg += floorBounce * 0.98;
  eb += floorBounce * 1.06;

  const d1 = rx * SOFTBOX_DIR[0] + ry * SOFTBOX_DIR[1] + rz * SOFTBOX_DIR[2];
  if (d1 > 0.12) {
    const u1 = (rx * SOFTBOX_U[0] + ry * SOFTBOX_U[1] + rz * SOFTBOX_U[2]) / d1;
    const v1 = (rx * SOFTBOX_V[0] + ry * SOFTBOX_V[1] + rz * SOFTBOX_V[2]) / d1;
    const qx = Math.abs(u1) - 0.19;
    const qy = Math.abs(v1) - 0.105;
    const boxSdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.065;
    const feather = 0.035 + rough * 0.55;
    const mask = 1 - smoothstep(-feather * 0.4, feather, boxSdf);
    const falloff = 0.82 + 0.18 * (1 - clamp(Math.hypot(u1, v1) * 1.6, 0, 1));
    const gain = 3.25 / (1 + rough * 4.2);
    const val = mask * falloff * gain;
    er += val * 1.02;
    eg += val * 1.0;
    eb += val * 0.98;
  }

  const d2 = Math.max(0, rx * GLOSS_RIM_RIGHT[0] + ry * GLOSS_RIM_RIGHT[1] + rz * GLOSS_RIM_RIGHT[2]);
  const strip2 = Math.pow(d2, 7.5 / (0.24 + rough * 0.85)) * (0.78 / (1 + rough * 2.4));
  er += strip2 * 0.9;
  eg += strip2 * 0.96;
  eb += strip2 * 1.1;

  const d3 = Math.max(0, rx * GLOSS_RIM_LEFT[0] + ry * GLOSS_RIM_LEFT[1] + rz * GLOSS_RIM_LEFT[2]);
  const strip3 = Math.pow(d3, 7 / (0.28 + rough)) * (0.42 / (1 + rough * 2.0));
  er += strip3 * 0.86;
  eg += strip3 * 0.94;
  eb += strip3 * 1.1;

  return [er, eg, eb];
}

function sampleVelvetStudio(rx, ry, rz, rough) {
  // Smooth studio sky-to-floor gradient that wraps naturally around ceramic surfaces.
  const sky = smoothstep(-0.35, 0.92, ry);
  let er = 0.055 + 0.145 * sky;
  let eg = 0.06 + 0.148 * sky;
  let eb = 0.078 + 0.16 * sky;

  // Wide overhead velvet canopy glow following the upper sphere dome smoothly.
  const dCrown = Math.max(0, rx * CROWN_DIR[0] + ry * CROWN_DIR[1] + rz * CROWN_DIR[2]);
  const canopyExp = 3.2 + (1 - rough) * 6.5;
  const canopy = Math.pow(dCrown, canopyExp) * (0.42 + (1 - rough) * 0.42);
  er += canopy * 1.02;
  eg += canopy * 1.0;
  eb += canopy * 0.97;

  // Delicate architectural edge light tracing the upper-right ceramic silhouette.
  const dRimTop = Math.max(0, rx * RIM_TOP_DIR[0] + ry * RIM_TOP_DIR[1] + rz * RIM_TOP_DIR[2]);
  const rimTop = Math.pow(dRimTop, 4.5 + (1 - rough) * 4.0) * 0.42;
  er += rimTop * 0.95;
  eg += rimTop * 0.98;
  eb += rimTop * 1.06;

  // Soft studio table bounce lifting the lower shadow contour cleanly.
  const floorBounce = Math.exp(-Math.pow((ry + 0.58) / (0.36 + rough * 0.25), 2)) * 0.22;
  er += floorBounce * 0.96;
  eg += floorBounce * 0.98;
  eb += floorBounce * 1.05;

  // Whisper-subtle cool left-bottom edge separation.
  const dRimSide = Math.max(0, rx * RIM_SIDE_DIR[0] + ry * RIM_SIDE_DIR[1] + rz * RIM_SIDE_DIR[2]);
  const rimSide = Math.pow(dRimSide, 5.0) * 0.2;
  er += rimSide * 0.88;
  eg += rimSide * 0.94;
  eb += rimSide * 1.08;

  return [er, eg, eb];
}

function prepareScene(options) {
  const pal = PALETTES[options.palette] || PALETTES.classic;
  const shape = options.shape || "sphere";
  const finish = options.finish === "gloss" ? "gloss" : "velvet";
  const isMacro = shape === "wechat-macro";
  const size = options.size || DEFAULT_OPTIONS.size;
  const ss = options.supersample || DEFAULT_OPTIONS.supersample;
  const effectivePitch = isMacro ? Math.min(38, options.pitchDeg + 4) : options.pitchDeg;
  const pitch = (effectivePitch * Math.PI) / 180;
  const camD = 4.6;
  const tanA = 1 / Math.sqrt(camD * camD - 1);
  const zLimb = 1 / camD;
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);
  const eqLift = isMacro ? 0.62 * sinP : 0.28 * sinP;
  const eqLat = zLimb * sinP + eqLift;
  const btnZ = Math.sqrt(Math.max(0, 1 - eqLat * eqLat));
  const pxStep = 2 / size;
  const aa = pxStep * (ss > 1 ? 0.62 : 0.78);

  return {
    shape,
    finish,
    transparent: Boolean(options.transparent),
    size,
    pxStep,
    aa,
    camD,
    tanA,
    sinP,
    cosP,
    eqLat,
    btnY: eqLat,
    btnZ,
    bandHalf: isMacro ? 0.056 : 0.082,
    collarR: isMacro ? 0.185 : 0.268,
    ringR: isMacro ? 0.122 : 0.178,
    grooveOut: isMacro ? 0.082 : 0.12,
    grooveIn: isMacro ? 0.072 : 0.106,
    top: hexToLinear(pal.top),
    bottom: hexToLinear(pal.bottom),
    band: hexToLinear(pal.band),
    ring: hexToLinear(pal.ring),
    core: hexToLinear(pal.core),
    groove: hexToLinear(pal.groove),
    sheenScale: pal.sheen,
    keyLight: finish === "gloss" ? norm3(-0.44, 0.62, 0.65) : norm3(-0.38, 0.68, 0.62),
    fillLight: finish === "gloss" ? norm3(0.62, -0.58, 0.52) : norm3(0.56, -0.58, 0.59),
  };
}

function evaluateMaterial(lat, btnAng, s, aa) {
  const absLat = Math.abs(lat);
  const inBand = 1 - smoothstep(s.bandHalf - aa, s.bandHalf + aa, absLat);
  const inCollar = 1 - smoothstep(s.collarR - aa, s.collarR + aa, btnAng);
  const inDark = Math.max(inBand, inCollar);
  const inRing = 1 - smoothstep(s.ringR - aa, s.ringR + aa, btnAng);
  const inGroove =
    smoothstep(s.grooveIn - aa, s.grooveIn + aa, btnAng) *
    (1 - smoothstep(s.grooveOut - aa, s.grooveOut + aa, btnAng));
  const inCore = 1 - smoothstep(s.grooveIn - aa, s.grooveIn + aa, btnAng);

  let albedo = lat >= 0 ? s.top : s.bottom;
  if (s.finish === "gloss") {
    let rough = 0.26;
    let clearcoat = s.sheenScale;
    let coatRough = 0.052;

    albedo = mix3(albedo, s.band, inDark);
    rough += (0.42 - rough) * inDark;
    clearcoat += (0.12 - clearcoat) * inDark;
    coatRough += (0.28 - coatRough) * inDark;

    albedo = mix3(albedo, s.ring, inRing);
    rough += (0.22 - rough) * inRing;
    clearcoat += (0.68 - clearcoat) * inRing;
    coatRough += (0.095 - coatRough) * inRing;

    albedo = mix3(albedo, s.groove, inGroove);
    clearcoat *= 1 - inGroove;

    albedo = mix3(albedo, s.core, inCore);
    rough += (0.18 - rough) * inCore;
    clearcoat += (0.86 - clearcoat) * inCore;
    coatRough += (0.068 - coatRough) * inCore;

    return { albedo, rough, clearcoat, coatRough, inBand, inGroove, inCore };
  }

  let rough = 0.44;
  let sheen = 0.52 * s.sheenScale;
  let detailSpec = 0.24 * s.sheenScale;

  albedo = mix3(albedo, s.band, inDark);
  rough += (0.64 - rough) * inDark;
  sheen += (0.14 - sheen) * inDark;
  detailSpec += (0.08 - detailSpec) * inDark;

  albedo = mix3(albedo, s.ring, inRing);
  rough += (0.3 - rough) * inRing;
  sheen += (0.58 - sheen) * inRing;
  detailSpec += (0.52 - detailSpec) * inRing;

  albedo = mix3(albedo, s.groove, inGroove);
  sheen *= 1 - inGroove;
  detailSpec *= 1 - inGroove;

  albedo = mix3(albedo, s.core, inCore);
  rough += (0.32 - rough) * inCore;
  sheen += (0.56 - sheen) * inCore;
  detailSpec += (0.44 - detailSpec) * inCore;

  return { albedo, rough, sheen, detailSpec, inBand, inGroove, inCore };
}

function applyStudioLighting(wn, vx, vy, vz, mat, ao, bevelBoost, cornerFade, alpha, s) {
  const ndv = Math.max(0.001, wn[0] * vx + wn[1] * vy + wn[2] * vz);
  const rvx = 2 * ndv * wn[0] - vx;
  const rvy = 2 * ndv * wn[1] - vy;
  const rvz = 2 * ndv * wn[2] - vz;

  const ndlKey = wn[0] * s.keyLight[0] + wn[1] * s.keyLight[1] + wn[2] * s.keyLight[2];
  const keyDiff = Math.max(0, ndlKey);
  const fillDiff = Math.max(0, wn[0] * s.fillLight[0] + wn[1] * s.fillLight[1] + wn[2] * s.fillLight[2]);
  const shadowFactor = 1 - keyDiff;

  let rOut;
  let gOut;
  let bOut;
  let exposure = 1.12;

  if (s.finish === "gloss") {
    const softWrap = clamp((ndlKey + 0.16) / 1.16, 0, 1);
    const diffR = (0.86 * keyDiff + 0.12 * softWrap) * 1.03 + 0.15 * fillDiff * 0.94 + 0.075 * (1 + 0.35 * shadowFactor * 0.85);
    const diffG = (0.86 * keyDiff + 0.12 * softWrap) * 1.0 + 0.15 * fillDiff * 0.97 + 0.082 * (1 + 0.35 * shadowFactor * 0.96);
    const diffB = (0.86 * keyDiff + 0.12 * softWrap) * 0.96 + 0.15 * fillDiff * 1.06 + 0.098 * (1 + 0.45 * shadowFactor * 1.12);

    const fBase = 0.04 + 0.96 * Math.pow(1 - ndv, 5);
    const fCoat = 0.068 + 0.932 * Math.pow(1 - ndv, 4.2);
    const baseEnv = sampleGlossStudio(rvx, rvy, rvz, mat.rough);
    const coatEnv = sampleGlossStudio(rvx, rvy, rvz, mat.coatRough);

    const kd = (1 - fCoat * mat.clearcoat * 0.42) * ao;
    const baseSpecW = fBase * (1 - mat.rough * 0.55) * (0.4 + 0.6 * ao);
    const coatSpecW = fCoat * mat.clearcoat * (0.58 + 0.42 * ao);

    rOut = mat.albedo[0] * diffR * kd + baseEnv[0] * baseSpecW * 0.32 + coatEnv[0] * coatSpecW * 0.96;
    gOut = mat.albedo[1] * diffG * kd + baseEnv[1] * baseSpecW * 0.32 + coatEnv[1] * coatSpecW * 0.96;
    bOut = mat.albedo[2] * diffB * kd + baseEnv[2] * baseSpecW * 0.32 + coatEnv[2] * coatSpecW * 0.96;
    exposure = 1.08;
  } else {
    const velvetWrap = clamp((ndlKey + 0.22) / 1.22, 0, 1);
    const graze = Math.pow(1 - ndv, 2.8);
    const velvetFresnel = 0.045 + 0.34 * Math.pow(1 - ndv, 3.6);

    const diffR = (0.76 * keyDiff + 0.2 * velvetWrap) * 1.02 + 0.16 * fillDiff * 0.95 + 0.095 * (1 + 0.3 * shadowFactor * 0.86);
    const diffG = (0.76 * keyDiff + 0.2 * velvetWrap) * 1.0 + 0.16 * fillDiff * 0.98 + 0.102 * (1 + 0.3 * shadowFactor * 0.96);
    const diffB = (0.76 * keyDiff + 0.2 * velvetWrap) * 0.97 + 0.16 * fillDiff * 1.06 + 0.118 * (1 + 0.38 * shadowFactor * 1.12);

    const env = sampleVelvetStudio(rvx, rvy, rvz, mat.rough);
    const h1 = norm3(s.keyLight[0] + vx, s.keyLight[1] + vy, s.keyLight[2] + vz);
    const ndh1 = Math.max(0, wn[0] * h1[0] + wn[1] * h1[1] + wn[2] * h1[2]);
    const broadSatin = Math.pow(ndh1, 6.5 / mat.rough) * 0.16 * mat.sheen;
    const microGlint = Math.pow(ndh1, 42) * (0.14 + 0.55 * bevelBoost) * mat.detailSpec;

    const sheenTint = mix3(mat.albedo, [1, 1, 1], 0.62);
    const envW = velvetFresnel * mat.sheen * (0.48 + 0.52 * ao);
    const kd = (1 - velvetFresnel * mat.sheen * 0.22) * ao;
    const rimLift = graze * 0.085 * smoothstep(-0.3, 0.8, wn[1]) * ao;

    rOut =
      mat.albedo[0] * diffR * kd +
      env[0] * envW * (0.55 + 0.45 * sheenTint[0]) +
      broadSatin * sheenTint[0] * ao +
      microGlint * ao +
      rimLift * sheenTint[0];
    gOut =
      mat.albedo[1] * diffG * kd +
      env[1] * envW * (0.55 + 0.45 * sheenTint[1]) +
      broadSatin * sheenTint[1] * ao +
      microGlint * 0.99 * ao +
      rimLift * sheenTint[1];
    bOut =
      mat.albedo[2] * diffB * kd +
      env[2] * envW * (0.55 + 0.45 * sheenTint[2]) +
      broadSatin * sheenTint[2] * ao +
      microGlint * 0.97 * ao +
      rimLift * sheenTint[2];
  }

  if (cornerFade < 1) {
    rOut *= cornerFade;
    gOut *= cornerFade;
    bOut *= cornerFade;
  }

  return [
    Math.pow(acesToneMap(rOut * exposure), 1 / 2.2),
    Math.pow(acesToneMap(gOut * exposure), 1 / 2.2),
    Math.pow(acesToneMap(bOut * exposure), 1 / 2.2),
    alpha,
  ];
}

function shadeSphereSurface(su, sv, s, allowOutside, aaScale = 1) {
  const r = Math.hypot(su, sv);
  let rx = su;
  let ry = sv;
  let outsideFactor = 0;

  if (r > 1.0) {
    if (!allowOutside) return null;
    rx = su / r;
    ry = sv / r;
    outsideFactor = r - 1.0;
  }

  const dx = rx * s.tanA;
  const dy = ry * s.tanA;
  const dz = -1;
  const invLen = 1 / Math.hypot(dx, dy, dz);
  const ddx = dx * invLen;
  const ddy = dy * invLen;
  const ddz = dz * invLen;

  const b = s.camD * ddz;
  const c = s.camD * s.camD - 1;
  const disc = Math.max(0, b * b - c);
  const t = -b - Math.sqrt(disc);

  const px = t * ddx;
  const py = t * ddy;
  const pz = s.camD + t * ddz;

  const lx = px;
  const ly = py * s.cosP + pz * s.sinP;
  const lz = -py * s.sinP + pz * s.cosP;

  const lat = ly - s.eqLat;
  const dotBtn = clamp(ly * s.btnY + lz * s.btnZ, -1, 1);
  const btnAng = Math.acos(dotBtn);

  const tx = lx;
  const ty = ly - dotBtn * s.btnY;
  const tz = lz - dotBtn * s.btnZ;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  const btx = tx / tLen;
  const bty = ty / tLen;
  const btz = tz / tLen;

  const mat = evaluateMaterial(lat, btnAng, s, s.aa * aaScale);

  let nLx = lx;
  let nLy = ly;
  let nLz = lz;
  let ao = 1.0;

  const collarFade = smoothstep(s.collarR - 0.004, s.collarR + 0.012, btnAng);
  const upperLip = Math.exp(-Math.pow((lat - (s.bandHalf + 0.006)) / 0.009, 2)) * collarFade;
  const lowerLip = Math.exp(-Math.pow((lat + (s.bandHalf + 0.006)) / 0.009, 2)) * collarFade;
  nLy -= upperLip * 0.36;
  nLy += lowerLip * 0.42;

  if (mat.inBand > 0.01) {
    const overhang = smoothstep(-s.bandHalf, s.bandHalf, lat);
    ao *= 1 - 0.56 * overhang * mat.inBand * collarFade;
  }
  ao *= 1 - 0.3 * upperLip;

  const collarEdge = Math.exp(-Math.pow((btnAng - (s.collarR + 0.006)) / 0.009, 2));
  nLx -= btx * collarEdge * 0.3;
  nLy -= bty * collarEdge * 0.3;
  nLz -= btz * collarEdge * 0.3;
  ao *= 1 - 0.26 * collarEdge;

  const ringBevel = Math.exp(-Math.pow((btnAng - (s.ringR - 0.007)) / 0.01, 2));
  nLx += btx * ringBevel * 0.54;
  nLy += bty * ringBevel * 0.54;
  nLz += btz * ringBevel * 0.54;

  const ringContact =
    smoothstep(s.ringR - 0.001, s.ringR + 0.005, btnAng) *
    (1 - smoothstep(s.ringR + 0.005, s.ringR + 0.032, btnAng));
  const shadowDir = clamp((btx * 0.45 - bty * 0.72) * 0.5 + 0.55, 0.25, 1.0);
  ao *= 1 - 0.62 * ringContact * shadowDir;

  ao *= 1 - 0.58 * mat.inGroove;
  if (mat.inCore > 0.01) {
    const domeFactor = (btnAng / s.grooveIn) * 0.32 * mat.inCore;
    nLx += btx * domeFactor;
    nLy += bty * domeFactor;
    nLz += btz * domeFactor;
  }

  // Concentrate crisp micro-specular glint on machined lips and button chamfer.
  const bevelBoost = clamp(lowerLip * 0.9 + ringBevel * 1.1 + mat.inCore * 0.35, 0, 1.2);

  const wn = norm3(
    nLx,
    nLy * s.cosP - nLz * s.sinP,
    nLy * s.sinP + nLz * s.cosP
  );

  const cornerFade = outsideFactor > 0 ? Math.exp(-outsideFactor * 2.5) : 1.0;

  return applyStudioLighting(wn, -ddx, -ddy, -ddz, mat, ao, bevelBoost, cornerFade, 1.0, s);
}

function shadeSpherePoint(u, v, s) {
  const isTransparent = s.transparent;
  const orbScale = isTransparent ? 1.0 - s.pxStep : 1.01;
  const su = u / orbScale;
  const sv = v / orbScale;
  const r = Math.hypot(su, sv);

  if (isTransparent) {
    const alpha = 1 - smoothstep(1.0 - s.aa, 1.0 + s.aa, r);
    if (alpha <= 0.0001) return [0, 0, 0, 0];
    const col = shadeSphereSurface(su, sv, s, true, 1 / orbScale);
    col[3] = alpha;
    return col;
  }

  return shadeSphereSurface(su, sv, s, true, 1 / orbScale);
}

function shadeWechatMacroPoint(u, v, s) {
  let alpha = 1.0;
  if (s.transparent) {
    const halfSize = 1.0 - s.pxStep;
    const sdf = roundedBoxSdf(u, v, halfSize, halfSize * 0.24);
    alpha = 1 - smoothstep(-s.aa, s.aa, sdf);
    if (alpha <= 0.0001) return [0, 0, 0, 0];
  }

  const zoom = 1.46;
  const su = u / zoom;
  const sv = v / zoom;
  const col = shadeSphereSurface(su, sv, s, true, 1 / zoom);
  return [col[0], col[1], col[2], alpha];
}

function shadeWechatCardPoint(u, v, s) {
  let cardAlpha = 1.0;
  if (s.transparent) {
    const halfSize = 1.0 - s.pxStep;
    const sdf = roundedBoxSdf(u, v, halfSize, halfSize * 0.24);
    cardAlpha = 1 - smoothstep(-s.aa, s.aa, sdf);
    if (cardAlpha <= 0.0001) return [0, 0, 0, 0];
  }

  const bd = Math.hypot((u + 0.28) * 0.85, (v - 0.38) * 0.85);
  const bgGlow = Math.exp(-bd * bd * 1.15);
  let bgR = 0.042 + 0.075 * bgGlow;
  let bgG = 0.048 + 0.08 * bgGlow;
  let bgB = 0.065 + 0.1 * bgGlow;

  const shX = u / 0.56;
  const shY = (v + 0.8) / 0.095;
  const shD = shX * shX + shY * shY;
  if (shD < 1.0) {
    const sh = Math.pow(1 - shD, 2.2) * 0.78;
    bgR *= 1 - sh;
    bgG *= 1 - sh;
    bgB *= 1 - sh;
  }

  const orbScale = 0.82;
  const su = u / orbScale;
  const sv = (v - 0.025) / orbScale;
  const r = Math.hypot(su, sv);
  const orbAa = s.aa / orbScale;
  const orbCov = 1 - smoothstep(1.0 - orbAa, 1.0 + orbAa, r);

  if (orbCov <= 0.0001) {
    return [bgR, bgG, bgB, cardAlpha];
  }

  const orb = shadeSphereSurface(su, sv, s, true, 1 / orbScale);
  return [
    bgR + (orb[0] - bgR) * orbCov,
    bgG + (orb[1] - bgG) * orbCov,
    bgB + (orb[2] - bgB) * orbCov,
    cardAlpha,
  ];
}

function shadePoint(u, v, s) {
  if (s.shape === "wechat-card") return shadeWechatCardPoint(u, v, s);
  if (s.shape === "wechat-macro") return shadeWechatMacroPoint(u, v, s);
  return shadeSpherePoint(u, v, s);
}

function renderPokeball(canvas, rawOptions = {}) {
  const opts = Object.assign({}, DEFAULT_OPTIONS, rawOptions);
  const size = opts.size;
  const ss = opts.supersample;
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const scene = prepareScene(opts);

  const invSize = 2 / size;

  if (ss <= 1) {
    for (let py = 0; py < size; py++) {
      const v = 1 - (py + 0.5) * invSize;
      const rowOffset = py * size * 4;
      for (let px = 0; px < size; px++) {
        const u = (px + 0.5) * invSize - 1;
        const col = shadePoint(u, v, scene);
        const idx = rowOffset + px * 4;
        data[idx] = Math.round(clamp(col[0], 0, 1) * 255);
        data[idx + 1] = Math.round(clamp(col[1], 0, 1) * 255);
        data[idx + 2] = Math.round(clamp(col[2], 0, 1) * 255);
        data[idx + 3] = Math.round(clamp(col[3], 0, 1) * 255);
      }
    }
  } else {
    // Spread subpixels slightly across [-0.34, +0.34] for smoother perceptual anti-aliasing without box jaggies.
    const spread = ss === 2 ? 0.68 : 1.0;
    const subStep = spread / ss;
    const startOff = 0.5 - spread * 0.5 + subStep * 0.5;
    const invSamples = 1 / (ss * ss);
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sa = 0;

        for (let sy = 0; sy < ss; sy++) {
          const v = 1 - (py + startOff + sy * subStep) * invSize;
          for (let sx = 0; sx < ss; sx++) {
            const u = (px + startOff + sx * subStep) * invSize - 1;
            const col = shadePoint(u, v, scene);
            sr += col[0] * col[3];
            sg += col[1] * col[3];
            sb += col[2] * col[3];
            sa += col[3];
          }
        }

        const idx = (py * size + px) * 4;
        const alpha = sa * invSamples;
        if (alpha > 0.0001) {
          data[idx] = Math.round(clamp(sr / sa, 0, 1) * 255);
          data[idx + 1] = Math.round(clamp(sg / sa, 0, 1) * 255);
          data[idx + 2] = Math.round(clamp(sb / sa, 0, 1) * 255);
        }
        data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}

// 4x internal render + separable 6-tap Gaussian downsample eliminates resampling jaggies at 460px GitHub size.
function renderPokeballFiltered(canvas, rawOptions = {}) {
  const opts = Object.assign({}, DEFAULT_OPTIONS, rawOptions);
  const size = opts.size;
  if (size > 600) {
    renderPokeball(canvas, Object.assign({}, opts, { supersample: 2 }));
    return;
  }

  const scale = 4;
  const hi = size * scale;
  const hiCanvas = document.createElement("canvas");
  renderPokeball(hiCanvas, Object.assign({}, opts, { size: hi, supersample: 1 }));
  const src = hiCanvas.getContext("2d").getImageData(0, 0, hi, hi).data;

  const kOffs = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];
  const kW = kOffs.map((o) => Math.exp(-0.5 * Math.pow(o / 1.45, 2)));
  const kSum = kW.reduce((a, b) => a + b, 0);
  const normW = kW.map((w) => w / kSum);

  // Horizontal downsample pass: hi x hi -> size x hi (premultiplied RGBA floats).
  const tmp = new Float32Array(size * hi * 4);
  for (let y = 0; y < hi; y++) {
    const srcRow = y * hi * 4;
    const dstRow = y * size * 4;
    for (let x = 0; x < size; x++) {
      const cx = x * scale + 2;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < 6; k++) {
        const hx = clamp(Math.floor(cx + kOffs[k]), 0, hi - 1);
        const si = srcRow + hx * 4;
        const w = normW[k];
        const alpha = src[si + 3] / 255;
        r += src[si] * alpha * w;
        g += src[si + 1] * alpha * w;
        b += src[si + 2] * alpha * w;
        a += alpha * w;
      }
      const di = dstRow + x * 4;
      tmp[di] = r;
      tmp[di + 1] = g;
      tmp[di + 2] = b;
      tmp[di + 3] = a;
    }
  }

  // Vertical downsample pass: size x hi -> size x size.
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(size, size);
  const dst = out.data;

  for (let y = 0; y < size; y++) {
    const cy = y * scale + 2;
    const dstRow = y * size * 4;
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < 6; k++) {
        const hy = clamp(Math.floor(cy + kOffs[k]), 0, hi - 1);
        const ti = (hy * size + x) * 4;
        const w = normW[k];
        r += tmp[ti] * w;
        g += tmp[ti + 1] * w;
        b += tmp[ti + 2] * w;
        a += tmp[ti + 3] * w;
      }
      const di = dstRow + x * 4;
      if (a > 0.0001) {
        dst[di] = Math.round(clamp(r / a, 0, 255));
        dst[di + 1] = Math.round(clamp(g / a, 0, 255));
        dst[di + 2] = Math.round(clamp(b / a, 0, 255));
      }
      dst[di + 3] = Math.round(clamp(a * 255, 0, 255));
    }
  }

  ctx.putImageData(out, 0, 0);
}

function draw(domId, options = {}) {
  const container = document.getElementById(domId);
  if (!container) return null;
  let canvas = container.querySelector("canvas");
  if (!canvas) {
    canvas = document.createElement("canvas");
    container.innerHTML = "";
    container.appendChild(canvas);
  }
  renderPokeball(canvas, options);
  return canvas;
}

function initAvatarStudio(domId) {
  const container = document.getElementById(domId);
  const paletteList = document.getElementById("palette-list");
  const pitchRange = document.getElementById("pitch-range");
  const pitchValue = document.getElementById("pitch-value");
  const frameMask = document.getElementById("frame-mask");
  const frameMaskLabel = document.getElementById("frame-mask-label");
  const transparentBg = document.getElementById("transparent-bg");
  const exportBtn = document.getElementById("export-btn");
  const shapeButtons = Array.from(document.querySelectorAll("[data-shape]"));
  const finishButtons = Array.from(document.querySelectorAll("[data-finish]"));
  const sizeButtons = Array.from(document.querySelectorAll("[data-size]"));

  const state = {
    shape: DEFAULT_OPTIONS.shape,
    finish: DEFAULT_OPTIONS.finish,
    palette: DEFAULT_OPTIONS.palette,
    pitchDeg: DEFAULT_OPTIONS.pitchDeg,
    transparent: DEFAULT_OPTIONS.transparent,
    exportSize: 2048,
    maskPreview: true,
  };

  pitchRange.value = String(state.pitchDeg);
  pitchValue.textContent = `${state.pitchDeg}°`;

  function syncFrameClass() {
    const isWechat = state.shape.startsWith("wechat");
    frameMaskLabel.textContent = isWechat ? "微信圆角预览" : "圆形裁切预览";
    frameMask.disabled = state.transparent;
    container.classList.toggle("is-transparent", state.transparent);
    container.classList.toggle("is-circle", !state.transparent && state.maskPreview && !isWechat);
    container.classList.toggle("is-wechat", !state.transparent && state.maskPreview && isWechat);
  }

  function getPreviewSize(fast) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    const target = Math.max(380, Math.round((rect.width || 380) * dpr));
    return fast ? Math.min(480, target) : Math.max(760, target);
  }

  let rafId = 0;
  function scheduleRender(fast = false) {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      syncFrameClass();
      draw(domId, {
        shape: state.shape,
        finish: state.finish,
        palette: state.palette,
        pitchDeg: state.pitchDeg,
        transparent: state.transparent,
        size: getPreviewSize(fast),
        supersample: fast ? 1 : 2,
      });
    });
  }

  Object.entries(PALETTES).forEach(([key, pal]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(key === state.palette));
    btn.dataset.palette = key;
    btn.style.setProperty("--c-top", pal.top);
    btn.style.setProperty("--c-band", pal.band);
    btn.style.setProperty("--c-bottom", pal.bottom);

    const dot = document.createElement("span");
    dot.className = "swatch-dot";
    const text = document.createElement("span");
    text.textContent = pal.name;
    btn.append(dot, text);

    btn.addEventListener("click", () => {
      state.palette = key;
      paletteList.querySelectorAll(".swatch").forEach((el) => {
        el.setAttribute("aria-checked", String(el.dataset.palette === key));
      });
      scheduleRender(false);
    });

    paletteList.appendChild(btn);
  });

  shapeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.shape = btn.dataset.shape;
      shapeButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
      scheduleRender(false);
    });
  });

  finishButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.finish = btn.dataset.finish;
      finishButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
      scheduleRender(false);
    });
  });

  sizeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.exportSize = Number(btn.dataset.size);
      sizeButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  pitchRange.addEventListener("input", () => {
    state.pitchDeg = Number(pitchRange.value);
    pitchValue.textContent = `${state.pitchDeg}°`;
    scheduleRender(true);
  });

  pitchRange.addEventListener("change", () => {
    scheduleRender(false);
  });

  frameMask.addEventListener("change", () => {
    state.maskPreview = frameMask.checked;
    syncFrameClass();
  });

  transparentBg.addEventListener("change", () => {
    state.transparent = transparentBg.checked;
    scheduleRender(false);
  });

  exportBtn.addEventListener("click", () => {
    const outSize = state.exportSize;
    exportBtn.disabled = true;
    exportBtn.textContent = `渲染 ${outSize}px...`;
    setTimeout(() => {
      try {
        const outCanvas = document.createElement("canvas");
        renderPokeballFiltered(outCanvas, {
          shape: state.shape,
          finish: state.finish,
          palette: state.palette,
          pitchDeg: state.pitchDeg,
          transparent: state.transparent,
          size: outSize,
        });
        const suffix = state.transparent ? "-icon" : "";
        const link = document.createElement("a");
        link.download = `nuvzek-${state.shape}-${state.finish}-${state.palette}-${outSize}px${suffix}.png`;
        link.href = outCanvas.toDataURL("image/png");
        link.click();
      } finally {
        exportBtn.disabled = false;
        exportBtn.textContent = "导出 PNG";
      }
    }, 20);
  });

  scheduleRender(false);
}

if (typeof window !== "undefined") {
  window.NUVZEK_PALETTES = PALETTES;
  window.draw = draw;
  window.renderPokeball = renderPokeball;
  window.renderPokeballFiltered = renderPokeballFiltered;
  window.initAvatarStudio = initAvatarStudio;
}
