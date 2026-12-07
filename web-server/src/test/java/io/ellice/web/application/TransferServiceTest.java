package io.ellice.web.application;

import io.ellice.web.api.TransferRequest;
import io.ellice.web.infrastructure.ledger.LedgerClient;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class TransferServiceTest {
	@Test
	void convertsOneWeiExactlyAndForwardsTheIdempotencyKey() {
		var client = mock(LedgerClient.class);
		new TransferService(client).create("key", new TransferRequest("recipient", "0.000000000000000001"));
		verify(client).create("key", "recipient", "1");
	}

	@Test
	void rejectsZeroNegativeAndFractionalWei() {
		var client = mock(LedgerClient.class);
		var service = new TransferService(client);
		for (String amount : new String[] {"0", "-1", "0.0000000000000000001"}) {
			assertThrows(RuntimeException.class, () -> service.create("key", new TransferRequest("recipient", amount)));
		}
		verifyNoInteractions(client);
	}
}
