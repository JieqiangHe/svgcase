// Read the repository's zlib-compressed JSON blocks (RFC 1950/1951).
// Only the generated module supplies input and expected sizes, never a request.
// Use byte arrays throughout: not every edge isolate supports Web Streams.
const lengthBase = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

function table(lengths) {
  const width = Math.max(...lengths);
  const codes = new Uint16Array(1 << width);
  let next = 0;
  for (let len = 1; len <= width; len++) {
    next <<= 1;
    for (let i = 0; i < lengths.length; i++) {
      if (lengths[i] !== len) continue;
      if (next >= 1 << len) throw Error('Invalid code lengths');
      let rev = 0;
      for (let bit = 0; bit < len; bit++) rev = (rev << 1) | ((next >> bit) & 1);
      next++;
      for (let j = rev; j < codes.length; j += 1 << len) codes[j] = (i << 4) | len;
    }
  }
  return codes;
}

const fixed = [
  table(Array.from({length: 288}, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
  table(Array(32).fill(5))
];

function dynamic(read, symbol) {
  const literals = 257 + read(5);
  const distances = 1 + read(5);
  const count = 4 + read(4);
  const sizes = Array(19).fill(0);
  for (let i = 0; i < count; i++) sizes[order[i]] = read(3);
  const code = table(sizes);
  const lengths = [];
  while (lengths.length < literals + distances) {
    const s = symbol(code);
    if (s < 16) {
      lengths.push(s);
    } else {
      if (s === 16 && !lengths.length) throw Error('Invalid length repeat');
      const value = s === 16 ? lengths[lengths.length - 1] : 0;
      const run = s === 16 ? 3 + read(2) : s === 17 ? 3 + read(3) : 11 + read(7);
      for (let j = 0; j < run; j++) lengths.push(value);
    }
  }
  if (lengths.length !== literals + distances || !lengths[256]) throw Error('Invalid code table');
  return [table(lengths.slice(0, literals)), table(lengths.slice(literals))];
}

export function unpackBytes(bytes, size) {
  if (bytes.length < 8 || (bytes[0] & 15) !== 8 || (bytes[1] & 32)) throw Error('Invalid block header');
  const output = new Uint8Array(size);
  const end = (bytes.length - 4) * 8;
  let pos = 16, written = 0;
  function peek() {
    const i = pos >>> 3;
    return (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16)) >>> (pos & 7);
  }
  function read(n) {
    const value = peek() & ((1 << n) - 1);
    pos += n;
    if (pos > end) throw Error('Truncated block');
    return value;
  }
  function symbol(codes) {
    const code = codes[peek() & (codes.length - 1)];
    pos += code & 15;
    if (!code || pos > end) throw Error('Invalid symbol');
    return code >>> 4;
  }
  let last;
  do {
    last = read(1);
    const kind = read(2);
    if (kind === 3) throw Error('Reserved block type');
    if (!kind) {
      pos = (pos + 7) & ~7;
      const n = read(16);
      if ((n ^ read(16)) !== 65535 || written + n > size || pos + n * 8 > end) throw Error('Invalid stored block');
      output.set(bytes.subarray(pos >>> 3, (pos >>> 3) + n), written);
      written += n;
      pos += n * 8;
      continue;
    }
    const [literals, distances] = kind === 1 ? fixed : dynamic(read, symbol);
    for (;;) {
      const s = symbol(literals);
      if (s === 256) break;
      if (written >= size || s > 285) throw Error('Invalid literal or length');
      if (s < 256) {
        output[written++] = s;
        continue;
      }
      const length = lengthBase[s - 257] + (s < 265 || s === 285 ? 0 : read((s - 261) >> 2));
      const d = symbol(distances);
      const bits = (d >> 1) - 1;
      const distance = d < 4 ? d + 1 : 1 + ((2 + (d & 1)) << bits) + read(bits);
      if (d >= 30 || distance > written || written + length > size) throw Error('Invalid back reference');
      for (let i = 0; i < length; i++, written++) output[written] = output[written - distance];
    }
  } while (!last);
  if (written !== size || Math.ceil(pos / 8) !== bytes.length - 4) throw Error('Unexpected asset length');
  return output;
}

// Python base64.b85encode uses the RFC 1924 alphabet and omits final padding.
const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+-;<=>?@^_`{|}~';
const base85 = new Int16Array(128).fill(-1);
for (let i = 0; i < digits.length; i++) base85[digits.charCodeAt(i)] = i;

export function decodeAssetBytes(data) {
  if (data.length % 5 === 1) throw Error('Truncated Base85 group');
  const bytes = new Uint8Array(Math.floor(data.length * 4 / 5));
  for (let i = 0, offset = 0; i < data.length; i += 5) {
    const count = Math.min(data.length - i, 5);
    let value = 0;
    for (let j = 0; j < 5; j++) {
      const digit = j < count ? base85[data.charCodeAt(i + j)] : 84;
      if (!(digit >= 0)) throw Error('Invalid Base85 digit');
      value = value * 85 + digit;
    }
    if (value > 0xffffffff) throw Error('Base85 group overflow');
    for (let j = 0; j < count - 1; j++) bytes[offset++] = value >>> (24 - 8 * j);
  }
  return bytes;
}

export function unpackJSON85(data, size) {
  const bytes = unpackBytes(decodeAssetBytes(data), size);
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Reverse asset_block in sync_repo.py. The first varints encode alternating
// coordinate deltas. Each SVG then has path references followed by part
// references for the descriptions and each palette, in metadata order.
export function unpackAssetBlock(data, size, catalog) {
  const [metas, templates, patterns, columns, alphabet, encoding] = unpackJSON85(data, size);
  if (encoding !== undefined && encoding !== 'prefix' && encoding !== 'catalog-v1') throw Error('Unknown part encoding');
  const radix = alphabet.length / 2;
  // Each column contains the next digit of the values that continued.
  const offsets = columns.map(() => 0);
  function read() {
    let value = 0, scale = 1;
    for (let i = 0; i < columns.length; i++) {
      if (offsets[i] >= columns[i].length) throw Error('Truncated path data');
      const d = alphabet.indexOf(columns[i][offsets[i]++]);
      if (d < 0) throw Error('Invalid path digit');
      value += (d % radix) * scale;
      if (d < radix) return value;
      scale *= radix;
    }
    throw Error('Truncated path data');
  }
  function delta() {
    const n = read();
    return (n >> 1) ^ -(n & 1);
  }
  function fields(entries, ids) {
    let index = 0;
    const result = {};
    for (const value of entries) {
      index += delta();
      const id = ids[index];
      if (id === undefined || Object.hasOwn(result, id)) throw Error('Invalid part reference');
      result[id] = value;
    }
    return result;
  }
  const units = { '@': 1, '#': 10, '%': 100 };
  const paths = patterns.map(pattern => {
    let a = 0, b = 0;
    return pattern.replace(/[@#%]/g, marker => {
      const value = a + delta();
      a = b;
      b = value;
      return String(value / units[marker]);
    });
  });
  const result = Object.create(null);
  for (let i = 0; i < metas.length; i++) {
    // The dictionary starts over at the root of each SVG. Older blocks
    // already contain full IDs and have no encoding field.
    const ids = [];
    let previous = '';
    const template = templates[i].replace(/\bid="([^"]+)"/g, (_, code) => {
      const n = encoding ? alphabet.indexOf(code[0]) : 0;
      if (n < 0 || n > previous.length) throw Error('Invalid part prefix');
      previous = encoding ? previous.slice(0, n) + code.slice(1) : code;
      ids.push(previous);
      return 'id="' + previous + '"';
    });
    const svg = template.replace(/ d=""/g, () => {
      const path = paths[read()];
      if (path === undefined) throw Error('Invalid path reference');
      return ' d="' + path + '"';
    });
    const meta = metas[i];
    if (encoding === 'catalog-v1') {
      const entry = catalog?.get(meta.id);
      if (!entry || meta.palettes.length !== entry.palettes.length) throw Error('Mismatched asset catalog');
      // A decoded block must not share mutable fields with the search index.
      for (const key of Object.keys(meta)) {
        if (meta[key] !== null) continue;
        if (!Object.hasOwn(entry, key)) throw Error('Missing catalog field');
        const value = entry[key];
        meta[key] = typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
      }
      meta.categories = [entry.category];
      meta.palettes = meta.palettes.map((p, j) => ({ ...entry.palettes[j], ...p }));
    }
    meta.description.parts = fields(meta.description.parts, ids);
    for (const palette of meta.palettes) palette.fills = fields(palette.fills, ids);
    result[meta.id] = [svg, meta];
  }
  if (columns.some((column, i) => offsets[i] !== column.length)) throw Error('Unused path data');
  return result;
}
