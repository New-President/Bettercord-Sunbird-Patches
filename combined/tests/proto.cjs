// The little of protobuf the tests need to read back what the plugin writes.
"use strict";
const varint = n => { const out = []; let v = BigInt(n); while (v > 127n) { out.push(Number(v & 127n) | 128); v >>= 7n; } out.push(Number(v)); return out; };
const text = value => Array.from(Buffer.from(value, "utf8"));
const field = (id, bytes) => varint(id << 3 | 2).concat(varint(bytes.length), bytes);
const number = (id, n) => varint(id << 3).concat(varint(n));
function read(bytes) {
    const out = []; let at = 0;
    const take = () => { let v = 0n, shift = 0n; for (;;) { const b = bytes[at++]; v |= BigInt(b & 127) << shift; if (!(b & 128)) return v; shift += 7n; } };
    while (at < bytes.length) { const from = at, tag = Number(take()); let value; if ((tag & 7) === 0) value = take(); else { const size = Number(take()); value = bytes.slice(at, at + size); at += size; } out.push({id:tag >> 3, value, raw:bytes.slice(from, at)}); }
    return out;
}
module.exports = {text, field, number, read};
