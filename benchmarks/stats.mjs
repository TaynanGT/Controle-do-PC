export function median(sorted) {
  if (!sorted.length) return null;
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

export function stats(values) {
  if (values.some(n => !Number.isFinite(n))) throw Error('Non-finite sample');
  const a = [...values].sort((x, y) => x - y);
  const rank = p => a[Math.ceil(a.length * p) - 1] ?? null;
  return { n: a.length, p50: median(a), p90: rank(.90), p95: rank(.95), max: rank(1) };
}

// Only pass complete, correct pairs in [Controle, Computer Use] order.
export function compare(pairs) {
  const faster = pairs.filter(([pc, cu]) => pc < cu).length;
  const ties = pairs.filter(([pc, cu]) => pc === cu).length;
  const pc = stats(pairs.map(([a]) => a)), cu = stats(pairs.map(([, b]) => b));
  return {
    pairs: pairs.length, faster, ties, slower: pairs.length - faster - ties, pc, cu,
    differenceMs: stats(pairs.map(([a, b]) => b - a)).p50,
    ratioOfMedians: pc.p50 > 0 ? cu.p50 / pc.p50 : null
  };
}
