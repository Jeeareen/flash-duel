# Flash Duel

**A 1v1 reflex duel on Monad Testnet where the smart contract is both the referee and the escrow.**

Two players lock a fixed entry fee (`0.01 MON`) into `FlashDuel.sol`, a signal block arrives after a pseudo-random delay, and the first valid shot confirmed on Monad wins the round. Best of 3 wins the duel, immediately receives the full `0.02 MON` pot, and updates on-chain trophies (`+30` winner / `-20` loser, floored at `0`) with UI-derived leagues (Bronze, Silver, Gold). No backend, no house rake, and zero wallet pop-ups during gameplay.

---

## 1. How to Play

1. **Fund your browser Game Key:** Connect a Monad Testnet wallet and click **Fund Game Key (+0.25 MON)** once (covers entry fees + gas for multiple duels). All duel actions are signed directly by this throwaway testnet key with zero wallet pop-ups.
2. **Create or join a duel:** Lock `0.01 MON` to create an open duel (or cancel for a full refund before anyone joins). A second player locks `0.01 MON` to activate the `0.02 MON` pot.
3. **Wait on `READY...`:** Click **Start Next Round**. The contract picks a `signalBlock` between `8` and `19` blocks ahead.
4. **Shoot at the signal:** When the arena flashes green (`FIRE!`), click **SHOOT** or press **Spacebar**. Shooting before `signalBlock` is a **foul** and awards the round to your opponent.
5. **Win the pot & climb leagues:** First to 2 round wins immediately receives `0.02 MON` from escrow, gains `+30` trophies (loser `-20`, min `0`), and updates on the live leaderboard.

---

## 2. Rules, Escrow & Fairness Limits

### Game Rules

| Situation | Outcome |
|---|---|
| Duel created | Creator locks `0.01 MON`; one open slot; creator's trophies visible; creator cannot join own duel |
| Duel cancelled | Before a second player joins, creator calls `cancelDuel(id)` for a full `0.01 MON` refund |
| Duel joined | Second player locks `0.01 MON`; duel becomes active (`0.02 MON` pot) |
| Round start | Either player calls `startRound(id)`; contract sets `signalBlock = block.number + 8 + (pseudoRandom % 12)` |
| Shot before `signalBlock` | **Foul:** opponent wins the round |
| First valid shot at or after `signalBlock` | Wins the round |
| Two shots in the same block | Transaction execution order in that block decides (see Fairness below) |
| Best of 3 | First to 2 round wins takes the duel and receives `0.02 MON` immediately |
| Trophy update | Winner `+30`, Loser `-20` (minimum `0`, never negative) |
| Trophy farming guard | `60`-second cooldown on trophy updates between the same pair of addresses (order-independent) |
| Leagues (UI only) | Derived from `trophies(address)`: `0–99` Bronze, `100–249` Silver, `250+` Gold |
| No shot within `40` blocks after signal | Either player can call `voidRound(id)` to clear and restart the round |
| Opponent abandons active duel | After `60` seconds idle (`lastActionAt`), waiting player calls `claimAbandoned(id)` for the win, trophies, and full `0.02 MON` pot |

### Fairness, Security & Known Limits

- **Block granularity:** The chain only knows which block a shot landed in. Sub-block differences cannot be measured; same-block ties are decided by transaction ordering inside the block.
- **Network latency:** A player with lower RPC/network latency has an advantage. This does not measure pure human reflexes.
- **Predictable signal (script risk):** `signalBlock` is readable on-chain in this testnet MVP, so a bot could fire right at `signalBlock`. Commit-reveal (hidden signal) is on the roadmap for real-value mainnet play.
- **Testnet trophy farming:** On a free testnet, someone can open two wallets and farm trophies against themselves. The contract enforces a symmetric `60`-second pair cooldown (`lastTrophyMatch`) to slow farming, and we state this limit openly.
- **Escrow safety:** Funds are never stuck (`cancelDuel` for unjoined duels, `voidRound` for timed-out rounds, `claimAbandoned` for drop-offs). All MON payouts strictly follow **Checks-Effects-Interactions (CEI)**, OpenZeppelin `ReentrancyGuard`, and low-level `.call{value: ...}("")` (avoiding `.transfer()`'s 2300 gas stipend due to Monad's higher cold account access costs).
- **Testnet burner key:** The browser Game Key is stored in `sessionStorage` for testnet use only to eliminate wallet pop-ups. Never import or store a mainnet wallet private key in the browser.

---

## 3. Architecture & Contract Overview

- **Smart Contract ([contracts/FlashDuel.sol](contracts/FlashDuel.sol)):** Single self-contained Solidity `0.8.24` contract using OpenZeppelin `ReentrancyGuard`. Stores duels, `trophies(address)`, `lastTrophyMatch(bytes32)`, and a lightweight `players` array so the frontend reads the lobby and leaderboard directly without wide `eth_getLogs` scans.
- **Zero-Backend Frontend ([frontend/](frontend/)):** React + Vite + TypeScript + `wagmi` + `viem`.
  - Imports contract address and ABI directly from [deployments/monadTestnet.json](deployments/monadTestnet.json).
  - Uses a fallback RPC transport (`Ankr` → `dRPC` → official Monad RPC) with two-speed polling (`2.5s` in lobby, `500ms` active duel block/state sync).
  - Because Monad bills `gasLimit × gasPrice`, non-shoot actions run `estimateContractGas` + 15% buffer (also acting as a preflight revert guard), while `shoot()` uses a calibrated explicit gas limit (`135,000`) for minimum reaction latency.
  - Displays real measured send-to-confirmation latency (`ms`) and MonadVision links for every transaction.

---

## 4. Deployed Contract & Monad Testnet Details

| Field | Value |
|---|---|
| **Contract (`FlashDuel`)** | `0xfc006de28a3912799cda8ea08d2eec1e4084a310` |
| **Explorer Link** | [https://testnet.monadvision.com/address/0xfc006de28a3912799cda8ea08d2eec1e4084a310](https://testnet.monadvision.com/address/0xfc006de28a3912799cda8ea08d2eec1e4084a310) |
| **Chain ID** | `10143` |
| **Native Token** | `MON` |
| **Official RPC URL** | `https://testnet-rpc.monad.xyz` |
| **WebSocket URL** | `wss://testnet-rpc.monad.xyz` |
| **Block Explorer** | `https://testnet.monadvision.com` |

---

## 5. How to Run Locally

### Smart Contract (Hardhat + viem)

```bash
npm install
npm run compile
npm test
```

To deploy your own instance to Monad Testnet:

```bash
cp .env.example .env
# Add your funded Monad testnet DEPLOYER_PRIVATE_KEY to .env
npm run deploy:testnet
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### Solo Two-Window Playtest / Demo Helper

To fund two fresh testnet Game Keys (`0.2 MON` each) from your `.env` deployer and get two ready-to-open side-by-side URLs:

```bash
npm run demo:setup
```

---

## 6. Honest Weaknesses & Answers

| Question | Answer |
|---|---|
| Why blockchain for a game? | The referee and prize escrow are public and tamper-proof. Nobody can edit results or withhold payouts. |
| Is this gambling? | No. It is a skill-based micro-tournament entry fee on testnet with zero house edge; 100% of the pot goes to the winner. |
| Is it really measuring reflexes? | Not precisely. Shots are ordered by block and then by transaction order. Network speed also matters. This is stated openly. |
| Can someone cheat with a script? | In the testnet MVP, yes: the signal block is readable. For real-value mainnet use, the roadmap adds a hidden signal (commit-reveal). |
| Can funds get stuck in the contract? | No. Creators can cancel unjoined duels for a full refund, and waiting players can claim the pot if the opponent abandons. |
| Can someone farm trophies? | Testnet is free, so Sybil farming is possible. We added a 60s pair cooldown and state this limit openly. |
| Do players need a wallet? | They need a testnet wallet once to fund the browser Game Key (for gas + entry fees); the Game Key then signs shots without pop-ups. |

---

## 7. Roadmap

- **Hidden signal (commit-reveal / VRF):** Eliminate on-chain signal predictability for real-value mainnet duels.
- **8-player bracket tournaments:** Multi-round on-chain escrow brackets.
- **Reflex stats & feint signals:** Deterministic fake-flash feints and per-player reaction history.

---

## 8. Demo Video

- **Demo Video Link:** `[ADD DEMO VIDEO LINK HERE]`
