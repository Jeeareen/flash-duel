import { useEffect, useState } from "react";
import { formatEther } from "viem";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSendTransaction,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import {
  explorerAddressUrl,
  FLASH_DUEL_ABI,
  FLASH_DUEL_ADDRESS,
  FUND_AMOUNT_WEI,
  monadTestnet,
  shortAddr,
} from "./config/monad";
import { loadOrCreateGameKey, resetGameKey, type GameKeyState } from "./lib/gameKey";
import { setSoundMuted } from "./lib/sound";
import { publicClient, useFlashDuel } from "./hooks/useFlashDuel";
import { Lobby } from "./components/Lobby";
import { DuelArena } from "./components/DuelArena";
import { Emblem, Icon } from "./components/Icons";

const mutedButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-dust hover:bg-[#ffffff0d] hover:text-cream disabled:opacity-45";
const panel = "rounded-xl border border-line bg-surface";

export function App() {
  const [gameKey, setGameKey] = useState<GameKeyState>(() => loadOrCreateGameKey());
  const [selectedDuelId, setSelectedDuelId] = useState<bigint | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [notice, setNotice] = useState("");
  const [isDistributing, setIsDistributing] = useState(false);

  const { address: walletAddress, chainId, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const { sendTransaction, isPending: isFunding, isSuccess: fundSuccess } = useSendTransaction();
  const { writeContractAsync } = useWriteContract();

  const wrongNetwork = isConnected && chainId !== monadTestnet.id;

  useEffect(() => {
    ["/duel-arena.webp", "/duel-ready.jpg", "/duel-draw.jpg"].forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const {
    blockNumber,
    blockTimestamp,
    gameKeyBalance,
    contractOwner,
    currentSeason,
    seasonEndTime,
    weeklyPrizePool,
    duels,
    leaderboard,
    trophiesByAddress,
    txHistory,
    lastConfirmMs,
    lastRoundResult,
    pendingAction,
    errorMsg,
    clearError,
    refreshState,
    createDuel,
    cancelDuel,
    joinDuel,
    startRound,
    resolveReadyTimeout,
    shoot,
    voidRound,
    claimAbandoned,
  } = useFlashDuel(gameKey, selectedDuelId);

  const isOwnerConnected = Boolean(
    isConnected &&
      !wrongNetwork &&
      walletAddress &&
      contractOwner &&
      walletAddress.toLowerCase() === contractOwner.toLowerCase()
  );

  useEffect(() => {
    if (fundSuccess) {
      setNotice("Sent +0.25 MON to your browser Game Key.");
      const t = setTimeout(() => refreshState(), 1200);
      return () => clearTimeout(t);
    }
  }, [fundSuccess, refreshState]);

  const selectedDuel =
    selectedDuelId !== null ? duels.find((d) => d.id === selectedDuelId) ?? null : null;

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundMuted(!next);
  };

  const handleCreateDuel = async () => {
    const newId = await createDuel();
    if (newId !== null) {
      setSelectedDuelId(newId);
    }
  };

  const handleJoinDuel = async (id: bigint) => {
    const receipt = await joinDuel(id);
    if (receipt) {
      setSelectedDuelId(id);
    }
  };

  const handleFundGameKey = () => {
    sendTransaction({
      to: gameKey.account.address,
      value: FUND_AMOUNT_WEI,
      chainId: monadTestnet.id,
    });
  };

  const handleDistributeSeason = async () => {
    if (!isOwnerConnected || isDistributing) return;
    setIsDistributing(true);
    try {
      const hash = await writeContractAsync({
        address: FLASH_DUEL_ADDRESS,
        abi: FLASH_DUEL_ABI,
        functionName: "distributeSeasonRewards",
        chainId: monadTestnet.id,
      });
      await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 250 });
      await refreshState();
      setNotice(`Season #${currentSeason} rewards distributed to Top 3! New season started.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message.split("\n")[0] : String(err);
      setNotice(`Season distribution failed: ${msg.slice(0, 120)}`);
    } finally {
      setIsDistributing(false);
    }
  };

  const handleCopyGameKeyAddress = async () => {
    try {
      await navigator.clipboard.writeText(gameKey.account.address);
      setNotice(`Copied Game Key: ${shortAddr(gameKey.account.address)}`);
    } catch {
      setNotice(`Game Key: ${gameKey.account.address}`);
    }
  };

  const handleResetGameKey = () => {
    if (
      gameKeyBalance > 0n &&
      !window.confirm("This replaces the current browser Game Key in this tab. Continue?")
    ) {
      return;
    }
    setGameKey(resetGameKey());
    setSelectedDuelId(null);
    setNotice("Generated a fresh testnet Game Key for this tab.");
  };

  return (
    <div className="min-h-screen">
      <header className="relative z-20 border-b border-line bg-[#13110f]">
        <div className="mx-auto flex max-w-[1352px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 sm:px-8">
          <button
            type="button"
            aria-label="Flash Duel main menu"
            className="flex min-h-12 items-center gap-2.5 rounded-md text-cream hover:text-gold [&_svg]:h-9 [&_svg]:w-9"
            onClick={() => setSelectedDuelId(null)}
          >
            <Emblem />
            <span className="font-west text-lg leading-none tracking-wide sm:text-xl">
              FLASH DUEL
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-1 sm:gap-3">
            <span className="inline-flex items-center gap-2 pr-1 text-sm font-semibold text-lilac">
              <span aria-hidden="true" className="h-2 w-2 rotate-45 rounded-[2px] bg-[#a08cfb]" />
              Monad<span className="hidden sm:inline"> Testnet</span>
              <span className="hidden font-mono text-xs text-dust md:inline">
                #{blockNumber.toString()}
              </span>
            </span>

            {lastConfirmMs !== null && (
              <span className="hidden font-mono text-xs text-emerald-ink sm:inline">
                ⚡ {lastConfirmMs} ms
              </span>
            )}

            <details
              className="sm:relative"
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !event.currentTarget.open) return;
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }}
            >
              <summary
                className={`${mutedButton} cursor-pointer list-none border border-line [&::-webkit-details-marker]:hidden`}
              >
                <Icon name="wallet" size={16} />
                <span>{gameKey.label ?? "Game Key"}</span>
                <span className="font-mono text-xs text-gold">
                  {Number(formatEther(gameKeyBalance)).toFixed(3)} MON
                </span>
                <span
                  aria-hidden="true"
                  className="ml-0.5 h-1.5 w-1.5 rotate-45 border-r border-b border-current"
                />
              </summary>

              <div
                className={`${panel} absolute end-4 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] p-3 shadow-xl sm:end-0`}
              >
                <p className="px-2 pt-1 pb-2 text-xs text-dust">
                  Testnet burner key · zero pop-ups
                </p>
                <p className="px-2 font-mono text-sm font-semibold text-gold">
                  {Number(formatEther(gameKeyBalance)).toFixed(4)} MON
                </p>

                <button
                  type="button"
                  className={`${mutedButton} mt-1 w-full justify-start`}
                  onClick={handleCopyGameKeyAddress}
                >
                  <span className="font-mono text-xs">{shortAddr(gameKey.account.address)}</span>
                  <Icon name="copy" size={14} />
                </button>

                {isConnected && !wrongNetwork ? (
                  <button
                    type="button"
                    disabled={isFunding}
                    className={`${mutedButton} w-full justify-start text-gold`}
                    onClick={handleFundGameKey}
                  >
                    <Icon name="bolt" size={15} />
                    {isFunding ? "Funding…" : "Fund Game Key (+0.25 MON)"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${mutedButton} w-full justify-start text-gold`}
                    onClick={() => connectors[0] && connect({ connector: connectors[0] })}
                  >
                    <Icon name="wallet" size={15} />
                    Connect wallet to fund
                  </button>
                )}

                {isConnected && (
                  <button
                    type="button"
                    className={`${mutedButton} w-full justify-start`}
                    onClick={() => disconnect()}
                    title={walletAddress}
                  >
                    Disconnect ({shortAddr(walletAddress!)})
                  </button>
                )}

                <button
                  type="button"
                  className={`${mutedButton} w-full justify-start text-xs`}
                  onClick={handleResetGameKey}
                >
                  Generate new burner key
                </button>
              </div>
            </details>

            <button
              type="button"
              className={`${mutedButton} w-11 px-0`}
              aria-label="Sound"
              aria-pressed={soundOn}
              onClick={handleToggleSound}
            >
              <Icon name={soundOn ? "sound" : "mute"} size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1352px] px-4 pt-5 sm:px-8 sm:pt-7">
        {wrongNetwork && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/60 bg-[#2a1f10] px-4 py-3 text-sm text-cream">
            <span>
              Wrong wallet network (chainId {chainId}). Switch to{" "}
              <strong>Monad Testnet (10143)</strong>.
            </span>
            <button
              type="button"
              className="gold-button rounded-md px-3.5 py-1.5 text-xs font-bold"
              onClick={() => switchChain({ chainId: monadTestnet.id })}
            >
              Switch to Monad Testnet
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/60 bg-[#2a1212] px-4 py-3 text-sm text-red-100">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="text-xs font-semibold text-red-200 underline"
              onClick={clearError}
            >
              Dismiss
            </button>
          </div>
        )}

        {selectedDuel ? (
          <DuelArena
            duel={selectedDuel}
            myAddress={gameKey.account.address}
            blockNumber={blockNumber}
            blockTimestamp={blockTimestamp}
            trophiesByAddress={trophiesByAddress}
            txHistory={txHistory}
            lastConfirmMs={lastConfirmMs}
            lastRoundResult={lastRoundResult}
            pendingAction={pendingAction}
            onBack={() => setSelectedDuelId(null)}
            onCancelDuel={cancelDuel}
            onStartRound={startRound}
            onResolveReadyTimeout={resolveReadyTimeout}
            onShoot={shoot}
            onVoidRound={voidRound}
            onClaimAbandoned={claimAbandoned}
          />
        ) : (
          <Lobby
            myAddress={gameKey.account.address}
            myBalance={gameKeyBalance}
            currentSeason={currentSeason}
            seasonEndTime={seasonEndTime}
            weeklyPrizePool={weeklyPrizePool}
            isOwnerConnected={isOwnerConnected}
            isDistributing={isDistributing}
            duels={duels}
            leaderboard={leaderboard}
            trophiesByAddress={trophiesByAddress}
            pendingAction={pendingAction}
            onCreateDuel={handleCreateDuel}
            onCancelDuel={cancelDuel}
            onJoinDuel={handleJoinDuel}
            onOpenDuel={(id) => setSelectedDuelId(id)}
            onDistributeSeason={handleDistributeSeason}
          />
        )}

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-4 text-sm text-dust">
          <span>Flash Duel · Built for Monad Testnet (chainId 10143)</span>
          <a
            href={explorerAddressUrl(FLASH_DUEL_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-mono text-lilac hover:underline"
          >
            Contract {shortAddr(FLASH_DUEL_ADDRESS)} <Icon name="external" size={14} />
          </a>
        </footer>
      </main>

      <div
        role="status"
        className={
          notice
            ? `${panel} fixed right-4 bottom-4 z-30 max-w-[calc(100%-2rem)] px-4 py-3 text-sm shadow-xl`
            : "sr-only"
        }
      >
        {notice}
      </div>
    </div>
  );
}

export default App;
