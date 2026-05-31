
import { inject } from "@vercel/analytics";

const CONTRACT_ADDRESS = "0xcFe990ceE09f91Fca4B8cD03f3b436193f5Fad73";//"0xC8dcAA390e1459e925B791c67188B166451d33cF";
const PINATA_GATEWAY   = "https://brown-important-leech-625.mypinata.cloud/ipfs";
const SEPOLIA_BASE     = "https://sepolia.etherscan.io";

// ─────────────────────────────────────────────────────────────
//  ABI — Human-readable
// ─────────────────────────────────────────────────────────────

const ABI = [
  // Roles
  "function assignOfficial(address user) external",
  "function assignVerifier(address user) external",
  "function removeOfficial(address user) external",
  "function removeVerifier(address user) external",
  "function getRole(address user) external view returns (string)",
  "function OFFICIAL_ROLE() external view returns (bytes32)",
  "function VERIFIER_ROLE() external view returns (bytes32)",
  "function hasRole(bytes32 role, address account) external view returns (bool)",

  // Land
  "function registerLand(address ownerAddress, string location, uint256 area, string documentHash, string metadataURI) external",
  "function verifyLand(uint256 tokenId) external",
  "function totalLands() external view returns (uint256)",
  "function getLand(uint256 tokenId) external view returns (tuple(uint256 tokenId, string location, uint256 area, string documentHash, uint8 status, uint256 registeredAt, address registeredBy))",
  "function getLandOwner(uint256 tokenId) external view returns (address)",
  "function getTransferHistory(uint256 tokenId) external view returns (tuple(address from, address to, uint256 timestamp, address approvedBy)[])",
  "function tokenURI(uint256 tokenId) external view returns (string)",
  "function ownerOf(uint256 tokenId) external view returns (address)",

  // Transfer
  "function requestTransfer(uint256 tokenId, address newOwner) external",
  "function approveAndTransfer(uint256 tokenId) external",
  "function rejectTransfer(uint256 tokenId) external",
  "function transferRequests(uint256) external view returns (uint256 tokenId, address from, address to, bool isPending)",

  // Dispute
  "function flagDispute(uint256 tokenId) external",
  "function resolveDispute(uint256 tokenId) external",

  // Events
  "event LandMinted(uint256 indexed tokenId, address indexed owner, string location, string metadataURI)",
  "event LandVerified(uint256 indexed tokenId, address indexed verifiedBy)",
  "event TransferRequested(uint256 indexed tokenId, address indexed from, address indexed to)",
  "event TransferApproved(uint256 indexed tokenId, address from, address to, address approvedBy)",
  "event TransferRejected(uint256 indexed tokenId, address rejectedBy)",
  "event DisputeFlagged(uint256 indexed tokenId, address indexed flaggedBy)",
  "event DisputeResolved(uint256 indexed tokenId, address indexed resolvedBy)",
];

// ─────────────────────────────────────────────────────────────
//  STATE
// ─────────────────────────────────────────────────────────────

let provider, signer, contract;
let userAddress = null;
let userRole    = "Citizen";
let deedFile    = null;
let mapFile     = null;
let modalTokenId = null;

const STATUS = ["UNVERIFIED", "VERIFIED", "DISPUTED"];

// ─────────────────────────────────────────────────────────────
//  INIT
// ─────────────────────────────────────────────────────────────

window.addEventListener("load", async () => {
  if (window.ethereum) {
    // Auto-connect if already authorized
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    if (accounts.length > 0) await connectWallet();

    window.ethereum.on("accountsChanged", () => location.reload());
    window.ethereum.on("chainChanged",    () => location.reload());
  }
});

// ─────────────────────────────────────────────────────────────
//  WALLET CONNECTION
// ─────────────────────────────────────────────────────────────

async function connectWallet() {
  if (!window.ethereum) {
    showToast("MetaMask not found. Please install it.", "error");
    return;
  }
  try {
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send("eth_requestAccounts", []);
    signer      = await provider.getSigner();
    userAddress = await signer.getAddress();
    contract    = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);

    // Fetch role
    userRole = await contract.getRole(userAddress);

    // Update UI
    document.getElementById("wallet-address").textContent = formatAddress(userAddress);
    document.getElementById("wallet-info").classList.remove("hidden");
    document.getElementById("connect-btn").classList.add("hidden");
    document.getElementById("role-badge").className = `role-badge role-${userRole.toLowerCase()}`;
    document.getElementById("role-badge").textContent = userRole;
    document.getElementById("role-badge").classList.remove("hidden");

    // Show main app, hide hero
    document.getElementById("hero-section").classList.add("hidden");
    document.getElementById("main-app").classList.remove("hidden");

    // Apply role-based tab visibility
    applyRoleUI();

    // Load dashboard
    loadDashboard();

    showToast(`Connected as ${userRole}`, "success");
  } catch (err) {
    console.error(err);
    showToast("Failed to connect wallet.", "error");
  }
}

function applyRoleUI() {
  const isAdmin    = userRole === "Admin";
  const isOfficial = userRole === "Official" || isAdmin;
  const isVerifier = userRole === "Verifier" || isOfficial;

  // Tab visibility
  document.getElementById("btn-register").style.display = isOfficial ? "" : "none";
  document.getElementById("btn-disputes").style.display = isVerifier ? "" : "none";
  document.getElementById("btn-admin").style.display    = isAdmin    ? "" : "none";

  // Transfer sections
  document.getElementById("request-transfer-section").style.display = ""; // all can see
  document.getElementById("pending-transfers-section").style.display = isOfficial ? "" : "none";

  // Dispute sections
  if (document.getElementById("flag-dispute-section")) {
    document.getElementById("flag-dispute-section").style.display  = isVerifier ? "" : "none";
    document.getElementById("resolve-dispute-section").style.display = isAdmin  ? "" : "none";
  }

  // Dashboard stat role
  document.getElementById("stat-role").textContent = userRole;
}

// ─────────────────────────────────────────────────────────────
//  TABS
// ─────────────────────────────────────────────────────────────

function showTab(name) {
  // Hide all contents
  document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(el => el.classList.remove("active"));

  // Show selected
  document.getElementById(`tab-${name}`).classList.add("active");
  event.currentTarget.classList.add("active");

  // Load data for tab
  if (name === "dashboard")  loadDashboard();
  if (name === "mylands")    loadMyLands();
  if (name === "transfers")  loadPendingTransfers();
  if (name === "disputes")   loadDisputedLands();
}

// ─────────────────────────────────────────────────────────────
//  DASHBOARD
// ─────────────────────────────────────────────────────────────

async function loadDashboard() {
  try {
    total = await contract.totalLands();
    document.getElementById("stat-total").textContent  = total.toString();
    document.getElementById("hero-total").textContent  = total.toString();

    if (total === 0n) {
      document.getElementById("dashboard-lands").innerHTML = `
        <div class="empty-state">
          <i class="bi bi-building"></i>
          <p>No lands registered yet</p>
        </div>`;
      return;
    }

    // Show last 8 lands
    const start = total > 8n ? total - 8n : 0n;
    let html = "";
    const loadedIds = [];
    for (let i = total; i > start; i--) {
      try {
        const land  = await contract.getLand(i);
        const owner = await contract.getLandOwner(i);
        html += buildLandCard(land, owner, i, false);
        loadedIds.push(i);
      } catch (_) {}
    }
    document.getElementById("dashboard-lands").innerHTML = html || `
      <div class="empty-state"><i class="bi bi-inbox"></i><p>No lands found</p></div>`;
      loadedIds.forEach(id => loadNFTImage(id));
  } catch (err) {
    console.error(err);
    document.getElementById("dashboard-lands").innerHTML = `
      <div class="empty-state"><i class="bi bi-exclamation-circle"></i><p>Could not load lands</p></div>`;
  }
}

// ─────────────────────────────────────────────────────────────
//  REGISTER LAND
// ─────────────────────────────────────────────────────────────

function handleDeedFile(input) {
  deedFile = input.files[0];
  if (deedFile) {
    document.getElementById("deed-label").textContent = `✓ ${deedFile.name}`;
    document.getElementById("deed-drop").classList.add("has-file");
  }
}

function handleMapFile(input) {
  mapFile = input.files[0];
  if (mapFile) {
    document.getElementById("map-label").textContent = `✓ ${mapFile.name}`;
    document.getElementById("map-drop").classList.add("has-file");
  }
}

async function registerLand() {
  const owner    = document.getElementById("reg-owner").value.trim();
  const location = document.getElementById("reg-location").value.trim();
  const area     = document.getElementById("reg-area").value.trim();
  const jwt      = document.getElementById("pinata-jwt").value.trim();

  if (!owner || !location || !area || !deedFile || !jwt) {
    showToast("Please fill all fields and upload the deed PDF.", "error");
    return;
  }
  if (!ethers.isAddress(owner)) {
    showToast("Invalid wallet address.", "error");
    return;
  }

  const btn = document.getElementById("reg-btn");
  btn.disabled = true;

  try {
    // Step 1 — Upload deed PDF
    setProgress(10, "Uploading deed PDF to IPFS...");
    setStep(2);
    const deedHash = await uploadFileToPinata(deedFile, jwt);

    // Step 2 — Upload map image (if provided)
    let imageHash = "";
    if (mapFile) {
      setProgress(35, "Uploading map image to IPFS...");
      imageHash = await uploadFileToPinata(mapFile, jwt);
    }

    // Step 3 — Build & upload metadata JSON
    setProgress(55, "Uploading metadata to IPFS...");
    const metadata = {
      name        : `Land Parcel #${Date.now()}`,
      description : `${location} — registered on BhoomiChain`,
      image       : imageHash ? `${PINATA_GATEWAY}/${imageHash}` : "",
      attributes  : [
        { trait_type: "Location",    value: location        },
        { trait_type: "Area",        value: `${area} sq.m`  },
        { trait_type: "Deed Hash",   value: deedHash        },
        { trait_type: "Status",      value: "Unverified"    },
        { trait_type: "Registered",  value: new Date().toISOString().split("T")[0] },
      ]
    };
    const metadataHash = await uploadJSONToPinata(metadata, jwt);

    // Step 4 — Mint NFT
    setProgress(75, "Confirming transaction in MetaMask...");
    setStep(3);
    showLoading("Minting land NFT...");

    const tx = await contract.registerLand(owner, location, BigInt(area), deedHash, metadataHash);
    setProgress(90, "Waiting for block confirmation...");
    const receipt = await tx.wait();

    // Get tokenId from LandMinted event
    const iface   = new ethers.Interface(ABI);
    let tokenId   = "?";
    for (const log of receipt.logs) {
      try {
        const parsed = iface.parseLog(log);
        if (parsed.name === "LandMinted") { tokenId = parsed.args.tokenId.toString(); break; }
      } catch (_) {}
    }

    setProgress(100, "Done!");
    setStep(4);
    hideLoading();

    // Show success panel
    document.getElementById("reg-success").classList.remove("hidden");
    document.getElementById("success-tokenid").textContent = `#${tokenId}`;
    document.getElementById("success-owner").textContent   = formatAddress(owner);
    document.getElementById("success-opensea").href        = `${SEPOLIA_BASE}/nft/${CONTRACT_ADDRESS}/${tokenId}`;

    showToast(`Land #${tokenId} minted successfully!`, "success");
  } catch (err) {
    console.error(err);
    hideLoading();
    showToast(parseError(err), "error");
    setProgress(0, "");
    document.getElementById("reg-progress").classList.add("hidden");
    setStep(1);
  } finally {
    btn.disabled = false;
  }
}

function setProgress(pct, text) {
  const bar = document.getElementById("reg-progress");
  bar.classList.remove("hidden");
  document.getElementById("reg-progress-fill").style.width = pct + "%";
  document.getElementById("reg-progress-text").textContent = text;
}

function setStep(n) {
  for (let i = 1; i <= 4; i++) {
    const el = document.getElementById(`step${i}-ind`);
    if (!el) continue;
    el.classList.remove("active", "done");
    if (i < n) el.classList.add("done");
    if (i === n) el.classList.add("active");
  }
}

// ─────────────────────────────────────────────────────────────
//  MY LANDS
// ─────────────────────────────────────────────────────────────

async function loadMyLands() {
  const grid = document.getElementById("my-lands-grid");
  grid.innerHTML = `<div class="empty-state"><i class="bi bi-arrow-clockwise spin"></i><p>Loading your lands...</p></div>`;

  try {
    total = await contract.totalLands();
    if (total === 0n) {
      grid.innerHTML = `<div class="empty-state"><i class="bi bi-house"></i><p>No lands registered yet</p></div>`;
      return;
    }

    const owned = [];
    for (let i = 1n; i <= total; i++) {
      try {
        const owner = await contract.getLandOwner(i);
        if (owner.toLowerCase() === userAddress.toLowerCase()) {
          const land = await contract.getLand(i);
          owned.push({ land, tokenId: i });
        }
      } catch (_) {}
    }

    if (owned.length === 0) {
      grid.innerHTML = `<div class="empty-state"><i class="bi bi-house"></i><p>You don't own any land NFTs</p></div>`;
      return;
    }

    grid.innerHTML = owned.map(({ land, tokenId }) =>
    buildLandCard(land, userAddress, tokenId, true)
    ).join("");

    // Bind transfer buttons via JS (avoid inline onclick conflicts)
    grid.querySelectorAll(".transfer-btn").forEach(btn => {
      btn.addEventListener("click", () => openTransferModal(Number(btn.dataset.id)));
    });
 
    // ✅ THEN load images — DOM elements now exist
    requestAnimationFrame(() => {
      setTimeout(() => {
        owned.forEach(({ tokenId }) => {
          console.log(`Loading image for token #${tokenId}`, document.getElementById(`card-img-${tokenId}`));
          loadNFTImage(tokenId);
        });
      }, 50);
    });

  } catch (err) {
    console.error(err);
    grid.innerHTML = `<div class="empty-state"><i class="bi bi-exclamation-circle"></i><p>Error loading lands</p></div>`;
  }
}

// ─────────────────────────────────────────────────────────────
//  LAND CARD BUILDER
// ─────────────────────────────────────────────────────────────

function buildLandCard(land, owner, tokenId, showTransferBtn) {
  const statusName  = STATUS[land.status] || "UNVERIFIED";
  const statusClass = `status-${statusName.toLowerCase()}`;
  const isVerified  = land.status == 1;
  const ipfsLink    = land.documentHash ? `${PINATA_GATEWAY}/${land.documentHash}` : "#";
 
  return `
    <div class="land-card">
      <div class="land-card-img" data-card-img="${tokenId}">
        <i class="bi bi-geo-alt no-img"></i>
        <span class="token-id-badge">#${tokenId}</span>
      </div>
      <div class="land-card-body">
        <div class="land-card-title">Land Parcel #${tokenId}</div>
        <div class="land-card-meta">
          <span><i class="bi bi-geo-alt"></i> ${land.location || "—"}</span>
          <span><i class="bi bi-rulers"></i> ${land.area?.toString() || "—"} sq.m</span>
          <span><i class="bi bi-person"></i> ${formatAddress(owner)}</span>
        </div>
        <div class="land-card-footer">
          <span class="status-badge ${statusClass}">${statusName}</span>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            ${land.documentHash
              ? `<a href="${ipfsLink}" target="_blank" class="btn-sm"><i class="bi bi-file-earmark-pdf"></i></a>`
              : ""}
            ${showTransferBtn && isVerified
              ? `<button class="btn-sm transfer-btn" data-id="${tokenId}"><i class="bi bi-send"></i> Transfer</button>`
              : ""}
          </div>
        </div>
      </div>
    </div>`;
}

// ─────────────────────────────────────────────────────────────
//  NFT IMAGE LOADER  — loadNFTImage
// ─────────────────────────────────────────────────────────────

async function loadNFTImage(tokenId) {
  try {
    const uri = await contract.tokenURI(BigInt(tokenId));
    if (!uri) return;
 
    // Fetch metadata
    const metaUrl = uri.startsWith("http") ? uri : `${PINATA_GATEWAY}/${uri}`;
    const res     = await fetch(metaUrl);
    if (!res.ok) return;
 
    const meta = await res.json();
    if (!meta.image) return;
 
    // Resolve image URL
    let imgUrl;
    if (meta.image.startsWith("ipfs://")) {
      imgUrl = `${PINATA_GATEWAY}/${meta.image.replace("ipfs://", "")}`;
    } else if (meta.image.includes("app.pinata.cloud/gateway/")) {
      const withoutPrefix = meta.image.replace("https://app.pinata.cloud/gateway/", "");
      const slashIdx      = withoutPrefix.indexOf("/");
      imgUrl = `https://${withoutPrefix.slice(0, slashIdx)}/ipfs/${withoutPrefix.slice(slashIdx + 1)}`;
    } else if (meta.image.startsWith("http")) {
      imgUrl = meta.image;
    } else {
      imgUrl = `${PINATA_GATEWAY}/${meta.image}`;
    }
 
    // ✅ querySelectorAll finds ALL cards with this tokenId
    // (Dashboard + My Lands both get updated — no duplicate ID problem)
    const containers = document.querySelectorAll(`[data-card-img="${tokenId}"]`);
    if (!containers.length) return;
 
    // Pre-load image once, then inject into every matching container
    const img   = new Image();
    img.onload  = function () {
      containers.forEach(container => {
        container.style.position = "relative";
        container.innerHTML = `<span class="token-id-badge">#${tokenId}</span>`;
 
        const clone = this.cloneNode();
        clone.style.cssText = "width:100%;height:100%;object-fit:cover;position:absolute;top:0;left:0;";
        clone.alt   = `Land #${tokenId}`;
        container.insertBefore(clone, container.firstChild);
      });
    };
    img.onerror = () => console.warn(`Image failed for #${tokenId}:`, imgUrl);
    img.src     = imgUrl;
 
  } catch (err) {
    console.warn(`loadNFTImage error for #${tokenId}:`, err.message);
  }
}

// ─────────────────────────────────────────────────────────────
//  TRANSFER
// ─────────────────────────────────────────────────────────────

function openTransferModal(tokenId) {
  modalTokenId = tokenId;
  document.getElementById("modal-tokenid").textContent = tokenId;
  document.getElementById("modal-newowner").value = "";
  document.getElementById("transfer-modal").classList.remove("hidden");
}

function closeTransferModal() {
  document.getElementById("transfer-modal").classList.add("hidden");
  modalTokenId = null;
}

function closeModal(e) {
  if (e.target === document.getElementById("transfer-modal")) closeTransferModal();
}

async function submitModalTransfer() {
  const newOwner = document.getElementById("modal-newowner").value.trim();
  if (!ethers.isAddress(newOwner)) { showToast("Invalid address.", "error"); return; }
  await doRequestTransfer(modalTokenId, newOwner);
  closeTransferModal();
}

async function requestTransfer() {
  const tokenId  = document.getElementById("tr-tokenid").value.trim();
  const newOwner = document.getElementById("tr-newowner").value.trim();
  if (!tokenId || !newOwner) { showToast("Fill both fields.", "error"); return; }
  if (!ethers.isAddress(newOwner)) { showToast("Invalid address.", "error"); return; }
  await doRequestTransfer(tokenId, newOwner);
}

async function doRequestTransfer(tokenId, newOwner) {
  try {
    showLoading("Submitting transfer request...");
    const tx = await contract.requestTransfer(BigInt(tokenId), newOwner);
    await tx.wait();
    hideLoading();
    showToast(`Transfer request submitted for Land #${tokenId}`, "success");
    loadMyLands();
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

async function loadPendingTransfers() {
  const list = document.getElementById("pending-list");
  if (!list) return;
  list.innerHTML = `<div class="empty-state small"><i class="bi bi-arrow-clockwise spin"></i><p>Loading...</p></div>`;

  try {
    const total = await contract.totalLands();
    const pending = [];

    for (let i = 1n; i <= total; i++) {
      try {
        const req = await contract.transferRequests(i);
        if (req.isPending) pending.push({ tokenId: i, req });
      } catch (_) {}
    }

    if (pending.length === 0) {
      list.innerHTML = `<div class="empty-state small"><i class="bi bi-inbox"></i><p>No pending requests</p></div>`;
      return;
    }

    list.innerHTML = pending.map(({ tokenId, req }) => `
      <div class="pending-item">
        <div class="pending-info">
          <strong>Land #${tokenId}</strong>
          <span class="mono">From: ${formatAddress(req.from)}</span><br>
          <span class="mono">To: ${formatAddress(req.to)}</span>
        </div>
        <div class="pending-actions">
          <button class="btn-approve" onclick="doApproveTransfer(${tokenId})">
            <i class="bi bi-check-lg"></i> Approve
          </button>
          <button class="btn-reject" onclick="doRejectTransfer(${tokenId})">
            <i class="bi bi-x-lg"></i> Reject
          </button>
        </div>
      </div>`).join("");
  } catch (err) {
    list.innerHTML = `<div class="empty-state small"><p>Error loading requests</p></div>`;
  }
}

async function doApproveTransfer(tokenId) {
  try {
    showLoading("Approving transfer...");
    const tx = await contract.approveAndTransfer(BigInt(tokenId));
    await tx.wait();
    hideLoading();
    showToast(`Transfer of Land #${tokenId} approved! NFT moved.`, "success");
    loadPendingTransfers();
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

async function doRejectTransfer(tokenId) {
  try {
    showLoading("Rejecting transfer...");
    const tx = await contract.rejectTransfer(BigInt(tokenId));
    await tx.wait();
    hideLoading();
    showToast(`Transfer request for Land #${tokenId} rejected.`, "info");
    loadPendingTransfers();
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

// ─────────────────────────────────────────────────────────────
//  VERIFY
// ─────────────────────────────────────────────────────────────

let currentVerifyId = null;

async function searchLand() {
  const tokenId = document.getElementById("verify-id").value.trim();
  if (!tokenId || isNaN(tokenId)) { showToast("Enter a valid Token ID.", "error"); return; }

  try {
    showLoading("Fetching land details...");
    const land    = await contract.getLand(BigInt(tokenId));
    const owner   = await contract.getLandOwner(BigInt(tokenId));
    const history = await contract.getTransferHistory(BigInt(tokenId));
    hideLoading();

    currentVerifyId = tokenId;

    const statusName  = STATUS[land.status] || "UNVERIFIED";
    const statusClass = `status-${statusName.toLowerCase()}`;
    const ipfsLink    = land.documentHash ? `${PINATA_GATEWAY}/${land.documentHash}` : "#";

    document.getElementById("vr-title").textContent    = `Land Parcel #${tokenId}`;
    document.getElementById("vr-owner").textContent    = owner;
    document.getElementById("vr-location").textContent = land.location;
    document.getElementById("vr-area").textContent     = `${land.area.toString()} sq.m`;
    document.getElementById("vr-date").textContent     = formatDate(land.registeredAt);
    document.getElementById("vr-regby").textContent    = land.registeredBy;
    document.getElementById("vr-deed").href            = ipfsLink;

    const statusEl = document.getElementById("vr-status");
    statusEl.textContent = statusName;
    statusEl.className   = `status-badge ${statusClass}`;

    // Show verify button for officials on unverified land
    const vBtn = document.getElementById("vr-verify-btn");
    const isOfficial = userRole === "Official" || userRole === "Admin";
    if (isOfficial && land.status == 0) {
      vBtn.classList.remove("hidden");
    } else {
      vBtn.classList.add("hidden");
    }

    // Transfer history timeline
    const histEl = document.getElementById("vr-history");
    if (history.length === 0) {
      histEl.innerHTML = `<div class="empty-state small"><p>No transfers yet — original owner</p></div>`;
    } else {
      histEl.innerHTML = history.map((rec, i) => `
        <div class="timeline-item">
          <div class="tl-dot"></div>
          <div class="tl-content">
            <div class="tl-title">Transfer #${i + 1}: ${formatAddress(rec.from)} → ${formatAddress(rec.to)}</div>
            <div class="tl-meta">
              ${formatDate(rec.timestamp)} · Approved by ${formatAddress(rec.approvedBy)}
            </div>
          </div>
        </div>`).join("");
    }

    document.getElementById("verify-result").classList.remove("hidden");
  } catch (err) {
    hideLoading();
    showToast("Land not found or invalid Token ID.", "error");
  }
}

async function officialVerifyLand() {
  if (!currentVerifyId) return;
  try {
    showLoading("Verifying land...");
    const tx = await contract.verifyLand(BigInt(currentVerifyId));
    await tx.wait();
    hideLoading();
    showToast(`Land #${currentVerifyId} is now VERIFIED.`, "success");
    searchLand(); // refresh
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

// ─────────────────────────────────────────────────────────────
//  DISPUTES
// ─────────────────────────────────────────────────────────────

async function flagDispute() {
  const tokenId = document.getElementById("disp-tokenid").value.trim();
  if (!tokenId) { showToast("Enter Token ID.", "error"); return; }
  try {
    showLoading("Flagging dispute...");
    const tx = await contract.flagDispute(BigInt(tokenId));
    await tx.wait();
    hideLoading();
    showToast(`Land #${tokenId} flagged as DISPUTED.`, "info");
    loadDisputedLands();
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

async function loadDisputedLands() {
  const list = document.getElementById("disputed-list");
  if (!list) return;

  try {
    const total = await contract.totalLands();
    const disputed = [];

    for (let i = 1n; i <= total; i++) {
      try {
        const land = await contract.getLand(i);
        if (land.status == 2) disputed.push({ tokenId: i, land });
      } catch (_) {}
    }

    let html = "<h4>Currently Disputed Lands</h4>";
    if (disputed.length === 0) {
      html += `<div class="empty-state small"><i class="bi bi-inbox"></i><p>No disputed lands</p></div>`;
    } else {
      html += disputed.map(({ tokenId, land }) => `
        <div class="pending-item">
          <div class="pending-info">
            <strong>Land #${tokenId}</strong>
            <span class="mono">${land.location}</span>
          </div>
          <span class="status-badge status-disputed">DISPUTED</span>
        </div>`).join("");
    }
    list.innerHTML = html;
  } catch (err) {
    console.error(err);
  }
}

async function resolveDispute() {
  const tokenId = document.getElementById("resolve-tokenid").value.trim();
  if (!tokenId) { showToast("Enter Token ID.", "error"); return; }
  try {
    showLoading("Resolving dispute...");
    const tx = await contract.resolveDispute(BigInt(tokenId));
    await tx.wait();
    hideLoading();
    showToast(`Dispute for Land #${tokenId} resolved. Status → VERIFIED.`, "success");
    loadDisputedLands();
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

// ─────────────────────────────────────────────────────────────
//  ADMIN
// ─────────────────────────────────────────────────────────────

async function assignRole() {
  const addr = document.getElementById("admin-addr").value.trim();
  const role = document.getElementById("admin-role").value;
  if (!ethers.isAddress(addr)) { showToast("Invalid address.", "error"); return; }
  try {
    showLoading(`Assigning ${role} role...`);
    const tx = role === "official"
      ? await contract.assignOfficial(addr)
      : await contract.assignVerifier(addr);
    await tx.wait();
    hideLoading();
    showToast(`${role} role assigned to ${formatAddress(addr)}`, "success");
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

async function removeRole() {
  const addr = document.getElementById("remove-addr").value.trim();
  const role = document.getElementById("remove-role").value;
  if (!ethers.isAddress(addr)) { showToast("Invalid address.", "error"); return; }
  try {
    showLoading(`Removing ${role} role...`);
    const tx = role === "official"
    ? await contract.removeOfficial(addr)
    : await contract.removeVerifier(addr);
    await tx.wait();
    hideLoading();
    showToast(`Role removed from ${formatAddress(addr)}`, "info");
  } catch (err) {
    hideLoading();
    showToast(parseError(err), "error");
  }
}

// ─────────────────────────────────────────────────────────────
//  PINATA HELPERS
// ─────────────────────────────────────────────────────────────

async function uploadFileToPinata(file, jwt) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("pinataMetadata", JSON.stringify({ name: file.name }));

  const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method : "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body   : formData,
  });

  if (!res.ok) throw new Error("Pinata file upload failed: " + res.statusText);
  const data = await res.json();
  return data.IpfsHash;
}

async function uploadJSONToPinata(json, jwt) {
  const res = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method : "POST",
    headers: {
      "Content-Type" : "application/json",
      Authorization  : `Bearer ${jwt}`,
    },
    body: JSON.stringify({ pinataContent: json, pinataMetadata: { name: "land-metadata.json" } }),
  });

  if (!res.ok) throw new Error("Pinata JSON upload failed: " + res.statusText);
  const data = await res.json();
  return data.IpfsHash;
}

// ─────────────────────────────────────────────────────────────
//  UI HELPERS
// ─────────────────────────────────────────────────────────────

function showLoading(text = "Processing...") {
  document.getElementById("loading-text").textContent = text;
  document.getElementById("loading-overlay").classList.remove("hidden");
}

function hideLoading() {
  document.getElementById("loading-overlay").classList.add("hidden");
}

function showToast(message, type = "info") {
  const icons = { success: "bi-check-circle-fill", error: "bi-x-circle-fill", info: "bi-info-circle-fill" };
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<i class="bi ${icons[type]}"></i> ${message}`;
  document.getElementById("toast-container").appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

function formatAddress(addr) {
  if (!addr || addr === ethers.ZeroAddress) return "—";
  return `${addr.slice(0,6)}...${addr.slice(-4)}`;
}

function formatDate(ts) {
  if (!ts || ts === 0n) return "—";
  return new Date(Number(ts) * 1000).toLocaleDateString("en-IN", {
    year: "numeric", month: "short", day: "numeric"
  });
}

function parseError(err) {
  const msg = err?.reason || err?.message || "Transaction failed";
  if (msg.includes("transfer requires official approval")) return "Transfers need official approval.";
  if (msg.includes("Not the land owner"))     return "You don't own this land.";
  if (msg.includes("Land must be VERIFIED"))  return "Land must be verified first.";
  if (msg.includes("Already disputed"))       return "Land is already disputed.";
  if (msg.includes("user rejected"))          return "Transaction cancelled.";
  if (msg.length > 80) return msg.slice(0, 80) + "...";
  return msg;
}

// Expose functions to global scope for HTML onclick handlers
Object.assign(window, {
  connectWallet,
  showTab,
  loadDashboard,
  loadMyLands,
  loadPendingTransfers,
  loadDisputedLands,
  registerLand,
  handleDeedFile,
  handleMapFile,
  requestTransfer,
  doApproveTransfer,
  doRejectTransfer,
  openTransferModal,
  closeTransferModal,
  closeModal,
  submitModalTransfer,
  searchLand,
  officialVerifyLand,
  flagDispute,
  resolveDispute,
  assignRole,
  removeRole,
  loadNFTImage,
});

inject();
