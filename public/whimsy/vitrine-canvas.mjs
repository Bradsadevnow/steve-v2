// Minimal shim for the vendored Whimsy Machine audio core: provides the
// deterministic mulberry32 PRNG and resting interaction state without the
// parlor vitrine Canvas renderer.

export const interaction = {
  smoothX: 0,
  smoothY: 0,
  hold: 0,
  pitchBend: 0,
  agitation: 0,
  sulk: 0,
  retaliationPitchDrop: 0,
};

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
