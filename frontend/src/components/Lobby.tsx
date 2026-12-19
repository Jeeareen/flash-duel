import { formatEther, type Address } from "viem";
import {
  ENTRY_FEE_WEI,
  explorerAddressUrl,
  getLeague,
  shortAddr,
} from "../config/monad";
import type { DuelView, LeaderboardEntry } from "../hooks/useFlashDuel";

interface LobbyProps {
  myAddress: Address;
  myBalance: bigint;
  duels: DuelView[];
  leaderboard: LeaderboardEntry[];
  trophiesByAddress: Map<string, number>;
  pendingAction: string | null;
  onCreateDuel: () => void;
  onCancelDuel: (id: bigint) => void;
  onJoinDuel: (id: bigint) => void;
  onOpenDuel: (id: bigint) => void;
}

const STATUS_LABELS: Record<number, string> = {
  1: "Open",
  2: "Active",
  3: "Cancelled",
  4: "Finished",
};

export function Lobby({
  myAddress,
  myBalance,
  duels,
  leaderboard,
  trophiesByAddress,
  pendingAction,
  onCreateDuel,
  onCancelDuel,
  onJoinDuel,
  onOpenDuel,
}: LobbyProps) {
  const meLower = myAddress.toLowerCase();
  const hasEnoughForEntry = myBalance >= ENTRY_FEE_WEI;

  return (
    <div className="lobby-grid">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Duel Lobby</h2>
            <p className="muted">
              Entry: <strong>{formatEther(ENTRY_FEE_WEI)} MON stake + network gas</strong> · Winner
              takes <strong>{formatEther(ENTRY_FEE_WEI * 2n)} MON</strong> (100% pot)
            </p>
          </div>
          <button
            className="btn btn-primary"
            disabled={!!pendingAction || !hasEnoughForEntry}
            onClick={onCreateDuel}
            title={!hasEnoughForEntry ? "Fund your Game Key with at least 0.01 MON + gas" : ""}
          >
            {pendingAction === "Create Duel" ? "Creating..." : "+ Create Duel (0.01 MON)"}
          </button>
        </div>

        {!hasEnoughForEntry && (
          <div className="notice">
            Fund your browser Game Key above before creating or joining a duel.
          </div>
        )}

        {duels.length === 0 ? (
          <p className="muted empty-state">No duels yet. Create the first duel!</p>
        ) : (
          <div className="duel-list">
            {duels.map((d) => {
              const isCreator = d.playerA.toLowerCase() === meLower;
              const isPlayerB = d.playerB.toLowerCase() === meLower;
              const isParticipant = isCreator || isPlayerB;
              const creatorTrophies = trophiesByAddress.get(d.playerA.toLowerCase()) ?? 0;
              const creatorLeague = getLeague(creatorTrophies);
              const pot = d.status === 1 ? "0.01 MON" : "0.02 MON";

              return (
                <div key={d.id.toString()} className={`duel-row status-${d.status}`}>
                  <div className="duel-row-info">
                    <div className="duel-row-top">
                      <span className="duel-id">Duel #{d.id.toString()}</span>
                      <span className={`pill pill-${d.status}`}>{STATUS_LABELS[d.status]}</span>
                      <span className="pot-tag">Pot: {pot}</span>
                    </div>
                    <div className="duel-row-meta">
                      <span>
                        Creator: <code>{shortAddr(d.playerA)}</code>{" "}
                        {isCreator && <strong className="you-tag">(You)</strong>}
                      </span>
                      <span className={`league-badge ${creatorLeague.badgeClass}`}>
                        {creatorTrophies} 🏆 {creatorLeague.name}
                      </span>
                      {d.status >= 2 && d.playerB !== "0x0000000000000000000000000000000000000000" && (
                        <span>
                          vs <code>{shortAddr(d.playerB)}</code>{" "}
                          {isPlayerB && <strong className="you-tag">(You)</strong>} · Score{" "}
                          <strong>
                            {d.winsA}-{d.winsB}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="duel-row-actions">
                    {d.status === 1 && isCreator && (
                      <>
                        <button className="btn btn-secondary" onClick={() => onOpenDuel(d.id)}>
                          Waiting Room
                        </button>
                        <button
                          className="btn btn-danger"
                          disabled={!!pendingAction}
                          onClick={() => onCancelDuel(d.id)}
                        >
                          Cancel & Refund
                        </button>
                      </>
                    )}
                    {d.status === 1 && !isCreator && (
                      <button
                        className="btn btn-primary"
                        disabled={!!pendingAction || !hasEnoughForEntry}
                        onClick={() => onJoinDuel(d.id)}
                      >
                        Join (0.01 MON)
                      </button>
                    )}
                    {d.status === 2 && (
                      <button className="btn btn-primary" onClick={() => onOpenDuel(d.id)}>
                        {isParticipant ? "Enter Duel" : "Spectate"}
                      </button>
                    )}
                    {d.status === 4 && (
                      <button className="btn btn-secondary" onClick={() => onOpenDuel(d.id)}>
                        View Result
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <h2>Trophy Leaderboard</h2>
        <p className="muted">
          Win <strong>+30</strong> · Lose <strong>-20</strong> (min 0) · 0–99 Bronze · 100–249 Silver · 250+ Gold
        </p>

        {leaderboard.length === 0 ? (
          <p className="muted empty-state">No players on-chain yet.</p>
        ) : (
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>Trophies</th>
                <th>League</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((entry, idx) => {
                const league = getLeague(entry.trophies);
                const isMe = entry.address.toLowerCase() === meLower;
                return (
                  <tr key={entry.address} className={isMe ? "row-me" : ""}>
                    <td>{idx + 1}</td>
                    <td>
                      <a
                        href={explorerAddressUrl(entry.address)}
                        target="_blank"
                        rel="noreferrer"
                        className="addr-link"
                      >
                        <code>{shortAddr(entry.address)}</code>
                      </a>{" "}
                      {isMe && <span className="you-tag">(You)</span>}
                    </td>
                    <td>
                      <strong>{entry.trophies}</strong>
                    </td>
                    <td>
                      <span className={`league-badge ${league.badgeClass}`}>{league.name}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
