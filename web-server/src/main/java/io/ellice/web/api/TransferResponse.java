package io.ellice.web.api;

public record TransferResponse(
		String id, String fromAddress, String toAddress, String chainId, String amountWei,
		String status, String txHash, Integer nonce, String errorCode, String blockNumber, String blockHash,
		String feeWei, Boolean executionSucceeded, String requestedAt, String broadcastAt,
		String minedAt, String finalizedAt, String updatedAt
) {}
