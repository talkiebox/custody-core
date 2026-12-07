package io.ellice.web.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.ellice.web.infrastructure.ledger.LedgerClient;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class AnonymousTransferTest {
	@Autowired MockMvc mvc;
	@Autowired ObjectMapper mapper;
	@MockitoBean LedgerClient ledger;

	@Test
	void browserCanWithdrawWithCsrfWithoutLoggingIn() throws Exception {
		var info = mvc.perform(get("/api/v1/csrf"))
				.andExpect(status().isOk()).andExpect(jsonPath("$.authenticated").doesNotExist()).andReturn();
		var session = (MockHttpSession) info.getRequest().getSession(false);
		var csrf = mapper.readTree(info.getResponse().getContentAsString());
		String key = "12345678-1234-1234-1234-123456789abc";
		String to = "0x1111111111111111111111111111111111111111";
		mvc.perform(post("/api/v1/transfers").session(session)
				.header(csrf.get("csrfHeader").asText(), csrf.get("csrfToken").asText())
				.header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON)
				.content("{\"recipientAddress\":\"" + to + "\",\"amount\":\"0.000000000000000001\"}"))
				.andExpect(status().isAccepted());
		verify(ledger).create(key, to, "1");
	}

	@Test
	void loginPageAndAuthenticationSessionApiAreRemoved() throws Exception {
		mvc.perform(get("/login")).andExpect(status().isNotFound());
		mvc.perform(get("/api/v1/session")).andExpect(status().isNotFound());
	}

	@Test
	void operatorAddressIsVisibleWithoutAuthentication() throws Exception {
		when(ledger.wallet()).thenReturn(new WalletResponse("operator-id", "public-address", "OPERATOR", "11155111"));
		mvc.perform(get("/api/v1/transfers/wallet")).andExpect(status().isOk())
				.andExpect(jsonPath("$.type").value("OPERATOR"));
	}
}
