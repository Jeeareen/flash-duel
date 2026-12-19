import { defineChain, fallback, http, type Abi, type Address } from "viem";
import deployment from "../../../deployments/monadTestnet.json";

export const MONAD_RPC_URLS = [
  "https://rpc-testnet.monadinfra.com",
  "https://rpc.ankr.com/monad_testnet",
  "https://monad-testnet.drpc.org",
  "https://testnet-rpc.monad.xyz",
] as const;

export const MONAD_RPC_HTTP = MONAD_RPC_URLS[0];
export const MONAD_RPC_WS = "wss://testnet-rpc.monad.xyz";
export const MONAD_EXPLORER_URL = "https://testnet.monadvision.com";

export function createMonadTransport() {
  return fallback(
    MONAD_RPC_URLS.map((url) =>
      http(url, {
        batch: true,
        retryCount: 1,
        retryDelay: 200,
        timeout: 4_000,
      })
    ),
    { rank: { interval: 15_000 } }
  );
}

export const monadTestnet = defineChain({
  id: 10143,
  name: "Monad Testnet",
  nativeCurrency: {
    name: "Monad",
    symbol: "MON",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: [...MONAD_RPC_URLS],
      webSocket: [MONAD_RPC_WS],
    },
  },
  blockExplorers: {
    default: {
      name: "MonadVision",
      url: MONAD_EXPLORER_URL,
    },
  },
  testnet: true,
});

export const FLASH_DUEL_ADDRESS = deployment.address as Address;
export const FLASH_DUEL_ABI = deployment.abi as Abi;

// Explicit gas limits — Monad charges gasLimit rather than gasUsed.
// Non-shoot actions use estimateContractGas + 15% buffer (falling back to these limits).
// shoot() uses GAS_LIMITS.shoot directly to preserve reflex reaction speed.
export const GAS_LIMITS = {
  createDuel: 195_000n,
  cancelDuel: 65_000n,
  joinDuel: 180_000n,
  startRound: 140_000n,
  resolveReadyTimeout: 150_000n,
  shoot: 260_000n,
  voidRound: 60_000n,
  claimAbandoned: 145_000n,
} as const;

// Ranked Season Economics: 0.05 MON entry (90% Weekly Prize Pool / 10% Protocol Treasury)
export const ENTRY_FEE_WEI = 50_000_000_000_000_000n;    // 0.05 MON per player
export const FUND_AMOUNT_WEI = 250_000_000_000_000_000n; // 0.25 MON quick-fund amount

export const ROUND_TIMEOUT_BLOCKS = 40n;
export const READY_TIMEOUT_SECONDS = 20n;
export const ABANDON_TIMEOUT_SECONDS = 60n;

export function explorerTxUrl(hash: string): string {
  return `${MONAD_EXPLORER_URL}/tx/${hash}`;
}

export function explorerAddressUrl(address: string): string {
  return `${MONAD_EXPLORER_URL}/address/${address}`;
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export type LeagueName = "Bronze" | "Silver" | "Gold";

export function getLeague(trophies: number): { name: LeagueName; badgeClass: string } {
  if (trophies >= 250) return { name: "Gold", badgeClass: "league-gold" };
  if (trophies >= 100) return { name: "Silver", badgeClass: "league-silver" };
  return { name: "Bronze", badgeClass: "league-bronze" };
}
