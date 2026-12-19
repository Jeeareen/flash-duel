import { useEffect } from "react";
import type { Address } from "viem";
import {
  ABANDON_TIMEOUT_SECONDS,
  explorerTxUrl,
  getLeague,
  ROUND_TIMEOUT_BLOCKS,
  shortAddr,
} from "../config/monad";
import type { DuelView, LastRoundResult, TxRecord } from "../hooks/useFlashDuel";

interface DuelArenaProps {
  duel: DuelView;
  myAddress: Address;
  blockNumber: bigint;
  blockTimestamp: bigint;
  trophiesByAddress: Map<string, number>;
  txHistory: TxRecord[];
  lastRoundResult: LastRoundResult | null;
  pendingAction: string | null;
  onBack: () => void;
  onCancelDuel: (id: bigint) => void;
  onStartRound: (id: bigint) => void;
  onShoot: (id: bigint) => void;
  onVoidRound: (id: bigint) => void;
  onClaimAbandoned: (id: bigint) => void;
}

export function DuelArena({
  duel,
  myAddress,
  blockNumber,
  blockTimestamp,
  trophiesByAddress,
  txHistory,
  lastRoundResult,
  pendingAction,
  onBack,
  onCancelDuel,
  onStartRound,
  onShoot,
  onVoidRound,
  onClaimAbandoned,
}: DuelArenaProps) {
  const meLower = myAddress.toLowerCase();
  const isPlayerA = duel.playerA.toLowerCase() === meLower;
  const isPlayerB = duel.playerB.toLowerCase() === meLower;
  const isParticipant = isPlayerA || isPlayerB;

  const roundActive = duel.status === 2 && duel.signalBlock > 0n;
  const signalLive = roundActive && blockNumber >= duel.signalBlock;
  const roundTimedOut = roundActive && blockNumber > duel.signalBlock + ROUND_TIMEOUT_BLOCKS;
  const blocksUntilSignal = roundActive && blockNumber < duel.signalBlock ? duel.signalBlock - blockNumber : 0n;

  const idleSeconds =
    duel.status === 2 && blockTimestamp > duel.lastActionAt
      ? blockTimestamp - duel.lastActionAt
      : 0n;
  const canClaimAbandoned = duel.status === 2 && isParticipant && idleSeconds >= ABANDON_TIMEOUT_SECONDS;

  const trophiesA = trophiesByAddress.get(duel.playerA.toLowerCase()) ?? 0;
  const trophiesB = trophiesByAddress.get(duel.playerB.toLowerCase()) ?? 0;
  const leagueA = getLeague(trophiesA);
  const leagueB = getLeague(trophiesB);

  const duelTxs = txHistory.filter((t) => t.duelId === duel.id);

  // Spacebar shortcut to fire during an active round
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && roundActive && !roundTimedOut && isParticipant && !pendingAction) {
        e.preventDefault();
        onShoot(duel.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [duel.id, isParticipant, onShoot, pendingAction, roundActive, roundTimedOut]);

  let stageClass = "stage-idle";
  let stageHeadline = "WAITING TO START ROUND";
  let stageSub = "Either player can click Start Round.";

  if (duel.status === 1) {
    stageClass = "stage-idle";
    stageHeadline = "WAITING FOR OPPONENT";
    stageSub = "Share Duel #" + duel.id.toString() + " or open a second window to join.";
  } else if (duel.status === 3) {
    stageClass = "stage-idle";
    stageHeadline = "DUEL CANCELLED";
    stageSub = "0.01 MON entry fee was refunded to creator.";
  } else if (duel.status === 4) {
    const winner = duel.winsA >= 2 ? duel.playerA : duel.playerB;
    const iWon = winner.toLowerCase() === meLower;
    stageClass = iWon ? "stage-win" : "stage-finished";
    stageHeadline = iWon ? "YOU WON 0.02 MON!" : `DUEL FINISHED — ${shortAddr(winner)} WON`;
    stageSub = "0.02 MON pot settled automatically on-chain.";
  } else if (roundTimedOut) {
    stageClass = "stage-timeout";
    stageHeadline = "ROUND TIMED OUT";
    stageSub = "No shot within 40 blocks. Void the round to restart.";
  } else if (signalLive) {
    stageClass = "stage-fire";
    stageHeadline = "FIRE! SHOOT NOW!";
    stageSub = "Click SHOOT or press SPACEBAR immediately!";
  } else if (roundActive) {
    stageClass = "stage-ready";
    stageHeadline = "READY...";
    stageSub = `Hold your fire! Shooting before signal block is a FOUL (${blocksUntilSignal.toString()} blocks left).`;
  }

  return (
    <div className="arena-wrap">
      <div className="arena-topbar">
        <button className="btn btn-secondary" onClick={onBack}>
          ← Back to Lobby
        </button>
        <div className="arena-meta">
          <strong>Duel #{duel.id.toString()}</strong>
          <span>·</span>
          <span>Active Pot: <strong>{duel.status === 1 ? "0.01 MON" : "0.02 MON"}</strong></span>
          <span>·</span>
          <span>Round {duel.roundNumber} (Best of 3)</span>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="scoreboard">
        <div className={`player-box ${isPlayerA ? "player-me" : ""}`}>
          <div className="player-label">Player A {isPlayerA && "(You)"}</div>
          <code className="player-addr">{shortAddr(duel.playerA)}</code>
          <span className={`league-badge ${leagueA.badgeClass}`}>
            {trophiesA} 🏆 {leagueA.name}
          </span>
          <div className="score-num">{duel.winsA}</div>
        </div>

        <div className="vs-divider">VS</div>

        <div className={`player-box ${isPlayerB ? "player-me" : ""}`}>
          <div className="player-label">Player B {isPlayerB && "(You)"}</div>
          <code className="player-addr">
            {duel.playerB === "0x0000000000000000000000000000000000000000"
              ? "Waiting..."
              : shortAddr(duel.playerB)}
          </code>
          {duel.playerB !== "0x0000000000000000000000000000000000000000" && (
            <span className={`league-badge ${leagueB.badgeClass}`}>
              {trophiesB} 🏆 {leagueB.name}
            </span>
          )}
          <div className="score-num">{duel.winsB}</div>
        </div>
      </div>

      {/* Block telemetry */}
      <div className="block-bar">
        <div>
          Current Block: <strong>#{blockNumber.toString()}</strong>
        </div>
        <div>
          Signal Block:{" "}
          <strong>{duel.signalBlock > 0n ? `#${duel.signalBlock.toString()}` : "—"}</strong>
        </div>
        {duel.status === 2 && (
          <div>
            Idle: <strong>{idleSeconds.toString()}s</strong> / {ABANDON_TIMEOUT_SECONDS.toString()}s
          </div>
        )}
      </div>

      {/* Main Signal Stage */}
      <div className={`signal-stage ${stageClass}`}>
        <div className="stage-headline">{stageHeadline}</div>
        <p className="stage-sub">{stageSub}</p>

        <div className="stage-actions">
          {duel.status === 1 && isPlayerA && (
            <button
              className="btn btn-danger"
              disabled={!!pendingAction}
              onClick={() => onCancelDuel(duel.id)}
            >
              {pendingAction === "Cancel Duel" ? "Cancelling..." : "Cancel Duel & Refund 0.01 MON"}
            </button>
          )}

          {duel.status === 2 && isParticipant && !roundActive && (
            <button
              className="btn btn-primary btn-lg"
              disabled={!!pendingAction}
              onClick={() => onStartRound(duel.id)}
            >
              {pendingAction === "Start Round" ? "Starting..." : "Start Next Round"}
            </button>
          )}

          {roundActive && !roundTimedOut && isParticipant && (
            <button
              className={`btn btn-shoot ${signalLive ? "btn-shoot-live" : "btn-shoot-early"}`}
              disabled={!!pendingAction}
              onClick={() => onShoot(duel.id)}
            >
              {pendingAction === "Shoot"
                ? "Firing..."
                : signalLive
                  ? "SHOOT! (SPACE)"
                  : "SHOOT (WARNING: EARLY = FOUL)"}
            </button>
          )}

          {roundTimedOut && isParticipant && (
            <button
              className="btn btn-secondary btn-lg"
              disabled={!!pendingAction}
              onClick={() => onVoidRound(duel.id)}
            >
              {pendingAction === "Void Round" ? "Voiding..." : "Void Timed-Out Round"}
            </button>
          )}

          {canClaimAbandoned && (
            <button
              className="btn btn-danger"
              disabled={!!pendingAction}
              onClick={() => onClaimAbandoned(duel.id)}
            >
              {pendingAction === "Claim Abandoned"
                ? "Claiming..."
                : "Claim Abandoned Win (0.02 MON)"}
            </button>
          )}
        </div>
      </div>

      {/* Last Round Result Banner */}
      {lastRoundResult && lastRoundResult.duelId === duel.id && (
        <div className={`result-banner ${lastRoundResult.isFoul ? "result-foul" : "result-valid"}`}>
          <div>
            <strong>
              Round {lastRoundResult.roundNumber}:{" "}
              {lastRoundResult.isFoul ? "FOUL (Early Shot!)" : "VALID SHOT!"}
            </strong>{" "}
            — Shooter <code>{shortAddr(lastRoundResult.shooter)}</code> at block{" "}
            <code>#{lastRoundResult.shotBlock.toString()}</code> (signal{" "}
            <code>#{lastRoundResult.signalBlock.toString()}</code>) → Point to{" "}
            <code>{shortAddr(lastRoundResult.roundWinner)}</code>
          </div>
          <div className="result-links">
            <span className="confirm-badge">Confirmed in {lastRoundResult.confirmMs} ms</span>
            <a href={explorerTxUrl(lastRoundResult.txHash)} target="_blank" rel="noreferrer">
              View Tx ↗
            </a>
          </div>
        </div>
      )}

      {/* Duel Transaction Log */}
      {duelTxs.length > 0 && (
        <div className="card tx-card">
          <h3>Your Duel Transactions (Monad Testnet)</h3>
          <ul className="tx-list">
            {duelTxs.map((tx) => (
              <li key={tx.id}>
                <span>
                  <strong>{tx.action}</strong> {tx.detail ? `· ${tx.detail}` : ""} (block #
                  {tx.blockNumber.toString()})
                </span>
                <span className="tx-right">
                  <span className="confirm-badge">{tx.confirmMs} ms</span>
                  <a href={explorerTxUrl(tx.hash)} target="_blank" rel="noreferrer">
                    {tx.hash.slice(0, 10)}... ↗
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
