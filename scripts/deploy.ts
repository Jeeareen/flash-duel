import fs from "node:fs";
import path from "node:path";
import hre from "hardhat";
import { formatEther, type Address } from "viem";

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

  const protocolTreasury = (process.env.PROTOCOL_TREASURY || deployer.account.address) as Address;

  console.log(`Network:           ${hre.network.name} (chainId: ${chainId})`);
  console.log(`Deployer (Owner):  ${deployer.account.address}`);
  console.log(`Protocol Treasury: ${protocolTreasury}`);
  console.log(`Balance:           ${formatEther(balance)} MON`);

  if (balance === 0n) {
    throw new Error("Deployer has 0 MON balance. Fund it on Monad testnet before deploying.");
  }

  console.log("\nDeploying FlashDuel (Ranked Season + 90/10 Weekly Prize Pool)...");
  const flashDuel = await hre.viem.deployContract("FlashDuel", [protocolTreasury]);

  const [entryFee, feeBps, currentSeason, seasonEndTime] = await Promise.all([
    flashDuel.read.ENTRY_FEE(),
    flashDuel.read.protocolFeeBps(),
    flashDuel.read.currentSeason(),
    flashDuel.read.seasonEndTime(),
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
    protocolTreasury,
    explorerUrl: `${EXPLORER_BASE_URL}/address/${flashDuel.address}`,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };
  const serialized = JSON.stringify(deploymentInfo, null, 2) + "\n";
  fs.writeFileSync(outPath, serialized, "utf8");
  const frontendDeploymentPath = path.join(
    __dirname,
    "..",
    "frontend",
    "src",
    "config",
    `${hre.network.name}.json`
  );
  fs.writeFileSync(frontendDeploymentPath, serialized, "utf8");

  console.log("\nFlashDuel deployed!");
  console.log(`Address:         ${flashDuel.address}`);
  console.log(`Explorer:        ${deploymentInfo.explorerUrl}`);
  console.log(`ENTRY_FEE:       ${formatEther(entryFee)} MON`);
  console.log(`SPLIT:           ${100 - Number(feeBps) / 100}% Weekly Pool / ${Number(feeBps) / 100}% Treasury`);
  console.log(`SEASON:          #${currentSeason} (ends ${new Date(Number(seasonEndTime) * 1000).toISOString()})`);
  console.log(`Saved to:        ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
