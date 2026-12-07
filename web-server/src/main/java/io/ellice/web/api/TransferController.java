package io.ellice.web.api;

import io.ellice.web.application.TransferService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@Validated
@RestController
@RequestMapping("/api/v1/transfers")
public class TransferController {
	private static final String UUID_PATTERN = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";
	private final TransferService transfers;
	public TransferController(TransferService transfers) { this.transfers = transfers; }

	@PostMapping
	@ResponseStatus(HttpStatus.ACCEPTED)
	public TransferResponse create(@RequestHeader("Idempotency-Key") @Pattern(regexp = UUID_PATTERN) String key,
			@Valid @RequestBody TransferRequest request) { return transfers.create(key, request); }

	@GetMapping("/wallet")
	public WalletResponse wallet() { return transfers.wallet(); }

	@GetMapping
	public List<TransferResponse> list() { return transfers.list(); }

	@GetMapping("/{id}")
	public TransferResponse get(@PathVariable @Pattern(regexp = UUID_PATTERN) String id) { return transfers.get(id); }
}
