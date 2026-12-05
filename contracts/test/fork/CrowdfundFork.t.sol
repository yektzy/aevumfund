// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Crowdfund} from "../../src/Crowdfund.sol";
import {Signing} from "../Signing.sol";

interface ITUSD8 is IERC20 {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function authorizationState(address, bytes32) external view returns (bool);
}

/// @notice Runs Crowdfund against the REAL tUSD8 on a local fork of Aevum testnet.
///         Run with: make test-fork   (or: forge test --match-path 'test/fork/*' --fork-url aevum --evm-version shanghai)
contract CrowdfundForkTest is Test {
    ITUSD8 constant TUSD8 = ITUSD8(0x456569838f1d43009A91ebA4263147Afd7233483);

    /// (a) Claim-success path: two backers fund a campaign — one standard, one
    ///     gasless via EIP-3009 — then the creator claims the full raised amount.
    function test_realTusd8_claimSuccess_twoBackers_standardAndGasless() public {
        address creator = makeAddr("creator");
        address backer1 = makeAddr("backer1");
        (address backer2, uint256 backer2Key) = makeAddrAndKey("backer2");
        Crowdfund crowdfund = new Crowdfund(TUSD8);
        deal(address(TUSD8), backer1, 10e6);
        deal(address(TUSD8), backer2, 10e6);

        bytes32 campaignId = keccak256("fork-campaign-claim");
        uint256 goal = 500_000; // 0.50 tUSD8: 0.25 standard + 0.25 gasless
        uint64 deadline = uint64(block.timestamp + 1 hours);
        vm.prank(creator);
        crowdfund.createCampaign(campaignId, goal, deadline, keccak256("Fork claim campaign"));

        // Backer 1: standard approve + contribute 0.25 tUSD8.
        vm.startPrank(backer1);
        TUSD8.approve(address(crowdfund), 250_000);
        crowdfund.contribute(campaignId, 250_000);
        vm.stopPrank();

        // Backer 2: gasless contributeWithAuthorization 0.25 tUSD8, submitted by a relayer.
        uint256 validBefore = block.timestamp + 30 minutes;
        Signing.Auth memory a = Signing.Auth({
            from: backer2,
            to: address(crowdfund),
            value: 250_000,
            validAfter: 0,
            validBefore: validBefore,
            nonce: crowdfund.authorizationNonce(campaignId)
        });
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(vm, backer2Key, TUSD8.DOMAIN_SEPARATOR(), a);
        vm.prank(makeAddr("relayer"));
        crowdfund.contributeWithAuthorization(campaignId, backer2, 250_000, 0, validBefore, v, r, s);

        assertEq(crowdfund.campaignOf(campaignId).raised, goal);
        assertTrue(crowdfund.isFunded(campaignId));
        assertTrue(TUSD8.authorizationState(backer2, crowdfund.authorizationNonce(campaignId)));

        vm.warp(deadline + 1);
        vm.prank(creator);
        crowdfund.claim(campaignId);

        assertEq(TUSD8.balanceOf(creator), goal); // creator started with 0 tUSD8
        assertEq(TUSD8.balanceOf(address(crowdfund)), 0);
        assertTrue(crowdfund.campaignOf(campaignId).claimed);
    }

    /// (b) Refund path: goal missed, backer refunds exactly what they contributed.
    function test_realTusd8_refund_goalMissed() public {
        address creator = makeAddr("creator");
        address backer = makeAddr("backer");
        Crowdfund crowdfund = new Crowdfund(TUSD8);
        deal(address(TUSD8), backer, 10e6);

        bytes32 campaignId = keccak256("fork-campaign-refund");
        uint256 goal = 5e6;
        uint64 deadline = uint64(block.timestamp + 1 hours);
        vm.prank(creator);
        crowdfund.createCampaign(campaignId, goal, deadline, keccak256("Fork refund campaign"));

        vm.startPrank(backer);
        TUSD8.approve(address(crowdfund), 250_000);
        crowdfund.contribute(campaignId, 250_000);
        vm.stopPrank();

        assertEq(crowdfund.contributionOf(campaignId, backer), 250_000);
        assertFalse(crowdfund.isFunded(campaignId));

        vm.warp(deadline + 1);
        vm.prank(backer);
        crowdfund.refund(campaignId);

        assertEq(TUSD8.balanceOf(backer), 10e6); // exact 0.25 tUSD8 back
        assertEq(TUSD8.balanceOf(address(crowdfund)), 0);
    }
}
