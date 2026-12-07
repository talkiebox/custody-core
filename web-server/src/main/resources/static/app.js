const form = document.querySelector("#wallet-form");
const addressInput = document.querySelector("#wallet-address");
const message = document.querySelector("#form-message");
const transferForm = document.querySelector("#transfer-form");
const recipientInput = document.querySelector("#recipient-address");
const amountInput = document.querySelector("#transfer-amount");
const transferMessage = document.querySelector("#transfer-message");
const transferStatusValue = document.querySelector("#transfer-status-value");
const transferRecipientValue = document.querySelector("#transfer-recipient-value");
const transferAmountValue = document.querySelector("#transfer-amount-value");
const transferHashValue = document.querySelector("#transfer-hash-value");
const addressValue = document.querySelector("#address-value");
const balanceValue = document.querySelector("#balance-value");
const balanceUnit = document.querySelector("#balance-unit");
const nonceValue = document.querySelector("#nonce-value");
const networkValue = document.querySelector("#network-value");
const updatedValue = document.querySelector("#updated-value");
const submitButton = form.querySelector("button");
const transferButton = transferForm.querySelector("button");

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const address = addressInput.value.trim();
    if (!isWalletAddress(address)) {
        setMessage("올바른 EVM 지갑 주소를 입력하세요.", true);
        return;
    }

    setLoading(true);
    setMessage("조회 중입니다.", false);

    try {
        const wallet = await lookupWallet(address);
        renderWallet(wallet);
        setMessage("조회가 완료되었습니다.", false);
    } catch (error) {
        setMessage(error.message || "지갑 정보를 조회하지 못했습니다.", true);
    } finally {
        setLoading(false);
    }
});

const pendingStorageKey = "custody.withdrawal.pending.v1";
let pendingTransfer = null;
let csrf = null;
let refreshTimer = null;
try { pendingTransfer = JSON.parse(localStorage.getItem(pendingStorageKey) || "null"); } catch { /* ignore malformed browser state */ }

transferForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const recipientAddress = recipientInput.value.trim();
    const amount = amountInput.value.trim();
    if (!isWalletAddress(recipientAddress) || !isPositiveAmount(amount)) {
        setTransferMessage("주소와 금액을 확인하세요. ETH 금액은 소수점 18자리까지 입력할 수 있습니다.", true);
        return;
    }
    if (pendingTransfer && (pendingTransfer.recipientAddress !== recipientAddress || pendingTransfer.amount !== amount)) {
        setTransferMessage("이전 출금의 결과를 먼저 확인하세요. 결과가 불명확하면 동일한 주소와 금액으로 다시 요청해야 합니다.", true);
        return;
    }
    setTransferLoading(true);
    try {
        csrf = await fetchJson("/api/v1/csrf");
        if (!pendingTransfer) {
            pendingTransfer = { key: crypto.randomUUID(), recipientAddress, amount };
            localStorage.setItem(pendingStorageKey, JSON.stringify(pendingTransfer));
        }
        setTransferMessage("출금 요청을 확인하고 있습니다.", false);
        const transfer = pendingTransfer.id
            ? await fetchJson(`/api/v1/transfers/${pendingTransfer.id}`)
            : await sendCoin(recipientAddress, amount, pendingTransfer.key);
        pendingTransfer.id = transfer.id;
        localStorage.setItem(pendingStorageKey, JSON.stringify(pendingTransfer));
        showWithdrawal(transfer);
        await refreshWithdrawals();
    } catch (error) {
        if (error.definitiveRejection && pendingTransfer && !pendingTransfer.id) clearPendingTransfer();
        setTransferMessage(error.message || "응답을 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.", true);
        renderTransferStatus("확인 필요");
    } finally {
        setTransferLoading(false);
    }
});

function clearPendingTransfer() {
    pendingTransfer = null;
    localStorage.removeItem(pendingStorageKey);
}

function showWithdrawal(transfer) {
    const labels = { REQUESTED: "접수", PREPARED: "서명 준비", SIGNED: "전파 확인 중", BROADCAST: "전파 접수",
        MINED: "블록 포함 · 확정 대기", CONFIRMED: "출금 완료", REVERTED: "실행 실패", FAILED: "요청 실패", REVIEW_REQUIRED: "운영자 확인 필요" };
    renderTransferResult({ recipientAddress: transfer.toAddress, amount: weiToEth(transfer.amountWei),
        transactionHash: transfer.txHash || "아직 없음", status: labels[transfer.status] || transfer.status });
    const terminal = ["CONFIRMED", "REVERTED", "FAILED"].includes(transfer.status);
    const message = transfer.errorCode === "INSUFFICIENT_FUNDS" ? "출금 금액과 최대 수수료를 포함한 잔고가 부족합니다."
        : terminal ? (transfer.status === "CONFIRMED" ? "블록 최종성이 확인되어 출금이 완료되었습니다." : "출금이 완료되지 않았습니다.")
        : transfer.errorCode === "RECONCILIATION_PENDING" ? "응답이 불명확하여 기존 거래를 재확인하고 있습니다."
        : "출금이 진행 중입니다. 거래 해시 발급은 최종 완료를 의미하지 않습니다.";
    setTransferMessage(message, transfer.status === "FAILED" || transfer.status === "REVERTED" || transfer.status === "REVIEW_REQUIRED");
    if (terminal && pendingTransfer?.id === transfer.id) clearPendingTransfer();
}

async function refreshWithdrawals() {
    const rows = await fetchJson("/api/v1/transfers");
    const list = document.querySelector("#withdrawal-history");
    list.replaceChildren();
    for (const row of rows) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${new Date(row.requestedAt).toLocaleString("ko-KR")} · ${weiToEth(row.amountWei)} ETH · ${row.status}`;
        button.addEventListener("click", () => showWithdrawal(row));
        item.append(button);
        list.append(item);
    }
    if (!rows.length) list.textContent = "출금 내역이 없습니다.";
    if (pendingTransfer?.id) showWithdrawal(await fetchJson(`/api/v1/transfers/${pendingTransfer.id}`));
}

async function initializeTransfers() {
    if (pendingTransfer) {
        recipientInput.value = pendingTransfer.recipientAddress || "";
        amountInput.value = pendingTransfer.amount || "";
    }
    try {
        const wallet = await fetchJson("/api/v1/transfers/wallet");
        document.querySelector("#sender-address").textContent = `운영자 지갑: ${wallet.address} · Sepolia ETH`;
    } catch (error) {
        document.querySelector("#sender-address").textContent = "운영자 지갑 조회 실패";
        document.querySelector("#withdrawal-history").textContent = "출금 내역을 불러오지 못했습니다.";
        setTransferMessage(error.status === 401
            ? "운영자 지갑 조회가 거부되었습니다. 서버들을 재시작한 뒤 페이지를 새로고침하세요."
            : error.message, true);
        return;
    }
    try {
        await refreshWithdrawals();
        refreshTimer = setInterval(() => refreshWithdrawals().catch(() => {
            setTransferMessage("상태 조회 연결이 끊겼습니다. 기존 출금 결과를 다시 확인하세요.", true);
        }), 5000);
    } catch (error) {
        document.querySelector("#withdrawal-history").textContent = "출금 내역을 불러오지 못했습니다.";
        setTransferMessage(error.message, true);
    }
}

function weiToEth(wei) {
    const value = BigInt(wei);
    return `${value / 10n ** 18n}.${(value % 10n ** 18n).toString().padStart(18, "0")}`.replace(/\.?0+$/, "");
}

void initializeTransfers();
window.addEventListener("pagehide", () => clearInterval(refreshTimer));

function isWalletAddress(address) {
    return /^0x[a-fA-F0-9]{40}$/.test(address);
}

function isPositiveAmount(amount) {
    return /^(0|[1-9][0-9]{0,59})(\.[0-9]{1,18})?$/.test(amount) && /[1-9]/.test(amount);
}

async function lookupWallet(address) {
    const encodedAddress = encodeURIComponent(address);
    const [balance, nonce] = await Promise.all([
        fetchJson(`/api/v1/accounts/${encodedAddress}/balance`),
        fetchJson(`/api/v1/accounts/${encodedAddress}/nonce`),
    ]);

    return normalizeWallet(balance, nonce);
}

async function sendCoin(recipientAddress, amount, key) {
    const response = await fetch("/api/v1/transfers", {
        method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json",
            "Idempotency-Key": key, [csrf.csrfHeader]: csrf.csrfToken },
        body: JSON.stringify({ recipientAddress, amount }),
    });
    if (response.ok) return response.json();
    const error = new Error(await readErrorBody(response) || "출금 응답을 확인하지 못했습니다. 동일 요청으로 다시 확인하세요.");
    error.definitiveRejection = response.status === 400 || response.status === 409;
    throw error;
}

async function fetchJson(url) {
    let response;

    try {
        response = await fetch(url, {
            headers: {
                Accept: "application/json",
            },
        });
    } catch (error) {
        throw new Error("조회 서버에 연결하지 못했습니다. 서버 실행 상태를 확인하세요.");
    }

    if (!response.ok) {
        const errorBody = await readErrorBody(response);
        const error = new Error(errorBody || "지갑 정보를 조회하지 못했습니다.");
        error.status = response.status;
        throw error;
    }

    return response.json();
}

function normalizeWallet(balance, nonce) {
    return {
        address: balance.address,
        balance: balance.balance,
        nonce: nonce.nonce,
        symbol: balance.symbol,
        network: `Chain ID ${balance.chainId}`,
        updatedAt: new Date().toISOString(),
    };
}


function renderWallet(wallet) {
    addressValue.textContent = wallet.address;
    balanceValue.textContent = formatBalance(wallet.balance);
    balanceUnit.textContent = wallet.symbol;
    nonceValue.textContent = Number(wallet.nonce).toLocaleString("ko-KR");
    networkValue.textContent = wallet.network;
    updatedValue.textContent = new Intl.DateTimeFormat("ko-KR", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    }).format(new Date(wallet.updatedAt));
}

function renderTransferResult(transfer) {
    transferRecipientValue.textContent = transfer.recipientAddress;
    transferAmountValue.textContent = `${formatBalance(transfer.amount)} ETH`;
    transferHashValue.textContent = transfer.transactionHash;
    renderTransferStatus(transfer.status);
}

function renderTransferStatus(status) {
    transferStatusValue.textContent = status;
}

function formatBalance(value) {
    const text = String(value);
    if (!/^[0-9]+(\.[0-9]+)?$/.test(text)) return text;
    const [whole, fraction = ""] = text.split(".");
    const decimals = fraction.replace(/0+$/, "");
    return BigInt(whole).toLocaleString("ko-KR") + (decimals ? `.${decimals}` : "");
}

function setLoading(isLoading) {
    submitButton.disabled = isLoading;
    submitButton.querySelector("span:last-child").textContent = isLoading ? "조회 중" : "조회";
}

function setTransferLoading(isLoading) {
    transferButton.disabled = isLoading;
    transferButton.querySelector("span:last-child").textContent = isLoading ? "전송 중" : "전송";
}

function setMessage(text, isError) {
    message.textContent = text;
    message.classList.toggle("error", isError);
}

function setTransferMessage(text, isError) {
    transferMessage.textContent = text;
    transferMessage.classList.toggle("error", isError);
}

async function readErrorBody(response) {
    try {
        const data = await response.json();
        return data.message || data.error || "";
    } catch (error) {
        return "";
    }
}
