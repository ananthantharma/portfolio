import {Mp3Encoder} from '@breezystack/lamejs';

export const SAMPLE_RATE = 44100;
const KBPS = 128;
/** The encoder takes blocks of 1152 samples */
const BLOCK = 1152;
/** One step of the level line: about 21 a second */
const STEP = 2048;

/** Makes an MP3 while the sound comes in, so a recording of hours stays small in memory. */
export class Mp3 {
  bytes = 0;
  /** The loudest it has been, 0 to 1 */
  loudest = 0;
  /** How loud each step was, 0 to 1 */
  readonly levels: number[] = [];
  private readonly encoder = new Mp3Encoder(1, SAMPLE_RATE, KBPS);
  private readonly parts: BlobPart[] = [];
  private rest = new Int16Array(0);
  private samples = 0;

  get seconds() {
    return this.samples / SAMPLE_RATE;
  }

  add(input: Float32Array) {
    for (let from = 0; from < input.length; from += STEP) {
      const to = Math.min(input.length, from + STEP);
      let sum = 0;
      for (let i = from; i < to; i += 8) sum += input[i] * input[i];
      const level = Math.min(1, Math.sqrt(sum / ((to - from) / 8)) * 3);
      this.levels.push(level);
      this.loudest = Math.max(this.loudest, level);
    }

    // What didn't fill a block the last time goes first
    const all = new Int16Array(this.rest.length + input.length);
    all.set(this.rest);
    for (let i = 0; i < input.length; i += 1) {
      const value = Math.max(-1, Math.min(1, input[i]));
      all[this.rest.length + i] = value < 0 ? value * 0x8000 : value * 0x7fff;
    }
    let at = 0;
    for (; at + BLOCK <= all.length; at += BLOCK) this.keep(this.encoder.encodeBuffer(all.subarray(at, at + BLOCK)));
    this.rest = all.slice(at);
    this.samples += input.length;
  }

  finish() {
    try {
      if (this.rest.length) {
        const last = new Int16Array(BLOCK);
        last.set(this.rest);
        this.keep(this.encoder.encodeBuffer(last));
      }
      this.keep(this.encoder.flush());
    } catch {
      // The end is missing then; everything before it is still a whole MP3
    }
    return new Blob(this.parts, {type: 'audio/mpeg'});
  }

  private keep(piece: Uint8Array) {
    if (!piece.length) return;
    this.parts.push(new Uint8Array(piece));
    this.bytes += piece.length;
  }
}
