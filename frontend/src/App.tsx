import { useEffect, useState } from "react";
import { formatEther } from "viem";
import { useAccount, useConnect, useDisconnect, useSendTransaction, useSwitchChain } from "wagmi";
import {
  explorerAddressUrl,
  FLASH_DUEL_ADDRESS,
  FUND_AMOUNT_WEI,
  monadTestnet,
  shortAddr,
} from "./config/monad";
import { loadOrCreateGameKey, resetGameKey, type GameKeyState } from "./lib/gameKey";
import { useFlashDuel } from "./hooks/useFlashDuel";
import { Lobby } from "./components/Lobby";
import { DuelArena } from "./components/DuelArena";

export function App() {
  const [gameKey, setGameKey] = useState<GameKeyState>(() => loadOrCreateGameKey());
  const [selectedDuelId, setSelectedDuelId] = useState<bigint | null>(null);
  const [copied, setCopied] = useState(false);

  const { address: walletAddress, chainId, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const { sendTransaction, isPending: isFunding, isSuccess: fundSuccess } = useSendTransaction();

  const wrongNetwork = isConnected && chainId !== monadTestnet.id;

  const {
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
    clearError,
    refreshState,
    createDuel,
    cancelDuel,
    joinDuel,
    startRound,
    shoot,
    voidRound,
    claimAbandoned,
  } = useFlashDuel(gameKey, selectedDuelId);

  useEffect(() => {
    if (fundSuccess) {
      const t = setTimeout(() => refreshState(), 1200);
      return () => clearTimeout(t);
    }
  }, [fundSuccess, refreshState]);

  const selectedDuel =
    selectedDuelId !== null ? duels.find((d) => d.id === selectedDuelId) ?? null : null;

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

  const handleCopyGameKeyAddress = async () => {
    await navigator.clipboard.writeText(gameKey.account.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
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
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">⚡</span>
          <div>
            <h1>Flash Duel</h1>
            <div className="brand-sub">
              1v1 Reflex Escrow on Monad Testnet ·{" "}
              <a href={explorerAddressUrl(FLASH_DUEL_ADDRESS)} target="_blank" rel="noreferrer">
                Contract {shortAddr(FLASH_DUEL_ADDRESS)} ↗
              </a>
            </div>
          </div>
        </div>

        <div className="topbar-right">
          <div className="stat-chip">Block #{blockNumber.toString()}</div>
          {lastConfirmMs !== null && (
            <div className="stat-chip stat-chip-ms">Last Tx: {lastConfirmMs} ms</div>
          )}

          {!isConnected ? (
            <button
              className="btn btn-secondary"
              onClick={() => connectors[0] && connect({ connector: connectors[0] })}
            >
              Connect Wallet (to Fund)
            </button>
          ) : (
            <div className="wallet-pill">
              <code>{shortAddr(walletAddress!)}</code>
              <button className="btn-link" onClick={() => disconnect()}>
                Disconnect
              </button>
            </div>
          )}
        </div>
      </header>

      {wrongNetwork && (
        <div className="banner-warning">
          <span>
            Wrong network detected (chainId {chainId}). Please switch your wallet to{" "}
            <strong>Monad Testnet (10143)</strong>.
          </span>
          <button
            className="btn btn-primary"
            onClick={() => switchChain({ chainId: monadTestnet.id })}
          >
            Switch to Monad Testnet
          </button>
        </div>
      )}

      {/* Browser Game Key Bar */}
      <section className="gamekey-bar">
        <div className="gamekey-info">
          <div className="gamekey-title">
            Browser Game Key (Testnet Burner — Zero Pop-ups)
            {gameKey.label && <span className="label-pill">{gameKey.label}</span>}
          </div>
          <div className="gamekey-details">
            <code>{gameKey.account.address}</code>
            <button className="btn-link" onClick={handleCopyGameKeyAddress}>
              {copied ? "Copied!" : "Copy"}
            </button>
            <span>·</span>
            <span>
              Balance: <strong>{Number(formatEther(gameKeyBalance)).toFixed(4)} MON</strong>
            </span>
          </div>
        </div>

        <div className="gamekey-actions">
          {isConnected && !wrongNetwork ? (
            <button
              className="btn btn-primary"
              disabled={isFunding}
              onClick={handleFundGameKey}
            >
              {isFunding ? "Funding..." : "Fund Game Key (+0.25 MON)"}
            </button>
          ) : (
            <span className="muted small">
              Connect wallet to fund with 1 click, or send testnet MON to this address.
            </span>
          )}
          <button className="btn btn-secondary" onClick={handleResetGameKey}>
            New Key
          </button>
        </div>
      </section>

      {/* Short How-To-Play */}
      <div className="howto-strip">
        <strong>How to play:</strong> 1) Fund your browser Game Key. 2) Create or join a duel
        (0.01 MON entry). 3) Start round → wait on <strong>READY...</strong> → press{" "}
        <strong>SHOOT</strong> (or <strong>Spacebar</strong>) when it flashes green! Shooting early
        is a foul. First to 2 round wins takes the <strong>0.02 MON</strong> pot +{" "}
        <strong>+30 trophies</strong>.
      </div>

      {errorMsg && (
        <div className="banner-error">
          <span>{errorMsg}</span>
          <button className="btn-link" onClick={clearError}>
            Dismiss
          </button>
        </div>
      )}

      <main>
        {selectedDuel ? (
          <DuelArena
            duel={selectedDuel}
            myAddress={gameKey.account.address}
            blockNumber={blockNumber}
            blockTimestamp={blockTimestamp}
            trophiesByAddress={trophiesByAddress}
            txHistory={txHistory}
            lastRoundResult={lastRoundResult}
            pendingAction={pendingAction}
            onBack={() => setSelectedDuelId(null)}
            onCancelDuel={cancelDuel}
            onStartRound={startRound}
            onShoot={shoot}
            onVoidRound={voidRound}
            onClaimAbandoned={claimAbandoned}
          />
        ) : (
          <Lobby
            myAddress={gameKey.account.address}
            myBalance={gameKeyBalance}
            duels={duels}
            leaderboard={leaderboard}
            trophiesByAddress={trophiesByAddress}
            pendingAction={pendingAction}
            onCreateDuel={handleCreateDuel}
            onCancelDuel={cancelDuel}
            onJoinDuel={handleJoinDuel}
            onOpenDuel={(id) => setSelectedDuelId(id)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
