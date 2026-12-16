// Rows and postings use the same field order as edge_modules in sync_repo.py.
// Read only the matching word ranges on Edge. Full expansion is available for
// callers of buildSearchDocs without lazy mode, including parity checks.
export function unpackSearch(icons, lexicon, rows, keys, text, alphabet) {
  const radix = alphabet.length >>> 1;
  const prefixes = lexicon[0].split(' ');
  const suffixes = lexicon[1].split('\n');
  const names = keys.split('\n');
  const fields = text.split('\n');
  const cache = new Map();
  function block(i) {
    if (!cache.has(i)) cache.set(i, {
      words: suffixes[i].split(' ').map(s => prefixes[i] + s),
      names: names[i].split(' '), fields: fields[i].split(' ')
    });
    return cache.get(i);
  }
  const digits = new Uint8Array(128);
  for (let i = 0; i < alphabet.length; i++) digits[alphabet.charCodeAt(i)] = i;
  const owners = [];
  const starts = [];
  const parts = rows.map((s, i) => {
    const ids = s ? s.split(' ') : [];
    starts.push(owners.length);
    for (let j = 0; j < ids.length + 3; j++) owners.push(i);
    return ids;
  });
  // Each cell lists one word's fields as delta gaps n - prev (prev starts at 0),
  // base-46 varints: continuation chars (digit + 46) first, then a terminal char.
  function each(list, callback, primary = false) {
    for (let j = 0, prev = 0; j < list.length;) {
      let d = digits[list.charCodeAt(j++)], gap = 0, m = 1;
      while (d >= radix) {
        gap += (d - radix) * m;
        m *= radix;
        d = digits[list.charCodeAt(j++)];
      }
      const n = (prev += gap + d * m);
      const i = owners[n];
      const f = n - starts[i];
      callback(i, f, primary && !f ? Number(list[j++]) : -1);
    }
  }
  function lookup(v, callback) {
    const prefix = v.slice(0, 3);
    let lo = 0, hi = prefixes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (prefixes[mid] < prefix) lo = mid + 1;
      else hi = mid;
    }
    for (let b = lo; b < prefixes.length && prefixes[b].startsWith(prefix); b++) {
      if (v.length < 2 && prefixes[b] !== v) break;
      const row = block(b);
      for (let j = 0; j < row.words.length; j++) {
        if (!row.words[j].startsWith(v)) continue;
        const exact = row.words[j] === v;
        each(row.names[j], (i, f, rank) => callback(i, f, true, exact, rank), true);
        if (exact || v.length >= 4) each(row.fields[j], (i, f) => callback(i, f, false, exact));
      }
    }
  }
  let expanded;
  function expand() {
    if (!expanded) {
      const cells = owners.map(() => []);
      for (let b = 0; b < prefixes.length; b++) {
        const row = block(b);
        for (let j = 0; j < row.words.length; j++) each(row.fields[j], (i, f) => cells[starts[i] + f].push(row.words[j]));
      }
      expanded = starts.map((n, i) => ({
        e: 1, b: cells[n].join(' '), s: cells[n + 1].join(' '), l: cells[n + 2].join(' '),
        p: parts[i].map((id, j) => [id, cells[n + j + 3].join(' ')])
      }));
    }
    return expanded;
  }
  const index = Object.create(null);
  for (let i = 0; i < icons.length; i++) {
    Object.defineProperty(index, icons[i].id, { enumerable: true, get: () => expand()[i] });
  }
  Object.defineProperty(index, '_postings', { value: { lookup, parts, rows } });
  return index;
}
