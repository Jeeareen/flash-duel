import fs from "node:fs";
import path from "node:path";
import hre from "hardhat";
import { decodeEventLog, formatEther, type Address } from "viem";

async function main() {
  const depPath = path.join(__dirname, "..", "deployments", `${hre.network.name}.json`);
  const dep = JSON.parse(fs.readFileSync(depPath, "utf8"));
  const [owner] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();

  const flashDuel = await hre.viem.getContractAt("FlashDuel", dep.address as Address);
  const season = await flashDuel.read.currentSeason();
  const pool = await flashDuel.read.weeklyPrizePool();

  console.log(`Distributing Season #${season} Weekly Prize Pool (${formatEther(pool)} MON)...`);

  const hash = await flashDuel.write.distributeSeasonRewards({ account: owner.account });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  for (const log of receipt.logs) {
    try {
      const decoded = decodeEventLog({ abi: flashDuel.abi, data: log.data, topics: log.topics });
      if (decoded.eventName === "SeasonDistributed") {
        const a = decoded.args as unknown as {
          seasonId: bigint;
          winners: readonly [string, string, string];
          payouts: readonly [bigint, bigint, bigint];
        };
        console.log(`\nSeason #${a.seasonId} Distributed! Tx: ${hash}`);
        console.log(`  1st (50%): ${a.winners[0]} -> ${formatEther(a.payouts[0])} MON`);
        console.log(`  2nd (30%): ${a.winners[1]} -> ${formatEther(a.payouts[1])} MON`);
        console.log(`  3rd (20%): ${a.winners[2]} -> ${formatEther(a.payouts[2])} MON`);
      }
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
