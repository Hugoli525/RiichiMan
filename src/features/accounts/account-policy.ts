export const nicknameLimit = 32;
export const nicknameByteLimit = 1024;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const utf8 = new TextEncoder();

export function isUsername(value: string): boolean {
  return /^[A-Za-z0-9_-]{4,32}$/.test(value);
}

export function nicknameDetails(value: string) {
  const nickname = value.trim();
  const count = [...graphemes.segment(nickname)].length;
  const overByteLimit = utf8.encode(nickname).length > nicknameByteLimit;
  return { nickname, count, overByteLimit };
}

export function nicknameIssue({ count, overByteLimit }: ReturnType<typeof nicknameDetails>) {
  if (overByteLimit) return 'bytes';
  if (count > nicknameLimit) return 'length';
  if (count === 0) return 'required';
}
