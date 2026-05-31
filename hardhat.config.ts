require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 }
    }
  },
  networks: {
    hardhat: {},
    sepolia: {
      url     : process.env.SEPOLIA_RPC_URL || "",
      accounts: process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [],
    }
  },
  etherscan: {
  apiKey: {
    sepolia: process.env.ETHERSCAN_API_KEY  // replace with your key
  },
  customChains: [
    {
      network: "sepolia",
      chainId: 11155111,
      urls: {
        apiURL: "https://api.etherscan.io/v2/api?chainid=11155111",
        browserURL: "https://sepolia.etherscan.io/"
      }
    }
  ]
}
};
