import assert from "node:assert/strict";
import fs from "node:fs";
import ganache from "ganache";
import { ethers } from "ethers";

const rpc = ganache.provider({
    chain: {
        chainId: 31337,
        hardfork: "shanghai"
    },
    wallet: {
        totalAccounts: 101,
        defaultBalance: 1000
    },
    logging: {
        quiet: true
    }
});

const provider = new ethers.BrowserProvider(
    rpc, undefined, { cacheTimeout: -1 }
);

provider.pollingInterval = 100;

async function main() {
    const owner = await provider.getSigner(0);

    const players = [];

    for (let i = 1; i <= 100; i++) {
        players.push(await provider.getSigner(i));
    }

    const artifact = JSON.parse(
        fs.readFileSync("artifacts/Casino.json", "utf8")
    );

    const minimumBet = ethers.parseEther("0.1");

    const factory = new ethers.ContractFactory(
        artifact.abi,
        artifact.bytecode,
        owner
    );

    const casino = await factory.deploy(minimumBet);
    await casino.waitForDeployment();

    console.log("Contract address:", await casino.getAddress());
    console.log("Chain ID:", (await provider.getNetwork()).chainId.toString());

    console.log("\n--- Test 1: Input validation ---");

    await assert.rejects(
        casino.connect(players[0]).bet.staticCall(
            0, { value: minimumBet }
        )
    );

    await assert.rejects(
        casino.connect(players[0]).bet.staticCall(
            11, { value: minimumBet }
        )
    );

    await assert.rejects(
        casino.connect(players[0]).bet.staticCall(
            7, { value: 1n }
        )
    );

    console.log("PASS: Invalid numbers and insufficient payment rejected");

    await assert.rejects(
        casino.settleRound.staticCall(7)
    );

    console.log("PASS: Early settlement rejected");

    console.log("\n--- Test 2: Complete 100 selections ---");

    for (let i = 0; i < 100; i++) {
        const number = i < 3 ? 7 : 1;

        const tx = await casino.connect(players[i]).bet(
            number, { value: minimumBet }
        );

        await tx.wait();

        if (i === 0) {
            await assert.rejects(
                casino.connect(players[0]).bet.staticCall(
                    7, { value: minimumBet }
                )
            );

            console.log("PASS: Duplicate participation rejected");
        }

        if ((i + 1) % 20 === 0) {
            console.log(`Processed ${i + 1}/100 selections`);
        }
    }

    const pool = minimumBet * 100n;

    assert.equal(await casino.numberOfBets(), 100n);
    assert.equal(await casino.totalBet(), pool);

    console.log("PASS: 100 selections recorded");
    console.log("Total pool:", ethers.formatEther(pool), "test ETH");

    await assert.rejects(
        casino.connect(players[0]).settleRound.staticCall(7)
    );

    console.log("PASS: Unauthorized settlement rejected");

    console.log("\n--- Test 3: Settlement and rewards ---");

    const settlement = await casino.settleRound(
        7, { gasLimit: 8000000 }
    );

    await settlement.wait();

    assert.equal(await casino.numberWinner(), 7n);

    let totalRewards = 0n;

    for (let i = 0; i < 3; i++) {
        const address = await players[i].getAddress();
        const reward = await casino.pendingRewards(address);

        assert.ok(reward > 0n);
        totalRewards += reward;

        console.log(
            `Winner ${i + 1}:`,
            ethers.formatEther(reward),
            "test ETH"
        );
    }

    assert.equal(totalRewards, pool);

    assert.equal(
        await casino.pendingRewards(await players[3].getAddress()),
        0n
    );

    console.log("PASS: Prize distribution verified");
    console.log("Settlement transaction:", settlement.hash);

    const claim = await casino.connect(players[0]).claimReward();
    await claim.wait();

    assert.equal(
        await casino.pendingRewards(await players[0].getAddress()),
        0n
    );

    await assert.rejects(
        casino.connect(players[0]).claimReward.staticCall()
    );

    console.log("PASS: Reward claimed successfully");
    console.log("PASS: Duplicate reward claim rejected");
    console.log("Claim transaction:", claim.hash);

    assert.equal(await casino.numberOfBets(), 0n);
    assert.equal(await casino.totalBet(), 0n);
    assert.equal(await casino.round(), 2n);

    assert.equal(
        await casino.checkPlayerExists(
            await players[0].getAddress()
        ),
        false
    );

    console.log("PASS: Round reset successfully");

    console.log("\n--- Test 4: No-winner refund ---");

    const previousRewards = [];

    for (let i = 0; i < 100; i++) {
        const address = await players[i].getAddress();

        previousRewards.push(
            await casino.pendingRewards(address)
        );

        const tx = await casino.connect(players[i]).bet(
            1, { value: minimumBet }
        );

        await tx.wait();

        if ((i + 1) % 20 === 0) {
            console.log(`Processed ${i + 1}/100 selections`);
        }
    }

    const refund = await casino.settleRound(
        2, { gasLimit: 8000000 }
    );

    await refund.wait();

    for (let i = 0; i < 100; i++) {
        const address = await players[i].getAddress();

        assert.equal(
            await casino.pendingRewards(address),
            previousRewards[i] + minimumBet
        );
    }

    assert.equal(await casino.round(), 3n);

    console.log("PASS: No-winner refunds verified");
    console.log("PASS: Players can participate in subsequent rounds");
    console.log("Refund transaction:", refund.hash);

    console.log("\nALL TESTS PASSED");
}

try {
    await main();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
} finally {
    provider.destroy();
    await rpc.disconnect();
}
