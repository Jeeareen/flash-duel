import { useEffect, useState } from "react";
import { formatEther, type Address } from "viem";
import {
  ENTRY_FEE_WEI,
  explorerAddressUrl,
  getLeague,
  shortAddr,
} from "../config/monad";
import type { DuelView, LeaderboardEntry } from "../hooks/useFlashDuel";
import { Icon } from "./Icons";

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";
const PAGE_SIZE = 10;

const mutedButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-dust hover:bg-[#ffffff0d] hover:text-cream disabled:opacity-45 disabled:cursor-not-allowed";
const primaryButton =
  "gold-button inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed";
const panel = "rounded-xl border border-line bg-surface";
const eyebrow = "text-sm font-semibold tracking-[.16em] uppercase";

function getNextSunday2359Sec(nowSec: number): number {
  const mondayEpochOffset = 4 * 86400; // Jan 5, 1970 00:00 UTC (Monday)
  const sunday2359Offset = 7 * 86400 - 60; // Sunday 23:59:00 UTC
  const weekStart = nowSec - ((nowSec - mondayEpochOffset) % (7 * 86400));
  let target = weekStart + sunday2359Offset;
  if (target <= nowSec) target += 7 * 86400;
  return target;
}

function formatCountdown(targetSec: number, nowSec: number): string {
  const effectiveTarget = targetSec > 0 ? targetSec : getNextSunday2359Sec(nowSec);
  if (effectiveTarget <= nowSec) return "0d 0h 0m";
  const diff = effectiveTarget - nowSec;
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  return `${days}d ${hours}h ${mins}m`;
}

interface LobbyProps {
  myAddress: Address;
  myBalance: bigint;
  currentSeason: number;
  seasonEndTime: number;
  weeklyPrizePool: bigint;
  isOwnerConnected: boolean;
  isDistributing: boolean;
  duels: DuelView[];
  leaderboard: LeaderboardEntry[];
  trophiesByAddress: Map<string, number>;
  pendingAction: string | null;
  onCreateDuel: () => void;
  onCancelDuel: (id: bigint) => void;
  onJoinDuel: (id: bigint) => void;
  onOpenDuel: (id: bigint) => void;
  onDistributeSeason: () => void;
}

export function Lobby({
  myAddress,
  myBalance,
  currentSeason,
  seasonEndTime,
  weeklyPrizePool,
  isOwnerConnected,
  isDistributing,
  duels,
  leaderboard,
  trophiesByAddress,
  pendingAction,
  onCreateDuel,
  onCancelDuel,
  onJoinDuel,
  onOpenDuel,
  onDistributeSeason,
}: LobbyProps) {
  const [howTo, setHowTo] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [duelPage, setDuelPage] = useState(1);
  const [leaderPage, setLeaderPage] = useState(1);

  const totalDuelPages = Math.max(1, Math.ceil(duels.length / PAGE_SIZE));
  const safeDuelPage = Math.min(duelPage, totalDuelPages);
  const pagedDuels = duels.slice((safeDuelPage - 1) * PAGE_SIZE, safeDuelPage * PAGE_SIZE);

  const totalLeaderPages = Math.max(1, Math.ceil(leaderboard.length / PAGE_SIZE));
  const safeLeaderPage = Math.min(leaderPage, totalLeaderPages);
  const pagedLeaderboard = leaderboard.slice(
    (safeLeaderPage - 1) * PAGE_SIZE,
    safeLeaderPage * PAGE_SIZE
  );

  useEffect(() => {
    const t = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const meLower = myAddress.toLowerCase();
  const hasEnoughForEntry = myBalance >= ENTRY_FEE_WEI;

  const poolNum = Number(formatEther(weeklyPrizePool));
  const isTwoPlayerSplit = leaderboard.length === 2;
  const isOnePlayerSplit = leaderboard.length === 1;
  const pct1 = isOnePlayerSplit ? 100 : isTwoPlayerSplit ? 65 : 50;
  const pct2 = isOnePlayerSplit ? 0 : isTwoPlayerSplit ? 35 : 30;
  const pct3 = isOnePlayerSplit || isTwoPlayerSplit ? 0 : 20;
  const payout1st = ((poolNum * pct1) / 100).toFixed(4);
  const payout2nd = ((poolNum * pct2) / 100).toFixed(4);
  const payout3rd = ((poolNum * pct3) / 100).toFixed(4);

  return (
    <>
      {/* Live Weekly Season Prize Pool Banner */}
      <section
        aria-label="Weekly Season Prize Pool"
        className="mb-5 rounded-xl border border-gold/55 bg-[linear-gradient(135deg,#241b12_0%,#191613_55%,#1a1626_100%)] p-5 shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold tracking-[.15em] text-gold uppercase">
              <Icon name="trophy" size={15} /> Season #{currentSeason} · Weekly Leaderboard Prize Pool
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <span className="font-west text-[clamp(1.75rem,3.5vw,2.6rem)] leading-none text-cream">
                {poolNum.toFixed(4)} MON
              </span>
              <span className="font-mono text-xs text-lilac">
                Ends Sun 23:59 UTC ·{" "}
                <strong className="text-cream">{formatCountdown(seasonEndTime, nowSec)}</strong>
              </span>
            </div>
          </div>

          {/* Top 3 Reward Split */}
          <div className={`grid gap-2 sm:gap-3 ${isTwoPlayerSplit ? "grid-cols-2" : "grid-cols-3"}`}>
            <div className="rounded-lg border border-gold/50 bg-[#191410d9] px-3 py-2 text-center">
              <div className="text-[11px] font-bold text-gold">🥇 1st · {pct1}%</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-cream">
                {payout1st} MON
              </div>
            </div>
            {pct2 > 0 && (
              <div className="rounded-lg border border-line bg-[#191410d9] px-3 py-2 text-center">
                <div className="text-[11px] font-bold text-cream">🥈 2nd · {pct2}%</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-dust">
                  {payout2nd} MON
                </div>
              </div>
            )}
            {pct3 > 0 && (
              <div className="rounded-lg border border-line bg-[#191410d9] px-3 py-2 text-center">
                <div className="text-[11px] font-bold text-dust">🥉 3rd · {pct3}%</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-dust">
                  {payout3rd} MON
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Owner-Only Judge Demo Panel */}
        {isOwnerConnected && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gold/30 pt-3.5">
            <div className="text-xs text-dust">
              <span className="mr-2 rounded-full border border-lilac/50 bg-lilac/15 px-2 py-0.5 font-bold text-lilac uppercase">
                Judge Demo Panel (Owner Only)
              </span>
              Trigger instant Season #{currentSeason} settlement to Top 3 (50% / 30% / 20%) live.
            </div>
            <button
              type="button"
              disabled={isDistributing}
              className="gold-button inline-flex min-h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-bold disabled:opacity-45"
              onClick={onDistributeSeason}
            >
              <Icon name="trophy" size={14} />
              {isDistributing ? "Distributing Pool…" : "Demo: End Season & Distribute Pool"}
            </button>
          </div>
        )}
      </section>

      {/* Hero Banner with Single Clean Ranked Duel CTA */}
      <section
        aria-labelledby="lobby-title"
        className={`${panel} relative isolate flex min-h-[330px] items-center overflow-hidden bg-[#211811]`}
      >
        {!imageFailed && (
          <img
            src="/duel-arena.webp"
            alt=""
            onError={() => setImageFailed(true)}
            className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-[center_46%] sm:w-[80%]"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#191410_0%,#191410f8_28%,#191410bf_60%,#19141040_100%)]"
        />

        <div className="p-6 sm:p-10 lg:p-12">
          <p className={`${eyebrow} mb-3 flex items-center gap-2.5 text-gold`}>
            <Icon name="target" size={17} /> The Saloon · Season #{currentSeason}
          </p>
          <h1
            id="lobby-title"
            className="font-west text-[clamp(2.1rem,5vw,4.1rem)] leading-[1.1] text-cream outline-none"
          >
            The Duel Lobby
          </h1>
          <p className="mt-4 max-w-[430px] text-base leading-relaxed text-dust">
            One opponent. Best of 3. Pay{" "}
            <span className="font-mono text-cream">0.05 MON</span> (+ network gas) to duel for{" "}
            <strong className="text-gold">+30 Season Rank</strong>.{" "}
            <strong className="text-cream">90%</strong> of every entry goes directly into the Weekly
            Top-3 Prize Pool.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-4">
            <button
              type="button"
              className={primaryButton}
              disabled={!!pendingAction || !hasEnoughForEntry}
              onClick={onCreateDuel}
              title={
                !hasEnoughForEntry
                  ? "Fund your Game Key in the top bar with at least 0.05 MON + gas"
                  : ""
              }
            >
              <Icon name="bolt" size={17} />
              {pendingAction === "Create Ranked Duel"
                ? "Creating duel…"
                : "Enter Ranked Duel (0.05 MON)"}
            </button>

            <button
              type="button"
              className={`${mutedButton} text-cream`}
              aria-expanded={howTo}
              aria-controls="how-to-play"
              onClick={() => setHowTo(!howTo)}
            >
              How to play{" "}
              <span
                aria-hidden="true"
                className={`ml-0.5 h-1.5 w-1.5 border-r border-b border-current transition-transform ${
                  howTo ? "rotate-[225deg]" : "rotate-45"
                }`}
              />
            </button>
          </div>

          <p className="mt-3 text-xs text-dust">
            90% (<span className="font-mono text-gold">0.045 MON</span>/player) → Weekly Prize Pool ·
            10% (<span className="font-mono text-cream">0.005 MON</span>/player) → Protocol Treasury
          </p>

          {!hasEnoughForEntry && (
            <p className="mt-2 text-xs text-lilac">
              Open <strong>Game Key</strong> in the header to fund your burner key (+0.25 MON)
              before entering a Ranked Duel.
            </p>
          )}
        </div>
      </section>

      {/* Collapsible How to play */}
      <div id="how-to-play" hidden={!howTo} className={`${panel} mt-4 p-5`}>
        <h2 className="text-lg font-bold text-cream">How to play</h2>
        <ol className="mt-3 grid list-inside list-decimal gap-3 text-sm text-dust sm:grid-cols-3">
          <li>
            Fund your browser <strong className="text-cream">Game Key</strong> once (zero wallet
            pop-ups during play) and enter a Ranked Duel for{" "}
            <strong className="text-gold">0.05 MON</strong> + gas.
          </li>
          <li>
            Wait on <strong className="text-cream">Hold steady…</strong> then press{" "}
            <strong className="text-cream">Space</strong> or click{" "}
            <strong className="text-cream">Draw!</strong> Shooting early is a foul.
          </li>
          <li>
            Win <strong className="text-cream">2 rounds</strong> to earn{" "}
            <strong className="text-gold">+30 Season Rank</strong>. Top 3 at Season End split the
            Weekly MON Prize Pool <strong className="text-cream">50% / 30% / 20%</strong>.
          </li>
        </ol>
      </div>

      {/* Lobby Board: Recent Duels + Weekly Season Top 3 Leaderboard */}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.75fr_1fr]">
        <section className={panel} aria-labelledby="recent-duels">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 id="recent-duels" className="text-xl font-bold text-cream">
              Recent duels
            </h2>
            <span className="text-sm text-dust">{duels.length} matches</span>
          </div>

          <div
            aria-hidden="true"
            className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1.05fr)_minmax(0,.7fr)_150px] gap-3 border-y border-line bg-[#ffffff03] px-5 py-2.5 text-sm text-dust sm:grid"
          >
            <span>Duel</span>
            <span>Status</span>
            <span>Entry</span>
            <span />
          </div>

          {duels.length === 0 ? (
            <p className="border-t border-line px-5 py-8 text-center text-sm text-dust sm:border-t-0">
              No duels on-chain yet. Create the first Season #{currentSeason} showdown above.
            </p>
          ) : (
            <ul className="divide-y divide-line border-t border-line sm:border-t-0">
              {pagedDuels.map((d) => {
                const isCreator = d.playerA.toLowerCase() === meLower;
                const isPlayerB = d.playerB.toLowerCase() === meLower;
                const isParticipant = isCreator || isPlayerB;
                const creatorTrophies = trophiesByAddress.get(d.playerA.toLowerCase()) ?? 0;
                const creatorLeague = getLeague(creatorTrophies);

                const dotColor =
                  d.status === 1
                    ? "bg-lilac"
                    : d.status === 2
                      ? "bg-emerald-ink"
                      : d.status === 4
                        ? "bg-gold"
                        : "bg-[#948476]";

                let statusText = "Cancelled";
                if (d.status === 1) {
                  statusText = `Open · ${creatorTrophies} 🏆 ${creatorLeague.name}`;
                } else if (d.status === 2) {
                  statusText = `Active · ${d.winsA}–${d.winsB}`;
                } else if (d.status === 4) {
                  if (d.winsA < 2 && d.winsB < 2) {
                    statusText = "No winner (20s timeout)";
                  } else {
                    const winnerIsA = d.winsA >= 2;
                    const iWon = (winnerIsA && isCreator) || (!winnerIsA && isPlayerB);
                    statusText = isParticipant
                      ? `${iWon ? "Won" : "Lost"} · ${d.winsA}–${d.winsB}`
                      : `Finished · ${d.winsA}–${d.winsB}`;
                  }
                }

                return (
                  <li
                    key={d.id.toString()}
                    className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-5 py-2.5 text-sm sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1.05fr)_minmax(0,.7fr)_150px]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-cream">Duel #{d.id.toString()}</span>
                        <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold text-gold uppercase">
                          Season #{d.season.toString()}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-dust">
                        {shortAddr(d.playerA)}
                        {isCreator ? " (You)" : ""}
                        {d.playerB !== ZERO_ADDR ? ` vs ${shortAddr(d.playerB)}` : ""}
                      </span>
                    </div>

                    <span className="col-start-1 row-start-2 inline-flex items-center gap-2 text-dust sm:col-auto sm:row-auto">
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                      {statusText}
                    </span>

                    <span className="hidden font-mono text-xs text-dust sm:block">0.05 MON</span>

                    <div className="col-start-2 row-span-2 row-start-1 flex items-center justify-end gap-2 sm:col-auto sm:row-auto">
                      {d.status === 1 && isCreator && (
                        <>
                          <button
                            type="button"
                            className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-gold hover:text-cream"
                            onClick={() => onOpenDuel(d.id)}
                          >
                            Enter <Icon name="right" size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={!!pendingAction}
                            className="inline-flex min-h-9 items-center text-xs font-semibold text-dust hover:text-red-300 disabled:opacity-45"
                            onClick={() => onCancelDuel(d.id)}
                          >
                            Cancel
                          </button>
                        </>
                      )}

                      {d.status === 1 && !isCreator && (
                        <button
                          type="button"
                          disabled={!!pendingAction || !hasEnoughForEntry}
                          className="gold-button inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-xs font-bold disabled:opacity-45"
                          onClick={() => onJoinDuel(d.id)}
                        >
                          <Icon name="bolt" size={14} /> Join 0.05
                        </button>
                      )}

                      {d.status === 2 && (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-emerald-ink hover:text-cream"
                          onClick={() => onOpenDuel(d.id)}
                        >
                          {isParticipant ? "Enter duel" : "Spectate"} <Icon name="right" size={14} />
                        </button>
                      )}

                      {d.status === 4 && (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-gold hover:text-cream"
                          onClick={() => onOpenDuel(d.id)}
                        >
                          View result <Icon name="right" size={14} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {totalDuelPages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-5 py-2.5 text-xs text-dust">
              <button
                type="button"
                disabled={safeDuelPage <= 1}
                className="inline-flex min-h-8 items-center gap-1 font-semibold text-gold hover:text-cream disabled:opacity-35"
                onClick={() => setDuelPage((p) => Math.max(1, p - 1))}
              >
                <Icon name="left" size={14} /> Prev
              </button>
              <span className="font-mono">
                Page {safeDuelPage} / {totalDuelPages}
              </span>
              <button
                type="button"
                disabled={safeDuelPage >= totalDuelPages}
                className="inline-flex min-h-8 items-center gap-1 font-semibold text-gold hover:text-cream disabled:opacity-35"
                onClick={() => setDuelPage((p) => Math.min(totalDuelPages, p + 1))}
              >
                Next <Icon name="right" size={14} />
              </button>
            </div>
          )}
        </section>

        {/* Weekly Season Leaderboard (Top 3 Win Prize Pool) */}
        <section className={panel} id="leaderboard" aria-labelledby="leaderboard-title">
          <div className="flex items-center gap-3 px-5 pt-4 text-gold">
            <Icon name="trophy" size={20} />
            <h2 id="leaderboard-title" className="text-xl font-bold text-cream">
              Season #{currentSeason} Top 3
            </h2>
          </div>
          <p className="px-5 pt-1 pb-4 text-sm text-dust">
            Win +30 · Loss −20 ·{" "}
            {isTwoPlayerSplit
              ? "2-player split: 65% / 35%"
              : "Top 3 split Weekly Pool (50/30/20%)"}
          </p>

          {leaderboard.length === 0 ? (
            <p className="border-t border-line px-5 py-6 text-center text-sm text-dust">
              No ranked gunslingers yet.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-y border-line text-dust">
                <tr>
                  <th scope="col" className="py-2.5 pl-5 font-medium">
                    #
                  </th>
                  <th scope="col" className="px-2 font-medium">
                    Gunslinger
                  </th>
                  <th scope="col" className="pr-5 text-right font-medium">
                    Season Rank
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagedLeaderboard.map((entry, idx) => {
                  const globalIdx = (safeLeaderPage - 1) * PAGE_SIZE + idx;
                  const isMe = entry.address.toLowerCase() === meLower;
                  const share =
                    globalIdx === 0
                      ? pct1 / 100
                      : globalIdx === 1
                        ? pct2 / 100
                        : globalIdx === 2
                          ? pct3 / 100
                          : 0;
                  const medal =
                    globalIdx === 0
                      ? "🥇"
                      : globalIdx === 1
                        ? "🥈"
                        : globalIdx === 2
                          ? "🥉"
                          : `${globalIdx + 1}`;
                  const rankTier =
                    globalIdx === 0
                      ? { label: "Gold", color: "text-gold" }
                      : globalIdx === 1
                        ? { label: "Silver", color: "text-cream" }
                        : globalIdx === 2
                          ? { label: "Bronze", color: "text-[#d4956a]" }
                          : { label: `#${globalIdx + 1}`, color: "text-dust" };
                  const projectedMon = share > 0 ? (poolNum * share).toFixed(4) : null;
                  return (
                    <tr key={entry.address} className={isMe ? "bg-[#e7b9770f]" : ""}>
                      <td className="py-3 pl-5 whitespace-nowrap text-sm font-semibold text-gold">
                        {medal}
                      </td>
                      <td className="px-2">
                        <a
                          href={explorerAddressUrl(entry.address)}
                          target="_blank"
                          rel="noreferrer"
                          className="block font-mono text-cream hover:text-lilac"
                        >
                          {shortAddr(entry.address)}
                        </a>
                        <span className="text-xs text-dust">
                          {isMe ? "You · " : ""}
                          <strong className={rankTier.color}>{rankTier.label}</strong> · All-time:{" "}
                          {entry.allTimeTrophies}
                        </span>
                      </td>
                      <td className="pr-5 text-right font-mono">
                        <span className="block font-semibold text-gold">{entry.trophies}</span>
                        {projectedMon !== null && (
                          <span className="text-xs font-semibold text-emerald-ink">
                            +{projectedMon} MON
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {totalLeaderPages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-5 py-2.5 text-xs text-dust">
              <button
                type="button"
                disabled={safeLeaderPage <= 1}
                className="inline-flex min-h-8 items-center gap-1 font-semibold text-gold hover:text-cream disabled:opacity-35"
                onClick={() => setLeaderPage((p) => Math.max(1, p - 1))}
              >
                <Icon name="left" size={14} /> Prev
              </button>
              <span className="font-mono">
                Page {safeLeaderPage} / {totalLeaderPages}
              </span>
              <button
                type="button"
                disabled={safeLeaderPage >= totalLeaderPages}
                className="inline-flex min-h-8 items-center gap-1 font-semibold text-gold hover:text-cream disabled:opacity-35"
                onClick={() => setLeaderPage((p) => Math.min(totalLeaderPages, p + 1))}
              >
                Next <Icon name="right" size={14} />
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
