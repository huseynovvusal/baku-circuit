/** Growing byte buffer and its reader: unsigned and zigzag varints, UTF-8 strings. No DOM, no clock. */

export class ByteWriter {
  private buf = new Uint8Array(1024);
  private n = 0;

  get length(): number {
    return this.n;
  }

  byte(b: number): void {
    if (this.n === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.n++] = b & 0xff;
  }

  /** Unsigned integer, 7 bits per byte, low bits first (safe up to 2^53). */
  varint(value: number): void {
    let v = Math.max(0, Math.floor(value));
    while (v >= 0x80) {
      this.byte((v % 0x80) | 0x80);
      v = Math.floor(v / 0x80);
    }
    this.byte(v);
  }

  /** Signed integer: 0, -1, 1, -2, ... as 0, 1, 2, 3, ... */
  zigzag(value: number): void {
    this.varint(value >= 0 ? value * 2 : -value * 2 - 1);
  }

  string(s: string): void {
    const bytes = new TextEncoder().encode(s);
    this.varint(bytes.length);
    this.raw(bytes);
  }

  raw(bytes: Uint8Array): void {
    for (const b of bytes) this.byte(b);
  }

  /** A copy of what was written. */
  bytes(): Uint8Array {
    return this.buf.slice(0, this.n);
  }
}

export class ByteReader {
  private at = 0;

  constructor(private readonly buf: Uint8Array) {}

  get done(): boolean {
    return this.at >= this.buf.length;
  }

  get offset(): number {
    return this.at;
  }

  byte(): number {
    const b = this.buf[this.at++];
    if (b === undefined) throw new Error('Replay data ends too early');
    return b;
  }

  varint(): number {
    let v = 0;
    let scale = 1;
    for (;;) {
      const b = this.byte();
      v += (b & 0x7f) * scale;
      if (b < 0x80) return v;
      scale *= 0x80;
      if (scale > 2 ** 56) throw new Error('Replay varint too long');
    }
  }

  zigzag(): number {
    const u = this.varint();
    return u % 2 === 0 ? u / 2 : -(u + 1) / 2;
  }

  string(): string {
    const n = this.varint();
    return new TextDecoder().decode(this.raw(n));
  }

  raw(n: number): Uint8Array {
    if (this.at + n > this.buf.length) throw new Error('Replay data ends too early');
    const out = this.buf.subarray(this.at, this.at + n);
    this.at += n;
    return out;
  }
}
