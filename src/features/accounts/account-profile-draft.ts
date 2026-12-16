import { nicknameDetails, nicknameIssue } from './account-policy';

export interface PendingAccountProfile {
  subject: string;
  nickname: string;
}

function draftKey(subject: string) {
  return 'riichiman:profile-draft:' + subject;
}

export function readProfileDraft(subject: string): PendingAccountProfile | null {
  try {
    const nickname = window.localStorage.getItem(draftKey(subject));
    if (nickname && !nicknameIssue(nicknameDetails(nickname))) return { subject, nickname };
  } catch {
    // Browser storage can be unavailable. The current page still keeps its draft in memory.
  }
  return null;
}

export function storeProfileDraft({ subject, nickname }: PendingAccountProfile) {
  try {
    window.localStorage.setItem(draftKey(subject), nickname);
  } catch {
    // The current page keeps its draft in memory.
  }
}

export function clearProfileDraft(subject: string) {
  try {
    window.localStorage.removeItem(draftKey(subject));
  } catch {
    // No stored draft can be removed while browser storage is unavailable.
  }
}

