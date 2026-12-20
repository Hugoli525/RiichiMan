export const nicknameLimit = 32;
export const nicknameByteLimit = 1024;
export const passwordMinimum = 15;
export const passwordMinimumMessage = 'At least 15 characters.';
export const passwordCompromisedMessage = 'This password appeared in a data breach. Choose a different password.';
export const usernameHint = '4–32 English letters, digits, - or _.';
export const usernameLengthError = 'Enter a Username of 4–32 characters.';
export const usernameFormatError = 'Use 4–32 English letters, digits, hyphens, or underscores for your Username.';
export const usernameTakenError = 'That Username is taken. Choose another.';
export const nicknameHint = '1–32 characters. Any writing system.';
export const nicknameLengthError = 'Shorten your Nickname to 32 characters or fewer.';
export const nicknameStorageError = 'This Nickname exceeds the storage limit. Try a shorter Nickname.';
export const verificationError = 'That code didn’t work. Try again or request a new code.';
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const utf8 = new TextEncoder();

export function nicknameInitial(nickname: string) {
  return graphemes.segment(nickname).containing(0)?.segment ?? '';
}

export function isUsername(value: string): boolean {
  return isUsernameLengthValid(value.length) && /^[A-Za-z0-9_-]+$/.test(value);
}

export function isUsernameLengthValid(count: number): boolean {
  return count >= 4 && count <= 32;
}

export function countPasswordCharacters(password: string): number {
  return [...password].length;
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
