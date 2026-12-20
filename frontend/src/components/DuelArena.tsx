import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import {
  ABANDON_TIMEOUT_SECONDS,
  explorerTxUrl,
  getLeague,
  READY_TIMEOUT_SECONDS,
  ROUND_TIMEOUT_BLOCKS,
  shortAddr,
} from "../config/monad";
import type { DuelView, LastRoundResult, TxRecord } from "../hooks/useFlashDuel";
import {
  playDrawBell,
  playFoulBuzzer,
  playGunshot,
  playReadySequence,
  startMatchBgm,
  stopMatchBgm,
} from "../lib/sound";
import { Icon } from "./Icons";

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

const mutedButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-dust hover:bg-[#ffffff0d] hover:text-cream disabled:opacity-45 disabled:cursor-not-allowed";
const primaryButton =
  "gold-button inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed";
const green = "inline-flex items-center gap-1.5 font-mono text-sm text-emerald-ink";
const panel = "rounded-xl border border-line bg-surface";
const eyebrow = "text-sm font-semibold tracking-[.16em] uppercase";

interface DuelArenaProps {
  duel: DuelView;
  myAddress: Address;
  blockNumber: bigint;
  blockTimestamp: bigint;
  trophiesByAddress: Map<string, number>;
  txHistory: TxRecord[];
  lastConfirmMs: number | null;
  lastRoundResult: LastRoundResult | null;
  pendingAction: string | null;
  onBack: () => void;
  onCancelDuel: (id: bigint) => void;
  onStartRound: (id: bigint) => void;
  onResolveReadyTimeout: (id: bigint) => void;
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
  lastConfirmMs,
  lastRoundResult,
  pendingAction,
  onBack,
  onCancelDuel,
  onStartRound,
  onResolveReadyTimeout,
  onShoot,
  onVoidRound,
  onClaimAbandoned,
}: DuelArenaProps) {
  const meLower = myAddress.toLowerCase();
  const isPlayerA = duel.playerA.toLowerCase() === meLower;
  const isPlayerB = duel.playerB.toLowerCase() === meLower;
  const isParticipant = isPlayerA || isPlayerB;

  const leftIsA = !isPlayerB;
  const leftAddr = leftIsA ? duel.playerA : duel.playerB;
  const rightAddr = leftIsA ? duel.playerB : duel.playerA;
  const leftWins = leftIsA ? duel.winsA : duel.winsB;
  const rightWins = leftIsA ? duel.winsB : duel.winsA;
  const leftReady = leftIsA ? duel.readyA : duel.readyB;
  const rightReady = leftIsA ? duel.readyB : duel.readyA;

  const leftTrophies = trophiesByAddress.get(leftAddr.toLowerCase()) ?? 0;
  const rightTrophies =
    rightAddr !== ZERO_ADDR ? (trophiesByAddress.get(rightAddr.toLowerCase()) ?? 0) : 0;
  const leftLeague = getLeague(leftTrophies);
  const rightLeague = getLeague(rightTrophies);

  const roundActive = duel.status === 2 && duel.signalBlock > 0n;
  const signalLive = roundActive && blockNumber >= duel.signalBlock;
  const roundTimedOut = roundActive && blockNumber > duel.signalBlock + ROUND_TIMEOUT_BLOCKS;
  const blocksUntilSignal =
    roundActive && blockNumber < duel.signalBlock ? duel.signalBlock - blockNumber : 0n;

  const idleSeconds =
    duel.status === 2 && blockTimestamp > duel.lastActionAt
      ? blockTimestamp - duel.lastActionAt
      : 0n;
  const readyTimeLeft =
    duel.status === 2 && !roundActive
      ? Math.max(0, Number(READY_TIMEOUT_SECONDS) - Number(idleSeconds))
      : 0;
  const readyExpired = duel.status === 2 && !roundActive && idleSeconds > READY_TIMEOUT_SECONDS;
  const canClaimAbandoned =
    duel.status === 2 && roundActive && isParticipant && idleSeconds >= ABANDON_TIMEOUT_SECONDS;

  const duelTxs = txHistory.filter((t) => t.duelId === duel.id);
  const roundResultForDuel =
    lastRoundResult && lastRoundResult.duelId === duel.id ? lastRoundResult : null;

  const [leftDrawn, setLeftDrawn] = useState(false);
  const [rightDrawn, setRightDrawn] = useState(false);
  const [muzzleFlashSide, setMuzzleFlashSide] = useState<"left" | "right" | null>(null);
  const [shaking, setShaking] = useState(false);
  const [foulSide, setFoulSide] = useState<"left" | "right" | null>(null);
  const [recentNote, setRecentNote] = useState<string>("");
  const [lastRoundOutcome, setLastRoundOutcome] = useState<
    "won" | "lost" | "foul_won" | "foul_lost" | null
  >(null);

  const prevSignalLiveRef = useRef(false);
  const prevSignalBlockRef = useRef(duel.signalBlock);
  const prevLeftWinsRef = useRef(leftWins);
  const prevRightWinsRef = useRef(rightWins);
  const prevStatusRef = useRef(duel.status);
  const handledResultTxRef = useRef<string | null>(null);
  const roundShotPlayedRef = useRef<number>(-1);
  const roundJamPlayedRef = useRef<number>(-1);

  const playFirstShotOfRound = useCallback((roundNum: number) => {
    if (roundShotPlayedRef.current === roundNum) return;
    roundShotPlayedRef.current = roundNum;
    playGunshot();
  }, []);

  const playJamOnce = useCallback((roundNum: number) => {
    if (roundJamPlayedRef.current === roundNum) return;
    roundJamPlayedRef.current = roundNum;
    playFoulBuzzer();
  }, []);

  // Loop BGM while the duel is Active; stop when finished/cancelled or leaving arena
  useEffect(() => {
    if (duel.status === 2) {
      startMatchBgm();
    } else {
      stopMatchBgm();
    }
    return () => stopMatchBgm();
  }, [duel.status]);

  const triggerShake = useCallback(() => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    setTimeout(() => setShaking(false), 380);
  }, []);

  const triggerMuzzleFlash = useCallback((side: "left" | "right") => {
    setMuzzleFlashSide(side);
    setTimeout(() => setMuzzleFlashSide((curr) => (curr === side ? null : curr)), 260);
  }, []);

  useEffect(() => {
    if (duel.signalBlock > 0n && prevSignalBlockRef.current === 0n) {
      setLeftDrawn(false);
      setRightDrawn(false);
      setFoulSide(null);
      setRecentNote("");
      setLastRoundOutcome(null);
      roundShotPlayedRef.current = -1;
      roundJamPlayedRef.current = -1;
      startMatchBgm();
    }
    prevSignalBlockRef.current = duel.signalBlock;
  }, [duel.signalBlock]);

  useEffect(() => {
    if (signalLive && !prevSignalLiveRef.current) {
      playDrawBell();
    }
    prevSignalLiveRef.current = signalLive;
  }, [signalLive]);

  useEffect(() => {
    if (!roundResultForDuel) return;
    if (handledResultTxRef.current === roundResultForDuel.txHash) return;
    handledResultTxRef.current = roundResultForDuel.txHash;

    const shooterIsLeft = roundResultForDuel.shooter.toLowerCase() === leftAddr.toLowerCase();
    const winnerIsLeft = roundResultForDuel.roundWinner.toLowerCase() === leftAddr.toLowerCase();

    if (shooterIsLeft) setLeftDrawn(true);
    else setRightDrawn(true);

    if (roundResultForDuel.isFoul) {
      setFoulSide(shooterIsLeft ? "left" : "right");
      setLastRoundOutcome(winnerIsLeft ? "foul_won" : "foul_lost");
      playJamOnce(roundResultForDuel.roundNumber);
      triggerShake();
      setRecentNote(
        shooterIsLeft
          ? `False start at block #${roundResultForDuel.shotBlock}. Wait for the draw signal.`
          : `Opponent fired early at block #${roundResultForDuel.shotBlock}. Point to you.`
      );
    } else {
      setFoulSide(null);
      setLastRoundOutcome(winnerIsLeft ? "won" : "lost");
      if (shooterIsLeft) {
        triggerMuzzleFlash("left");
        playFirstShotOfRound(roundResultForDuel.roundNumber);
      }
      setRecentNote(
        winnerIsLeft
          ? `You fired first at block #${roundResultForDuel.shotBlock} (${roundResultForDuel.confirmMs} ms).`
          : `Opponent fired first at block #${roundResultForDuel.shotBlock}.`
      );
    }
  }, [roundResultForDuel, leftAddr, playFirstShotOfRound, playJamOnce, triggerMuzzleFlash, triggerShake]);

  useEffect(() => {
    const leftIncreased = leftWins > prevLeftWinsRef.current;
    const rightIncreased = rightWins > prevRightWinsRef.current;

    if (rightIncreased && !leftIncreased && !leftDrawn) {
      setRightDrawn(true);
      setLastRoundOutcome("lost");
      triggerMuzzleFlash("right");
      playFirstShotOfRound(duel.roundNumber);
      triggerShake();
      setRecentNote((prev) => prev || `Opponent fired first. Score ${leftWins}–${rightWins}.`);
    } else if (leftIncreased && !rightIncreased && !leftDrawn) {
      setRightDrawn(true);
      setFoulSide("right");
      setLastRoundOutcome("foul_won");
      playJamOnce(duel.roundNumber);
      triggerShake();
      setRecentNote((prev) => prev || `Opponent fouled early. Score ${leftWins}–${rightWins}.`);
    }

    prevLeftWinsRef.current = leftWins;
    prevRightWinsRef.current = rightWins;
  }, [leftWins, rightWins, leftDrawn, duel.roundNumber, playFirstShotOfRound, playJamOnce, triggerMuzzleFlash, triggerShake]);

  useEffect(() => {
    if (duel.status === 4 && prevStatusRef.current !== 4) {
      const wAddr = duel.winsA >= 2 ? duel.playerA : duel.playerB;
      const leftWon = wAddr.toLowerCase() === leftAddr.toLowerCase();
      if (leftWon) {
        setLeftDrawn(true);
      } else {
        setRightDrawn(true);
      }
    }
    prevStatusRef.current = duel.status;
  }, [duel.status, duel.winsA, duel.playerA, duel.playerB, leftAddr]);

  const handleTriggerShoot = useCallback(() => {
    if (!roundActive || roundTimedOut || !isParticipant || pendingAction) return;
    startMatchBgm();
    setLeftDrawn(true);
    if (!signalLive && blocksUntilSignal > 3n) {
      // Clearly early -> play gun jam SFX immediately
      playJamOnce(duel.roundNumber);
    } else if (signalLive) {
      // Signal already live -> play shot SFX immediately (first firing only)
      triggerMuzzleFlash("left");
      playFirstShotOfRound(duel.roundNumber);
    }
    // If 1..3 blocks before signal, wait for on-chain RoundResolved verdict (~400ms)
    // so jam vs shot SFX always matches the exact block the tx landed in.
    triggerShake();
    onShoot(duel.id);
  }, [
    blocksUntilSignal,
    duel.id,
    duel.roundNumber,
    isParticipant,
    onShoot,
    pendingAction,
    playFirstShotOfRound,
    playJamOnce,
    roundActive,
    roundTimedOut,
    signalLive,
    triggerMuzzleFlash,
    triggerShake,
  ]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.code !== "Space" ||
        event.repeat ||
        !roundActive ||
        roundTimedOut ||
        !isParticipant ||
        pendingAction
      ) {
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest("a, button:not([data-duel-action]), input, summary")
      ) {
        return;
      }
      event.preventDefault();
      handleTriggerShoot();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleTriggerShoot, isParticipant, pendingAction, roundActive, roundTimedOut]);

  const bothForfeited = duel.status === 4 && duel.winsA < 2 && duel.winsB < 2;
  const winnerAddr =
    duel.status === 4 && !bothForfeited
      ? duel.winsA >= 2
        ? duel.playerA
        : duel.playerB
      : null;
  const iWonDuel = winnerAddr ? winnerAddr.toLowerCase() === leftAddr.toLowerCase() : false;
  const latestTx = duelTxs[0] ?? null;

  const wonLastRound = lastRoundOutcome === "won" || lastRoundOutcome === "foul_won";
  const lostLastRound = lastRoundOutcome === "lost" || lastRoundOutcome === "foul_lost";

  let cardEyebrow = `Season #${duel.season.toString()} · Round ${Math.max(1, duel.roundNumber + (roundActive ? 0 : 1))}`;
  let cardHeading = "Take your mark";
  let cardSubtitle = `Both players must give Ready within 20s (${readyTimeLeft}s left).`;
  let cardBadge: { text: string; className: string } | null = null;
  let cardStyle = "border-[#7f674a] bg-[#17130ff5]";
  let headingColor = "text-gold";

  if (duel.status === 1) {
    cardEyebrow = `Open Ranked Duel · Season #${duel.season.toString()}`;
    cardHeading = "Waiting for rival";
    cardSubtitle =
      "0.05 MON entry locked. When an opponent joins, 90% grows the Weekly Prize Pool and 10% funds protocol maintenance.";
  } else if (duel.status === 3) {
    cardEyebrow = "Cancelled";
    cardHeading = "Duel cancelled";
    cardSubtitle = "0.05 MON entry fee was refunded to the creator.";
  } else if (duel.status === 4) {
    cardEyebrow = `Season #${duel.season.toString()} · Match complete (${leftWins}–${rightWins})`;
    if (bothForfeited) {
      cardHeading = "No winner";
      cardSubtitle =
        "Neither player gave Ready within 20s. Entry fees remain in the Weekly Prize Pool (no refund).";
      cardStyle = "border-line bg-[#191613f5]";
    } else if (iWonDuel) {
      cardBadge = {
        text: "🏆 MATCH VICTORY",
        className: "border-gold bg-gold/20 text-gold",
      };
      cardHeading = "You won the match!";
      cardSubtitle = "+30 Season Rank toward the Weekly MON Prize Pool (Top 3 split 50/30/20%)";
      cardStyle = "border-2 border-gold bg-[#241b0ef5] shadow-[0_0_40px_rgba(231,185,119,0.4)]";
      headingColor = "text-gold";
    } else {
      cardBadge = {
        text: "✕ MATCH DEFEAT",
        className: "border-red-500 bg-red-500/20 text-red-200",
      };
      cardHeading = "You lost the match";
      cardSubtitle = `${shortAddr(winnerAddr!)} earned +30 Season Rank · −20 Season Rank (min 0)`;
      cardStyle = "border-2 border-red-500 bg-[#260f10f5] shadow-[0_0_36px_rgba(239,68,68,0.4)]";
      headingColor = "text-red-300";
    }
  } else if (roundTimedOut) {
    cardEyebrow = `Round ${duel.roundNumber}`;
    cardHeading = "Round timed out";
    cardSubtitle = "No shot within 40 blocks after signal. Void the round to continue.";
  } else if (signalLive) {
    cardEyebrow = `Round ${duel.roundNumber}`;
    cardHeading = "Draw!";
    cardSubtitle = "Press Space or click immediately to fire.";
    cardStyle = "border-2 border-emerald-ink bg-[#102116f5] shadow-[0_0_36px_rgba(146,230,179,0.35)]";
    headingColor = "text-emerald-ink";
  } else if (roundActive) {
    cardEyebrow = `Round ${duel.roundNumber}`;
    cardHeading = "Hold steady…";
    cardSubtitle = `Fire early and you lose the round (~${blocksUntilSignal.toString()} blocks left).`;
  } else if (readyExpired) {
    cardEyebrow = "20s Ready window expired";
    if (leftReady && !rightReady) {
      cardHeading = "Opponent missed Ready!";
      cardSubtitle = "Opponent failed to give Ready within 20s. Resolve now to claim the win.";
      cardStyle = "border-2 border-emerald-ink bg-[#0f2217f5]";
      headingColor = "text-emerald-ink";
    } else if (rightReady && !leftReady) {
      cardHeading = "You missed Ready!";
      cardSubtitle = "You failed to give Ready within 20s. Opponent wins by forfeit.";
      cardStyle = "border-2 border-red-500 bg-[#260f10f5]";
      headingColor = "text-red-300";
    } else {
      cardHeading = "Both missed Ready!";
      cardSubtitle = "Neither player gave Ready within 20s. Neither wins — no refund.";
    }
  } else if (leftReady && !rightReady) {
    cardEyebrow = `Ready ✓ · ${readyTimeLeft}s left`;
    cardHeading = "Waiting on rival…";
    cardSubtitle = `You are Ready! Opponent has ${readyTimeLeft}s to give Ready or forfeit.`;
    if (wonLastRound) {
      cardBadge = {
        text: `✓ ROUND ${duel.roundNumber} WON · SCORE ${leftWins}–${rightWins}`,
        className: "border-emerald-ink/70 bg-emerald-ink/15 text-emerald-ink",
      };
    } else if (lostLastRound) {
      cardBadge = {
        text: `✕ ROUND ${duel.roundNumber} LOST · SCORE ${leftWins}–${rightWins}`,
        className: "border-red-500/70 bg-red-500/15 text-red-200",
      };
    }
  } else if (wonLastRound) {
    cardBadge = {
      text: `✓ ROUND ${duel.roundNumber} WON · SCORE ${leftWins}–${rightWins}`,
      className: "border-emerald-ink bg-emerald-ink/20 text-emerald-ink",
    };
    cardEyebrow = `First to 2 wins the match · ${readyTimeLeft}s to Ready`;
    cardHeading =
      lastRoundOutcome === "foul_won"
        ? `Rival fouled — Round ${duel.roundNumber} yours!`
        : `You won Round ${duel.roundNumber}!`;
    cardSubtitle = recentNote
      ? `${recentNote} Give Ready within ${readyTimeLeft}s for Round ${duel.roundNumber + 1}.`
      : `Give Ready within ${readyTimeLeft}s for Round ${duel.roundNumber + 1}.`;
    cardStyle = "border-2 border-emerald-ink bg-[#0f2418f5] shadow-[0_0_38px_rgba(146,230,179,0.4)]";
    headingColor = "text-emerald-ink";
  } else if (lostLastRound) {
    cardBadge = {
      text: `✕ ROUND ${duel.roundNumber} LOST · SCORE ${leftWins}–${rightWins}`,
      className: "border-red-500 bg-red-500/20 text-red-200",
    };
    cardEyebrow = `First to 2 wins the match · ${readyTimeLeft}s to Ready`;
    cardHeading =
      lastRoundOutcome === "foul_lost"
        ? `Foul — You lost Round ${duel.roundNumber}`
        : `You lost Round ${duel.roundNumber}`;
    cardSubtitle = recentNote
      ? `${recentNote} Give Ready within ${readyTimeLeft}s for Round ${duel.roundNumber + 1}.`
      : `Give Ready within ${readyTimeLeft}s for Round ${duel.roundNumber + 1}.`;
    cardStyle = "border-2 border-red-500 bg-[#260f10f5] shadow-[0_0_38px_rgba(239,68,68,0.45)]";
    headingColor = "text-red-300";
  } else if (recentNote) {
    cardEyebrow = `Round ${duel.roundNumber} complete · ${readyTimeLeft}s to Ready`;
    cardHeading = "Round settled";
    cardSubtitle = `${recentNote} Give Ready within ${readyTimeLeft}s for the next round.`;
  }

  const opponentStatus =
    rightAddr === ZERO_ADDR
      ? "Waiting…"
      : duel.status === 4
        ? bothForfeited
          ? "Forfeited"
          : iWonDuel
            ? "Defeated"
            : "Winner"
        : foulSide === "right"
          ? "Foul!"
          : rightDrawn
            ? "Drawn!"
            : roundActive
              ? signalLive
                ? "Drawing!"
                : "Hand on holster"
              : rightReady
                ? "Ready ✓"
                : "Not Ready";

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <button type="button" className={`${mutedButton} -ml-2 px-2`} onClick={onBack}>
          <Icon name="left" size={16} /> Lobby
        </button>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg font-bold text-cream">Duel #{duel.id.toString()}</h1>
          <p className="text-sm text-dust">
            Round {duel.roundNumber} of 3
            <span aria-hidden="true" className="px-1.5">
              ·
            </span>
            <span className="font-mono text-gold">
              Ranked Season #{duel.season.toString()} (+30 Rank)
            </span>
            <span aria-hidden="true" className="px-1.5">
              ·
            </span>
            <span className="font-mono text-lilac">
              Blk #{blockNumber.toString()}
              {duel.signalBlock > 0n ? ` / Sig #${duel.signalBlock.toString()}` : ""}
            </span>
          </p>
        </div>
      </div>

      <section aria-label="Duel arena" className={`${panel} overflow-hidden`}>
        <div
          className={[
            "relative isolate grid min-h-[374px] place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_center,#704222,#231710_80%)] px-4 py-8 sm:min-h-[clamp(400px,56vh,620px)]",
            shaking ? "fx-shake" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <img
            src="/duel-ready.jpg"
            alt="Two gunslingers face off on a dusty Western main street."
            className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-[center_43%]"
            draggable={false}
          />
          <img
            src="/duel-draw.jpg"
            alt=""
            className={`stage-half-left pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-[center_43%] ${
              leftDrawn ? "is-drawn" : ""
            }`}
            draggable={false}
          />
          <img
            src="/duel-draw.jpg"
            alt=""
            className={`stage-half-right pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-[center_43%] ${
              rightDrawn ? "is-drawn" : ""
            }`}
            draggable={false}
          />

          {muzzleFlashSide === "left" && <div className="muzzle-flash muzzle-left" />}
          {muzzleFlashSide === "right" && <div className="muzzle-flash muzzle-right" />}

          {foulSide && <div className="foul-vignette" />}
          {foulSide && (
            <div className={`foul-stamp foul-stamp-${foulSide}`}>
              <span className="text-xl leading-none">FOUL!</span>
              <small className="mt-1 text-[11px] text-red-300">TOO EARLY</small>
            </div>
          )}

          <section
            aria-label="Match action"
            className={`relative z-10 w-full max-w-[400px] rounded-xl border px-5 py-6 text-center shadow-[0_8px_28px_#0008] transition-colors ${cardStyle}`}
          >
            <div aria-live="polite">
              {cardBadge && (
                <div className="mb-2.5 flex justify-center">
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-xs font-bold tracking-wider uppercase ${cardBadge.className}`}
                  >
                    {cardBadge.text}
                  </span>
                </div>
              )}
              <p className={`${eyebrow} mb-2 text-dust`}>{cardEyebrow}</p>
              <h2
                className={`font-west text-[clamp(1.45rem,3.4vw,2.1rem)] leading-tight ${headingColor}`}
              >
                {cardHeading}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-cream">{cardSubtitle}</p>
            </div>

            {latestTx && (duel.status === 4 || (!roundActive && recentNote)) && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs">
                <span className={green}>{latestTx.confirmMs} ms</span>
                <a
                  href={explorerTxUrl(latestTx.hash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-lilac hover:underline"
                >
                  MonadVision <Icon name="external" size={13} />
                </a>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {duel.status === 1 && isPlayerA && (
                <button
                  type="button"
                  disabled={!!pendingAction}
                  className={`${mutedButton} border border-line text-red-300 hover:text-red-200`}
                  onClick={() => onCancelDuel(duel.id)}
                >
                  {pendingAction === "Cancel Duel" ? "Cancelling…" : "Cancel & refund 0.05 MON"}
                </button>
              )}

              {(duel.status === 3 || duel.status === 4) && (
                <button type="button" className={primaryButton} onClick={onBack}>
                  Back to lobby
                </button>
              )}

              {duel.status === 2 && !roundActive && !readyExpired && isParticipant && !leftReady && (
                <button
                  type="button"
                  data-duel-action
                  disabled={!!pendingAction}
                  className={primaryButton}
                  onClick={() => {
                    startMatchBgm();
                    playReadySequence();
                    onStartRound(duel.id);
                  }}
                >
                  <Icon name="flag" size={16} />
                  {pendingAction === "Ready Up"
                    ? "Confirming Ready…"
                    : `Ready up (${readyTimeLeft}s)`}
                </button>
              )}

              {duel.status === 2 && !roundActive && !readyExpired && isParticipant && leftReady && (
                <span className="inline-flex min-h-11 items-center gap-2 rounded-md border border-emerald-ink/50 bg-emerald-ink/10 px-4 text-sm font-semibold text-emerald-ink">
                  <Icon name="check" size={16} /> Ready ✓ · Waiting ({readyTimeLeft}s)
                </span>
              )}

              {duel.status === 2 && !roundActive && readyExpired && (
                <button
                  type="button"
                  disabled={!!pendingAction}
                  className={primaryButton}
                  onClick={() => onResolveReadyTimeout(duel.id)}
                >
                  {pendingAction === "Resolve Ready Timeout"
                    ? "Resolving…"
                    : leftReady && !rightReady
                      ? "Claim Forfeit Win (+30 Rank)"
                      : "Resolve 20s Timeout"}
                </button>
              )}

              {roundActive && !signalLive && !roundTimedOut && isParticipant && (
                <button
                  type="button"
                  data-duel-action
                  disabled={!!pendingAction}
                  className={`${mutedButton} border border-line`}
                  onClick={handleTriggerShoot}
                >
                  {pendingAction === "Shoot" ? "Firing…" : "Wait for draw (early = foul)"}
                </button>
              )}

              {roundActive && signalLive && !roundTimedOut && isParticipant && (
                <button
                  type="button"
                  data-duel-action
                  disabled={!!pendingAction}
                  className={primaryButton}
                  onClick={handleTriggerShoot}
                >
                  <Icon name="bolt" size={17} />
                  {pendingAction === "Shoot" ? "Firing…" : "Draw [Space]"}
                </button>
              )}

              {roundTimedOut && isParticipant && (
                <button
                  type="button"
                  disabled={!!pendingAction}
                  className={primaryButton}
                  onClick={() => onVoidRound(duel.id)}
                >
                  {pendingAction === "Void Round" ? "Voiding…" : "Void round"}
                </button>
              )}

              {canClaimAbandoned && (
                <button
                  type="button"
                  disabled={!!pendingAction}
                  className={`${mutedButton} border border-red-500/50 text-red-300`}
                  onClick={() => onClaimAbandoned(duel.id)}
                >
                  {pendingAction === "Claim Abandoned"
                    ? "Claiming…"
                    : "Claim abandoned (+30 Rank)"}
                </button>
              )}
            </div>

            {duel.status === 2 && !canClaimAbandoned && idleSeconds > 15n && (
              <p className="mt-3 text-xs text-dust">
                Idle {idleSeconds.toString()}s / {ABANDON_TIMEOUT_SECONDS.toString()}s before
                abandon claim
              </p>
            )}
          </section>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-line px-3 py-3.5 sm:gap-6 sm:px-5">
          <section aria-label={isParticipant ? "You" : "Player A"} className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="font-bold text-cream">{isParticipant ? "You" : "Player A"}</h3>
              <span className="text-sm text-dust">
                {leftTrophies} · {leftLeague.name}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-sm text-dust">{shortAddr(leftAddr)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <div role="img" className="flex gap-1.5" aria-label={`${leftWins} round wins`}>
                {[0, 1].map((i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full border ${
                      i < leftWins ? "border-gold bg-gold" : "border-[#998169]"
                    }`}
                  />
                ))}
              </div>
              {lastConfirmMs != null ? (
                <span className={green}>{lastConfirmMs} ms</span>
              ) : (
                <span className="text-sm text-dust">{leftDrawn ? "Drawn!" : "Ready"}</span>
              )}
            </div>
          </section>

          <span
            className="font-mono text-sm font-semibold whitespace-nowrap text-gold sm:text-lg"
            aria-label={`Score ${leftWins} to ${rightWins}`}
          >
            {leftWins}–{rightWins}
          </span>

          <section
            aria-label={isParticipant ? "Opponent" : "Player B"}
            className="min-w-0 text-right"
          >
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              <h3 className="font-bold text-cream">{isParticipant ? "Opponent" : "Player B"}</h3>
              {rightAddr !== ZERO_ADDR && (
                <span className="text-sm text-dust">
                  {rightTrophies} · {rightLeague.name}
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-sm text-dust">
              {rightAddr === ZERO_ADDR ? "Open slot…" : shortAddr(rightAddr)}
            </p>
            <div className="mt-2 flex flex-row-reverse flex-wrap items-center gap-x-3 gap-y-1">
              <div role="img" className="flex gap-1.5" aria-label={`${rightWins} round wins`}>
                {[0, 1].map((i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full border ${
                      i < rightWins ? "border-gold bg-gold" : "border-[#998169]"
                    }`}
                  />
                ))}
              </div>
              <span className="text-sm text-dust">{opponentStatus}</span>
            </div>
          </section>
        </div>
      </section>

      <details open={duelTxs.length > 0} className={`${panel} group mt-4`}>
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-1.5 text-sm font-semibold hover:bg-[#ffffff05] [&::-webkit-details-marker]:hidden">
          <Icon name="ledger" size={17} />
          <span>On-chain duel receipts</span>
          <span className="font-normal text-dust">{duelTxs.length} events</span>
          <span
            aria-hidden="true"
            className="ml-auto h-2 w-2 rotate-45 border-r border-b border-dust group-open:rotate-[225deg]"
          />
        </summary>
        <div className="border-t border-line px-4">
          {duelTxs.length > 0 ? (
            <ul className="divide-y divide-line">
              {duelTxs.map((row) => (
                <li
                  key={row.id}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Icon name={row.action === "Shoot" ? "target" : "flag"} size={16} />
                    <strong>{row.action}</strong>
                    <span className="text-dust">
                      {row.detail ? `${row.detail} · ` : ""}block #{row.blockNumber.toString()}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4">
                    <span className={green}>{row.confirmMs} ms</span>
                    <a
                      href={explorerTxUrl(row.hash)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center gap-1 font-mono text-lilac hover:underline"
                    >
                      {row.hash.slice(0, 10)}… <Icon name="external" size={14} />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-3 text-sm text-dust">
              Confirmed Monad Testnet transactions for this duel appear here.
            </p>
          )}
        </div>
      </details>
    </>
  );
}
