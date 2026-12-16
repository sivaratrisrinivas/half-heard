// 8th-order Butterworth low-pass at 350 Hz (the approved m-350 filter),
// built from four 2nd-order sections with the standard Butterworth Qs.
// Web Audio BiquadFilterNode reads Q in decibels for lowpass filters, so the
// linear Qs 0.5098, 0.6013, 0.9000, 2.5629 are converted with 20*log10(Q).

export const M350_CUTOFF = 350;
export const M350_Q_LINEAR = [0.5098, 0.6013, 0.9, 2.5629];
export const M350_Q_DB = [-5.85, -4.42, -0.92, 8.17];

// Web Audio spec lowpass coefficients (Q given in dB, converted to linear).
export function lowpassCoeffs(sampleRate, cutoff, qDb) {
  const w0 = (2 * Math.PI * cutoff) / sampleRate;
  const q = Math.pow(10, qDb / 20);
  const alpha = Math.sin(w0) / (2 * q);
  const cosw0 = Math.cos(w0);
  const b0 = (1 - cosw0) / 2;
  const b1 = 1 - cosw0;
  const b2 = (1 - cosw0) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * cosw0;
  const a2 = 1 - alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

// Magnitude response (linear) of the cascaded sections at a frequency.
export function cascadeMagnitude(sampleRate, cutoff, qDbs, freq) {
  const w = (2 * Math.PI * freq) / sampleRate;
  let mag = 1;
  for (const qDb of qDbs) {
    const { b0, b1, b2, a1, a2 } = lowpassCoeffs(sampleRate, cutoff, qDb);
    const numRe = b0 + b1 * Math.cos(-w) + b2 * Math.cos(-2 * w);
    const numIm = b1 * Math.sin(-w) + b2 * Math.sin(-2 * w);
    const denRe = 1 + a1 * Math.cos(-w) + a2 * Math.cos(-2 * w);
    const denIm = a1 * Math.sin(-w) + a2 * Math.sin(-2 * w);
    mag *= Math.hypot(numRe, numIm) / Math.hypot(denRe, denIm);
  }
  return mag;
}

// Filter samples through the cascade (direct form II transposed), matching
// the Web Audio BiquadFilterNode chain used in the browser.
export function filterSamples(samples, sampleRate, cutoff, qDbs) {
  let out = Float32Array.from(samples);
  for (const qDb of qDbs) {
    const { b0, b1, b2, a1, a2 } = lowpassCoeffs(sampleRate, cutoff, qDb);
    let z1 = 0;
    let z2 = 0;
    for (let i = 0; i < out.length; i++) {
      const x = out[i];
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      out[i] = y;
    }
  }
  return out;
}
