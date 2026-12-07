package io.ellice.web.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.MethodArgumentNotValidException;

import java.time.Instant;

@RestControllerAdvice
public class GlobalExceptionHandler {

	@ExceptionHandler(ResponseStatusException.class)
	public ResponseEntity<ApiErrorResponse> handleServiceError(ResponseStatusException exception, HttpServletRequest request) {
		return error(HttpStatus.valueOf(exception.getStatusCode().value()), exception.getReason(), request);
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<ApiErrorResponse> handleInvalidBody(MethodArgumentNotValidException exception, HttpServletRequest request) {
		return error(HttpStatus.BAD_REQUEST, "입력한 주소와 금액을 확인하세요.", request);
	}

	@ExceptionHandler(ConstraintViolationException.class)
	public ResponseEntity<ApiErrorResponse> handleConstraintViolation(
			ConstraintViolationException exception,
			HttpServletRequest request) {
		return error(HttpStatus.BAD_REQUEST, exception.getMessage(), request);
	}

	@ExceptionHandler(RestClientResponseException.class)
	public ResponseEntity<ApiErrorResponse> handleGatewayResponse(
			RestClientResponseException exception,
			HttpServletRequest request) {
		HttpStatus status = HttpStatus.resolve(exception.getStatusCode().value());
		if (status == null) {
			status = HttpStatus.BAD_GATEWAY;
		}
		return error(status, "Gateway request failed.", request);
	}

	@ExceptionHandler(RestClientException.class)
	public ResponseEntity<ApiErrorResponse> handleGatewayUnavailable(
			RestClientException exception,
			HttpServletRequest request) {
		return error(HttpStatus.BAD_GATEWAY, "Gateway is unavailable.", request);
	}

	private ResponseEntity<ApiErrorResponse> error(HttpStatus status, String message, HttpServletRequest request) {
		return ResponseEntity.status(status)
				.body(new ApiErrorResponse(
						Instant.now(),
						status.value(),
						status.getReasonPhrase(),
						message,
						request.getRequestURI()));
	}
}
