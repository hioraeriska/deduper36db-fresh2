import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Last-occurrence dedup, byte-exact.
// Strategy: locate every line start with a SWAR scan for LF bytes, then walk
// the lines backwards so the first time a line is met is its last occurrence.
// Lines of 1-2 bytes use direct seen tables, lines of 3-8 bytes use an
// open-addressing table keyed by their exact bytes packed in two words, and
// longer lines use a Set of latin1 strings (one char per byte, so string
// equality is byte equality). Kept lines are copied out in forward order.

const name = readdirSync("/input")[0];
const buf = readFileSync("/input/" + name);
const outName = "/output/" + name.replace(/\.in$/, ".out");

if (buf.length < 32768) {
  const lines = buf.toString("latin1").split("\n");
  lines.pop();
  const seen = new Set<string>();
  const keep: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const s = lines[i];
    if (!seen.has(s)) {
      seen.add(s);
      keep.push(s);
    }
  }
  keep.reverse();
  writeFileSync(outName, Buffer.from(keep.join("\n") + "\n", "latin1"));
} else {
  // Line starts via SWAR: test 4 bytes at a time for the LF byte.
  let starts = new Uint32Array(Math.max(16, Math.floor(buf.length / 5)));
  let n = 0;
  starts[n++] = 0;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const words =
    buf.byteOffset % 4 === 0
      ? new Uint32Array(buf.buffer, buf.byteOffset, buf.length >> 2)
      : null;
  const lim = buf.length - 4;
  let i = 0;
  for (; i < lim; i += 4) {
    const w = words ? words[i >> 2] : dv.getUint32(i, true);
    const x = w ^ 0x0a0a0a0a;
    let f = (x - 0x01010101) & ~x & 0x80808080;
    while (f) {
      const bit = 31 - Math.clz32(f & -f);
      const p = i + (bit >> 3);
      // The SWAR test can flag a 0x0b byte next to a borrow; verify.
      if (p < buf.length - 1 && buf[p] === 10) {
        if (n === starts.length) {
          const t = new Uint32Array(n * 2);
          t.set(starts);
          starts = t;
        }
        starts[n++] = p + 1;
      }
      f &= f - 1;
    }
  }
  for (; i < buf.length - 1; i++) {
    if (buf[i] === 10) {
      if (n === starts.length) {
        const t = new Uint32Array(n * 2);
        t.set(starts);
        starts = t;
      }
      starts[n++] = i + 1;
    }
  }

  const seen1 = new Uint8Array(256);
  const seen2 = new Uint8Array(65536);
  // Direct table for 3-byte lines only pays off on large inputs.
  const seen3 = buf.length > 1048576 ? new Uint8Array(16777216) : null;

  // Exact table for 3-8 byte lines: lo/hi hold the bytes, ln the length.
  let cap = 1024;
  while (cap < n / 2) cap <<= 1;
  let lo = new Uint32Array(cap);
  let hi = new Uint32Array(cap);
  let ln = new Uint8Array(cap);
  let mask = cap - 1;
  let used = 0;

  const seenLong = new Set<string>();
  const kept = new Uint32Array(n);
  let k = 0;
  let outLen = 0;

  for (let li = n - 1; li >= 0; li--) {
    const s = starts[li];
    const e = li + 1 < n ? starts[li + 1] - 1 : buf.length - 1;
    const len = e - s;
    let fresh = false;
    if (len === 2) {
      const c = (buf[s] << 8) | buf[s + 1];
      if (!seen2[c]) {
        seen2[c] = 1;
        fresh = true;
      }
    } else if (len === 3 && seen3) {
      const c = (buf[s] << 16) | (buf[s + 1] << 8) | buf[s + 2];
      if (!seen3[c]) {
        seen3[c] = 1;
        fresh = true;
      }
    } else if (len === 1) {
      const c = buf[s];
      if (!seen1[c]) {
        seen1[c] = 1;
        fresh = true;
      }
    } else if (len <= 8) {
      let a = buf[s] | (buf[s + 1] << 8) | (buf[s + 2] << 16);
      if (len > 3) a |= buf[s + 3] << 24;
      let b = 0;
      if (len > 4) {
        b = buf[s + 4];
        if (len > 5) b |= buf[s + 5] << 8;
        if (len > 6) b |= buf[s + 6] << 16;
        if (len > 7) b |= buf[s + 7] << 24;
      }
      a >>>= 0;
      b >>>= 0;
      let h = Math.imul(a ^ Math.imul(b ^ len, 31), 2654435761);
      h ^= h >>> 13;
      let idx = (h >>> 0) & mask;
      for (;;) {
        const ll = ln[idx];
        if (ll === 0) {
          if (used + 1 > cap * 0.7) {
            // Grow and rehash, then probe again in the larger table.
            const olo = lo, ohi = hi, oln = ln, ocap = cap;
            cap <<= 1;
            mask = cap - 1;
            lo = new Uint32Array(cap);
            hi = new Uint32Array(cap);
            ln = new Uint8Array(cap);
            for (let q = 0; q < ocap; q++) {
              if (oln[q] === 0) continue;
              let hh = Math.imul(olo[q] ^ Math.imul(ohi[q] ^ oln[q], 31), 2654435761);
              hh ^= hh >>> 13;
              let at = (hh >>> 0) & mask;
              while (ln[at] !== 0) at = (at + 1) & mask;
              ln[at] = oln[q];
              lo[at] = olo[q];
              hi[at] = ohi[q];
            }
            idx = (h >>> 0) & mask;
            continue;
          }
          ln[idx] = len;
          lo[idx] = a;
          hi[idx] = b;
          used++;
          fresh = true;
          break;
        }
        if (ll === len && lo[idx] === a && hi[idx] === b) break;
        idx = (idx + 1) & mask;
      }
    } else {
      const str = buf.toString("latin1", s, e);
      if (!seenLong.has(str)) {
        seenLong.add(str);
        fresh = true;
      }
    }
    if (fresh) {
      kept[k++] = li;
      outLen += len + 1;
    }
  }

  const out = Buffer.allocUnsafe(outLen);
  let d = 0;
  for (let j = k - 1; j >= 0; j--) {
    const li = kept[j];
    const s = starts[li];
    const e = li + 1 < n ? starts[li + 1] : buf.length;
    if (e - s <= 9) {
      for (let p = s; p < e; p++) out[d++] = buf[p];
    } else {
      buf.copy(out, d, s, e);
      d += e - s;
    }
  }
  writeFileSync(outName, out);
}
