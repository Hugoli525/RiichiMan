export const policyFixtures = {
  privacy: {
    version: 'privacy-fixture-1',
    effectiveDate: '2026-04-14',
    sections: {
      en: [{ heading: 'Account information', paragraphs: ['English Privacy Policy fixture.'] }],
      'zh-Hant': [{ heading: '帳號資料', paragraphs: ['繁體中文隱私權政策測試內容。'] }],
    },
  },
  terms: {
    version: 'terms-fixture-2',
    effectiveDate: '2026-05-02',
    sections: {
      en: [{ heading: 'Using the site', paragraphs: ['English Terms of Service fixture.'] }],
      'zh-Hant': [{ heading: '使用本網站', paragraphs: ['繁體中文服務條款測試內容。'] }],
    },
  },
} as const;
