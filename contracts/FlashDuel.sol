// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title FlashDuel
/// @notice 1v1 reflex arcade duel on Monad Testnet backed by a Weekly Leaderboard Prize Pool.
///         - Every player pays 0.05 MON (+ own network gas) to enter a Ranked Season Duel.
///         - 90% (0.045 MON/player) accumulates in weeklyPrizePool; 10% (0.005 MON/player) routes
///           to protocolTreasury (adjustable protocolFeeBps by owner).
///         - Individual matches award Season Rank points only (+50 win / -20 loss, min 0).
///         - At season end (7 days, or triggered by owner for live demos), weeklyPrizePool is
///           distributed to the Top 3 ranked players: 1st 50%, 2nd 30%, 3rd 20%.
contract FlashDuel is ReentrancyGuard {
    // -------------------------------------------------------------------------
    // Constants & Configurable Economics
    // -------------------------------------------------------------------------

    uint256 public constant ENTRY_FEE = 0.05 ether;
    uint256 public constant MAX_PROTOCOL_FEE_BPS = 2000; // max 20%
    uint256 public constant BPS_DENOMINATOR = 10_000;

    uint256 public constant FIRST_PLACE_BPS = 5000;     // 50% (3+ players)
    uint256 public constant SECOND_PLACE_BPS = 3000;    // 30% (3+ players)
    uint256 public constant THIRD_PLACE_BPS = 2000;     // 20% (3+ players)
    uint256 public constant TWO_PLAYER_FIRST_BPS = 6500; // 65% (2 players; 2nd gets 35%)

    uint64 public constant SEASON_DURATION = 7 days;
    uint256 private constant MONDAY_EPOCH_OFFSET = 4 days;     // Jan 5, 1970 00:00 UTC (Monday)
    uint256 private constant SUNDAY_2359_OFFSET = 7 days - 60; // Sunday 23:59:00 UTC

    uint64 public constant MIN_DELAY_BLOCKS = 14;
    uint64 public constant DELAY_RANGE_BLOCKS = 16;
    uint64 public constant ROUND_TIMEOUT_BLOCKS = 40;
    uint64 public constant READY_TIMEOUT = 20;   // seconds for both players to ready up
    uint64 public constant ABANDON_TIMEOUT = 60; // seconds

    uint256 public constant TROPHY_WIN = 30;
    uint256 public constant TROPHY_LOSS = 20;
    uint256 public constant TROPHY_COOLDOWN = 60; // seconds
    uint8 public constant WINS_TO_FINISH = 2;

    address public owner;
    address public protocolTreasury;
    uint256 public protocolFeeBps = 1000; // default 10% (90% -> weeklyPrizePool)

    // -------------------------------------------------------------------------
    // Season & Prize Pool State
    // -------------------------------------------------------------------------

    uint256 public currentSeason = 1;
    uint64 public seasonStartTime;
    uint64 public seasonEndTime;
    uint256 public weeklyPrizePool;

    // Season-scoped rankings (O(1) instant reset on new season)
    mapping(uint256 => mapping(address => uint256)) public seasonTrophies;
    mapping(uint256 => address[]) public seasonPlayers;
    mapping(uint256 => mapping(address => bool)) private isSeasonPlayer;

    // Persistent all-time stats (never reset)
    mapping(address => uint256) public allTimeTrophies;
    mapping(address => uint256) public allTimeWins;

    // -------------------------------------------------------------------------
    // Duel Types & Storage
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
        uint256 season;
        uint256 entryFee;
        bool readyA;
        bool readyB;
    }

    uint256 public nextDuelId = 1;
    mapping(uint256 => Duel) public duels;
    mapping(bytes32 => uint256) public lastTrophyMatch;

    address[] public players;
    mapping(address => bool) private isKnownPlayer;

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error NotOwner();
    error ZeroAddress();
    error FeeTooHigh();
    error InvalidEntryFee();
    error DuelNotOpen();
    error DuelNotActive();
    error NotCreator();
    error CannotJoinOwnDuel();
    error NotDuelPlayer();
    error RoundAlreadyActive();
    error AlreadyReady();
    error ReadyTimeoutExpired();
    error ReadyTimeoutNotReached();
    error NoActiveRound();
    error RoundTimedOut();
    error RoundNotTimedOut();
    error AbandonTimeoutNotReached();
    error SeasonNotEnded();
    error TransferFailed();

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event DuelCreated(uint256 indexed duelId, address indexed creator, uint256 season, uint256 entryFee);
    event DuelCancelled(uint256 indexed duelId, address indexed creator, uint256 refundAmount);
    event DuelJoined(uint256 indexed duelId, address indexed playerA, address indexed playerB, uint256 season);
    event EntryFeeSplit(
        uint256 indexed duelId,
        uint256 indexed season,
        uint256 poolContribution,
        uint256 treasuryFee,
        uint256 newWeeklyPrizePool
    );
    event PlayerReady(uint256 indexed duelId, uint8 nextRound, address indexed player, bool readyA, bool readyB);
    event DuelForfeitedBoth(uint256 indexed duelId, uint256 season);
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
        uint256 season,
        uint256 winnerSeasonTrophies,
        uint256 loserSeasonTrophies,
        bool trophiesUpdated
    );
    event SeasonDistributed(uint256 indexed seasonId, address[3] winners, uint256[3] payouts);
    event ConfigUpdated(address protocolTreasury, uint256 protocolFeeBps);

    // -------------------------------------------------------------------------
    // Modifiers & Constructor
    // -------------------------------------------------------------------------

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address _protocolTreasury) {
        if (_protocolTreasury == address(0)) revert ZeroAddress();
        owner = msg.sender;
        protocolTreasury = _protocolTreasury;
        seasonStartTime = uint64(block.timestamp);
        seasonEndTime = _nextSunday2359(block.timestamp);
    }

    // -------------------------------------------------------------------------
    // Owner Configuration
    // -------------------------------------------------------------------------

    function setProtocolFeeBps(uint256 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_PROTOCOL_FEE_BPS) revert FeeTooHigh();
        protocolFeeBps = newFeeBps;
        emit ConfigUpdated(protocolTreasury, protocolFeeBps);
    }

    function setProtocolTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        protocolTreasury = newTreasury;
        emit ConfigUpdated(protocolTreasury, protocolFeeBps);
    }

    // -------------------------------------------------------------------------
    // Ranked Season Duel Functions
    // -------------------------------------------------------------------------

    /// @notice Create an open Ranked Season duel by locking 0.05 MON.
    ///         The 90/10 split runs on joinDuel so unjoined duels remain 100% refundable.
    function createDuel() external payable returns (uint256 id) {
        if (msg.value != ENTRY_FEE) revert InvalidEntryFee();

        id = nextDuelId++;
        uint256 season = currentSeason;
        duels[id] = Duel({
            playerA: msg.sender,
            playerB: address(0),
            winsA: 0,
            winsB: 0,
            roundNumber: 0,
            signalBlock: 0,
            lastActionAt: uint64(block.timestamp),
            status: DuelStatus.Open,
            season: season,
            entryFee: ENTRY_FEE,
            readyA: false,
            readyB: false
        });

        _registerPlayer(msg.sender, season);
        emit DuelCreated(id, msg.sender, season, ENTRY_FEE);
    }

    /// @notice Cancel an unjoined open duel and refund the full 0.05 MON to creator.
    function cancelDuel(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Open) revert DuelNotOpen();
        if (msg.sender != duel.playerA) revert NotCreator();

        // Effects before interaction (CEI)
        duel.status = DuelStatus.Cancelled;
        duel.lastActionAt = uint64(block.timestamp);

        uint256 refund = duel.entryFee;
        emit DuelCancelled(id, msg.sender, refund);

        (bool ok, ) = payable(msg.sender).call{value: refund}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Join an open Ranked Season duel (0.05 MON).
    ///         Splits combined 0.10 MON: 90% -> weeklyPrizePool, 10% -> protocolTreasury.
    function joinDuel(uint256 id) external payable nonReentrant {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Open) revert DuelNotOpen();
        if (msg.value != duel.entryFee) revert InvalidEntryFee();
        if (msg.sender == duel.playerA) revert CannotJoinOwnDuel();

        // Effects first (CEI)
        duel.playerB = msg.sender;
        duel.status = DuelStatus.Active;
        duel.lastActionAt = uint64(block.timestamp);

        _registerPlayer(msg.sender, duel.season);
        emit DuelJoined(id, duel.playerA, msg.sender, duel.season);

        uint256 totalEntry = duel.entryFee * 2;
        uint256 treasuryCut = (totalEntry * protocolFeeBps) / BPS_DENOMINATOR;
        uint256 poolCut = totalEntry - treasuryCut; // default 90%

        weeklyPrizePool += poolCut;

        emit EntryFeeSplit(id, duel.season, poolCut, treasuryCut, weeklyPrizePool);

        // Interaction last
        if (treasuryCut > 0) {
            (bool ok, ) = payable(protocolTreasury).call{value: treasuryCut}("");
            if (!ok) revert TransferFailed();
        }
    }

    /// @notice Mark caller as Ready for the next round (20s window for both players).
    ///         Once BOTH players give ready, the round immediately starts and picks signalBlock.
    function startRound(uint256 id) external {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (duel.signalBlock != 0) revert RoundAlreadyActive();
        if (block.timestamp > uint256(duel.lastActionAt) + READY_TIMEOUT) {
            revert ReadyTimeoutExpired();
        }

        if (msg.sender == duel.playerA) {
            if (duel.readyA) revert AlreadyReady();
            duel.readyA = true;
        } else {
            if (duel.readyB) revert AlreadyReady();
            duel.readyB = true;
        }

        emit PlayerReady(id, duel.roundNumber + 1, msg.sender, duel.readyA, duel.readyB);

        // Start round as soon as BOTH players have given ready
        if (duel.readyA && duel.readyB) {
            duel.readyA = false;
            duel.readyB = false;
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
    }

    /// @notice Resolve a missed 20-second Ready window:
    ///         - If one player gave ready and the other didn't -> ready player wins.
    ///         - If NEITHER player gave ready -> neither wins, NO refund (entry stays in weeklyPrizePool).
    function resolveReadyTimeout(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (duel.signalBlock != 0) revert RoundAlreadyActive();
        if (block.timestamp <= uint256(duel.lastActionAt) + READY_TIMEOUT) {
            revert ReadyTimeoutNotReached();
        }

        bool aReady = duel.readyA;
        bool bReady = duel.readyB;
        duel.readyA = false;
        duel.readyB = false;

        if (aReady && !bReady) {
            _settleDuel(id, duel, duel.playerA, duel.playerB);
        } else if (bReady && !aReady) {
            _settleDuel(id, duel, duel.playerB, duel.playerA);
        } else {
            // Neither player gave ready -> no winner, no trophies, NO refund
            duel.status = DuelStatus.Finished;
            duel.lastActionAt = uint64(block.timestamp);
            emit DuelForfeitedBoth(id, duel.season);
        }
    }

    /// @notice Fire a shot. Before signalBlock = foul (opponent wins round); at/after = valid shot.
    function shoot(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (duel.signalBlock == 0) revert NoActiveRound();
        if (block.number > uint256(duel.signalBlock) + ROUND_TIMEOUT_BLOCKS) {
            revert RoundTimedOut();
        }

        uint64 sigBlock = duel.signalBlock;
        bool isFoul = block.number < sigBlock;
        address opponent = msg.sender == duel.playerA ? duel.playerB : duel.playerA;
        address roundWinner = isFoul ? opponent : msg.sender;

        duel.signalBlock = 0;
        duel.readyA = false;
        duel.readyB = false;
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

        if (duel.winsA == WINS_TO_FINISH || duel.winsB == WINS_TO_FINISH) {
            address loser = roundWinner == duel.playerA ? duel.playerB : duel.playerA;
            _settleDuel(id, duel, roundWinner, loser);
        }
    }

    /// @notice Void a timed-out round so a fresh round can start.
    function voidRound(uint256 id) external {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (duel.signalBlock == 0) revert NoActiveRound();
        if (block.number <= uint256(duel.signalBlock) + ROUND_TIMEOUT_BLOCKS) {
            revert RoundNotTimedOut();
        }

        duel.signalBlock = 0;
        duel.readyA = false;
        duel.readyB = false;
        duel.lastActionAt = uint64(block.timestamp);

        emit RoundVoided(id, duel.roundNumber, msg.sender);
    }

    /// @notice Claim Rank win if opponent abandons an active duel for ABANDON_TIMEOUT seconds.
    function claimAbandoned(uint256 id) external nonReentrant {
        Duel storage duel = duels[id];

        if (duel.status != DuelStatus.Active) revert DuelNotActive();
        if (!_isPlayer(duel, msg.sender)) revert NotDuelPlayer();
        if (block.timestamp < uint256(duel.lastActionAt) + ABANDON_TIMEOUT) {
            revert AbandonTimeoutNotReached();
        }

        address loser = msg.sender == duel.playerA ? duel.playerB : duel.playerA;
        emit DuelAbandoned(id, msg.sender, loser);

        _settleDuel(id, duel, msg.sender, loser);
    }

    // -------------------------------------------------------------------------
    // Weekly Season Distribution (Top 3: 50% / 30% / 20%)
    // -------------------------------------------------------------------------

    /// @notice Distribute weeklyPrizePool to the Top 3 ranked players of currentSeason.
    ///         Callable by anyone once seasonEndTime is reached, or by owner anytime for live demos.
    function distributeSeasonRewards() external nonReentrant {
        if (msg.sender != owner && block.timestamp < seasonEndTime) {
            revert SeasonNotEnded();
        }

        uint256 endedSeason = currentSeason;
        (address first, address second, address third) = getTop3ForSeason(endedSeason);

        uint256 pool = weeklyPrizePool;
        uint256 p1;
        uint256 p2;
        uint256 p3;

        if (third != address(0)) {
            // 3+ players: 50% / 30% / 20%
            p1 = (pool * FIRST_PLACE_BPS) / BPS_DENOMINATOR;
            p2 = (pool * SECOND_PLACE_BPS) / BPS_DENOMINATOR;
            p3 = pool - p1 - p2;
        } else if (second != address(0)) {
            // 2 players: 65% / 35% (even if 2nd has 0 points)
            p1 = (pool * TWO_PLAYER_FIRST_BPS) / BPS_DENOMINATOR;
            p2 = pool - p1;
        } else if (first != address(0)) {
            // 1 player: 100%
            p1 = pool;
        }

        uint256 totalDistributed = p1 + p2 + p3;
        uint256 carriedOver = pool - totalDistributed;

        // Effects BEFORE transfers (CEI)
        weeklyPrizePool = carriedOver;
        currentSeason = endedSeason + 1;
        seasonStartTime = uint64(block.timestamp);
        seasonEndTime = _nextSunday2359(block.timestamp);

        address[3] memory winners = [first, second, third];
        uint256[3] memory payouts = [p1, p2, p3];

        emit SeasonDistributed(endedSeason, winners, payouts);

        // Interactions (last)
        for (uint256 i = 0; i < 3; i++) {
            if (payouts[i] > 0) {
                (bool ok, ) = payable(winners[i]).call{value: payouts[i]}("");
                if (!ok) revert TransferFailed();
            }
        }
    }

    // -------------------------------------------------------------------------
    // View Helpers
    // -------------------------------------------------------------------------

    /// @notice Current season trophies for `player` (resets each season).
    function trophies(address player) external view returns (uint256) {
        return seasonTrophies[currentSeason][player];
    }

    function getPairHash(address a, address b) public pure returns (bytes32) {
        return a < b ? keccak256(abi.encodePacked(a, b)) : keccak256(abi.encodePacked(b, a));
    }

    function getPlayers() external view returns (address[] memory) {
        return players;
    }

    function getCurrentSeasonPlayers() external view returns (address[] memory) {
        return seasonPlayers[currentSeason];
    }

    /// @notice Compute the Top 3 ranked players for `season` (including 0-point participants).
    function getTop3ForSeason(uint256 season)
        public
        view
        returns (address first, address second, address third)
    {
        address[] storage list = seasonPlayers[season];
        uint256 s1;
        uint256 s2;
        uint256 s3;

        for (uint256 i = 0; i < list.length; i++) {
            address p = list[i];
            uint256 score = seasonTrophies[season][p];

            if (first == address(0) || score > s1) {
                s3 = s2;
                third = second;
                s2 = s1;
                second = first;
                s1 = score;
                first = p;
            } else if (second == address(0) || score > s2) {
                s3 = s2;
                third = second;
                s2 = score;
                second = p;
            } else if (third == address(0) || score > s3) {
                s3 = score;
                third = p;
            }
        }
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _nextSunday2359(uint256 ts) internal pure returns (uint64) {
        uint256 weekStart = ts - ((ts - MONDAY_EPOCH_OFFSET) % 7 days);
        uint256 target = weekStart + SUNDAY_2359_OFFSET;
        if (target <= ts) {
            target += 7 days;
        }
        return uint64(target);
    }

    function _isPlayer(Duel storage duel, address account) internal view returns (bool) {
        return account == duel.playerA || account == duel.playerB;
    }

    function _registerPlayer(address player, uint256 season) internal {
        if (!isKnownPlayer[player]) {
            isKnownPlayer[player] = true;
            players.push(player);
        }
        if (!isSeasonPlayer[season][player]) {
            isSeasonPlayer[season][player] = true;
            seasonPlayers[season].push(player);
        }
    }

    /// @dev Updates Season Rank + persistent All-Time stats (no per-match MON payout).
    function _settleDuel(uint256 id, Duel storage duel, address winner, address loser) internal {
        duel.status = DuelStatus.Finished;
        duel.signalBlock = 0;
        duel.readyA = false;
        duel.readyB = false;
        duel.lastActionAt = uint64(block.timestamp);

        allTimeWins[winner] += 1;

        bytes32 pairHash = getPairHash(winner, loser);
        uint256 lastMatch = lastTrophyMatch[pairHash];
        bool trophiesUpdated = (lastMatch == 0 || block.timestamp >= lastMatch + TROPHY_COOLDOWN);

        uint256 season = currentSeason;
        if (trophiesUpdated) {
            lastTrophyMatch[pairHash] = block.timestamp;
            _registerPlayer(winner, season);
            _registerPlayer(loser, season);
            seasonTrophies[season][winner] += TROPHY_WIN;
            seasonTrophies[season][loser] = seasonTrophies[season][loser] >= TROPHY_LOSS
                ? seasonTrophies[season][loser] - TROPHY_LOSS
                : 0;
            allTimeTrophies[winner] += TROPHY_WIN;
        }

        emit DuelEnded(
            id,
            winner,
            loser,
            season,
            seasonTrophies[season][winner],
            seasonTrophies[season][loser],
            trophiesUpdated
        );
    }
}
