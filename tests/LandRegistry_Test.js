// test/LandRegistry.test.js
// const { expect } = require("chai");
// const { ethers } = require("hardhat");
import {expect} from "chai";
import {ethers} from "hardhat";

describe("LandRegistry — BhoomiChain", function () {

  let contract;
  let admin, official, verifier, citizen, newOwner, stranger;

  const OFFICIAL_ROLE = ethers.keccak256(ethers.toUtf8Bytes("OFFICIAL_ROLE"));
  const VERIFIER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("VERIFIER_ROLE"));

  // Sample land data
  const LOCATION     = "Survey No. 42, Kalyan, Maharashtra";
  const AREA         = 240;
  const DOC_HASH     = "QmDeedHashABC123";
  const METADATA_URI = "QmMetadataHashXYZ456";

  beforeEach(async function () {
    [admin, official, verifier, citizen, newOwner, stranger] = await ethers.getSigners();

    const LandRegistry = await ethers.getContractFactory("LandRegistry");
    contract = await LandRegistry.deploy();
    await contract.waitForDeployment();

    // Grant roles
    await contract.connect(admin).assignOfficial(official.address);
    await contract.connect(admin).assignVerifier(verifier.address);
  });

  // ─────────────────────────────────────────────────────────
  //  DEPLOYMENT
  // ─────────────────────────────────────────────────────────
  describe("Deployment", function () {
    it("Should set deployer as admin", async function () {
      expect(await contract.getRole(admin.address)).to.equal("Admin");
    });

    it("Should start with 0 land parcels", async function () {
      expect(await contract.totalLands()).to.equal(0);
    });

    it("NFT name and symbol should be correct", async function () {
      expect(await contract.name()).to.equal("BhoomiChain");
      expect(await contract.symbol()).to.equal("BHMI");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  ROLE MANAGEMENT
  // ─────────────────────────────────────────────────────────
  describe("Role Management", function () {
    it("Admin can assign official role", async function () {
      expect(await contract.getRole(official.address)).to.equal("Official");
    });

    it("Admin can assign verifier role", async function () {
      expect(await contract.getRole(verifier.address)).to.equal("Verifier");
    });

    it("Non-admin cannot assign roles", async function () {
      await expect(
        contract.connect(stranger).assignOfficial(stranger.address)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("Admin can remove a role", async function () {
      await contract.connect(admin).removeOfficial(official.address);
      expect(await contract.getRole(official.address)).to.equal("Citizen");
    });

    it("Unknown address returns Citizen role", async function () {
      expect(await contract.getRole(citizen.address)).to.equal("Citizen");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  LAND REGISTRATION
  // ─────────────────────────────────────────────────────────
  describe("Land Registration (Mint)", function () {
    it("Official can register land and mint NFT to citizen", async function () {
      await expect(
        contract.connect(official).registerLand(
          citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
        )
      ).to.emit(contract, "LandMinted")
        .withArgs(1, citizen.address, LOCATION, METADATA_URI);

      expect(await contract.ownerOf(1)).to.equal(citizen.address);
      expect(await contract.totalLands()).to.equal(1);
    });

    it("NFT tokenURI is set correctly", async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      expect(await contract.tokenURI(1)).to.equal(METADATA_URI);
    });

    it("Land details are stored correctly", async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      const land = await contract.getLand(1);
      expect(land.location).to.equal(LOCATION);
      expect(land.area).to.equal(AREA);
      expect(land.documentHash).to.equal(DOC_HASH);
      expect(land.status).to.equal(0); // UNVERIFIED
    });

    it("Citizen cannot register land", async function () {
      await expect(
        contract.connect(citizen).registerLand(
          citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
        )
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("Stranger cannot register land", async function () {
      await expect(
        contract.connect(stranger).registerLand(
          citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
        )
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("Reverts on zero address owner", async function () {
      await expect(
        contract.connect(official).registerLand(
          ethers.ZeroAddress, LOCATION, AREA, DOC_HASH, METADATA_URI
        )
      ).to.be.reverted;
    });

    it("Reverts on area = 0", async function () {
      await expect(
        contract.connect(official).registerLand(
          citizen.address, LOCATION, 0, DOC_HASH, METADATA_URI
        )
      ).to.be.revertedWith("Area must be > 0");
    });

    it("Reverts on empty documentHash", async function () {
      await expect(
        contract.connect(official).registerLand(
          citizen.address, LOCATION, AREA, "", METADATA_URI
        )
      ).to.be.revertedWith("Document hash required");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  FREE TRANSFER BLOCK
  // ─────────────────────────────────────────────────────────
  describe("Free Transfer Block (_update override)", function () {
    beforeEach(async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      await contract.connect(official).verifyLand(1);
    });

    it("Citizen CANNOT directly transfer the NFT (safeTransferFrom)", async function () {
      await expect(
        contract.connect(citizen).transferFrom(citizen.address, newOwner.address, 1)
      ).to.be.revertedWith("BhoomiChain: transfer requires official approval");
    });

    it("Citizen CANNOT use safeTransferFrom", async function () {
      await expect(
        contract.connect(citizen)["safeTransferFrom(address,address,uint256)"](
          citizen.address, newOwner.address, 1
        )
      ).to.be.revertedWith("BhoomiChain: transfer requires official approval");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  LAND VERIFICATION
  // ─────────────────────────────────────────────────────────
  describe("Land Verification", function () {
    beforeEach(async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
    });

    it("Official can verify land", async function () {
      await expect(contract.connect(official).verifyLand(1))
        .to.emit(contract, "LandVerified")
        .withArgs(1, official.address);

      const land = await contract.getLand(1);
      expect(land.status).to.equal(1); // VERIFIED
    });

    it("Citizen cannot verify land", async function () {
      await expect(contract.connect(citizen).verifyLand(1))
        .to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("Cannot verify an already-verified land", async function () {
      await contract.connect(official).verifyLand(1);
      await expect(contract.connect(official).verifyLand(1))
        .to.be.revertedWith("Land is not in UNVERIFIED state");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  TRANSFER REQUEST + APPROVAL FLOW
  // ─────────────────────────────────────────────────────────
  describe("Transfer Request → Approval Flow", function () {
    beforeEach(async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      await contract.connect(official).verifyLand(1);
    });

    it("Citizen can request a transfer", async function () {
      await expect(
        contract.connect(citizen).requestTransfer(1, newOwner.address)
      ).to.emit(contract, "TransferRequested")
        .withArgs(1, citizen.address, newOwner.address);

      const req = await contract.getPendingRequest(1);
      expect(req.isPending).to.equal(true);
      expect(req.to).to.equal(newOwner.address);
    });

    it("Official can approve and transfer — NFT moves to new owner", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);

      await expect(contract.connect(official).approveAndTransfer(1))
        .to.emit(contract, "TransferApproved")
        .withArgs(1, citizen.address, newOwner.address, official.address);

      // NFT is now owned by newOwner
      expect(await contract.ownerOf(1)).to.equal(newOwner.address);
    });

    it("Transfer history is recorded correctly", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);
      await contract.connect(official).approveAndTransfer(1);

      const history = await contract.getTransferHistory(1);
      expect(history.length).to.equal(1);
      expect(history[0].from).to.equal(citizen.address);
      expect(history[0].to).to.equal(newOwner.address);
      expect(history[0].approvedBy).to.equal(official.address);
    });

    it("Pending request is cleared after approval", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);
      await contract.connect(official).approveAndTransfer(1);

      const req = await contract.getPendingRequest(1);
      expect(req.isPending).to.equal(false);
    });

    it("Cannot have two pending requests on same token", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);
      await expect(
        contract.connect(citizen).requestTransfer(1, stranger.address)
      ).to.be.revertedWith("Request already pending");
    });

    it("Non-owner cannot request transfer", async function () {
      await expect(
        contract.connect(stranger).requestTransfer(1, newOwner.address)
      ).to.be.revertedWith("Not the land owner");
    });

    it("Citizen cannot request transfer on UNVERIFIED land", async function () {
      await contract.connect(official).registerLand(
        citizen.address, "Plot B", 100, "hash2", "meta2"
      );
      // token 2 is UNVERIFIED
      await expect(
        contract.connect(citizen).requestTransfer(2, newOwner.address)
      ).to.be.revertedWith("Land must be VERIFIED");
    });

    it("Official can reject a transfer request", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);

      await expect(contract.connect(official).rejectTransfer(1))
        .to.emit(contract, "TransferRejected");

      const req = await contract.getPendingRequest(1);
      expect(req.isPending).to.equal(false);
      // Citizen still owns the NFT
      expect(await contract.ownerOf(1)).to.equal(citizen.address);
    });

    it("Owner can cancel their own transfer request", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);
      await contract.connect(citizen).rejectTransfer(1);

      const req = await contract.getPendingRequest(1);
      expect(req.isPending).to.equal(false);
    });

    it("Stranger cannot approve a transfer", async function () {
      await contract.connect(citizen).requestTransfer(1, newOwner.address);
      await expect(
        contract.connect(stranger).approveAndTransfer(1)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  DISPUTE MANAGEMENT
  // ─────────────────────────────────────────────────────────
  describe("Dispute Management", function () {
    beforeEach(async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      await contract.connect(official).verifyLand(1);
    });

    it("Verifier can flag a dispute", async function () {
      await expect(contract.connect(verifier).flagDispute(1))
        .to.emit(contract, "DisputeFlagged")
        .withArgs(1, verifier.address);

      const land = await contract.getLand(1);
      expect(land.status).to.equal(2); // DISPUTED
    });

    it("Citizen cannot request transfer on disputed land", async function () {
      await contract.connect(verifier).flagDispute(1);
      await expect(
        contract.connect(citizen).requestTransfer(1, newOwner.address)
      ).to.be.revertedWith("Land must be VERIFIED");
    });

    it("Admin can resolve a dispute", async function () {
      await contract.connect(verifier).flagDispute(1);

      await expect(contract.connect(admin).resolveDispute(1))
        .to.emit(contract, "DisputeResolved")
        .withArgs(1, admin.address);

      const land = await contract.getLand(1);
      expect(land.status).to.equal(1); // VERIFIED again
    });

    it("Non-verifier cannot flag a dispute", async function () {
      await expect(
        contract.connect(citizen).flagDispute(1)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("Non-admin cannot resolve a dispute", async function () {
      await contract.connect(verifier).flagDispute(1);
      await expect(
        contract.connect(official).resolveDispute(1)
      ).to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount");
    });

    it("Cannot flag an already-disputed land", async function () {
      await contract.connect(verifier).flagDispute(1);
      await expect(
        contract.connect(verifier).flagDispute(1)
      ).to.be.revertedWith("Already disputed");
    });
  });

  // ─────────────────────────────────────────────────────────
  //  VIEW FUNCTIONS
  // ─────────────────────────────────────────────────────────
  describe("View Functions", function () {
    it("getLandOwner returns correct owner", async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      expect(await contract.getLandOwner(1)).to.equal(citizen.address);
    });

    it("getTransferHistory is empty before any transfer", async function () {
      await contract.connect(official).registerLand(
        citizen.address, LOCATION, AREA, DOC_HASH, METADATA_URI
      );
      const history = await contract.getTransferHistory(1);
      expect(history.length).to.equal(0);
    });

    it("totalLands increments correctly", async function () {
      await contract.connect(official).registerLand(
        citizen.address, "Plot 1", 100, "h1", "m1"
      );
      await contract.connect(official).registerLand(
        citizen.address, "Plot 2", 200, "h2", "m2"
      );
      expect(await contract.totalLands()).to.equal(2);
    });
  });

});