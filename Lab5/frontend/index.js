const $ = id => document.getElementById(id);

let selectedNumber = 1;
let accounts = [];

async function api(path, data) {
    const options = data === undefined ? {} : {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(data)
    };

    const response = await fetch(path, options);
    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || "Request failed");
    }

    return result;
}

function updateReward() {
    const account = accounts.find(
        item => item.id === Number($("player").value)
    );

    $("reward").textContent = account?.reward ?? "0";
}

async function refresh() {
    const state = await api("/api/state");

    $("round").textContent = state.round;

    $("count").textContent =
        state.numberOfBets + " / " + state.maxAmountOfBets;

    $("pool").textContent = state.totalBet;
    $("winner").textContent = state.numberWinner || "-";
    $("amount").textContent = state.minimumBet;
    $("chain").textContent = state.chainId;
    $("contract").textContent = state.contractAddress;

    const previousPlayer = $("player").value;

    accounts = await api("/api/players");

    $("player").replaceChildren();

    for (const account of accounts) {
        const option = document.createElement("option");

        option.value = account.id;

        option.textContent =
            "Player " + account.id +
            " — " + account.address.slice(0, 10) +
            (account.participated ? " (Entered)" : "");

        $("player").appendChild(option);
    }

    if (previousPlayer) {
        $("player").value = previousPlayer;
    }

    updateReward();
}

for (let number = 1; number <= 10; number++) {
    const button = document.createElement("button");

    button.textContent = number;

    if (number === selectedNumber) {
        button.classList.add("selected");
    }

    button.addEventListener("click", () => {
        selectedNumber = number;

        document.querySelectorAll("#numbers button")
            .forEach(item => item.classList.remove("selected"));

        button.classList.add("selected");
    });

    $("numbers").appendChild(button);
}

async function perform(action) {
    const buttons = document.querySelectorAll("button");

    buttons.forEach(button => button.disabled = true);

    $("message").textContent = "Processing...";

    try {
        await action();
    } catch (error) {
        $("message").textContent = "Error: " + error.message;
    } finally {
        buttons.forEach(button => button.disabled = false);
    }
}

$("submit").addEventListener("click", () => perform(async () => {
    const result = await api("/api/bet", {
        player: Number($("player").value),
        number: selectedNumber
    });

    $("transaction").textContent = result.transactionHash;

    if (result.settlementHash) {
        $("settlement").textContent = result.settlementHash;
    }

    await refresh();

    $("message").textContent = result.settlementHash
        ? "Round completed and settled successfully."
        : "Selection submitted successfully.";
}));

$("claim").addEventListener("click", () => perform(async () => {
    const result = await api("/api/claim", {
        player: Number($("player").value)
    });

    $("transaction").textContent = result.transactionHash;

    await refresh();

    $("message").textContent = "Reward claimed successfully.";
}));

$("refresh").addEventListener("click", () => perform(async () => {
    await refresh();
    $("message").textContent = "State refreshed.";
}));

$("player").addEventListener("change", updateReward);

perform(async () => {
    await refresh();
    $("message").textContent = "Connected to private blockchain.";
});
