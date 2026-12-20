import { zhTW } from '@clerk/localizations/zh-TW';
import type { ComponentProps } from 'react';
import type { ClerkProvider } from '@clerk/react';

type ClerkLocalization = NonNullable<ComponentProps<typeof ClerkProvider>['localization']>;

export const clerkEnglish = { locale: 'en-US' } satisfies ClerkLocalization;

// The published Traditional Chinese locale leaves these reverification screens untranslated.
export const clerkTraditionalChinese = {
  ...zhTW,
  reverification: {
    ...zhTW.reverification,
    passkeyMfa: {
      blockButton__passkey: '使用你的通行金鑰',
      subtitle: '請使用通行金鑰驗證身分。裝置可能會要求你使用指紋、臉部辨識或螢幕鎖定方式。',
      title: '需要驗證你的身分',
    },
    passwordCompromised: {
      subtitle__saveNewPassword: '目前的密碼已無法使用。請驗證身分以儲存新密碼。',
      title: '密碼已外洩',
    },
    passwordPwned: {
      subtitle__saveNewPassword: '目前的密碼曾出現在外洩資料中。請驗證身分以儲存新密碼。',
      title: '密碼已外洩',
    },
    resetPassword: {
      formButtonPrimary: '繼續',
      title: '設定新密碼',
    },
    resetPasswordAlternativeMethods: {
      blockButton__resetPassword: '重設密碼',
      label__alternativeMethods: '或使用其他方式驗證身分',
    },
    resetPasswordCode: {
      formTitle: '密碼重設驗證碼',
      resendButton: '沒收到驗證碼？重新傳送',
      subtitle__saveNewPassword_email: '請輸入寄到你電子郵件地址的驗證碼，以儲存新密碼。',
      subtitle__saveNewPassword_phone: '請輸入傳送到你手機的驗證碼，以儲存新密碼。',
      title__saveNewPassword_email: '查看你的電子郵件',
      title__saveNewPassword_phone: '查看你的手機',
    },
  },
} satisfies ClerkLocalization;
