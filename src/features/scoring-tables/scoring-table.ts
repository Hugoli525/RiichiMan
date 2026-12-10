import { calculatePayments } from '../../mahjong/scoring';

interface TablePaymentInput {
  han: number;
  fu: number;
  dealer: boolean;
  kiriageMangan: boolean;
  yakumanCount?: number;
}

export interface TablePayments {
  limit: string | null;
  ron?: number;
  tsumoDealer?: number;
  tsumoNonDealer?: number;
}

export function lookupTablePayments(input: TablePaymentInput): TablePayments {
  const { han, fu } = input;
  if (han === 1 && (fu === 20 || fu === 25 || fu === 110)) return { limit: null };

  // The limit columns from 5 han up show a single payout across all fu rows.
  const ron = fu !== 20 || han >= 5 ? calculatePayments({ ...input, method: 'ron' }) : undefined;
  const tsumo = fu !== 25 || han !== 2 ? calculatePayments({ ...input, method: 'tsumo' }) : undefined;
  return {
    limit: ron?.limit ?? tsumo?.limit ?? null,
    ron: ron?.payments.ron,
    tsumoDealer: tsumo?.payments.dealer,
    tsumoNonDealer: tsumo?.payments.nonDealer,
  };
}
