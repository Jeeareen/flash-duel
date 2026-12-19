import fs from "node:fs";
import path from "node:path";
import hre from "hardhat";
import { formatEther } from "viem";

const EXPLORER_BASE_URL = "https://testnet.monadvision.com";

async function main() {
  if (!process.env.DEPLOYER_PRIVATE_KEY) {
    throw new Error(
      "Missing DEPLOYER_PRIVATE_KEY in .env. Copy .env.example to .env and set your funded Monad testnet key."
    );
  }

  const [deployer] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const chainId = await publicClient.getChainId();
  const balance = await publicClient.getBalance({ address: deployer.account.address });

  console.log(`Network:  ${hre.network.name} (chainId: ${chainId})`);
  console.log(`Deployer: ${deployer.account.address}`);
  console.log(`Balance:  ${formatEther(balance)} MON`);

  if (balance === 0n) {
    throw new Error("Deployer has 0 MON balance. Fund it on Monad testnet before deploying.");
  }

  console.log("\nDeploying FlashDuel...");
  const flashDuel = await hre.viem.deployContract("FlashDuel");

  const [entryFee, minDelay, delayRange, trophyCooldown] = await Promise.all([
    flashDuel.read.ENTRY_FEE(),
    flashDuel.read.MIN_DELAY_BLOCKS(),
    flashDuel.read.DELAY_RANGE_BLOCKS(),
    flashDuel.read.TROPHY_COOLDOWN(),
  ]);

  const artifact = await hre.artifacts.readArtifact("FlashDuel");
  const deploymentsDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(deploymentsDir, { recursive: true });

  const outPath = path.join(deploymentsDir, `${hre.network.name}.json`);
  const deploymentInfo = {
    network: hre.network.name,
    chainId,
    contractName: "FlashDuel",
    address: flashDuel.address,
    deployer: deployer.account.address,
    explorerUrl: `${EXPLORER_BASE_URL}/address/${flashDuel.address}`,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2) + "\n", "utf8");

  console.log("\nFlashDuel deployed!");
  console.log(`Address:         ${flashDuel.address}`);
  console.log(`Explorer:        ${deploymentInfo.explorerUrl}`);
  console.log(`ENTRY_FEE:       ${formatEther(entryFee)} MON`);
  console.log(`MIN_DELAY:       ${minDelay} blocks`);
  console.log(`DELAY_RANGE:     ${delayRange} blocks`);
  console.log(`TROPHY_COOLDOWN: ${trophyCooldown} seconds`);
  console.log(`Saved to:        ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
