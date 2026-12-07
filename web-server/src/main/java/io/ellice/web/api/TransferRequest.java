package io.ellice.web.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record TransferRequest(
		@NotBlank @Pattern(regexp = "^0x[0-9a-fA-F]{40}$") String recipientAddress,
		@NotBlank @Pattern(regexp = "^(0|[1-9][0-9]{0,59})(\\.[0-9]{1,18})?$") String amount
) {}
