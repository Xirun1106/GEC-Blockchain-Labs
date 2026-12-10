// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

// Adapted from the original Casino DApp by
// Merunas Grincalaitis.
// For private blockchain laboratory testing only.

contract Casino {

    address public immutable owner;

    uint256 public immutable minimumBet;
    uint256 public constant maxAmountOfBets = 100;

    uint256 public totalBet;
    uint256 public numberOfBets;
    uint256 public numberWinner;
    uint256 public round = 1;

    struct PlayerBet {
        address player;
        uint256 number;
        uint256 amount;
    }

    PlayerBet[] private bets;

    mapping(address => uint256) private lastPlayedRound;
    mapping(address => uint256) public pendingRewards;

    event BetPlaced(
        uint256 indexed round,
        address indexed player,
        uint256 number,
        uint256 amount
    );

    event RoundSettled(
        uint256 indexed round,
        uint256 winningNumber,
        uint256 prizePool,
        uint256 winners
    );

    event RewardClaimed(
        address indexed player,
        uint256 amount
    );

    constructor(uint256 _minimumBet) {
        require(block.chainid == 31337, "Private lab only");
        require(_minimumBet > 0, "Invalid minimum bet");

        owner = msg.sender;
        minimumBet = _minimumBet;
    }

    function checkPlayerExists(address player)
        public view returns (bool)
    {
        return lastPlayedRound[player] == round;
    }

    function bet(uint256 numberToBet) external payable {
        require(numberOfBets < maxAmountOfBets, "Round full");
        require(!checkPlayerExists(msg.sender), "Already entered");
        require(numberToBet >= 1 && numberToBet <= 10,
            "Choose 1 to 10");
        require(msg.value >= minimumBet, "Insufficient test ETH");

        lastPlayedRound[msg.sender] = round;

        bets.push(PlayerBet(
            msg.sender,
            numberToBet,
            msg.value
        ));

        numberOfBets++;
        totalBet += msg.value;

        emit BetPlaced(
            round, msg.sender, numberToBet, msg.value
        );
    }

    function settleRound(uint256 winningNumber) external {
        require(msg.sender == owner, "Unauthorized");
        require(numberOfBets == maxAmountOfBets,
            "Round incomplete");
        require(winningNumber >= 1 && winningNumber <= 10,
            "Invalid winning number");

        numberWinner = winningNumber;
        uint256 winners = 0;

        for (uint256 i = 0; i < bets.length; i++) {
            if (bets[i].number == winningNumber) {
                winners++;
            }
        }

        if (winners == 0) {
            for (uint256 i = 0; i < bets.length; i++) {
                pendingRewards[bets[i].player] += bets[i].amount;
            }
        } else {
            uint256 remaining = totalBet;
            uint256 remainingWinners = winners;

            for (uint256 i = 0; i < bets.length; i++) {
                if (bets[i].number == winningNumber) {
                    uint256 reward = remaining / remainingWinners;

                    pendingRewards[bets[i].player] += reward;

                    remaining -= reward;
                    remainingWinners--;
                }
            }
        }

        emit RoundSettled(
            round, winningNumber, totalBet, winners
        );

        delete bets;
        numberOfBets = 0;
        totalBet = 0;
        round++;
    }

    function claimReward() external {
        uint256 amount = pendingRewards[msg.sender];
        require(amount > 0, "No reward available");

        pendingRewards[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{
            value: amount
        }("");

        require(success, "Transfer failed");

        emit RewardClaimed(msg.sender, amount);
    }
}
