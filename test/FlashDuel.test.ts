import { expect } from "chai";
import hre from "hardhat";
import { loadFixture, mine, time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { decodeEventLog, getAddress, parseEther } from "viem";

const ENTRY_FEE = parseEther("0.05");
const POOL_PER_MATCH = parseEther("0.09");     // 90% of 0.10 MON
const TREASURY_PER_MATCH = parseEther("0.01"); // 10% of 0.10 MON

describe("FlashDuel (Ranked Season + 90/10 Weekly Prize Pool)", function () {
  async function deployFixture() {
    const [owner, p1, p2, p3, p4, treasury] = await hre.viem.getWalletClients();
    const publicClient = await hre.viem.getPublicClient();
    const flashDuel = await hre.viem.deployContract("FlashDuel", [treasury.account.address]);

    return { flashDuel, owner, p1, p2, p3, p4, treasury, publicClient };
  }

  async function playRankedMatch(
    flashDuel: Awaited<ReturnType<typeof deployFixture>>["flashDuel"],
    publicClient: Awaited<ReturnType<typeof deployFixture>>["publicClient"],
    creator: Awaited<ReturnType<typeof deployFixture>>["p1"],
    joiner: Awaited<ReturnType<typeof deployFixture>>["p1"],
    winner: Awaited<ReturnType<typeof deployFixture>>["p1"]
  ) {
    const duelId = await flashDuel.read.nextDuelId();
    await flashDuel.write.createDuel({ account: creator.account, value: ENTRY_FEE });
    await flashDuel.write.joinDuel([duelId], { account: joiner.account, value: ENTRY_FEE });

    for (let r = 0; r < 2; r++) {
      await flashDuel.write.startRound([duelId], { account: creator.account });
      const duel = await flashDuel.read.duels([duelId]);
      const cur = await publicClient.getBlockNumber();
      if (cur < duel[5]) {
        await mine(Number(duel[5] - cur));
      }
      await flashDuel.write.shoot([duelId], { account: winner.account });
    }
    return duelId;
  }

  it("splits 0.10 MON combined entry into 90% weeklyPrizePool (0.09 MON) and 10% protocolTreasury (0.01 MON) with no per-match MON payout", async function () {
    const { flashDuel, p1, p2, treasury, publicClient } = await loadFixture(deployFixture);

    await flashDuel.write.createDuel({ account: p1.account, value: ENTRY_FEE });
    const treasuryBefore = await publicClient.getBalance({ address: treasury.account.address });

    await flashDuel.write.joinDuel([1n], { account: p2.account, value: ENTRY_FEE });

    const treasuryAfter = await publicClient.getBalance({ address: treasury.account.address });
    expect(treasuryAfter - treasuryBefore).to.equal(TREASURY_PER_MATCH);
    expect(await flashDuel.read.weeklyPrizePool()).to.equal(POOL_PER_MATCH);
    expect(await publicClient.getBalance({ address: flashDuel.address })).to.equal(POOL_PER_MATCH);

    // Play 2 valid rounds -> Rank points only, pool remains intact in contract
    for (let r = 0; r < 2; r++) {
      await flashDuel.write.startRound([1n], { account: p1.account });
      const d = await flashDuel.read.duels([1n]);
      const cur = await publicClient.getBlockNumber();
      await mine(Number(d[5] - cur));
      await flashDuel.write.shoot([1n], { account: p1.account });
    }

    expect(await flashDuel.read.weeklyPrizePool()).to.equal(POOL_PER_MATCH);
    expect(await flashDuel.read.trophies([p1.account.address])).to.equal(50n);
    expect(await flashDuel.read.trophies([p2.account.address])).to.equal(0n);
    expect(await flashDuel.read.allTimeTrophies([p1.account.address])).to.equal(50n);
    expect(await flashDuel.read.allTimeWins([p1.account.address])).to.equal(1n);
  });

  it("refunds full 0.05 MON on cancelDuel and allows owner to adjust protocolFeeBps", async function () {
    const { flashDuel, owner, p1, p2, treasury, publicClient } = await loadFixture(deployFixture);

    await expect(
      flashDuel.write.createDuel({ account: p1.account, value: parseEther("0.01") })
    ).to.be.rejectedWith("InvalidEntryFee");

    await flashDuel.write.createDuel({ account: p1.account, value: ENTRY_FEE });
    const balBefore = await publicClient.getBalance({ address: p1.account.address });
    const hash = await flashDuel.write.cancelDuel([1n], { account: p1.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const gasCost = receipt.gasUsed * receipt.effectiveGasPrice;
    const balAfter = await publicClient.getBalance({ address: p1.account.address });

    expect(balAfter + gasCost - balBefore).to.equal(ENTRY_FEE);
    expect(await flashDuel.read.weeklyPrizePool()).to.equal(0n);

    // Owner adjusts protocolFeeBps to 5% (500 bps)
    await expect(
      flashDuel.write.setProtocolFeeBps([500n], { account: p1.account })
    ).to.be.rejectedWith("NotOwner");
    await flashDuel.write.setProtocolFeeBps([500n], { account: owner.account });

    await flashDuel.write.createDuel({ account: p1.account, value: ENTRY_FEE });
    const tBefore = await publicClient.getBalance({ address: treasury.account.address });
    await flashDuel.write.joinDuel([2n], { account: p2.account, value: ENTRY_FEE });
    const tAfter = await publicClient.getBalance({ address: treasury.account.address });

    expect(tAfter - tBefore).to.equal(parseEther("0.005")); // 5% of 0.10 MON
    expect(await flashDuel.read.weeklyPrizePool()).to.equal(parseEther("0.095")); // 95%
  });

  it("distributes weeklyPrizePool 50/30/20 to Top 3, emits SeasonDistributed(seasonId, winners[3], payouts[3]), resets season, and keeps all-time stats", async function () {
    const { flashDuel, owner, p1, p2, p3, p4, publicClient } = await loadFixture(deployFixture);

    // p1: 150, p2: 100, p3: 50, p4: 0
    await playRankedMatch(flashDuel, publicClient, p1, p4, p1);
    await time.increase(61);
    await playRankedMatch(flashDuel, publicClient, p1, p4, p1);
    await time.increase(61);
    await playRankedMatch(flashDuel, publicClient, p1, p4, p1);

    await playRankedMatch(flashDuel, publicClient, p2, p4, p2);
    await time.increase(61);
    await playRankedMatch(flashDuel, publicClient, p2, p4, p2);

    await playRankedMatch(flashDuel, publicClient, p3, p4, p3);

    // 6 matches * 0.09 MON = 0.54 MON
    const expectedPool = POOL_PER_MATCH * 6n;
    expect(await flashDuel.read.weeklyPrizePool()).to.equal(expectedPool);

    // Non-owner reverts before 7 days
    await expect(
      flashDuel.write.distributeSeasonRewards({ account: p4.account })
    ).to.be.rejectedWith("SeasonNotEnded");

    const b1Before = await publicClient.getBalance({ address: p1.account.address });
    const b2Before = await publicClient.getBalance({ address: p2.account.address });
    const b3Before = await publicClient.getBalance({ address: p3.account.address });

    const hash = await flashDuel.write.distributeSeasonRewards({ account: owner.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    const b1After = await publicClient.getBalance({ address: p1.account.address });
    const b2After = await publicClient.getBalance({ address: p2.account.address });
    const b3After = await publicClient.getBalance({ address: p3.account.address });

    const expected1st = (expectedPool * 5000n) / 10000n; // 0.27 MON
    const expected2nd = (expectedPool * 3000n) / 10000n; // 0.162 MON
    const expected3rd = expectedPool - expected1st - expected2nd; // 0.108 MON

    expect(b1After - b1Before).to.equal(expected1st);
    expect(b2After - b2Before).to.equal(expected2nd);
    expect(b3After - b3Before).to.equal(expected3rd);

    const evt = receipt.logs
      .map((log) => {
        try {
          return decodeEventLog({ abi: flashDuel.abi, data: log.data, topics: log.topics });
        } catch {
          return null;
        }
      })
      .find((e) => e?.eventName === "SeasonDistributed");

    expect(evt).to.not.equal(undefined);
    const args = evt!.args as unknown as {
      seasonId: bigint;
      winners: readonly [string, string, string];
      payouts: readonly [bigint, bigint, bigint];
    };
    expect(args.seasonId).to.equal(1n);
    expect(getAddress(args.winners[0])).to.equal(getAddress(p1.account.address));
    expect(getAddress(args.winners[1])).to.equal(getAddress(p2.account.address));
    expect(getAddress(args.winners[2])).to.equal(getAddress(p3.account.address));
    expect(args.payouts[0]).to.equal(expected1st);
    expect(args.payouts[1]).to.equal(expected2nd);
    expect(args.payouts[2]).to.equal(expected3rd);

    // Season reset to 2, all-time preserved
    expect(await flashDuel.read.currentSeason()).to.equal(2n);
    expect(await flashDuel.read.weeklyPrizePool()).to.equal(0n);
    expect(await flashDuel.read.trophies([p1.account.address])).to.equal(0n);
    expect(await flashDuel.read.allTimeTrophies([p1.account.address])).to.equal(150n);
    expect(await flashDuel.read.allTimeWins([p1.account.address])).to.equal(3n);
  });
});
