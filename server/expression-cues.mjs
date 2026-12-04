export function layer(motion, ...beats) {
  return { motion, beats };
}

export function expressionCue(id, label, description, band, intensityRange, durationMs, reactions, tracks, overlaps = []) {
  const regions = Object.keys(tracks);
  const [min, max] = intensityRange;
  return {
    id, label, description, band, durationMs, reactions, tracks, overlaps, regions,
    lane: regions[0],
    motion: tracks[regions[0]].motion,
    intensity: { min, max, default: Math.round((min + max) * 50) / 100 },
    transition: 'Return to the ambient pose',
    interruption: 'Release the active beat and cancel the remaining beats',
  };
}
