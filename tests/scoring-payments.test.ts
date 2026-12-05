import { describe, expect, it } from 'vitest';
import { calculatePayments } from '../src/mahjong/scoring';

describe('score payments', () => {
  it.each([{ han: 4, fu: 30 }, { han: 3, fu: 60 }])(
    'applies optional Kiriage Mangan to $han han $fu fu in both seats and win methods',
    (hand) => {
      expect(calculatePayments({ ...hand, dealer: true, method: 'ron' })).toMatchObject({
        limit: 'Mangan', payments: { ron: 12000 },
      });
      expect(calculatePayments({ ...hand, dealer: false, method: 'tsumo' })).toMatchObject({
        limit: 'Mangan', payments: { nonDealer: 2000, dealer: 4000 },
      });

      const uncapped = { ...hand, kiriageMangan: false };
      expect(calculatePayments({ ...uncapped, dealer: true, method: 'ron' })).toMatchObject({
        limit: null, payments: { ron: 11600 },
      });
      expect(calculatePayments({ ...uncapped, dealer: false, method: 'ron' })).toMatchObject({
        limit: null, payments: { ron: 7700 },
      });
      expect(calculatePayments({ ...uncapped, dealer: true, method: 'tsumo' })).toMatchObject({
        limit: null, payments: { dealer: 3900, total: 11700 },
      });
      expect(calculatePayments({ ...uncapped, dealer: false, method: 'tsumo' })).toMatchObject({
        limit: null, payments: { nonDealer: 2000, dealer: 3900 },
      });
    },
  );

  it('keeps a natural Mangan and distinguishes 13 han from an actual Yakuman', () => {
    const ron = { dealer: false, method: 'ron', kiriageMangan: false } as const;
    expect(calculatePayments({ ...ron, han: 4, fu: 40 })).toMatchObject({
      limit: 'Mangan', payments: { ron: 8000 },
    });
    expect(calculatePayments({ ...ron, han: 13, fu: 30 })).toMatchObject({
      limit: 'Sanbaiman', cap: 'sanbaiman', payments: { ron: 24000 },
    });
    expect(calculatePayments({ ...ron, han: 13, fu: 0, yakumanCount: 1 })).toMatchObject({
      limit: 'Yakuman', payments: { ron: 32000 },
    });
  });
});
