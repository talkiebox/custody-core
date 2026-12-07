package io.ellice.web.infrastructure.ledger;

import io.ellice.web.api.TransferResponse;
import io.ellice.web.api.WalletResponse;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

@Component
public class LedgerClient {
	private final RestClient client;
	private final String token;

	public LedgerClient(RestClient.Builder builder,
			@Value("${ledger.base-url:http://127.0.0.1:3003/api/v1}") String url,
			@Value("${ledger.internal-token:}") String token) {
		this.token = token;
		var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
		factory.setReadTimeout(Duration.ofSeconds(45));
		client = builder.baseUrl(url).requestFactory(factory).build();
	}

	public TransferResponse create(String key, String recipient, String amountWei) {
		return call(() -> client.post().uri("/withdrawals").header("Authorization", bearer())
				.header("Idempotency-Key", key).body(Map.of("recipientAddress", recipient, "amountWei", amountWei))
				.retrieve().body(TransferResponse.class));
	}

	public TransferResponse get(String id) {
		return call(() -> client.get().uri("/withdrawals/{id}", id).header("Authorization", bearer()).retrieve().body(TransferResponse.class));
	}

	public List<TransferResponse> list() {
		TransferResponse[] rows = call(() -> client.get().uri("/withdrawals").header("Authorization", bearer()).retrieve().body(TransferResponse[].class));
		return List.of(rows);
	}

	public WalletResponse wallet() {
		return call(() -> client.get().uri("/withdrawals/wallet").header("Authorization", bearer()).retrieve().body(WalletResponse.class));
	}

	private String bearer() {
		if (token.length() < 32) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "출금 서비스 인증 설정이 필요합니다.");
		return "Bearer " + token;
	}

	private <T> T call(java.util.function.Supplier<T> action) {
		try {
			T response = action.get();
			if (response == null) throw new RestClientException("Empty response");
			return response;
		} catch (RestClientResponseException exception) {
			int status = exception.getStatusCode().value();
			if (status == 400) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "출금 주소와 금액을 확인하세요.");
			if (status == 409) throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 출금 또는 중복 요청 내용을 확인하세요.");
			if (status == 404) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "출금 내역 또는 지갑을 찾을 수 없습니다.");
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "출금 서비스 응답을 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.");
		} catch (RestClientException exception) {
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "출금 서비스에 연결하지 못했습니다. 같은 요청으로 다시 확인하세요.");
		}
	}
}
