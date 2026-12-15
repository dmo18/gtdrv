// ZIP (stored). JPEGs are already compressed. Keep the byte arrays as
// Blob parts so exporting never needs a second contiguous JS buffer.
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});
function crc32(bytes) {
  let n = -1;
  for (let i = 0; i < bytes.length; i++) n = table[(n ^ bytes[i]) & 255] ^ (n >>> 8);
  return ~n >>> 0;
}

export function reportZip(text, flags, pictures) {
  const data = [], index = [];
  let offset = 0, size = 0, count = 0;
  function add(name, bytes) {
    const path = encoder.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true); // 1980-01-01, no device timestamp
    local.setUint32(14, crc32(bytes), true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, path.length, true);
    data.push(local, path, bytes);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    index.push(central, path);
    offset += 30 + path.length + bytes.length;
    size += 46 + path.length;
    count++;
  }
  add('report.txt', encoder.encode(text));
  add('flags.json', encoder.encode(JSON.stringify(flags, null, 2)));
  for (const f of flags) if (pictures.has(f.id)) add(f.image, pictures.get(f.id));
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...data, ...index, end], { type: 'application/zip' });
}
