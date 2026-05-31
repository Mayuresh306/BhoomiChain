const { ethers, network } = require("hardhat");

async function main() {
  console.log("Deploying BhoomiChain to", network.name, "...\n");

  const [deployer] = await ethers.getSigners();
  console.log("Deployer address :", deployer.address);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Deployer balance :", ethers.formatEther(balance), "ETH\n");

  const LandRegistry = await ethers.getContractFactory("LandRegistry");
  const contract     = await LandRegistry.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log("✅ LandRegistry deployed to:", address);
  console.log(`→ Verify: npx hardhat verify --network ${network.name} ${address}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => { console.error(err); process.exit(1); });