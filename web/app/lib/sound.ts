/** How many times faster than real a recording is played. Below that most of it is too low to hear. */
export const FASTER = 30
const RATE = 50 // values per second in the files
const OUT = 24_000
const VOLUME = 0.55 // the holding back also makes everything louder; above this the peaks would be cut

/** The recording at the rate of the speakers, with a windowed sinc between its values. */
export function speedUp(signal: Int16Array, step = OUT / (RATE * FASTER)) {
  const WIDTH = 8
  const out = new Float32Array(Math.floor(signal.length * step))
  for (let i = 0; i < out.length; i++) {
    const at = i / step
    const middle = Math.floor(at)
    let sum = 0
    for (let k = middle - WIDTH + 1; k <= middle + WIDTH; k++) {
      if (k < 0 || k >= signal.length) continue
      const x = Math.PI * (at - k)
      const near = Math.abs(x) < 1e-6 ? 1 : (Math.sin(x) / x) * Math.cos(x / (2 * WIDTH)) ** 2
      sum += signal[k] * near
    }
    out[i] = sum / 32768
  }
  return out
}

export type Sound = {
  /** Seconds of the recording heard so far. */
  heard: () => number
  stop: () => void
}

/** Plays a recording. Has to be called from a click: browsers don't let a page make noise on its own. */
export async function listen(file: Promise<ArrayBuffer>, onEnd: () => void): Promise<Sound> {
  const context = new AudioContext()
  try {
    const [bytes] = await Promise.all([file, context.resume()])
    const wave = speedUp(new Int16Array(bytes))
    const buffer = context.createBuffer(1, wave.length, OUT)
    buffer.copyToChannel(wave, 0)
    // small speakers lose the low notes, so what they can play is lifted, and the loud part is held back
    const lift = new BiquadFilterNode(context, { type: 'highshelf', frequency: 220, gain: 9 })
    const hold = new DynamicsCompressorNode(context, { threshold: -20, ratio: 4 })
    const volume = new GainNode(context, { gain: VOLUME })
    const source = new AudioBufferSourceNode(context, { buffer })
    source.connect(lift).connect(hold).connect(volume).connect(context.destination)
    const start = context.currentTime + 0.05
    const end = start + buffer.duration
    volume.gain.setValueAtTime(VOLUME, end - 0.15)
    volume.gain.linearRampToValueAtTime(0, end)
    source.onended = () => {
      context.close().catch(() => {})
      onEnd()
    }
    source.start(start)
    return {
      heard: () => Math.max(context.currentTime - start, 0) * FASTER,
      stop: () => source.stop(),
    }
  } catch (error) {
    context.close().catch(() => {})
    throw error
  }
}
