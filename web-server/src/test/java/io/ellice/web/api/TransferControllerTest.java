package io.ellice.web.api;

import io.ellice.web.application.TransferService;
import io.ellice.web.config.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(TransferController.class)
@Import(SecurityConfig.class)
class TransferControllerTest {
	@Autowired MockMvc mvc;
	@MockitoBean TransferService service;
	private static final String KEY = "12345678-1234-1234-1234-123456789abc";
	private static final String BODY = "{\"recipientAddress\":\"0x1111111111111111111111111111111111111111\",\"amount\":\"0.000000000000000001\"}";


	@Test
	void csrfProtectionRemainsEnabled() throws Exception {
		mvc.perform(post("/api/v1/transfers").header("Idempotency-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON).content(BODY)).andExpect(status().isForbidden());
		verifyNoInteractions(service);
	}

	@Test
	void anonymousBrowserSubmitsAnIdempotentRequestWithCsrf() throws Exception {
		mvc.perform(post("/api/v1/transfers").with(csrf()).header("Idempotency-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON).content(BODY)).andExpect(status().isAccepted());
		verify(service).create(eq(KEY), any(TransferRequest.class));
	}

	@Test
	void rejectsSubWeiPrecision() throws Exception {
		mvc.perform(post("/api/v1/transfers").with(csrf()).header("Idempotency-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON).content(BODY.replace("0.000000000000000001", "0.0000000000000000001")))
				.andExpect(status().isBadRequest());
		verifyNoInteractions(service);
	}

	@Test
	void anonymousBrowserCanReadHistory() throws Exception {
		when(service.list()).thenReturn(java.util.List.of());
		mvc.perform(get("/api/v1/transfers")).andExpect(status().isOk());
		verify(service).list();
	}
}
