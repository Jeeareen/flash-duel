// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title FlashDuel
/// @notice 1v1 reflex duel where the smart contract acts as both referee and escrow.
/// @dev MVP note: signalBlock is readable on-chain (commit-reveal is on the mainnet roadmap).
contract FlashDuel is ReentrancyGuard {
    // -------------------------------------------------------------------------
    // Constants (tunable before deployment)
    // -------------------------------------------------------------------------

    uint256 public constant ENTRY_FEE = 0.01 ether;
    uint64 public constant MIN_DELAY_BLOCKS = 8;
    uint64 public constant DELAY_RANGE_BLOCKS = 12;
    uint64 public constant ROUND_TIMEOUT_BLOCKS = 40;
    uint64 public constant ABANDON_TIMEOUT = 60; // seconds

    uint256 public constant TROPHY_WIN = 30;
    uint256 public constant TROPHY_LOSS = 20;
    uint256 public constant TROPHY_COOLDOWN = 60; // seconds
    uint8 public constant WINS_TO_FINISH = 2;

    // -------------------------------------------------------------------------
    // Types & Storage
    // -------------------------------------------------------------------------

    enum DuelStatus {
        None,
        Open,
        Active,
        Cancelled,
        Finished
    }

    struct Duel {
        address playerA;
        address playerB;
        uint8 winsA;
        uint8 winsB;
        uint8 roundNumber;
        uint64 signalBlock;
        uint64 lastActionAt;
        DuelStatus status;
    }

    uint256 public nextDuelId = 1;
    mapping(uint256 => Duel) public duels;
    mapping(address => uint256) public trophies;
    mapping(bytes32 => uint256) public lastTrophyMatch;

    // Lightweight player registry so the UI can load the leaderboard without
    // scanning wide eth_getLogs block ranges.
    address[] public players;
    mapping(address => bool) private isKnownPlayer;

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error InvalidEntryFee();
    error DuelNotOpen();
    error DuelNotActive();
    error NotCreator();
    error CannotJoinOwnDuel();
    error NotDuelPlayer();
    error RoundAlreadyActive();
    error NoActiveRound();
    error RoundTimedOut();
    error RoundNotTimedOut();
    error AbandonTimeoutNotReached();
    error TransferFailed();

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event DuelCreated(uint256 indexed duelId, address indexed creator, uint256 entryFee);
    event DuelCancelled(uint256 indexed duelId, address indexed creator, uint256 refundAmount);
    event DuelJoined(uint256 indexed duelId, address indexed playerA, address indexed playerB, uint256 pot);
    event RoundStarted(uint256 indexed duelId, uint8 roundNumber, uint64 signalBlock, address indexed startedBy);
    event RoundResolved(
        uint256 indexed duelId,
        uint8 roundNumber,
        address indexed shooter,
        address indexed roundWinner,
        bool isFoul,
        uint256 shotBlock,
        uint64 signalBlock,
        uint8 winsA,
        uint8 winsB
    );
    event RoundVoided(uint256 indexed duelId, uint8 roundNumber, address indexed voidedBy);
    event DuelAbandoned(uint256 indexed duelId, address indexed claimant, address indexed abandonedBy);
    event DuelEnded(
        uint256 indexed duelId,
        address indexed winner,
        address indexed loser,
        uint256 payout,
        uint256 winnerTrophies,
        uint256 loserTrophies,
        bool trophiesUpdated
    );

    // -------------------------------------------------------------------------
    // External Functions
    // -------------------------------------------------------------------------

    /// @notice Create a new open duel by locking exactly ENTRY_FEE.
    function createDuel() external payable returns (uint256 id) {
        if (msg.value != ENTRY_FEE) revert InvalidEntryFee();

        id = nextDuelId++;
        duels[id] = Duel({
            playerA: msg.sender,
            playerB: address(0),
            winsA: 0,
            winsB: 0,
            roundNumber: 0,
            signalBlock: 0,
            lastActionAt: uint64(block.timestamp),
            status: DuelStatus.Open
        });

        _registerPlayer(msg.sender);

        emit DuelCreated(id, msg.sender, ENTRY_FEE);
    }

    /// @notice Cancel an unjoined duel and refund ENTRY_FEE to the creator.
    function cancelDuel(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        // Checks
        if (duel.status != DuelStatus.Open) revert DuelNotOpen();
        if (msg.sender != duel.playerA) revert NotCreator();

        // Effects (mark cancelled BEFORE sending funds)
        duel.status = DuelStatus.Cancelled;
        duel.lastActionAt = uint64(block.timestamp);

        emit DuelCancelled(id, msg.sender, ENTRY_FEE);

        // Interaction (use .call instead of .transfer for Monad gas compatibility)
        (bool ok, ) = payable(msg.sender).call{value: ENTRY_FEE}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Join an open duel by locking exactly ENTRY_FEE.
    function joinDuel(uint256 id) external payable {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Open) revert DuelNotOpen();
        if (msg.value != ENTRY_FEE) revert InvalidEntryFee();
        if (msg.sender == duel.playerA) revert CannotJoinOwnDuel();

        duel.playerB = msg.sender;
        duel.status = DuelStatus.Active;
        duel.lastActionAt = uint64(block.timestamp);

        _registerPlayer(msg.sender);

        emit DuelJoined(id, duel.playerA, msg.sender, ENTRY_FEE * 2);
    }

    /// @notice Start a round by setting a pseudo-random signalBlock ahead of the current block.
    function startRound(uint256 id) external {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (duel.signalBlock != 0) revert RoundAlreadyActive();

        duel.roundNumber += 1;
        uint256 pseudoRandom = uint256(
            keccak256(
                abi.encodePacked(
                    block.prevrandao,
                    blockhash(block.number - 1),
                    block.timestamp,
                    id,
                    duel.roundNumber
                )
            )
        );
        uint64 delay = MIN_DELAY_BLOCKS + uint64(pseudoRandom % DELAY_RANGE_BLOCKS);
        uint64 sigBlock = uint64(block.number) + delay;

        duel.signalBlock = sigBlock;
        duel.lastActionAt = uint64(block.timestamp);

        emit RoundStarted(id, duel.roundNumber, sigBlock, msg.sender);
    }

    /// @notice Fire a shot in the current round.
    ///         Shooting before signalBlock is a foul (opponent wins the round).
    ///         First valid shot at or after signalBlock wins the round.
    function shoot(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        // Checks
        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (duel.signalBlock == 0) revert NoActiveRound();
        if (block.number > uint256(duel.signalBlock) + ROUND_TIMEOUT_BLOCKS) {
            revert RoundTimedOut();
        }

        // Effects
        uint64 sigBlock = duel.signalBlock;
        bool isFoul = block.number < sigBlock;
        address opponent = msg.sender == duel.playerA ? duel.playerB : duel.playerA;
        address roundWinner = isFoul ? opponent : msg.sender;

        duel.signalBlock = 0;
        duel.lastActionAt = uint64(block.timestamp);

        if (roundWinner == duel.playerA) {
            duel.winsA += 1;
        } else {
            duel.winsB += 1;
        }

        emit RoundResolved(
            id,
            duel.roundNumber,
            msg.sender,
            roundWinner,
            isFoul,
            block.number,
            sigBlock,
            duel.winsA,
            duel.winsB
        );

        // Settle match if best-of-3 winner reached (CEI inside _settleDuel)
        if (duel.winsA == WINS_TO_FINISH || duel.winsB == WINS_TO_FINISH) {
            address loser = roundWinner == duel.playerA ? duel.playerB : duel.playerA;
            _settleDuel(id, duel, roundWinner, loser);
        }
    }

    /// @notice Void a round if nobody shot within ROUND_TIMEOUT_BLOCKS after signalBlock.
    function voidRound(uint256 id) external {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (duel.signalBlock == 0) revert NoActiveRound();
        if (block.number <= uint256(duel.signalBlock) + ROUND_TIMEOUT_BLOCKS) {
            revert RoundNotTimedOut();
        }

        duel.signalBlock = 0;
        duel.lastActionAt = uint64(block.timestamp);

        emit RoundVoided(id, duel.roundNumber, msg.sender);
    }

    /// @notice Claim the win, trophies, and full pot if an active duel has been idle for ABANDON_TIMEOUT.
    function claimAbandoned(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        // Checks
        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (block.timestamp < uint256(duel.lastActionAt) + ABANDON_TIMEOUT) {
            revert AbandonTimeoutNotReached();
        }

        address loser = msg.sender == duel.playerA ? duel.playerB : duel.playerA;

        emit DuelAbandoned(id, msg.sender, loser);

        // Effects + Interaction inside _settleDuel
        _settleDuel(id, duel, msg.sender, loser);
    }

    // -------------------------------------------------------------------------
    // View Helpers
    // -------------------------------------------------------------------------

    /// @notice Canonical pair hash independent of argument order.
    function getPairHash(address a, address b) public pure returns (bytes32) {
        return a < b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    /// @notice Return all addresses that have created or joined a duel.
    function getPlayers() external view returns (address[] memory) {
        return players;
    }

    /// @notice Return the total number of known players.
    function getPlayerCount() external view returns (uint256) {
        return players.length;
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _isPlayer(Duel storage duel, address account) internal view returns (bool) {
        return account == duel.playerA || account == duel.playerB;
    }

    function _registerPlayer(address player) internal {
        if (!isKnownPlayer[player]) {
            isKnownPlayer[player] = true;
            players.push(player);
        }
    }

    /// @dev Strictly follows Checks-Effects-Interactions (state updated before ETH/MON transfer).
    function _settleDuel(uint256 id, Duel storage duel, address winner, address loser) internal {
        // Effects
        duel.status = DuelStatus.Finished;
        duel.signalBlock = 0;
        duel.lastActionAt = uint64(block.timestamp);

        bytes32 pairHash = getPairHash(winner, loser);
        uint256 lastMatch = lastTrophyMatch[pairHash];
        bool trophiesUpdated = (lastMatch == 0 || block.timestamp >= lastMatch + TROPHY_COOLDOWN);

        if (trophiesUpdated) {
            lastTrophyMatch[pairHash] = block.timestamp;
            trophies[winner] += TROPHY_WIN;
            trophies[loser] = trophies[loser] > TROPHY_LOSS ? trophies[loser] - TROPHY_LOSS : 0;
        }

        uint256 payout = ENTRY_FEE * 2;

        emit DuelEnded(id, winner, loser, payout, trophies[winner], trophies[loser], trophiesUpdated);

        // Interaction (last)
        (bool ok, ) = payable(winner).call{value: payout}("");
        if (!ok) revert TransferFailed();
    }
}
