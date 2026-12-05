// Approximate harmonics estimated from oscilloscope traces of a 1929 RCA.
// https://www.rcatheremin.com/tone.php
// The listening prototype holds the A3 spectrum below A3 and the A6 spectrum above A6.
const magnitudesAndPhases = [
  [[1, .8335, .6664, .6037, .5255, .3646, .1891, .0743], [0, -.229, -.336, -.401, -.654, -.997, -1.242, -1.09]],
  [[1, .7949, .4729, .2185, .1055, .054, .0854, .0931], [0, -.29, -.448, -.313, -.058, .945, 1.607, 1.377]],
  [[1, .6655, .165, .1032, .1726, .1326, .0463, .0459], [0, -.356, -.852, 2.378, 1.884, 1.43, .624, -1.843]],
  [[1, .4544, .0613, .0733, .0613, .0185, .0224, .0154], [0, -.246, -.73, 3.05, 2.77, 1.815, .243, -.155]],
];

const ROCKMORE_BASE_HZ = 220;
export const ROCKMORE_SPECTRA = magnitudesAndPhases.map(([magnitudes, phases]) =>
  magnitudes.map((magnitude, index) => [
    magnitude * Math.cos(phases[index]),
    -magnitude * Math.sin(phases[index]),
  ])
);

export function rockmoreRegister(frequency) {
  return Math.min(ROCKMORE_SPECTRA.length - 1, Math.max(0, Math.log2(frequency / ROCKMORE_BASE_HZ)));
}

export function sampleRockmore(phase, frequency, sampleRate) {
  const register = rockmoreRegister(frequency);
  const lower = Math.min(ROCKMORE_SPECTRA.length - 2, Math.floor(register));
  const mix = register - lower;
  const from = ROCKMORE_SPECTRA[lower];
  const to = ROCKMORE_SPECTRA[lower + 1];
  const safeNyquist = sampleRate * 0.46;
  let sample = 0;
  for (let index = 0; index < from.length; index++) {
    const harmonic = index + 1;
    const margin = safeNyquist / (frequency * harmonic);
    if (margin <= 1) break;
    const edge = Math.min(1, (margin - 1) / 0.18);
    const weight = edge * edge * (3 - 2 * edge);
    const [fromCosine, fromSine] = from[index];
    const [toCosine, toSine] = to[index];
    const position = harmonic * phase;
    sample += weight * (
      (fromCosine + (toCosine - fromCosine) * mix) * Math.cos(position)
      + (fromSine + (toSine - fromSine) * mix) * Math.sin(position)
    );
  }
  return sample;
}
