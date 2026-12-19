import { expect } from "chai";
import hre from "hardhat";
import { loadFixture, mine, time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { getAddress, parseEther } from "viem";

const ENTRY_FEE = parseEther("0.01");
const POT = parseEther("0.02");

describe("FlashDuel", function () {
  async function deployFixture() {
    const [playerA, playerB, stranger] = await hre.viem.getWalletClients();
    const publicClient = await hre.viem.getPublicClient();
    const flashDuel = await hre.viem.deployContract("FlashDuel");

    return { flashDuel, playerA, playerB, stranger, publicClient };
  }

  async function createAndJoin(
    flashDuel: Awaited<ReturnType<typeof deployFixture>>["flashDuel"],
    playerA: Awaited<ReturnType<typeof deployFixture>>["playerA"],
    playerB: Awaited<ReturnType<typeof deployFixture>>["playerB"]
  ): Promise<bigint> {
    const duelId = await flashDuel.read.nextDuelId();
    await flashDuel.write.createDuel({ account: playerA.account, value: ENTRY_FEE });
    await flashDuel.write.joinDuel([duelId], { account: playerB.account, value: ENTRY_FEE });
    return duelId;
  }

  async function playValidRound(
    flashDuel: Awaited<ReturnType<typeof deployFixture>>["flashDuel"],
    publicClient: Awaited<ReturnType<typeof deployFixture>>["publicClient"],
    duelId: bigint,
    starter: Awaited<ReturnType<typeof deployFixture>>["playerA"],
    winner: Awaited<ReturnType<typeof deployFixture>>["playerA"]
  ) {
    await flashDuel.write.startRound([duelId], { account: starter.account });
    const duel = await flashDuel.read.duels([duelId]);
    const signalBlock = duel[5];
    const currentBlock = await publicClient.getBlockNumber();
    if (currentBlock < signalBlock) {
      await mine(Number(signalBlock - currentBlock));
    }
    return flashDuel.write.shoot([duelId], { account: winner.account });
  }

  describe("Create, Cancel, and Join", function () {
    it("creates a duel with exact ENTRY_FEE and locks funds", async function () {
      const { flashDuel, playerA, publicClient } = await loadFixture(deployFixture);

      const hash = await flashDuel.write.createDuel({
        account: playerA.account,
        value: ENTRY_FEE,
      });
      await publicClient.waitForTransactionReceipt({ hash });

      const duel = await flashDuel.read.duels([1n]);
      expect(getAddress(duel[0])).to.equal(getAddress(playerA.account.address));
      expect(duel[7]).to.equal(1); // DuelStatus.Open

      const contractBalance = await publicClient.getBalance({ address: flashDuel.address });
      expect(contractBalance).to.equal(ENTRY_FEE);

      const players = await flashDuel.read.getPlayers();
      expect(players.map(getAddress)).to.deep.equal([getAddress(playerA.account.address)]);
    });

    it("reverts createDuel on wrong entry fee", async function () {
      const { flashDuel, playerA } = await loadFixture(deployFixture);

      await expect(
        flashDuel.write.createDuel({ account: playerA.account, value: 0n })
      ).to.be.rejectedWith("InvalidEntryFee");

      await expect(
        flashDuel.write.createDuel({ account: playerA.account, value: parseEther("0.005") })
      ).to.be.rejectedWith("InvalidEntryFee");

      await expect(
        flashDuel.write.createDuel({ account: playerA.account, value: parseEther("0.02") })
      ).to.be.rejectedWith("InvalidEntryFee");
    });

    it("cancels an open duel and refunds exact ENTRY_FEE to creator", async function () {
      const { flashDuel, playerA, publicClient } = await loadFixture(deployFixture);

      await flashDuel.write.createDuel({ account: playerA.account, value: ENTRY_FEE });

      const balBefore = await publicClient.getBalance({ address: playerA.account.address });
      const hash = await flashDuel.write.cancelDuel([1n], { account: playerA.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const gasCost = receipt.gasUsed * receipt.effectiveGasPrice;
      const balAfter = await publicClient.getBalance({ address: playerA.account.address });

      expect(balAfter + gasCost - balBefore).to.equal(ENTRY_FEE);

      const duel = await flashDuel.read.duels([1n]);
      expect(duel[7]).to.equal(3); // DuelStatus.Cancelled

      const contractBalance = await publicClient.getBalance({ address: flashDuel.address });
      expect(contractBalance).to.equal(0n);
    });

    it("reverts cancelDuel for non-creator or already joined duel", async function () {
      const { flashDuel, playerA, playerB, stranger } = await loadFixture(deployFixture);

      await flashDuel.write.createDuel({ account: playerA.account, value: ENTRY_FEE });

      await expect(
        flashDuel.write.cancelDuel([1n], { account: stranger.account })
      ).to.be.rejectedWith("NotCreator");

      await flashDuel.write.joinDuel([1n], { account: playerB.account, value: ENTRY_FEE });

      await expect(
        flashDuel.write.cancelDuel([1n], { account: playerA.account })
      ).to.be.rejectedWith("DuelNotOpen");
    });

    it("joins with exact fee and prevents joining own duel or paying wrong fee", async function () {
      const { flashDuel, playerA, playerB, publicClient } = await loadFixture(deployFixture);

      await flashDuel.write.createDuel({ account: playerA.account, value: ENTRY_FEE });

      await expect(
        flashDuel.write.joinDuel([1n], { account: playerA.account, value: ENTRY_FEE })
      ).to.be.rejectedWith("CannotJoinOwnDuel");

      await expect(
        flashDuel.write.joinDuel([1n], { account: playerB.account, value: parseEther("0.001") })
      ).to.be.rejectedWith("InvalidEntryFee");

      await flashDuel.write.joinDuel([1n], { account: playerB.account, value: ENTRY_FEE });

      const duel = await flashDuel.read.duels([1n]);
      expect(getAddress(duel[1])).to.equal(getAddress(playerB.account.address));
      expect(duel[7]).to.equal(2); // DuelStatus.Active

      const contractBalance = await publicClient.getBalance({ address: flashDuel.address });
      expect(contractBalance).to.equal(POT);
    });
  });

  describe("Rounds, Fouls, Valid Shots, and Best-of-3 Payout", function () {
    it("starts a round with signalBlock within [block + MIN_DELAY, block + MIN_DELAY + RANGE - 1]", async function () {
      const { flashDuel, playerA, playerB, publicClient } = await loadFixture(deployFixture);
      const duelId = await createAndJoin(flashDuel, playerA, playerB);

      const minDelay = await flashDuel.read.MIN_DELAY_BLOCKS();
      const range = await flashDuel.read.DELAY_RANGE_BLOCKS();

      const hash = await flashDuel.write.startRound([duelId], { account: playerB.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const duel = await flashDuel.read.duels([duelId]);
      const signalBlock = duel[5];

      expect(duel[4]).to.equal(1); // roundNumber
      expect(signalBlock >= receipt.blockNumber + minDelay).to.equal(true);
      expect(signalBlock < receipt.blockNumber + minDelay + range).to.equal(true);

      // Cannot start another round while one is active
      await expect(
        flashDuel.write.startRound([duelId], { account: playerA.account })
      ).to.be.rejectedWith("RoundAlreadyActive");
    });

    it("treats early shot by Player A as foul (Player B wins round) and early shot by Player B as foul (Player A wins round)", async function () {
      const { flashDuel, playerA, playerB } = await loadFixture(deployFixture);
      const duelId = await createAndJoin(flashDuel, playerA, playerB);

      // Round 1: Player A shoots immediately (before signalBlock) -> foul -> Player B gets point
      await flashDuel.write.startRound([duelId], { account: playerA.account });
      await flashDuel.write.shoot([duelId], { account: playerA.account });

      let duel = await flashDuel.read.duels([duelId]);
      expect(duel[2]).to.equal(0); // winsA
      expect(duel[3]).to.equal(1); // winsB
      expect(duel[5]).to.equal(0n); // signalBlock cleared

      // Round 2: Player B shoots immediately (before signalBlock) -> foul -> Player A gets point
      await flashDuel.write.startRound([duelId], { account: playerB.account });
      await flashDuel.write.shoot([duelId], { account: playerB.account });

      duel = await flashDuel.read.duels([duelId]);
      expect(duel[2]).to.equal(1); // winsA
      expect(duel[3]).to.equal(1); // winsB
      expect(duel[7]).to.equal(2); // still Active
    });

    it("completes best of 3 with exact 2 * ENTRY_FEE payout and updates trophies", async function () {
      const { flashDuel, playerA, playerB, publicClient } = await loadFixture(deployFixture);
      const duelId = await createAndJoin(flashDuel, playerA, playerB);

      // Round 1: Player A wins validly
      await playValidRound(flashDuel, publicClient, duelId, playerA, playerA);
      let duel = await flashDuel.read.duels([duelId]);
      expect(duel[2]).to.equal(1);
      expect(duel[3]).to.equal(0);

      // Round 2: Player B wins validly
      await playValidRound(flashDuel, publicClient, duelId, playerB, playerB);
      duel = await flashDuel.read.duels([duelId]);
      expect(duel[2]).to.equal(1);
      expect(duel[3]).to.equal(1);

      // Round 3: Player A wins validly -> duel finishes and pays 0.02 MON
      await flashDuel.write.startRound([duelId], { account: playerA.account });
      duel = await flashDuel.read.duels([duelId]);
      const currentBlock = await publicClient.getBlockNumber();
      await mine(Number(duel[5] - currentBlock));

      const balBefore = await publicClient.getBalance({ address: playerA.account.address });
      const hash = await flashDuel.write.shoot([duelId], { account: playerA.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const gasCost = receipt.gasUsed * receipt.effectiveGasPrice;
      const balAfter = await publicClient.getBalance({ address: playerA.account.address });

      expect(balAfter + gasCost - balBefore).to.equal(POT);

      duel = await flashDuel.read.duels([duelId]);
      expect(duel[2]).to.equal(2);
      expect(duel[3]).to.equal(1);
      expect(duel[7]).to.equal(4); // DuelStatus.Finished

      const contractBalance = await publicClient.getBalance({ address: flashDuel.address });
      expect(contractBalance).to.equal(0n);

      expect(await flashDuel.read.trophies([playerA.account.address])).to.equal(30n);
      expect(await flashDuel.read.trophies([playerB.account.address])).to.equal(0n); // floored at 0
    });
  });

  describe("Trophy Math & Pair Farming Cooldown", function () {
    it("applies +30 / -20 with floor at 0 and enforces 60s pair cooldown regardless of player order", async function () {
      const { flashDuel, playerA, playerB, publicClient } = await loadFixture(deployFixture);

      // Match 1: A beats B -> A: 30, B: 0 (floored)
      const duel1 = await createAndJoin(flashDuel, playerA, playerB);
      await playValidRound(flashDuel, publicClient, duel1, playerA, playerA);
      await playValidRound(flashDuel, publicClient, duel1, playerA, playerA);

      expect(await flashDuel.read.trophies([playerA.account.address])).to.equal(30n);
      expect(await flashDuel.read.trophies([playerB.account.address])).to.equal(0n);

      // Match 2 immediately (within 60s cooldown, roles reversed: B creates, A joins, B wins)
      // Payout still happens, but trophies must NOT change
      const duel2 = await createAndJoin(flashDuel, playerB, playerA);
      await playValidRound(flashDuel, publicClient, duel2, playerA, playerB);
      const balBefore = await publicClient.getBalance({ address: playerB.account.address });
      const hash = await playValidRound(flashDuel, publicClient, duel2, playerA, playerB);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const gasCost = receipt.gasUsed * receipt.effectiveGasPrice;
      const balAfter = await publicClient.getBalance({ address: playerB.account.address });

      expect(balAfter + gasCost - balBefore).to.equal(POT);
      expect(await flashDuel.read.trophies([playerA.account.address])).to.equal(30n);
      expect(await flashDuel.read.trophies([playerB.account.address])).to.equal(0n);

      // Advance time past 60s cooldown -> Match 3: B beats A -> B: 30, A: 30 - 20 = 10
      await time.increase(61);
      const duel3 = await createAndJoin(flashDuel, playerA, playerB);
      await playValidRound(flashDuel, publicClient, duel3, playerA, playerB);
      await playValidRound(flashDuel, publicClient, duel3, playerA, playerB);

      expect(await flashDuel.read.trophies([playerB.account.address])).to.equal(30n);
      expect(await flashDuel.read.trophies([playerA.account.address])).to.equal(10n);

      // Advance past cooldown -> Match 4: B beats A again -> A: max(10 - 20, 0) = 0, B: 60
      await time.increase(61);
      const duel4 = await createAndJoin(flashDuel, playerA, playerB);
      await playValidRound(flashDuel, publicClient, duel4, playerA, playerB);
      await playValidRound(flashDuel, publicClient, duel4, playerA, playerB);

      expect(await flashDuel.read.trophies([playerB.account.address])).to.equal(60n);
      expect(await flashDuel.read.trophies([playerA.account.address])).to.equal(0n);
    });
  });

  describe("Void Round and Abandoned Claim", function () {
    it("voids a round after ROUND_TIMEOUT_BLOCKS and allows restarting", async function () {
      const { flashDuel, playerA, playerB, publicClient } = await loadFixture(deployFixture);
      const duelId = await createAndJoin(flashDuel, playerA, playerB);

      await flashDuel.write.startRound([duelId], { account: playerA.account });
      const duel = await flashDuel.read.duels([duelId]);
      const signalBlock = duel[5];
      const timeoutBlocks = await flashDuel.read.ROUND_TIMEOUT_BLOCKS();

      // Before timeout: voidRound reverts
      await expect(
        flashDuel.write.voidRound([duelId], { account: playerA.account })
      ).to.be.rejectedWith("RoundNotTimedOut");

      // Warp past signalBlock + ROUND_TIMEOUT_BLOCKS
      const currentBlock = await publicClient.getBlockNumber();
      await mine(Number(signalBlock + timeoutBlocks - currentBlock + 1n));

      // Shooting after timeout reverts
      await expect(
        flashDuel.write.shoot([duelId], { account: playerA.account })
      ).to.be.rejectedWith("RoundTimedOut");

      // Void round succeeds and resets signalBlock
      await flashDuel.write.voidRound([duelId], { account: playerB.account });
      const duelAfterVoid = await flashDuel.read.duels([duelId]);
      expect(duelAfterVoid[5]).to.equal(0n);

      // Can start a fresh round afterwards
      await flashDuel.write.startRound([duelId], { account: playerA.account });
      const duelRestarted = await flashDuel.read.duels([duelId]);
      expect(duelRestarted[4]).to.equal(2); // roundNumber incremented
      expect(duelRestarted[5] > 0n).to.equal(true);
    });

    it("claims abandoned duel after ABANDON_TIMEOUT with full pot and trophies, and resets timer on active play", async function () {
      const { flashDuel, playerA, playerB, publicClient } = await loadFixture(deployFixture);
      const duelId = await createAndJoin(flashDuel, playerA, playerB);

      // Cannot claim immediately
      await expect(
        flashDuel.write.claimAbandoned([duelId], { account: playerA.account })
      ).to.be.rejectedWith("AbandonTimeoutNotReached");

      // Advance 40s, then startRound -> resets lastActionAt
      await time.increase(40);
      await flashDuel.write.startRound([duelId], { account: playerA.account });

      // Advance another 40s (80s total, but only 40s since startRound) -> still cannot claim
      await time.increase(40);
      await expect(
        flashDuel.write.claimAbandoned([duelId], { account: playerA.account })
      ).to.be.rejectedWith("AbandonTimeoutNotReached");

      // Advance 25 more seconds (65s since lastActionAt) -> claim succeeds
      await time.increase(25);
      const balBefore = await publicClient.getBalance({ address: playerB.account.address });
      const hash = await flashDuel.write.claimAbandoned([duelId], { account: playerB.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const gasCost = receipt.gasUsed * receipt.effectiveGasPrice;
      const balAfter = await publicClient.getBalance({ address: playerB.account.address });

      expect(balAfter + gasCost - balBefore).to.equal(POT);

      const duel = await flashDuel.read.duels([duelId]);
      expect(duel[7]).to.equal(4); // DuelStatus.Finished
      expect(await flashDuel.read.trophies([playerB.account.address])).to.equal(30n);
      expect(await publicClient.getBalance({ address: flashDuel.address })).to.equal(0n);
    });
  });

  describe("Access Control", function () {
    it("reverts all player-only actions from unauthorized addresses", async function () {
      const { flashDuel, playerA, playerB, stranger, publicClient } = await loadFixture(deployFixture);
      const duelId = await createAndJoin(flashDuel, playerA, playerB);

      await expect(
        flashDuel.write.startRound([duelId], { account: stranger.account })
      ).to.be.rejectedWith("NotDuelPlayer");

      await flashDuel.write.startRound([duelId], { account: playerA.account });

      await expect(
        flashDuel.write.shoot([duelId], { account: stranger.account })
      ).to.be.rejectedWith("NotDuelPlayer");

      const duel = await flashDuel.read.duels([duelId]);
      const timeoutBlocks = await flashDuel.read.ROUND_TIMEOUT_BLOCKS();
      const currentBlock = await publicClient.getBlockNumber();
      await mine(Number(duel[5] + timeoutBlocks - currentBlock + 1n));

      await expect(
        flashDuel.write.voidRound([duelId], { account: stranger.account })
      ).to.be.rejectedWith("NotDuelPlayer");

      await time.increase(65);

      await expect(
        flashDuel.write.claimAbandoned([duelId], { account: stranger.account })
      ).to.be.rejectedWith("NotDuelPlayer");
    });
  });
});
