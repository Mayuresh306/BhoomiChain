# ⛓ BhoomiChain — Blockchain Land Registry

> **Every land parcel is an NFT. Every transfer needs official approval. Every record is immutable.**

BhoomiChain is a decentralized land registry system built on Ethereum. Each land parcel is minted as an **ERC-721 NFT** and assigned to a citizen's wallet. Ownership is transferred on-chain with mandatory government official approval — free NFT transfers are blocked at the contract level. All land deed documents are stored on **IPFS via Pinata**.

Built for the Indian land registry context, where land fraud and disputed ownership are real problems that blockchain can meaningfully solve.

---

## 🌐 Live
- [Live Website](https://bhoomi-chain-ten.vercel.app/)

## ✨ Features

- **Land as NFT** — each parcel is an ERC-721 token; ownership = NFT ownership
- **Role-based access control** — Admin, Government Official, Verifier, Citizen
- **Official-gated transfers** — citizens request, officials approve; direct ERC-721 transfers are blocked via `_beforeTokenTransfer` override
- **IPFS document storage** — land deed PDFs and map images pinned on Pinata; only the hash lives on-chain
- **Dispute management** — verifiers flag disputes, admins resolve; disputed land cannot be transferred
- **Full ownership history** — every transfer recorded on-chain with timestamp and approving official
- **Etherscan Sepolia compatible** — NFT metadata follows ERC-721 standard; viewable on OpenSea Sepolia testnet
- **Role-aware UI** — frontend auto-shows/hides features based on connected wallet role

---

## 🏗 Tech Stack

| Layer | Technology |
|-------|-----------|
| Smart Contract | Solidity `^0.8.24`, OpenZeppelin ERC-721, AccessControl |
| Development | Hardhat `2.x`, ethers.js |
| Frontend | Vanilla JS, Bootstrap Icons, ethers.js v6 CDN |
| Storage | IPFS via Pinata (file + JSON pinning) |
| Wallet | MetaMask |
| Network | Ethereum Sepolia Testnet |

---

## 📁 Project Structure

```
BhoomiChain/
├── contracts/
│   └── LandRegistry.sol        # Main ERC-721 contract
├── scripts/
│   └── deploy.js               # Hardhat deployment script
├── test/
│   └── LandRegistry.test.js    # Full test suite (30+ tests)
├── frontend/
│   ├── index.html              # Single-page app
│   ├── style.css               # Dark navy + gold theme
│   └── app.js                  # All contract interactions
├── hardhat.config.js
├── .env.example
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js `v18+`
- MetaMask browser extension
- Sepolia testnet ETH ([faucet](https://sepoliafaucet.com))
- [Alchemy](https://dashboard.alchemy.com) account (free RPC)
- [Pinata](https://app.pinata.cloud) account (free IPFS pinning)

### Installation

```bash
git clone https://github.com/Mayuresh306/Land_Registry_nft.git
cd Land_Registry_nft
npm install
```

### Environment Setup

```bash
cp .env.example .env
```

Fill in `.env`:

```env
SEPOLIA_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_ALCHEMY_KEY
PRIVATE_KEY=your_metamask_wallet_private_key
REACT_APP_PINATA_JWT=your_pinata_jwt_token
REACT_APP_CONTRACT_ADDRESS=0x_paste_after_deployment
```

> ⚠️ Never commit `.env` to GitHub. It is already in `.gitignore`.

---

## 🔨 Compile & Test

```bash
# Compile contracts
npx hardhat compile

# Run full test suite
npx hardhat test
```

---

## 🚢 Deployment

```bash
# Local Hardhat node
npx hardhat node
npx hardhat run scripts/deploy.js --network localhost

# Sepolia Testnet
npx hardhat run scripts/deploy.js --network sepolia
```

Copy the printed contract address into `frontend/app.js` → `CONTRACT_ADDRESS`.

```bash
# Verify on Etherscan
npx hardhat verify --network sepolia YOUR_CONTRACT_ADDRESS
```

---

## 🖥 Running the Frontend

Open `frontend/index.html` with **Live Server** in VS Code, or any static server:

```bash
python -m http.server 5500
# then open http://127.0.0.1:5500/frontend/index.html
```

---

## 🔐 Smart Contract

### Roles

| Role | Assigned by | Permissions |
|------|-------------|-------------|
| `DEFAULT_ADMIN_ROLE` | Deployer | Assign/revoke roles, resolve disputes |
| `OFFICIAL_ROLE` | Admin | Register land, verify, approve/reject transfers |
| `VERIFIER_ROLE` | Admin | Flag disputes |
| Citizen | — | Request transfers, view owned lands |

### Key Functions

```solidity
function registerLand(address owner, string location, uint256 area,
                      string documentHash, string metadataURI) external

function verifyLand(uint256 tokenId) external

function requestTransfer(uint256 tokenId, address newOwner) external

function approveAndTransfer(uint256 tokenId) external

function rejectTransfer(uint256 tokenId) external

function flagDispute(uint256 tokenId) external

function resolveDispute(uint256 tokenId) external

function getLand(uint256 tokenId) external view returns (LandParcel memory)

function getTransferHistory(uint256 tokenId) external view returns (TransferRecord[] memory)
```

### Transfer Security

ERC-721 normally allows anyone to freely transfer their NFT. BhoomiChain overrides `_beforeTokenTransfer` to block all transfers unless pre-approved by an official:

```solidity
function _beforeTokenTransfer(address from, address to, uint256 tokenId, uint256 batchSize)
    internal override {
    if (from != address(0)) {
        require(_transferApproved[tokenId],
            "BhoomiChain: transfer requires official approval");
        _transferApproved[tokenId] = false; // one-shot: auto-resets after use
    }
    super._beforeTokenTransfer(from, to, tokenId, batchSize);
}
```

This means citizens **cannot** list their land on OpenSea and sell it directly — every transfer goes through the government approval flow.

---

## 🗺 User Flows

### Register Land (Official)
```
Fill form → Upload deed PDF + map image to Pinata
         → Build & upload metadata JSON to Pinata
         → Call registerLand() → MetaMask confirmation
         → NFT minted to citizen wallet
         → Visible in MetaMask + OpenSea Sepolia
```

### Transfer Land (Citizen → Official approval → New owner)
```
Citizen: clicks Transfer → enters new owner address
       → requestTransfer() emits TransferRequested event

Official: sees pending request in Transfers tab
        → clicks Approve → approveAndTransfer()
        → NFT moves to new owner
        → TransferRecord written permanently on-chain
```

### Verify Land (Public — no wallet needed)
```
Anyone: enters Token ID in Verify tab
      → getLand() + getTransferHistory() called
      → Full ownership chain displayed from genesis to current
      → Deed PDF link available via IPFS
```

---

## 🧪 Test Coverage

```
BhoomiChain — LandRegistry
  Deployment ......................... 3 passing
  Role Management .................... 4 passing
  Land Registration .................. 6 passing
  Land Verification .................. 3 passing
  Transfer Flow ...................... 7 passing
  Dispute Management ................. 5 passing
  View Functions ..................... 3 passing
  supportsInterface .................. 2 passing

  33 passing
```

---

## 🔒 Security Considerations

| Risk | Mitigation |
|------|-----------|
| Unauthorized land registration | `onlyRole(OFFICIAL_ROLE)` on `registerLand` |
| Free NFT transfers bypassing approval | `_beforeTokenTransfer` override |
| Concurrent transfer requests | `isPending` flag prevents duplicates |
| Transfer of disputed land | `status == VERIFIED` check in `requestTransfer` |
| Reentrancy in `approveAndTransfer` | CEI pattern — state cleared before `_transfer` call |
| Admin key compromise | Recommended: replace with Gnosis Safe multi-sig |
| Metadata tampering | `documentHash` on-chain; IPFS is content-addressable |

---

## 🌐 Deployed Contract

| Network | Address |
|---------|---------|
| Sepolia Testnet | [`0xcFe990ceE09f91Fca4B8cD03f3b436193f5Fad73`](https://sepolia.etherscan.io/address/0xcFe990ceE09f91Fca4B8cD03f3b436193f5Fad73) |

---

## 📄 NFT Metadata Format

```json
{
  "name": "Land Parcel #2",
  "description": "Survey No. 42, Kalyan — registered on BhoomiChain",
  "image": "https://your-gateway.mypinata.cloud/ipfs/QmImageCID",
  "attributes": [
    { "trait_type": "Location",   "value": "Survey No. 42, Kalyan, MH" },
    { "trait_type": "Area",       "value": "240 sq.m" },
    { "trait_type": "Deed Hash",  "value": "QmDeedPDFCID" },
    { "trait_type": "Status",     "value": "Verified" },
    { "trait_type": "Registered", "value": "2025-01-01" }
  ]
}
```

---

## 🛣 Roadmap

- [ ] Add `ERC721Enumerable` for efficient owner-to-lands lookup
- [ ] Commit-reveal scheme for transfer requests (prevent front-running)
- [ ] Gnosis Safe multi-sig for Admin role
- [ ] The Graph subgraph for efficient event indexing
- [ ] Layer 2 deployment on Polygon zkEVM (lower gas)
- [ ] Dispute evidence upload (IPFS-linked)

---

## 👤 Author

**Mayureshwar Reddy**
- LinkedIn: [linkedin.com/in/mayureshwar-reddy-37a4a2342](https://www.linkedin.com/in/mayureshwar-reddy-37a4a2342)
- GitHub: [github.com/Mayuresh306](https://github.com/Mayuresh306)

---

## 📜 License

MIT License — see [LICENSE](./LICENSE) for details.

---

<div align="center">
  <sub>Built on Ethereum Sepolia · IPFS · OpenZeppelin</sub>
</div>
