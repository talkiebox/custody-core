package io.ellice.web.application;

import io.ellice.web.api.TransferRequest;
import io.ellice.web.api.TransferResponse;
import io.ellice.web.api.WalletResponse;
import io.ellice.web.infrastructure.ledger.LedgerClient;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TransferService {
	private final LedgerClient ledger;
	public TransferService(LedgerClient ledger) { this.ledger = ledger; }

	public TransferResponse create(String key, TransferRequest request) {
		BigInteger wei;
		try { wei = new BigDecimal(request.amount()).movePointRight(18).toBigIntegerExact(); }
		catch (ArithmeticException | NumberFormatException exception) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "금액은 소수점 18자리 이내로 입력하세요.");
		}
		if (wei.signum() <= 0 || wei.bitLength() > 256) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "금액 범위를 확인하세요.");
		return ledger.create(key, request.recipientAddress(), wei.toString());
	}
	public TransferResponse get(String id) { return ledger.get(id); }
	public List<TransferResponse> list() { return ledger.list(); }
	public WalletResponse wallet() { return ledger.wallet(); }
}
