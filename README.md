# Flash Duel

**A 1v1 Wild West reflex duel on Monad Testnet where the smart contract is both the referee and the Weekly Season Prize Pool escrow.**

Two players pay a fixed `0.05 MON` arcade entry fee into `FlashDuel.sol` (**90%** accumulates in `weeklyPrizePool`, **10%** goes to `protocolTreasury`). Each round, both players give **Ready** within 20 seconds, a signal block arrives after a pseudo-random delay (`14–29` blocks), and the first valid shot confirmed on Monad wins the round. Best of 3 wins the duel and earns **`+30` Season Rank** (`-20` loser, floored at `0`). Every **Sunday at 23:59 UTC** (or live via the Owner Judge Demo Panel), `weeklyPrizePool` is distributed automatically on-chain to the Top 3 ranked players (**50% / 30% / 20%**, or **65% / 35%** if 2 players participated). Zero backend, zero wallet pop-ups during gameplay.

---

## 1. How to Play

1. **Fund your browser Game Key:** Connect a Monad Testnet wallet and click **Fund Game Key (+0.25 MON)** once. All duel actions are signed directly by this throwaway testnet key with zero wallet pop-ups.
2. **Enter a Ranked Duel (`0.05 MON`):** Create a duel (100% refundable via `cancelDuel` before anyone joins) or join an open duel (`0.05 MON`). When Player B joins, the combined `0.10 MON` splits automatically: **90% (`0.09 MON`) → Weekly Prize Pool**, **10% (`0.01 MON`) → Protocol Treasury**.
3. **Give Ready (20s window):** Both players must click **Ready up** within 20 seconds. Missing the 20s window forfeits the match (if neither readies up, neither wins and there is no refund — entry stays in the Weekly Prize Pool).
4. **Wait on `Hold steady…`, then `Draw!`:** When the arena signals **Draw!**, click or press **Spacebar**. Firing before `signalBlock` is a **foul** (gun jam) and awards the round to your opponent.
5. **Climb the Weekly Leaderboard:** Best of 3 awards **`+30` Season Rank** (`-20` loss, min `0`). Top ranked players (**1st 🥇 Gold**, **2nd 🥈 Silver**, **3rd 🥉 Bronze**) split the Weekly MON Prize Pool every Sunday at 23:59 UTC.

---

## 2. Rules, Tokenomics & Fairness Limits

### Game Rules

| Situation | Outcome |
|---|---|
| Duel created | Creator locks `0.05 MON`; creator cannot join own duel |
| Duel cancelled | Before a second player joins, creator calls `cancelDuel(id)` for a full `0.05 MON` refund |
| Duel joined | Second player locks `0.05 MON`; `0.10 MON` splits **90% (`0.09 MON`) → `weeklyPrizePool`**, **10% (`0.01 MON`) → `protocolTreasury`** |
| Ready-Up (20s window) | Both players must call `startRound(id)` within 20s. Missing player forfeits; if neither readies up, no winner and **no refund** |
| Round start | Contract sets `signalBlock = block.number + 14 + (pseudoRandom % 16)` |
| Shot before `signalBlock` | **Foul (jam):** opponent wins the round |
| First valid shot at/after `signalBlock` | Wins the round (same-block ties decided by tx order) |
| Best of 3 | First to 2 round wins earns **`+30` Season Rank** (loser **`-20`**, floored at `0`), subject to a `60s` pair cooldown |
| Weekly Season Distribution | Ends every **Sunday 23:59 UTC** (or Owner demo trigger). Splits `weeklyPrizePool`: **50% / 30% / 20%** (3+ players), **65% / 35%** (2 players), **100%** (1 player) — including 0-point participants. Seasonal rank resets; all-time stats persist |
| Round timeout (`40` blocks) | Either player can call `voidRound(id)` to restart |
| Opponent abandons active round | After `60s` idle, waiting player calls `claimAbandoned(id)` for the win |

### Fairness, Security & Known Limits

- **Block granularity & network latency:** The chain only knows which block a shot landed in. Same-block ties are decided by transaction ordering inside the block, and lower network latency gives an advantage.
- **Predictable signal (script risk):** `signalBlock` is readable on-chain in this testnet MVP. Commit-reveal (hidden signal) is on the mainnet roadmap.
- **Testnet trophy farming:** On a free testnet, Sybil self-play is possible; the contract enforces a symmetric `60`-second pair cooldown (`lastTrophyMatch`) to slow farming.
- **Escrow safety:** All MON transfers (`cancelDuel`, `joinDuel` treasury split, `distributeSeasonRewards`) strictly follow **Checks-Effects-Interactions (CEI)**, OpenZeppelin `ReentrancyGuard`, and low-level `.call{value: ...}("")` (required on Monad due to higher cold account access gas costs).
- **Testnet burner key:** Stored in `sessionStorage` for testnet use only to eliminate wallet pop-ups. Never import a mainnet key.

---

## 3. Deployed Contract & Monad Testnet Details

| Field | Value |
|---|---|
| **Contract (`FlashDuel`)** | `0x638f0433327045cf3e8f561b570e07175387d134` |
| **Explorer Link** | [https://testnet.monadvision.com/address/0x638f0433327045cf3e8f561b570e07175387d134](https://testnet.monadvision.com/address/0x638f0433327045cf3e8f561b570e07175387d134) |
| **Chain ID** | `10143` |
| **Native Token** | `MON` |
| **Official RPC URL** | `https://testnet-rpc.monad.xyz` (frontend uses fallback: Ankr → dRPC → official) |
| **WebSocket URL** | `wss://testnet-rpc.monad.xyz` |
| **Block Explorer** | `https://testnet.monadvision.com` |

---

## 4. How to Run Locally

```bash
# 1. Contracts & Tests
npm install
npm run compile
npm test

# 2. Deploy to Monad Testnet
cp .env.example .env
# Add DEPLOYER_PRIVATE_KEY to .env
npm run deploy:testnet

# 3. Frontend
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (or open two browser windows side-by-side — each tab gets its own `sessionStorage` Game Key).

---

## 5. Honest Weaknesses & Answers

| Question | Answer |
|---|---|
| Why blockchain for a game? | The referee, weekly prize pool escrow, and Top-3 season distribution are public and tamper-proof. |
| Is this gambling? | No. It is a skill-based arcade leaderboard entry fee on testnet funding a weekly Top-3 tournament prize pool. |
| Is it really measuring reflexes? | Not precisely. Shots are ordered by block and transaction order; network latency matters. Stated openly. |
| Can someone cheat with a script? | In the testnet MVP, yes (`signalBlock` is readable). Mainnet roadmap adds commit-reveal hidden signals. |
| Can funds get stuck in the contract? | No. Unjoined duels are 100% refundable via `cancelDuel`, timed-out rounds void via `voidRound`, and weekly pools distribute automatically. |
| Do players need a wallet? | Only once to fund their throwaway browser Game Key; all shots and actions are signed pop-up-free. |

---

## 6. Roadmap

- **Hidden signal (commit-reveal / VRF)** for real-value mainnet duels
- **8-player bracket tournaments**
- **Reflex analytics & deterministic feint signals**

---

## 7. Demo Video

- **Demo Video Link:** `[ADD DEMO VIDEO LINK HERE]`
