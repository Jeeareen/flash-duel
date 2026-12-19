import hre from "hardhat";
import { formatEther, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

/**
 * Solo Demo Helper (Testnet Only):
 * Generates two fresh browser Game Keys, funds each with 0.05 MON from your
 * deployer wallet in .env, and prints two side-by-side localhost URLs so you
 * can playtest or record a full 1v1 duel alone.
 */
async function main() {
  const [funder] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();

  const fundAmount = parseEther("0.2");
  const keyA = generatePrivateKey();
  const keyB = generatePrivateKey();
  const accA = privateKeyToAccount(keyA);
  const accB = privateKeyToAccount(keyB);

  console.log(`Funder: ${funder.account.address}`);
  console.log(`Funding two testnet Game Keys with ${formatEther(fundAmount)} MON each...\n`);

  const hashA = await funder.sendTransaction({ to: accA.address, value: fundAmount });
  await publicClient.waitForTransactionReceipt({ hash: hashA });
  console.log(`Player A (${accA.address}) funded -> tx: ${hashA}`);

  const hashB = await funder.sendTransaction({ to: accB.address, value: fundAmount });
  await publicClient.waitForTransactionReceipt({ hash: hashB });
  console.log(`Player B (${accB.address}) funded -> tx: ${hashB}`);

  console.log("\nOpen these two URLs side by side while `npm run dev` is running in frontend/:\n");
  console.log(`Window A (Player A): http://localhost:5173/?key=${keyA}&label=PlayerA`);
  console.log(`Window B (Player B): http://localhost:5173/?key=${keyB}&label=PlayerB`);
  console.log("\n(The app stores each key in sessionStorage and immediately strips ?key= from the URL bar.)");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
