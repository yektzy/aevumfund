// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Crowdfund} from "../src/Crowdfund.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";
import {Signing} from "./Signing.sol";

/// @notice Unit tests for AevumFund's Crowdfund: create, contribute (standard +
///         gasless), claim when funded, refund when under goal — all local, no network.
contract CrowdfundTest is Test {
    MockUSD8 token;
    Crowdfund crowdfund;
    address creator = makeAddr("creator");
    address backer;
    uint256 backerKey;
    address backer2 = makeAddr("backer2");
    address relayer = makeAddr("relayer");

    bytes32 constant CAMPAIGN = keccak256("campaign-1");
    bytes32 constant DESC = keccak256("Build a well for the village");
    uint256 constant GOAL = 10e6; // 10 tUSD8
    uint64 constant DEADLINE_OFFSET = 7 days;

    function setUp() public {
        (backer, backerKey) = makeAddrAndKey("backer");
        token = new MockUSD8();
        crowdfund = new Crowdfund(IERC20(address(token)));
        token.mint(backer, 100e6);
        token.mint(backer2, 100e6);
        token.mint(creator, 100e6);

        vm.prank(creator);
        crowdfund.createCampaign(CAMPAIGN, GOAL, uint64(block.timestamp + DEADLINE_OFFSET), DESC);
    }

    function _deadline() internal view returns (uint64) {
        return crowdfund.campaignOf(CAMPAIGN).deadline;
    }

    function _contribute(address who, uint256 amount) internal {
        vm.startPrank(who);
        token.approve(address(crowdfund), amount);
        crowdfund.contribute(CAMPAIGN, amount);
        vm.stopPrank();
    }

    function _fund() internal {
        _contribute(backer, 6e6);
        _contribute(backer2, 4e6);
    }

    // ---------- createCampaign ----------

    function test_create_storesCampaign() public view {
        Crowdfund.Campaign memory c = crowdfund.campaignOf(CAMPAIGN);
        assertEq(c.creator, creator);
        assertEq(c.goal, GOAL);
        assertEq(c.raised, 0);
        assertEq(c.deadline, uint64(block.timestamp + DEADLINE_OFFSET));
        assertEq(c.descriptionHash, DESC);
        assertFalse(c.claimed);
    }

    function test_create_revertsZeroGoal() public {
        vm.expectRevert(Crowdfund.ZeroAmount.selector);
        crowdfund.createCampaign(keccak256("zero-goal"), 0, uint64(block.timestamp + 1 days), DESC);
    }

    function test_create_revertsPastDeadline() public {
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignExpired.selector, keccak256("past")));
        crowdfund.createCampaign(keccak256("past"), GOAL, uint64(block.timestamp - 1), DESC);
    }

    function test_create_revertsDuplicateId() public {
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignExists.selector, CAMPAIGN));
        vm.prank(creator);
        crowdfund.createCampaign(CAMPAIGN, GOAL, uint64(block.timestamp + 1 days), DESC);
    }

    function test_create_revertsUnknownCampaignView() public {
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignNotFound.selector, keccak256("nope")));
        crowdfund.campaignOf(keccak256("nope"));
    }

    // ---------- contribute ----------

    function test_contribute_updatesRaisedAndContribution() public {
        _contribute(backer, 3e6);
        assertEq(crowdfund.campaignOf(CAMPAIGN).raised, 3e6);
        assertEq(crowdfund.contributionOf(CAMPAIGN, backer), 3e6);
        assertEq(token.balanceOf(address(crowdfund)), 3e6);
    }

    function test_contribute_accumulatesMultiple() public {
        _contribute(backer, 3e6);
        _contribute(backer, 2e6);
        assertEq(crowdfund.contributionOf(CAMPAIGN, backer), 5e6);
        assertEq(crowdfund.campaignOf(CAMPAIGN).raised, 5e6);
    }

    function test_contribute_revertsZeroAmount() public {
        vm.expectRevert(Crowdfund.ZeroAmount.selector);
        vm.prank(backer);
        crowdfund.contribute(CAMPAIGN, 0);
    }

    function test_contribute_revertsUnknownCampaign() public {
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignNotFound.selector, keccak256("nope")));
        vm.prank(backer);
        crowdfund.contribute(keccak256("nope"), 1e6);
    }

    function test_contribute_revertsAfterDeadline() public {
        vm.warp(_deadline() + 1);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignExpired.selector, CAMPAIGN));
        vm.prank(backer);
        crowdfund.contribute(CAMPAIGN, 1e6);
    }

    function test_contributeWithAuthorization_gasless() public {
        uint256 amount = 4e6;
        uint256 validBefore = block.timestamp + 1 hours;
        Signing.Auth memory a = Signing.Auth({
            from: backer,
            to: address(crowdfund),
            value: amount,
            validAfter: 0,
            validBefore: validBefore,
            nonce: crowdfund.authorizationNonce(CAMPAIGN)
        });
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(vm, backerKey, token.DOMAIN_SEPARATOR(), a);

        vm.prank(relayer);
        crowdfund.contributeWithAuthorization(CAMPAIGN, backer, amount, 0, validBefore, v, r, s);

        assertEq(crowdfund.contributionOf(CAMPAIGN, backer), amount);
        assertEq(crowdfund.campaignOf(CAMPAIGN).raised, amount);
        assertEq(token.balanceOf(address(crowdfund)), amount);
        assertTrue(token.authorizationState(backer, crowdfund.authorizationNonce(CAMPAIGN)));
    }

    function test_contributeWithAuthorization_revertsWrongAmount() public {
        uint256 signed = 4e6;
        uint256 validBefore = block.timestamp + 1 hours;
        Signing.Auth memory a = Signing.Auth({
            from: backer,
            to: address(crowdfund),
            value: signed,
            validAfter: 0,
            validBefore: validBefore,
            nonce: crowdfund.authorizationNonce(CAMPAIGN)
        });
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(vm, backerKey, token.DOMAIN_SEPARATOR(), a);

        // Relayer passes a different amount than the backer signed: token must revert.
        vm.expectRevert();
        vm.prank(relayer);
        crowdfund.contributeWithAuthorization(CAMPAIGN, backer, 5e6, 0, validBefore, v, r, s);
    }

    // ---------- claim ----------

    function test_claim_successFunded() public {
        _fund();
        uint256 before = token.balanceOf(creator);
        vm.warp(_deadline() + 1);

        vm.prank(creator);
        crowdfund.claim(CAMPAIGN);

        assertEq(token.balanceOf(creator), before + GOAL);
        assertEq(token.balanceOf(address(crowdfund)), 0);
        assertTrue(crowdfund.campaignOf(CAMPAIGN).claimed);
    }

    function test_claim_revertsBeforeDeadline() public {
        _fund();
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignNotExpired.selector, CAMPAIGN));
        vm.prank(creator);
        crowdfund.claim(CAMPAIGN);
    }

    function test_claim_revertsNotCreator() public {
        _fund();
        vm.warp(_deadline() + 1);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.NotCreator.selector, CAMPAIGN));
        vm.prank(backer);
        crowdfund.claim(CAMPAIGN);
    }

    function test_claim_revertsUnderGoal() public {
        _contribute(backer, 3e6);
        vm.warp(_deadline() + 1);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.NotFunded.selector, CAMPAIGN));
        vm.prank(creator);
        crowdfund.claim(CAMPAIGN);
    }

    function test_claim_revertsDoubleClaim() public {
        _fund();
        vm.warp(_deadline() + 1);
        vm.prank(creator);
        crowdfund.claim(CAMPAIGN);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.AlreadyClaimed.selector, CAMPAIGN));
        vm.prank(creator);
        crowdfund.claim(CAMPAIGN);
    }

    // ---------- refund ----------

    function test_refund_exactAmountUnderGoal() public {
        _contribute(backer, 3e6);
        _contribute(backer2, 2e6);
        vm.warp(_deadline() + 1);
        uint256 before = token.balanceOf(backer);

        vm.prank(backer);
        crowdfund.refund(CAMPAIGN);

        assertEq(token.balanceOf(backer), before + 3e6);
        assertEq(token.balanceOf(address(crowdfund)), 2e6);
    }

    function test_refund_revertsBeforeDeadline() public {
        _contribute(backer, 3e6);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.CampaignNotExpired.selector, CAMPAIGN));
        vm.prank(backer);
        crowdfund.refund(CAMPAIGN);
    }

    function test_refund_revertsWhenFunded() public {
        _fund();
        vm.warp(_deadline() + 1);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.AlreadyFunded.selector, CAMPAIGN));
        vm.prank(backer);
        crowdfund.refund(CAMPAIGN);
    }

    function test_refund_revertsDoubleRefund() public {
        _contribute(backer, 3e6);
        vm.warp(_deadline() + 1);
        vm.prank(backer);
        crowdfund.refund(CAMPAIGN);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.AlreadyRefunded.selector, CAMPAIGN));
        vm.prank(backer);
        crowdfund.refund(CAMPAIGN);
    }

    function test_refund_revertsNothingToRefund() public {
        _contribute(backer2, 2e6);
        vm.warp(_deadline() + 1);
        vm.expectRevert(abi.encodeWithSelector(Crowdfund.NothingToRefund.selector, CAMPAIGN));
        vm.prank(backer);
        crowdfund.refund(CAMPAIGN);
    }

    // ---------- views ----------

    function test_views_isFundedAndIsExpired() public {
        assertFalse(crowdfund.isFunded(CAMPAIGN));
        assertFalse(crowdfund.isExpired(CAMPAIGN));
        _fund();
        assertTrue(crowdfund.isFunded(CAMPAIGN));
        assertFalse(crowdfund.isExpired(CAMPAIGN));
        vm.warp(_deadline() + 1);
        assertTrue(crowdfund.isFunded(CAMPAIGN));
        assertTrue(crowdfund.isExpired(CAMPAIGN));
    }

    function test_views_unknownCampaign() public view {
        bytes32 nope = keccak256("nope");
        assertFalse(crowdfund.isFunded(nope));
        assertFalse(crowdfund.isExpired(nope));
        assertEq(crowdfund.contributionOf(nope, backer), 0);
    }

    function test_authorizationNonce_isDeterministic() public view {
        assertEq(crowdfund.authorizationNonce(CAMPAIGN), keccak256(abi.encode(address(crowdfund), CAMPAIGN)));
    }
}
