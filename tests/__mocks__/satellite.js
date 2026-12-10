// Re-export real pure-JS SGP4 modules from satellite.js v7 for Jest (skips WASM subpath imports)
export * as constants from '../../node_modules/satellite.js/dist/constants.js';
export { jday, invjday } from '../../node_modules/satellite.js/dist/ext.js';
export { twoline2satrec, json2satrec } from '../../node_modules/satellite.js/dist/io.js';
export { propagate, sgp4, gstime } from '../../node_modules/satellite.js/dist/propagation.js';
export {
  radiansToDegrees,
  degreesToRadians,
  degreesLat,
  degreesLong,
  radiansLat,
  radiansLong,
  geodeticToEcf,
  eciToGeodetic,
  eciToEcf,
  ecfToEci,
  ecfToLookAngles,
} from '../../node_modules/satellite.js/dist/transforms.js';
