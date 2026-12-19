import { createWalletClient, type Hex, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { createMonadTransport, monadTestnet } from "../config/monad";

const SESSION_KEY_STORAGE = "flash_duel_burner_key_v1";
const SESSION_LABEL_STORAGE = "flash_duel_burner_label_v1";

export interface GameKeyState {
  privateKey: Hex;
  account: PrivateKeyAccount;
  walletClient: WalletClient;
  label: string | null;
}

function isValidPrivateKey(val: string | null): val is Hex {
  return typeof val === "string" && /^0x[0-9a-fA-F]{64}$/.test(val);
}

function buildState(privateKey: Hex, label: string | null): GameKeyState {
  const account = privateKeyToAccount(privateKey);
  const walletClient = createWalletClient({
    account,
    chain: monadTestnet,
    transport: createMonadTransport(),
  });
  return { privateKey, account, walletClient, label };
}

/**
 * Loads or generates a throwaway testnet-only Game Key in sessionStorage.
 * Using sessionStorage ensures two browser tabs/windows automatically hold
 * two distinct players for side-by-side playtesting.
 *
 * For solo demo recording, also supports `?key=0x...&label=PlayerA` on testnet
 * and immediately strips the query string from the URL bar.
 */
export function loadOrCreateGameKey(): GameKeyState {
  const params = new URLSearchParams(window.location.search);
  const urlKey = params.get("key");
  const urlLabel = params.get("label");

  if (isValidPrivateKey(urlKey)) {
    sessionStorage.setItem(SESSION_KEY_STORAGE, urlKey);
    if (urlLabel) {
      sessionStorage.setItem(SESSION_LABEL_STORAGE, urlLabel);
    }
    // Scrub key from URL bar immediately
    const cleanUrl = window.location.pathname + window.location.hash;
    window.history.replaceState({}, "", cleanUrl);
    return buildState(urlKey, urlLabel);
  }

  const existing = sessionStorage.getItem(SESSION_KEY_STORAGE);
  const existingLabel = sessionStorage.getItem(SESSION_LABEL_STORAGE);
  if (isValidPrivateKey(existing)) {
    return buildState(existing, existingLabel);
  }

  const fresh = generatePrivateKey();
  sessionStorage.setItem(SESSION_KEY_STORAGE, fresh);
  sessionStorage.removeItem(SESSION_LABEL_STORAGE);
  return buildState(fresh, null);
}

export function resetGameKey(): GameKeyState {
  const fresh = generatePrivateKey();
  sessionStorage.setItem(SESSION_KEY_STORAGE, fresh);
  sessionStorage.removeItem(SESSION_LABEL_STORAGE);
  return buildState(fresh, null);
}
