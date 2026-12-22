// Finder samples the primary green band. tools/shaders.mjs checks the
// corresponding WGSL constants when producing each renderer variant.
export const optics = Object.freeze({
  primaryGreen: 41.22,
  haloRadius: 22,
  rainScale: 2.24,
  rainExponent: 0.75,
  rainThreshold: 0.0005,
});
