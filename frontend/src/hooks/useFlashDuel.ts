import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createPublicClient,
  decodeEventLog,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import {
  createMonadTransport,
  ENTRY_FEE_WEI,
  FLASH_DUEL_ABI,
  FLASH_DUEL_ADDRESS,
  GAS_LIMITS,
  monadTestnet,
} from "../config/monad";
import type { GameKeyState } from "../lib/gameKey";

export type DuelStatus = 0 | 1 | 2 | 3 | 4; // None, Open, Active, Cancelled, Finished

export interface DuelView {
  id: bigint;
  playerA: Address;
  playerB: Address;
  winsA: number;
  winsB: number;
  roundNumber: number;
  signalBlock: bigint;
  lastActionAt: bigint;
  status: DuelStatus;
}

export interface LeaderboardEntry {
  address: Address;
  trophies: number;
}

export interface TxRecord {
  id: string;
  duelId?: bigint;
  action: string;
  hash: Hex;
  confirmMs: number;
  blockNumber: bigint;
  detail?: string;
}

export interface LastRoundResult {
  duelId: bigint;
  roundNumber: number;
  shooter: Address;
  roundWinner: Address;
  isFoul: boolean;
  shotBlock: bigint;
  signalBlock: bigint;
  txHash: Hex;
  confirmMs: number;
}

const publicClient = createPublicClient({
  chain: monadTestnet,
  transport: createMonadTransport(),
  pollingInterval: 500,
});

function parseDuelTuple(
  id: bigint,
  raw: readonly [Address, Address, number, number, number, bigint, bigint, number]
): DuelView {
  return {
    id,
    playerA: raw[0],
    playerB: raw[1],
    winsA: Number(raw[2]),
    winsB: Number(raw[3]),
    roundNumber: Number(raw[4]),
    signalBlock: BigInt(raw[5]),
    lastActionAt: BigInt(raw[6]),
    status: Number(raw[7]) as DuelStatus,
  };
}

export function useFlashDuel(gameKey: GameKeyState, selectedDuelId: bigint | null) {
  const [blockNumber, setBlockNumber] = useState<bigint>(0n);
  const [blockTimestamp, setBlockTimestamp] = useState<bigint>(0n);
  const [gameKeyBalance, setGameKeyBalance] = useState<bigint>(0n);
  const [duels, setDuels] = useState<DuelView[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [txHistory, setTxHistory] = useState<TxRecord[]>([]);
  const [lastConfirmMs, setLastConfirmMs] = useState<number | null>(null);
  const [lastRoundResult, setLastRoundResult] = useState<LastRoundResult | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshingFullRef = useRef(false);
  const refreshingDuelRef = useRef(false);
  const txInFlightRef = useRef(false);

  const refreshState = useCallback(async () => {
    if (refreshingFullRef.current) return;
    refreshingFullRef.current = true;
    try {
      const [block, balance, nextIdRaw, playersRaw] = await Promise.all([
        publicClient.getBlock({ blockTag: "latest" }),
        publicClient.getBalance({ address: gameKey.account.address }),
        publicClient.readContract({
          address: FLASH_DUEL_ADDRESS,
          abi: FLASH_DUEL_ABI,
          functionName: "nextDuelId",
        }),
        publicClient.readContract({
          address: FLASH_DUEL_ADDRESS,
          abi: FLASH_DUEL_ABI,
          functionName: "getPlayers",
        }),
      ]);

      setBlockNumber(block.number);
      setBlockTimestamp(block.timestamp);
      setGameKeyBalance(balance);

      const nextId = nextIdRaw as bigint;
      const totalDuels = nextId > 1n ? nextId - 1n : 0n;
      const maxFetch = 15n;
      const startId = totalDuels > maxFetch ? totalDuels - maxFetch + 1n : 1n;

      const duelIds: bigint[] = [];
      for (let i = totalDuels; i >= startId && i >= 1n; i--) {
        duelIds.push(i);
      }

      const [duelTuples, trophyValues] = await Promise.all([
        Promise.all(
          duelIds.map((id) =>
            publicClient.readContract({
              address: FLASH_DUEL_ADDRESS,
              abi: FLASH_DUEL_ABI,
              functionName: "duels",
              args: [id],
            })
          )
        ),
        Promise.all(
          (playersRaw as Address[]).map((addr) =>
            publicClient.readContract({
              address: FLASH_DUEL_ADDRESS,
              abi: FLASH_DUEL_ABI,
              functionName: "trophies",
              args: [addr],
            })
          )
        ),
      ]);

      const parsedDuels: DuelView[] = duelTuples.map((raw, idx) =>
        parseDuelTuple(
          duelIds[idx],
          raw as readonly [Address, Address, number, number, number, bigint, bigint, number]
        )
      );
      setDuels(parsedDuels);

      const players = playersRaw as Address[];
      const entries: LeaderboardEntry[] = players
        .map((address, i) => ({
          address,
          trophies: Number(trophyValues[i] as bigint),
        }))
        .sort((a, b) => b.trophies - a.trophies);
      setLeaderboard(entries);
    } catch (err) {
      console.error("refreshState error:", err);
    } finally {
      refreshingFullRef.current = false;
    }
  }, [gameKey.account.address]);

  // Lightweight fast poll ONLY when inside an active duel (2 calls: latest block + current duel)
  const refreshActiveDuel = useCallback(async (duelId: bigint) => {
    if (refreshingDuelRef.current) return;
    refreshingDuelRef.current = true;
    try {
      const [block, rawDuel] = await Promise.all([
        publicClient.getBlock({ blockTag: "latest" }),
        publicClient.readContract({
          address: FLASH_DUEL_ADDRESS,
          abi: FLASH_DUEL_ABI,
          functionName: "duels",
          args: [duelId],
        }),
      ]);

      setBlockNumber(block.number);
      setBlockTimestamp(block.timestamp);

      const updated = parseDuelTuple(
        duelId,
        rawDuel as readonly [Address, Address, number, number, number, bigint, bigint, number]
      );
      setDuels((prev) => {
        const exists = prev.some((d) => d.id === duelId);
        if (!exists) return [updated, ...prev];
        return prev.map((d) => (d.id === duelId ? updated : d));
      });
    } catch (err) {
      console.error("refreshActiveDuel error:", err);
    } finally {
      refreshingDuelRef.current = false;
    }
  }, []);

  // Relaxed lobby/leaderboard/balance polling (2.5s in lobby, 3s while in duel)
  useEffect(() => {
    refreshState();
    const intervalMs = selectedDuelId !== null ? 3000 : 2500;
    const timer = setInterval(() => {
      refreshState();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [refreshState, selectedDuelId]);

  // Fast block + duel polling ONLY while inside a duel screen
  useEffect(() => {
    if (selectedDuelId === null) return;
    refreshActiveDuel(selectedDuelId);
    const timer = setInterval(() => {
      refreshActiveDuel(selectedDuelId);
    }, 500);
    return () => clearInterval(timer);
  }, [refreshActiveDuel, selectedDuelId]);

  const trophiesByAddress = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of leaderboard) {
      map.set(entry.address.toLowerCase(), entry.trophies);
    }
    return map;
  }, [leaderboard]);

  const parseReceiptDetails = useCallback(
    (receipt: TransactionReceipt, confirmMs: number): string | undefined => {
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== FLASH_DUEL_ADDRESS.toLowerCase()) continue;
        try {
          const decoded = decodeEventLog({
            abi: FLASH_DUEL_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "RoundResolved") {
            const args = decoded.args as unknown as {
              duelId: bigint;
              roundNumber: number;
              shooter: Address;
              roundWinner: Address;
              isFoul: boolean;
              shotBlock: bigint;
              signalBlock: bigint;
            };
            setLastRoundResult({
              duelId: args.duelId,
              roundNumber: Number(args.roundNumber),
              shooter: args.shooter,
              roundWinner: args.roundWinner,
              isFoul: args.isFoul,
              shotBlock: args.shotBlock,
              signalBlock: args.signalBlock,
              txHash: receipt.transactionHash,
              confirmMs,
            });
            return args.isFoul
              ? `FOUL at block #${args.shotBlock} (signal #${args.signalBlock})`
              : `VALID SHOT at block #${args.shotBlock}`;
          }
          if (decoded.eventName === "DuelEnded") {
            return "Duel settled — 0.02 MON paid out";
          }
        } catch {
          // ignore non-matching logs
        }
      }
      return undefined;
    },
    []
  );

  const sendGameTx = useCallback(
    async (
      action: string,
      functionName: keyof typeof GAS_LIMITS,
      args: readonly unknown[] = [],
      value?: bigint,
      duelId?: bigint
    ): Promise<TransactionReceipt | null> => {
      if (txInFlightRef.current) return null;
      txInFlightRef.current = true;
      setErrorMsg(null);
      setPendingAction(action);
      try {
        // Preflight check + exact gas estimation (+15% buffer) for all non-shoot
        // actions so we never waste gas on reverts or overpay Monad's gasLimit fee.
        // Skipped on shoot() to preserve reflex reaction speed.
        let gasLimit: bigint = GAS_LIMITS[functionName];
        if (functionName !== "shoot") {
          const estimated = await publicClient.estimateContractGas({
            address: FLASH_DUEL_ADDRESS,
            abi: FLASH_DUEL_ABI,
            functionName,
            args,
            value,
            account: gameKey.account,
          });
          gasLimit = (estimated * 115n) / 100n;
        }

        const t0 = performance.now();
        const hash = await gameKey.walletClient.writeContract({
          address: FLASH_DUEL_ADDRESS,
          abi: FLASH_DUEL_ABI,
          functionName,
          args,
          value,
          gas: gasLimit,
          account: gameKey.account,
          chain: monadTestnet,
        });

        const receipt = await publicClient.waitForTransactionReceipt({
          hash,
          pollingInterval: 250,
        });

        const confirmMs = Math.round(performance.now() - t0);
        setLastConfirmMs(confirmMs);

        const detail = parseReceiptDetails(receipt, confirmMs);

        setTxHistory((prev) => [
          {
            id: `${hash}-${Date.now()}`,
            duelId,
            action,
            hash,
            confirmMs,
            blockNumber: receipt.blockNumber,
            detail,
          },
          ...prev.slice(0, 29),
        ]);

        await refreshState();
        return receipt;
      } catch (err: unknown) {
        const e = err as { shortMessage?: string; details?: string; message?: string };
        const base = e?.shortMessage || (err instanceof Error ? err.message.split("\n")[0] : String(err));
        const detail = e?.details && !base.includes(e.details) ? ` (${e.details})` : "";
        setErrorMsg(`${action} failed: ${(base + detail).slice(0, 220)}`);
        return null;
      } finally {
        txInFlightRef.current = false;
        setPendingAction(null);
      }
    },
    [gameKey, parseReceiptDetails, refreshState]
  );

  const createDuel = useCallback(async () => {
    const receipt = await sendGameTx("Create Duel", "createDuel", [], ENTRY_FEE_WEI);
    if (!receipt) return null;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== FLASH_DUEL_ADDRESS.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({
          abi: FLASH_DUEL_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === "DuelCreated") {
          const args = decoded.args as unknown as { duelId: bigint };
          return args.duelId;
        }
      } catch {
        // ignore
      }
    }
    return null;
  }, [sendGameTx]);

  const cancelDuel = useCallback(
    (id: bigint) => sendGameTx("Cancel Duel", "cancelDuel", [id], undefined, id),
    [sendGameTx]
  );

  const joinDuel = useCallback(
    (id: bigint) => sendGameTx("Join Duel", "joinDuel", [id], ENTRY_FEE_WEI, id),
    [sendGameTx]
  );

  const startRound = useCallback(
    (id: bigint) => sendGameTx("Start Round", "startRound", [id], undefined, id),
    [sendGameTx]
  );

  const shoot = useCallback(
    (id: bigint) => sendGameTx("Shoot", "shoot", [id], undefined, id),
    [sendGameTx]
  );

  const voidRound = useCallback(
    (id: bigint) => sendGameTx("Void Round", "voidRound", [id], undefined, id),
    [sendGameTx]
  );

  const claimAbandoned = useCallback(
    (id: bigint) => sendGameTx("Claim Abandoned", "claimAbandoned", [id], undefined, id),
    [sendGameTx]
  );

  return {
    blockNumber,
    blockTimestamp,
    gameKeyBalance,
    duels,
    leaderboard,
    trophiesByAddress,
    txHistory,
    lastConfirmMs,
    lastRoundResult,
    pendingAction,
    errorMsg,
    clearError: () => setErrorMsg(null),
    refreshState,
    createDuel,
    cancelDuel,
    joinDuel,
    startRound,
    shoot,
    voidRound,
    claimAbandoned,
  };
}
