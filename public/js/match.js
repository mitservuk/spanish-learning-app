// Compares what the phone heard with the line you were meant to say.
// Forgiving on purpose: accents, punctuation and capitals are ignored, and
// speech recognition is allowed a slip or two.

export function normalise(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents: está -> esta, ñ -> n
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Longest common subsequence of two word lists.
function commonWords(a, b) {
  const rows = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = a[i - 1] === b[j - 1] ? rows[i - 1][j - 1] + 1 : Math.max(rows[i - 1][j], rows[i][j - 1]);
    }
  }
  return rows[a.length][b.length];
}

// 0 to 1: how much of the expected line was said, in order, without much extra.
export function score(expected, heard) {
  const want = normalise(expected).split(' ').filter(Boolean);
  const got = normalise(heard).split(' ').filter(Boolean);
  if (!want.length || !got.length) return 0;
  const common = commonWords(want, got);
  return (2 * common) / (want.length + got.length);
}

// Recognition returns a few guesses; take the kindest one.
export function judge(expected, guesses) {
  let best = { score: 0, heard: guesses[0] || '' };
  for (const heard of guesses) {
    const s = score(expected, heard);
    if (s > best.score) best = { score: s, heard };
  }
  const grade = best.score >= 0.8 ? 'good' : best.score >= 0.5 ? 'nearly' : 'again';
  return { ...best, grade };
}
