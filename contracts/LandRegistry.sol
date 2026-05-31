// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title  BhoomiChain — Blockchain Land Registry
 * @author Mayureshwar Reddy
 * @notice Each land parcel is an ERC-721 NFT.
 *         Only officials can mint (register) land.
 *         Ownership transfer requires official approval — free ERC-721
 *         transfers are blocked via _update() override.
 */
contract LandRegistry is ERC721URIStorage, AccessControl {

    // ─────────────────────────────────────────────────────────
    //  ROLES
    // ─────────────────────────────────────────────────────────

    bytes32 public constant OFFICIAL_ROLE = keccak256("OFFICIAL_ROLE");
    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    // DEFAULT_ADMIN_ROLE from AccessControl acts as our Admin role

    // ─────────────────────────────────────────────────────────
    //  ENUMS & STRUCTS
    // ─────────────────────────────────────────────────────────

    enum LandStatus { UNVERIFIED, VERIFIED, DISPUTED }

    struct LandParcel {
        uint256 tokenId;
        string  location;       // e.g. "Survey No. 42, Kalyan, MH"
        uint256 area;           // in sq. meters
        string  documentHash;   // IPFS CID of deed PDF
        LandStatus status;
        uint256 registeredAt;
        address registeredBy;   // official who minted
    }

    struct TransferRequest {
        uint256 tokenId;
        address from;
        address to;
        bool    isPending;
    }

    struct TransferRecord {
        address from;
        address to;
        uint256 timestamp;
        address approvedBy;
    }

    // ─────────────────────────────────────────────────────────
    //  STATE VARIABLES
    // ─────────────────────────────────────────────────────────

    uint256 private _tokenCounter;

    mapping(uint256 => LandParcel)       public  lands;
    mapping(uint256 => TransferRequest)  public  transferRequests;
    mapping(uint256 => TransferRecord[]) private _transferHistory;

    /// @dev Gates _update() — set true before approveAndTransfer, auto-resets
    mapping(uint256 => bool) private _transferApproved;

    // ─────────────────────────────────────────────────────────
    //  EVENTS
    // ─────────────────────────────────────────────────────────

    event LandMinted       (uint256 indexed tokenId, address indexed owner,
                            string location, string metadataURI);
    event LandVerified     (uint256 indexed tokenId, address indexed verifiedBy);
    event TransferRequested(uint256 indexed tokenId, address indexed from,
                            address indexed to);
    event TransferApproved (uint256 indexed tokenId, address indexed from,
                            address indexed to, address approvedBy);
    event TransferRejected (uint256 indexed tokenId, address indexed rejectedBy);
    event DisputeFlagged   (uint256 indexed tokenId, address indexed flaggedBy);
    event DisputeResolved  (uint256 indexed tokenId, address indexed resolvedBy);

    // ─────────────────────────────────────────────────────────
    //  CONSTRUCTOR
    // ─────────────────────────────────────────────────────────

    constructor() ERC721("BhoomiChain", "BHMI") {
        // Deployer gets DEFAULT_ADMIN_ROLE automatically via AccessControl
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ─────────────────────────────────────────────────────────
    //  ROLE MANAGEMENT  (Admin only)
    // ─────────────────────────────────────────────────────────

    function assignOfficial(address user)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _grantRole(OFFICIAL_ROLE, user);
    }

    function assignVerifier(address user)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _grantRole(VERIFIER_ROLE, user);
    }

    function removeOfficial(address user)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _revokeRole(OFFICIAL_ROLE, user);
    }

    function removeVerifier(address user)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _revokeRole(VERIFIER_ROLE, user);
    }

    // ─────────────────────────────────────────────────────────
    //  LAND REGISTRATION = NFT MINT  (Official only)
    // ─────────────────────────────────────────────────────────

    /**
     * @notice Register a land parcel — mints an ERC-721 NFT to the citizen.
     * @param  ownerAddress  Citizen's wallet address
     * @param  location      Human-readable location string
     * @param  area          Land area in sq. meters
     * @param  documentHash  IPFS CID of the land deed PDF
     * @param  metadataURI   IPFS CID of the ERC-721 metadata JSON
     */
    function registerLand(
        address ownerAddress,
        string  calldata location,
        uint256 area,
        string  calldata documentHash,
        string  calldata metadataURI
    )
        external
        onlyRole(OFFICIAL_ROLE)
    {
        require(ownerAddress != address(0), "Invalid owner address");
        require(area > 0,                   "Area must be > 0");
        require(bytes(documentHash).length > 0, "Document hash required");
        require(bytes(metadataURI).length  > 0, "Metadata URI required");

        _tokenCounter++;
        uint256 newId = _tokenCounter;

        // Mint NFT to citizen — _update() is called internally
        // From address is 0x0 (mint), so our transfer gate allows it
        _mint(ownerAddress, newId);
        _setTokenURI(newId, metadataURI);

        lands[newId] = LandParcel({
            tokenId      : newId,
            location     : location,
            area         : area,
            documentHash : documentHash,
            status       : LandStatus.UNVERIFIED,
            registeredAt : block.timestamp,
            registeredBy : msg.sender
        });

        emit LandMinted(newId, ownerAddress, location, metadataURI);
    }

    // ─────────────────────────────────────────────────────────
    //  OVERRIDE: BLOCK FREE TRANSFERS
    // ─────────────────────────────────────────────────────────

    /**
     * @dev Overrides ERC-721's internal _update() which handles all
     *      transfers, mints, and burns.
     *      - Mints (from == 0) are always allowed.
     *      - All other transfers require _transferApproved[tokenId] == true.
     *        The flag is set by approveAndTransfer() and auto-resets here.
     */
    // function _update(
    //     address to,
    //     uint256 tokenId,
    //     address auth
    // )
    //     internal
    //     override
    //     returns (address)
    // {
    //     address from = _ownerOf(tokenId);

    //     if (from != address(0)) {
    //         // Not a mint — require official pre-approval
    //         require(
    //             _transferApproved[tokenId],
    //             "BhoomiChain: transfer requires official approval"
    //         );
    //         // One-shot: reset flag immediately
    //         _transferApproved[tokenId] = false;
    //     }

    //     return super._update(to, tokenId, auth);
    // }

    function _beforeTokenTransfer(
    address from,
    address to,
    uint256 tokenId,
    uint256 batchSize
) internal override {
    super._beforeTokenTransfer(from, to, tokenId, batchSize);

    // Skip minting
    if (from != address(0)) {
        require(
            _transferApproved[tokenId],
            "BhoomiChain: transfer requires official approval"
        );

        // Reset approval
        _transferApproved[tokenId] = false;
    }
}

    // ─────────────────────────────────────────────────────────
    //  LAND VERIFICATION  (Official only)
    // ─────────────────────────────────────────────────────────

    function verifyLand(uint256 tokenId)
        external
        onlyRole(OFFICIAL_ROLE)
    {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        require(
            lands[tokenId].status == LandStatus.UNVERIFIED,
            "Land is not in UNVERIFIED state"
        );

        lands[tokenId].status = LandStatus.VERIFIED;
        emit LandVerified(tokenId, msg.sender);
    }

    // ─────────────────────────────────────────────────────────
    //  TRANSFER REQUEST  (Current NFT Owner / Citizen)
    // ─────────────────────────────────────────────────────────

    function requestTransfer(uint256 tokenId, address newOwner)
        external
    {
        require(ownerOf(tokenId) == msg.sender,         "Not the land owner");
        require(lands[tokenId].status == LandStatus.VERIFIED, "Land must be VERIFIED");
        require(newOwner != address(0),                 "Invalid new owner");
        require(newOwner != msg.sender,                 "Cannot transfer to yourself");
        require(!transferRequests[tokenId].isPending,   "Request already pending");

        transferRequests[tokenId] = TransferRequest({
            tokenId   : tokenId,
            from      : msg.sender,
            to        : newOwner,
            isPending : true
        });

        emit TransferRequested(tokenId, msg.sender, newOwner);
    }

    // ─────────────────────────────────────────────────────────
    //  TRANSFER APPROVAL + EXECUTION  (Official only)
    // ─────────────────────────────────────────────────────────

    /**
     * @notice Approve a pending transfer request and move the NFT.
     * @dev    Sets _transferApproved flag, calls _transfer (which triggers
     *         _update), then records history. nonReentrant for safety.
     */
    function approveAndTransfer(uint256 tokenId)
        external
        onlyRole(OFFICIAL_ROLE)
    {
        TransferRequest memory req = transferRequests[tokenId];
        require(req.isPending, "No pending transfer request");

        // Clear request BEFORE transfer (checks-effects-interactions)
        transferRequests[tokenId].isPending = false;

        // Set one-shot approval flag
        _transferApproved[tokenId] = true;

        // Execute ERC-721 transfer — _update() fires and resets flag
        _transfer(req.from, req.to, tokenId);

        // Record in ownership history
        _transferHistory[tokenId].push(TransferRecord({
            from       : req.from,
            to         : req.to,
            timestamp  : block.timestamp,
            approvedBy : msg.sender
        }));

        emit TransferApproved(tokenId, req.from, req.to, msg.sender);
    }

    // ─────────────────────────────────────────────────────────
    //  REJECT TRANSFER REQUEST  (Official or current owner)
    // ─────────────────────────────────────────────────────────

    function rejectTransfer(uint256 tokenId)
        external
    {
        require(
            hasRole(OFFICIAL_ROLE, msg.sender) || ownerOf(tokenId) == msg.sender,
            "Not authorized to reject"
        );
        require(transferRequests[tokenId].isPending, "No pending request");

        transferRequests[tokenId].isPending = false;
        emit TransferRejected(tokenId, msg.sender);
    }

    // ─────────────────────────────────────────────────────────
    //  DISPUTE MANAGEMENT
    // ─────────────────────────────────────────────────────────

    function flagDispute(uint256 tokenId)
        external
        onlyRole(VERIFIER_ROLE)
    {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        require(
            lands[tokenId].status != LandStatus.DISPUTED,
            "Already disputed"
        );

        lands[tokenId].status = LandStatus.DISPUTED;
        emit DisputeFlagged(tokenId, msg.sender);
    }

    function resolveDispute(uint256 tokenId)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        require(
            lands[tokenId].status == LandStatus.DISPUTED,
            "Land is not disputed"
        );

        lands[tokenId].status = LandStatus.VERIFIED;
        emit DisputeResolved(tokenId, msg.sender);
    }

    // ─────────────────────────────────────────────────────────
    //  VIEW FUNCTIONS  (Public)
    // ─────────────────────────────────────────────────────────

    function getLand(uint256 tokenId)
        external
        view
        returns (LandParcel memory)
    {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return lands[tokenId];
    }

    function getLandOwner(uint256 tokenId)
        external
        view
        returns (address)
    {
        return ownerOf(tokenId); // ERC-721 built-in, reverts if nonexistent
    }

    function getTransferHistory(uint256 tokenId)
        external
        view
        returns (TransferRecord[] memory)
    {
        return _transferHistory[tokenId];
    }

    function getPendingRequest(uint256 tokenId)
        external
        view
        returns (TransferRequest memory)
    {
        return transferRequests[tokenId];
    }

    function totalLands()
        external
        view
        returns (uint256)
    {
        return _tokenCounter;
    }

    function getRole(address user)
        external
        view
        returns (string memory)
    {
        if (hasRole(DEFAULT_ADMIN_ROLE, user)) return "Admin";
        if (hasRole(OFFICIAL_ROLE, user))      return "Official";
        if (hasRole(VERIFIER_ROLE, user))      return "Verifier";
        return "Citizen";
    }

    // ─────────────────────────────────────────────────────────
    //  REQUIRED OVERRIDES  (Solidity multiple inheritance)
    // ─────────────────────────────────────────────────────────

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
