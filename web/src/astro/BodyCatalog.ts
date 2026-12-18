// Extracted from SolarSystem/AstronomicalData.hpp (NASA/JPL Standish & Horizons).
import type { BodyData } from './AstronomicalData';

export const Sun: BodyData = {
  name: 'Sun', radiusKm: 696340.0, distanceFromParentKm: 0.0, orbitalPeriodDays: 0.0, rotationPeriodDays: 25.38, axialTiltDegrees: 7.25,
  orbit: { a0: 0.0, aDot: 0.0, e0: 0.0, eDot: 0.0, i0: 0.0, iDot: 0.0, L0: 0.0, LDot: 0.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Mercury: BodyData = {
  name: 'Mercury', radiusKm: 2439.7, distanceFromParentKm: 57900000.0, orbitalPeriodDays: 88.0, rotationPeriodDays: 58.6, axialTiltDegrees: 0.03,
  orbit: { a0: 0.38709927, aDot: 0.00000037, e0: 0.20563593, eDot: 0.00001906, i0: 7.00497902, iDot: -0.00594749, L0: 252.25032350, LDot: 149472.67411175, wBar0: 77.45779628, wBarDot: 0.16047689, node0: 48.33076593, nodeDot: -0.12534081, isDistanceKm: false },
};

export const Venus: BodyData = {
  name: 'Venus', radiusKm: 6051.8, distanceFromParentKm: 108200000.0, orbitalPeriodDays: 224.7, rotationPeriodDays: -243.0, axialTiltDegrees: 177.36,
  orbit: { a0: 0.72333566, aDot: 0.00000390, e0: 0.00677672, eDot: -0.00004107, i0: 3.39467605, iDot: -0.00078890, L0: 181.97909950, LDot: 58517.81538729, wBar0: 131.60246718, wBarDot: 0.00268329, node0: 76.67984255, nodeDot: -0.27769418, isDistanceKm: false },
};

export const Earth: BodyData = {
  name: 'Earth', radiusKm: 6371.0, distanceFromParentKm: 149600000.0, orbitalPeriodDays: 365.2, rotationPeriodDays: 0.99726968, axialTiltDegrees: 23.44,
  orbit: { a0: 1.00000261, aDot: 0.00000562, e0: 0.01671123, eDot: -0.00004392, i0: -0.00001531, iDot: -0.01294668, L0: 100.46457166, LDot: 35999.37244981, wBar0: 102.93768193, wBarDot: 0.32327364, node0: 0.00000000, nodeDot: 0.00000000, isDistanceKm: false },
};

export const Mars: BodyData = {
  name: 'Mars', radiusKm: 3389.5, distanceFromParentKm: 227900000.0, orbitalPeriodDays: 687.0, rotationPeriodDays: 1.03, axialTiltDegrees: 25.19,
  orbit: { a0: 1.52371034, aDot: 0.00001847, e0: 0.09339410, eDot: 0.00007882, i0: 1.84969142, iDot: -0.00813131, L0: -4.55343205, LDot: 19140.30268499, wBar0: -23.94362959, wBarDot: 0.44441088, node0: 49.55953891, nodeDot: -0.29257343, isDistanceKm: false },
};

export const Jupiter: BodyData = {
  name: 'Jupiter', radiusKm: 69911.0, distanceFromParentKm: 778500000.0, orbitalPeriodDays: 4331.0, rotationPeriodDays: 0.41, axialTiltDegrees: 3.13,
  orbit: { a0: 5.20288700, aDot: -0.00011607, e0: 0.04838624, eDot: -0.00013253, i0: 1.30439695, iDot: -0.00183714, L0: 34.39644051, LDot: 3034.74612775, wBar0: 14.72847983, wBarDot: 0.21252668, node0: 100.47390909, nodeDot: 0.20469106, isDistanceKm: false },
};

export const Saturn: BodyData = {
  name: 'Saturn', radiusKm: 58232.0, distanceFromParentKm: 1434000000.0, orbitalPeriodDays: 10747.0, rotationPeriodDays: 0.45, axialTiltDegrees: 26.73,
  orbit: { a0: 9.53667594, aDot: -0.00125060, e0: 0.05386179, eDot: -0.00050991, i0: 2.48599187, iDot: 0.00193609, L0: 49.95424423, LDot: 1222.49362201, wBar0: 92.59887831, wBarDot: -0.41897216, node0: 113.66242448, nodeDot: -0.28867794, isDistanceKm: false },
};

export const Uranus: BodyData = {
  name: 'Uranus', radiusKm: 25362.0, distanceFromParentKm: 2871000000.0, orbitalPeriodDays: 30589.0, rotationPeriodDays: -0.72, axialTiltDegrees: 97.77,
  orbit: { a0: 19.18916464, aDot: -0.00196176, e0: 0.04725744, eDot: -0.00004397, i0: 0.77263783, iDot: -0.00242939, L0: 313.23810451, LDot: 428.48202785, wBar0: 170.95427630, wBarDot: 0.40805281, node0: 74.01692503, nodeDot: 0.04240589, isDistanceKm: false },
};

export const Neptune: BodyData = {
  name: 'Neptune', radiusKm: 24622.0, distanceFromParentKm: 4495000000.0, orbitalPeriodDays: 59800.0, rotationPeriodDays: 0.67, axialTiltDegrees: 28.32,
  orbit: { a0: 30.06992276, aDot: 0.00026291, e0: 0.00860610, eDot: 0.00005105, i0: 1.77004347, iDot: 0.00035372, L0: -55.12002969, LDot: 218.45945325, wBar0: 44.96476224, wBarDot: -0.32241464, node0: 131.78422574, nodeDot: -0.00508664, isDistanceKm: false },
};

export const Pluto: BodyData = {
  name: 'Pluto', radiusKm: 1188.3, distanceFromParentKm: 5906400000.0, orbitalPeriodDays: 90560.0, rotationPeriodDays: -6.39, axialTiltDegrees: 122.53,
  orbit: { a0: 39.48211675, aDot: -0.00031596, e0: 0.24882730, eDot: 0.00005170, i0: 17.14001206, iDot: 0.00004818, L0: 238.92903833, LDot: 145.20780515, wBar0: 224.06876938, wBarDot: -0.04062942, node0: 110.30393608, nodeDot: -0.01183482, isDistanceKm: false },
};

export const Eros: BodyData = {
  name: 'Eros', radiusKm: 8.4, distanceFromParentKm: 217500000.0, orbitalPeriodDays: 643.0, rotationPeriodDays: 0.22, axialTiltDegrees: 11.0,
  orbit: { a0: 1.4583, aDot: 0.0, e0: 0.2227, eDot: 0.0, i0: 10.828, iDot: 0.0, L0: 78.400, LDot: 20449.46, wBar0: 123.139, wBarDot: 0.0, node0: 304.322, nodeDot: 0.0, isDistanceKm: false },
};

export const Gaspra: BodyData = {
  name: 'Gaspra', radiusKm: 6.1, distanceFromParentKm: 330600000.0, orbitalPeriodDays: 1199.0, rotationPeriodDays: 0.29, axialTiltDegrees: 27.0,
  orbit: { a0: 2.2096, aDot: 0.0, e0: 0.1739, eDot: 0.0, i0: 4.102, iDot: 0.0, L0: 165.870, LDot: 10966.64, wBar0: 22.670, wBarDot: 0.0, node0: 253.197, nodeDot: 0.0, isDistanceKm: false },
};

export const Vesta: BodyData = {
  name: 'Vesta', radiusKm: 262.7, distanceFromParentKm: 353400000.0, orbitalPeriodDays: 1325.0, rotationPeriodDays: 0.22, axialTiltDegrees: 29.0,
  orbit: { a0: 2.3618, aDot: 0.0, e0: 0.0887, eDot: 0.0, i0: 7.140, iDot: 0.0, L0: 275.400, LDot: 9923.77, wBar0: 254.539, wBarDot: 0.0, node0: 103.810, nodeDot: 0.0, isDistanceKm: false },
};

export const Pallas: BodyData = {
  name: 'Pallas', radiusKm: 256.0, distanceFromParentKm: 414800000.0, orbitalPeriodDays: 1686.0, rotationPeriodDays: 0.33, axialTiltDegrees: 84.0,
  orbit: { a0: 2.7724, aDot: 0.0, e0: 0.2313, eDot: 0.0, i0: 34.841, iDot: 0.0, L0: 182.780, LDot: 7800.12, wBar0: 123.129, wBarDot: 0.0, node0: 173.080, nodeDot: 0.0, isDistanceKm: false },
};

export const Ida: BodyData = {
  name: 'Ida', radiusKm: 15.7, distanceFromParentKm: 428000000.0, orbitalPeriodDays: 1767.0, rotationPeriodDays: 0.19, axialTiltDegrees: 89.0,
  orbit: { a0: 2.8610, aDot: 0.0, e0: 0.0461, eDot: 0.0, i0: 1.138, iDot: 0.0, L0: 158.320, LDot: 7441.43, wBar0: 74.221, wBarDot: 0.0, node0: 324.080, nodeDot: 0.0, isDistanceKm: false },
};

export const Ceres: BodyData = {
  name: 'Ceres', radiusKm: 473.0, distanceFromParentKm: 413700000.0, orbitalPeriodDays: 1682.0, rotationPeriodDays: 0.38, axialTiltDegrees: 4.0,
  orbit: { a0: 2.7675, aDot: 0.0, e0: 0.0758, eDot: 0.0, i0: 10.593, iDot: 0.0, L0: 231.294, LDot: 7818.79, wBar0: 153.924, wBarDot: 0.0, node0: 80.327, nodeDot: 0.0, isDistanceKm: false },
};

export const Haumea: BodyData = {
  name: 'Haumea', radiusKm: 798.0, distanceFromParentKm: 6432000000.0, orbitalPeriodDays: 103774.0, rotationPeriodDays: 0.16, axialTiltDegrees: 126.0,
  orbit: { a0: 43.132, aDot: 0.0, e0: 0.1912, eDot: 0.0, i0: 28.190, iDot: 0.0, L0: 205.620, LDot: 126.71, wBar0: 2.220, wBarDot: 0.0, node0: 122.020, nodeDot: 0.0, isDistanceKm: false },
};

export const Makemake: BodyData = {
  name: 'Makemake', radiusKm: 715.0, distanceFromParentKm: 6850000000.0, orbitalPeriodDays: 112897.0, rotationPeriodDays: 0.95, axialTiltDegrees: 29.0,
  orbit: { a0: 45.791, aDot: 0.0, e0: 0.1590, eDot: 0.0, i0: 28.960, iDot: 0.0, L0: 179.950, LDot: 116.47, wBar0: 14.450, wBarDot: 0.0, node0: 79.620, nodeDot: 0.0, isDistanceKm: false },
};

export const Eris: BodyData = {
  name: 'Eris', radiusKm: 1163.0, distanceFromParentKm: 10125000000.0, orbitalPeriodDays: 203830.0, rotationPeriodDays: 1.08, axialTiltDegrees: 78.0,
  orbit: { a0: 67.781, aDot: 0.0, e0: 0.4407, eDot: 0.0, i0: 44.040, iDot: 0.0, L0: 30.310, LDot: 64.51, wBar0: 187.510, wBarDot: 0.0, node0: 35.870, nodeDot: 0.0, isDistanceKm: false },
};

export const Halley: BodyData = {
  name: 'Halley', radiusKm: 5.5, distanceFromParentKm: 2667900000.0, orbitalPeriodDays: 27510.0, rotationPeriodDays: 2.2, axialTiltDegrees: 0.0,
  orbit: { a0: 17.834, aDot: 0.0, e0: 0.96714, eDot: 0.0, i0: 162.26, iDot: 0.0, L0: 236.2, LDot: 477.97, wBar0: 169.75, wBarDot: 0.0, node0: 58.42, nodeDot: 0.0, isDistanceKm: false },
};

export const Encke: BodyData = {
  name: 'Encke', radiusKm: 2.4, distanceFromParentKm: 331359283.6, orbitalPeriodDays: 1204.9, rotationPeriodDays: 0.458, axialTiltDegrees: 0.0,
  orbit: { a0: 2.215, aDot: 0.0, e0: 0.848, eDot: 0.0, i0: 11.35, iDot: 0.0, L0: 0.0, LDot: 10912.94, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Tempel1: BodyData = {
  name: 'Tempel 1', radiusKm: 3.0, distanceFromParentKm: 470485303.4, orbitalPeriodDays: 2037.0, rotationPeriodDays: 1.7, axialTiltDegrees: 0.0,
  orbit: { a0: 3.145, aDot: 0.0, e0: 0.51, eDot: 0.0, i0: 10.5, iDot: 0.0, L0: 0.0, LDot: 6455.08, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const ChuryumovGerasimenko: BodyData = {
  name: 'Churyumov-Gerasimenko', radiusKm: 2.0, distanceFromParentKm: 517608632.6, orbitalPeriodDays: 2353.0, rotationPeriodDays: 0.517, axialTiltDegrees: 0.0,
  orbit: { a0: 3.46, aDot: 0.0, e0: 0.64, eDot: 0.0, i0: 7.04, iDot: 0.0, L0: 0.0, LDot: 5588.19, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Hartley2: BodyData = {
  name: 'Hartley 2', radiusKm: 0.58, distanceFromParentKm: 519104611.3, orbitalPeriodDays: 2360.0, rotationPeriodDays: 0.75, axialTiltDegrees: 0.0,
  orbit: { a0: 3.47, aDot: 0.0, e0: 0.69, eDot: 0.0, i0: 13.6, iDot: 0.0, L0: 0.0, LDot: 5571.61, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const HaleBopp: BodyData = {
  name: 'Hale-Bopp', radiusKm: 30.0, distanceFromParentKm: 27825203950.2, orbitalPeriodDays: 925000.0, rotationPeriodDays: 0.475, axialTiltDegrees: 0.0,
  orbit: { a0: 186.0, aDot: 0.0, e0: 0.995, eDot: 0.0, i0: 89.4, iDot: 0.0, L0: 0.0, LDot: 14.22, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Quaoar: BodyData = {
  name: 'Quaoar', radiusKm: 555.0, distanceFromParentKm: 6535930970.9, orbitalPeriodDays: 105500.0, rotationPeriodDays: 0.7367, axialTiltDegrees: 0.0,
  orbit: { a0: 43.69, aDot: 0.0, e0: 0.04, eDot: 0.0, i0: 7.99, iDot: 0.0, L0: 0.0, LDot: 124.64, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Orcus: BodyData = {
  name: 'Orcus', radiusKm: 455.0, distanceFromParentKm: 5859748595.3, orbitalPeriodDays: 89500.0, rotationPeriodDays: 9.54, axialTiltDegrees: 0.0,
  orbit: { a0: 39.17, aDot: 0.0, e0: 0.227, eDot: 0.0, i0: 20.6, iDot: 0.0, L0: 0.0, LDot: 146.92, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Gonggong: BodyData = {
  name: 'Gonggong', radiusKm: 615.0, distanceFromParentKm: 10097856272.2, orbitalPeriodDays: 202400.0, rotationPeriodDays: 0.933, axialTiltDegrees: 0.0,
  orbit: { a0: 67.5, aDot: 0.0, e0: 0.5, eDot: 0.0, i0: 30.6, iDot: 0.0, L0: 0.0, LDot: 64.97, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Sedna: BodyData = {
  name: 'Sedna', radiusKm: 500.0, distanceFromParentKm: 75696522574.2, orbitalPeriodDays: 4160000.0, rotationPeriodDays: 0.428, axialTiltDegrees: 0.0,
  orbit: { a0: 506.0, aDot: 0.0, e0: 0.85, eDot: 0.0, i0: 11.93, iDot: 0.0, L0: 0.0, LDot: 3.16, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Arrokoth: BodyData = {
  name: 'Arrokoth', radiusKm: 9.0, distanceFromParentKm: 6672065033.2, orbitalPeriodDays: 108900.0, rotationPeriodDays: 0.663, axialTiltDegrees: 0.0,
  orbit: { a0: 44.6, aDot: 0.0, e0: 0.04, eDot: 0.0, i0: 2.45, iDot: 0.0, L0: 0.0, LDot: 120.74, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: false },
};

export const Moon: BodyData = {
  name: 'Moon', radiusKm: 1737.4, distanceFromParentKm: 384400.0, orbitalPeriodDays: 27.3, rotationPeriodDays: 27.3, axialTiltDegrees: 6.68,
  orbit: { a0: 384400.0, aDot: 0.0, e0: 0.05490, eDot: 0.0, i0: 5.145, iDot: 0.0, L0: 218.32, LDot: 481267.881, wBar0: 83.35, wBarDot: 4069.014, node0: 125.08, nodeDot: -1934.136, isDistanceKm: true },
};

export const Phobos: BodyData = {
  name: 'Phobos', radiusKm: 11.2, distanceFromParentKm: 9376.0, orbitalPeriodDays: 0.31, rotationPeriodDays: 0.31, axialTiltDegrees: 0.0,
  orbit: { a0: 9376.0, aDot: 0.0, e0: 0.0151, eDot: 0.0, i0: 1.093, iDot: 0.0, L0: 0.0, LDot: 41232361.2, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Deimos: BodyData = {
  name: 'Deimos', radiusKm: 6.2, distanceFromParentKm: 23460.0, orbitalPeriodDays: 1.26, rotationPeriodDays: 1.26, axialTiltDegrees: 0.0,
  orbit: { a0: 23460.0, aDot: 0.0, e0: 0.0002, eDot: 0.0, i0: 0.930, iDot: 0.0, L0: 0.0, LDot: 10410926.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Io: BodyData = {
  name: 'Io', radiusKm: 1821.6, distanceFromParentKm: 421700.0, orbitalPeriodDays: 1.76, rotationPeriodDays: 1.76, axialTiltDegrees: 0.0,
  orbit: { a0: 421700.0, aDot: 0.0, e0: 0.0041, eDot: 0.0, i0: 0.050, iDot: 0.0, L0: 106.08, LDot: 7432593.0, wBar0: 84.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Europa: BodyData = {
  name: 'Europa', radiusKm: 1560.8, distanceFromParentKm: 671100.0, orbitalPeriodDays: 3.55, rotationPeriodDays: 3.55, axialTiltDegrees: 0.0,
  orbit: { a0: 671100.0, aDot: 0.0, e0: 0.0090, eDot: 0.0, i0: 0.470, iDot: 0.0, L0: 175.73, LDot: 3702692.0, wBar0: 219.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Ganymede: BodyData = {
  name: 'Ganymede', radiusKm: 2634.1, distanceFromParentKm: 1070400.0, orbitalPeriodDays: 7.15, rotationPeriodDays: 7.15, axialTiltDegrees: 0.0,
  orbit: { a0: 1070400.0, aDot: 0.0, e0: 0.0013, eDot: 0.0, i0: 0.200, iDot: 0.0, L0: 87.59, LDot: 1837838.0, wBar0: 192.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Callisto: BodyData = {
  name: 'Callisto', radiusKm: 2410.3, distanceFromParentKm: 1882700.0, orbitalPeriodDays: 16.68, rotationPeriodDays: 16.68, axialTiltDegrees: 0.0,
  orbit: { a0: 1882700.0, aDot: 0.0, e0: 0.0074, eDot: 0.0, i0: 0.280, iDot: 0.0, L0: 289.41, LDot: 787884.0, wBar0: 52.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Mimas: BodyData = {
  name: 'Mimas', radiusKm: 198.2, distanceFromParentKm: 185520.0, orbitalPeriodDays: 0.94, rotationPeriodDays: 0.94, axialTiltDegrees: 0.0,
  orbit: { a0: 185520.0, aDot: 0.0, e0: 0.0202, eDot: 0.0, i0: 1.570, iDot: 0.0, L0: 0.0, LDot: 13952670.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Enceladus: BodyData = {
  name: 'Enceladus', radiusKm: 252.1, distanceFromParentKm: 237900.0, orbitalPeriodDays: 1.37, rotationPeriodDays: 1.37, axialTiltDegrees: 0.0,
  orbit: { a0: 237900.0, aDot: 0.0, e0: 0.0047, eDot: 0.0, i0: 0.010, iDot: 0.0, L0: 0.0, LDot: 9596400.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Tethys: BodyData = {
  name: 'Tethys', radiusKm: 531.1, distanceFromParentKm: 294619.0, orbitalPeriodDays: 1.89, rotationPeriodDays: 1.89, axialTiltDegrees: 0.0,
  orbit: { a0: 294619.0, aDot: 0.0, e0: 0.0001, eDot: 0.0, i0: 1.120, iDot: 0.0, L0: 0.0, LDot: 6965240.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Dione: BodyData = {
  name: 'Dione', radiusKm: 561.4, distanceFromParentKm: 377400.0, orbitalPeriodDays: 2.74, rotationPeriodDays: 2.74, axialTiltDegrees: 0.0,
  orbit: { a0: 377400.0, aDot: 0.0, e0: 0.0022, eDot: 0.0, i0: 0.020, iDot: 0.0, L0: 0.0, LDot: 4804340.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Rhea: BodyData = {
  name: 'Rhea', radiusKm: 763.8, distanceFromParentKm: 527040.0, orbitalPeriodDays: 4.52, rotationPeriodDays: 4.52, axialTiltDegrees: 0.0,
  orbit: { a0: 527040.0, aDot: 0.0, e0: 0.00125, eDot: 0.0, i0: 0.350, iDot: 0.0, L0: 0.0, LDot: 2910680.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Titan: BodyData = {
  name: 'Titan', radiusKm: 2574.7, distanceFromParentKm: 1221800.0, orbitalPeriodDays: 15.94, rotationPeriodDays: 15.94, axialTiltDegrees: 0.0,
  orbit: { a0: 1221800.0, aDot: 0.0, e0: 0.0288, eDot: 0.0, i0: 0.350, iDot: 0.0, L0: 260.0, LDot: 824647.0, wBar0: 180.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Iapetus: BodyData = {
  name: 'Iapetus', radiusKm: 734.5, distanceFromParentKm: 3561300.0, orbitalPeriodDays: 79.33, rotationPeriodDays: 79.33, axialTiltDegrees: 0.0,
  orbit: { a0: 3561300.0, aDot: 0.0, e0: 0.0286, eDot: 0.0, i0: 15.470, iDot: 0.0, L0: 0.0, LDot: 165750.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Hyperion: BodyData = {
  name: 'Hyperion', radiusKm: 135.0, distanceFromParentKm: 1481010.0, orbitalPeriodDays: 21.28, rotationPeriodDays: 13.0, axialTiltDegrees: 0.0,
  orbit: { a0: 1481010.0, aDot: 0.0, e0: 0.1230, eDot: 0.0, i0: 0.430, iDot: 0.0, L0: 0.0, LDot: 617919.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Miranda: BodyData = {
  name: 'Miranda', radiusKm: 235.8, distanceFromParentKm: 129390.0, orbitalPeriodDays: 1.41, rotationPeriodDays: 1.41, axialTiltDegrees: 0.0,
  orbit: { a0: 129390.0, aDot: 0.0, e0: 0.0013, eDot: 0.0, i0: 4.340, iDot: 0.0, L0: 0.0, LDot: 9305730.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Ariel: BodyData = {
  name: 'Ariel', radiusKm: 578.9, distanceFromParentKm: 191020.0, orbitalPeriodDays: 2.52, rotationPeriodDays: 2.52, axialTiltDegrees: 0.0,
  orbit: { a0: 191020.0, aDot: 0.0, e0: 0.0012, eDot: 0.0, i0: 0.260, iDot: 0.0, L0: 0.0, LDot: 5217850.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Umbriel: BodyData = {
  name: 'Umbriel', radiusKm: 584.7, distanceFromParentKm: 266000.0, orbitalPeriodDays: 4.14, rotationPeriodDays: 4.14, axialTiltDegrees: 0.0,
  orbit: { a0: 266000.0, aDot: 0.0, e0: 0.0039, eDot: 0.0, i0: 0.200, iDot: 0.0, L0: 0.0, LDot: 3173020.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Titania: BodyData = {
  name: 'Titania', radiusKm: 788.4, distanceFromParentKm: 436300.0, orbitalPeriodDays: 8.7, rotationPeriodDays: 8.7, axialTiltDegrees: 0.0,
  orbit: { a0: 436300.0, aDot: 0.0, e0: 0.0011, eDot: 0.0, i0: 0.340, iDot: 0.0, L0: 0.0, LDot: 1510330.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Oberon: BodyData = {
  name: 'Oberon', radiusKm: 761.4, distanceFromParentKm: 583520.0, orbitalPeriodDays: 13.46, rotationPeriodDays: 13.46, axialTiltDegrees: 0.0,
  orbit: { a0: 583520.0, aDot: 0.0, e0: 0.0014, eDot: 0.0, i0: 0.060, iDot: 0.0, L0: 0.0, LDot: 976670.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Triton: BodyData = {
  name: 'Triton', radiusKm: 1353.4, distanceFromParentKm: 354800.0, orbitalPeriodDays: 5.87, rotationPeriodDays: -5.87, axialTiltDegrees: 0.0,
  orbit: { a0: 354800.0, aDot: 0.0, e0: 0.000016, eDot: 0.0, i0: 156.880, iDot: 0.0, L0: 0.0, LDot: 2237366.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Proteus: BodyData = {
  name: 'Proteus', radiusKm: 210.0, distanceFromParentKm: 117647.0, orbitalPeriodDays: 1.12, rotationPeriodDays: 1.12, axialTiltDegrees: 0.0,
  orbit: { a0: 117647.0, aDot: 0.0, e0: 0.0005, eDot: 0.0, i0: 0.075, iDot: 0.0, L0: 0.0, LDot: 11716550.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Nereid: BodyData = {
  name: 'Nereid', radiusKm: 170.0, distanceFromParentKm: 5513818.0, orbitalPeriodDays: 360.13, rotationPeriodDays: 0.48, axialTiltDegrees: 0.0,
  orbit: { a0: 5513818.0, aDot: 0.0, e0: 0.7507, eDot: 0.0, i0: 7.090, iDot: 0.0, L0: 0.0, LDot: 36508.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Charon: BodyData = {
  name: 'Charon', radiusKm: 606.0, distanceFromParentKm: 19591.0, orbitalPeriodDays: 6.39, rotationPeriodDays: 6.39, axialTiltDegrees: 0.0,
  orbit: { a0: 19591.0, aDot: 0.0, e0: 0.0002, eDot: 0.0, i0: 0.000, iDot: 0.0, L0: 0.0, LDot: 2058400.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Metis: BodyData = {
  name: 'Metis', radiusKm: 21.5, distanceFromParentKm: 127690.0, orbitalPeriodDays: 0.294779, rotationPeriodDays: 0.294779, axialTiltDegrees: 0.0,
  orbit: { a0: 127690.0, aDot: 0.0, e0: 0.0002, eDot: 0.0, i0: 0.06, iDot: 0.0, L0: 0.0, LDot: 44606298.3, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Adrastea: BodyData = {
  name: 'Adrastea', radiusKm: 8.2, distanceFromParentKm: 128690.0, orbitalPeriodDays: 0.29826, rotationPeriodDays: 0.29826, axialTiltDegrees: 0.0,
  orbit: { a0: 128690.0, aDot: 0.0, e0: 0.0015, eDot: 0.0, i0: 0.03, iDot: 0.0, L0: 0.0, LDot: 44085697.0, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Amalthea: BodyData = {
  name: 'Amalthea', radiusKm: 83.5, distanceFromParentKm: 181366.0, orbitalPeriodDays: 0.498179, rotationPeriodDays: 0.498179, axialTiltDegrees: 0.0,
  orbit: { a0: 181366.0, aDot: 0.0, e0: 0.0032, eDot: 0.0, i0: 0.374, iDot: 0.0, L0: 0.0, LDot: 26394127.4, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Thebe: BodyData = {
  name: 'Thebe', radiusKm: 49.3, distanceFromParentKm: 221889.0, orbitalPeriodDays: 0.6745, rotationPeriodDays: 0.6745, axialTiltDegrees: 0.0,
  orbit: { a0: 221889.0, aDot: 0.0, e0: 0.0175, eDot: 0.0, i0: 1.076, iDot: 0.0, L0: 0.0, LDot: 19494440.3, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Pan: BodyData = {
  name: 'Pan', radiusKm: 14.1, distanceFromParentKm: 133584.0, orbitalPeriodDays: 0.575, rotationPeriodDays: 0.575, axialTiltDegrees: 0.0,
  orbit: { a0: 133584.0, aDot: 0.0, e0: 1.44e-05, eDot: 0.0, i0: 0.0001, iDot: 0.0, L0: 0.0, LDot: 22867826.1, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Atlas: BodyData = {
  name: 'Atlas', radiusKm: 15.1, distanceFromParentKm: 137670.0, orbitalPeriodDays: 0.6019, rotationPeriodDays: 0.6019, axialTiltDegrees: 0.0,
  orbit: { a0: 137670.0, aDot: 0.0, e0: 0.0012, eDot: 0.0, i0: 0.003, iDot: 0.0, L0: 0.0, LDot: 21845821.6, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Prometheus: BodyData = {
  name: 'Prometheus', radiusKm: 43.1, distanceFromParentKm: 139380.0, orbitalPeriodDays: 0.612986, rotationPeriodDays: 0.612986, axialTiltDegrees: 0.0,
  orbit: { a0: 139380.0, aDot: 0.0, e0: 0.0022, eDot: 0.0, i0: 0.008, iDot: 0.0, L0: 0.0, LDot: 21450734.6, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Pandora: BodyData = {
  name: 'Pandora', radiusKm: 40.7, distanceFromParentKm: 141720.0, orbitalPeriodDays: 0.628804, rotationPeriodDays: 0.628804, axialTiltDegrees: 0.0,
  orbit: { a0: 141720.0, aDot: 0.0, e0: 0.0042, eDot: 0.0, i0: 0.05, iDot: 0.0, L0: 0.0, LDot: 20911126.5, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Epimetheus: BodyData = {
  name: 'Epimetheus', radiusKm: 58.1, distanceFromParentKm: 151422.0, orbitalPeriodDays: 0.694333, rotationPeriodDays: 0.694333, axialTiltDegrees: 0.0,
  orbit: { a0: 151422.0, aDot: 0.0, e0: 0.0098, eDot: 0.0, i0: 0.335, iDot: 0.0, L0: 0.0, LDot: 18937599.1, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Janus: BodyData = {
  name: 'Janus', radiusKm: 89.5, distanceFromParentKm: 151472.0, orbitalPeriodDays: 0.69466, rotationPeriodDays: 0.69466, axialTiltDegrees: 0.0,
  orbit: { a0: 151472.0, aDot: 0.0, e0: 0.0068, eDot: 0.0, i0: 0.165, iDot: 0.0, L0: 0.0, LDot: 18928684.5, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Puck: BodyData = {
  name: 'Puck', radiusKm: 81.0, distanceFromParentKm: 86004.0, orbitalPeriodDays: 0.761833, rotationPeriodDays: 0.761833, axialTiltDegrees: 0.0,
  orbit: { a0: 86004.0, aDot: 0.0, e0: 0.00012, eDot: 0.0, i0: 0.32, iDot: 0.0, L0: 0.0, LDot: 17259688.1, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Despina: BodyData = {
  name: 'Despina', radiusKm: 75.0, distanceFromParentKm: 52526.0, orbitalPeriodDays: 0.334656, rotationPeriodDays: 0.334656, axialTiltDegrees: 0.0,
  orbit: { a0: 52526.0, aDot: 0.0, e0: 0.00014, eDot: 0.0, i0: 0.07, iDot: 0.0, L0: 0.0, LDot: 39291092.9, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Galatea: BodyData = {
  name: 'Galatea', radiusKm: 88.0, distanceFromParentKm: 61953.0, orbitalPeriodDays: 0.428745, rotationPeriodDays: 0.428745, axialTiltDegrees: 0.0,
  orbit: { a0: 61953.0, aDot: 0.0, e0: 0.00022, eDot: 0.0, i0: 0.05, iDot: 0.0, L0: 0.0, LDot: 30668579.2, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};

export const Larissa: BodyData = {
  name: 'Larissa', radiusKm: 97.0, distanceFromParentKm: 73548.0, orbitalPeriodDays: 0.554654, rotationPeriodDays: 0.554654, axialTiltDegrees: 0.0,
  orbit: { a0: 73548.0, aDot: 0.0, e0: 0.00139, eDot: 0.0, i0: 0.205, iDot: 0.0, L0: 0.0, LDot: 23706671.2, wBar0: 0.0, wBarDot: 0.0, node0: 0.0, nodeDot: 0.0, isDistanceKm: true },
};
