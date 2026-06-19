/**
 * DeepBook v3 (testnet) integration — the real on-chain venue the autonomous
 * agent trades on.
 *
 * Addresses verified against the @mysten/deepbook-v3 SDK testnet constants and
 * the deepbookv3 Move sources (pool::swap_exact_quote_for_base). We deliberately
 * use the *swap* entrypoint: it takes raw `Coin` objects and returns raw `Coin`
 * objects, so it composes directly with `policy::record_spend` (which hands back
 * a budget-checked `Coin<SUI>`) inside a single programmable transaction block —
 * no BalanceManager/TradeProof needed for a marketable order. We trade on the
 * whitelisted DEEP/SUI pool, which charges 0% fees, so no DEEP is required to
 * pay fees (we still pass a zero DEEP coin as the fee input the ABI expects).
 *
 * Sui primitive that's load-bearing here: PTBs let the Move-enforced budget gate
 * and the real DEX order execute atomically — if the budget check aborts, the
 * order never happens.
 */
import { Transaction, type TransactionObjectArgument } from '@mysten/sui/transactions';

export const DEEPBOOK_PACKAGE_ID =
  '0x22be4cade64bf2d02412c7e8d0e8beea2f78828b948118d46735315409371a3c';

export const SUI_TYPE = '0x2::sui::SUI';
export const DEEP_TYPE =
  '0x36dbef866a1d62bf7328989a10fb2f07d769f4ee587c0de4a0a256e57e0a58a8::deep::DEEP';

export const SUI_CLOCK_OBJECT_ID = '0x6';

/** Whitelisted DEEP/SUI pool (base = DEEP, quote = SUI), 0% fees on testnet. */
export const DEEP_SUI_POOL = {
  key: 'DEEP_SUI',
  id: '0x48c95963e9eac37a316b7ae04a0deb761bcdcc2b67912374d6036e7f0e9bae9f',
  base: DEEP_TYPE, // BaseAsset
  quote: SUI_TYPE, // QuoteAsset
} as const;

export const explorerPool = `https://suiscan.xyz/testnet/object/${DEEP_SUI_POOL.id}`;

/**
 * Add a "spend SUI, receive DEEP" market swap on the whitelisted DEEP/SUI pool.
 * `quoteCoin` is a `Coin<SUI>` transaction argument (e.g. the coin returned by
 * `policy::record_spend`). Returns the three output coin arguments
 * `[deepOut, suiLeftover, deepLeftover]` for the caller to route (e.g. transfer
 * to the treasury owner).
 */
export function addSuiForDeepSwap(
  tx: Transaction,
  quoteCoin: TransactionObjectArgument,
  minBaseOut = 0n,
): [TransactionObjectArgument, TransactionObjectArgument, TransactionObjectArgument] {
  // Whitelisted pool ⇒ 0% fee ⇒ a zero DEEP coin satisfies the fee-input ABI.
  const [deepFee] = tx.moveCall({ target: '0x2::coin::zero', typeArguments: [DEEP_TYPE] });
  const [deepOut, suiLeftover, deepLeftover] = tx.moveCall({
    target: `${DEEPBOOK_PACKAGE_ID}::pool::swap_exact_quote_for_base`,
    typeArguments: [DEEP_SUI_POOL.base, DEEP_SUI_POOL.quote],
    arguments: [
      tx.object(DEEP_SUI_POOL.id),
      quoteCoin,
      deepFee,
      tx.pure.u64(minBaseOut),
      tx.object(SUI_CLOCK_OBJECT_ID),
    ],
  });
  return [deepOut, suiLeftover, deepLeftover];
}
