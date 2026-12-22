import zlib from 'node:zlib';

// a zip file with one stored and one deflated entry, built by hand so the reader is tested against the format
export function zip(files) {
  const parts = [],
    central = [];
  let at = 0;
  for (const [name, text, deflate] of files) {
    const raw = Buffer.from(text),
      data = deflate ? zlib.deflateRawSync(raw) : raw,
      nm = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nm.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(deflate ? 8 : 0, 10);
    head.writeUInt32LE(data.length, 20);
    head.writeUInt32LE(raw.length, 24);
    head.writeUInt16LE(nm.length, 28);
    head.writeUInt32LE(at, 42);
    parts.push(local, nm, data);
    central.push(head, nm);
    at += 30 + nm.length + data.length;
  }
  const dir = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
