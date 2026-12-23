package com.eyerov.tracker.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger LOGGER = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(NotFoundException.class)
    ResponseEntity<ProblemDetail> handleNotFound(
            NotFoundException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.NOT_FOUND, ApiProblem.NOT_FOUND,
                exception.getMessage(), request);
    }

    @ExceptionHandler(ConflictException.class)
    ResponseEntity<ProblemDetail> handleConflict(
            ConflictException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.CONFLICT, ApiProblem.CONFLICT,
                exception.getMessage(), request);
    }

    @ExceptionHandler(OptimisticLockingFailureException.class)
    ResponseEntity<ProblemDetail> handleOptimisticLock(
            OptimisticLockingFailureException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.CONFLICT, ApiProblem.CONFLICT,
                "The resource was modified by another request. Refresh and try again.", request);
    }

    @ExceptionHandler(BadRequestException.class)
    ResponseEntity<ProblemDetail> handleBadRequest(
            BadRequestException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.BAD_REQUEST, ApiProblem.BAD_REQUEST,
                exception.getMessage(), request);
    }

    @ExceptionHandler(BadCredentialsException.class)
    ResponseEntity<ProblemDetail> handleBadCredentials(
            BadCredentialsException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.UNAUTHORIZED, ApiProblem.UNAUTHORIZED,
                "Invalid username or password.", request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<ProblemDetail> handleAccessDenied(
            AccessDeniedException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.FORBIDDEN, ApiProblem.FORBIDDEN,
                "You do not have permission to perform this action.", request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ProblemDetail> handleValidation(
            MethodArgumentNotValidException exception, HttpServletRequest request) {
        List<FieldViolation> errors = new ArrayList<>();
        for (FieldError fieldError : exception.getBindingResult().getFieldErrors()) {
            errors.add(new FieldViolation(fieldError.getField(), messageFor(fieldError.getDefaultMessage())));
        }
        exception.getBindingResult().getGlobalErrors().forEach(error ->
                errors.add(new FieldViolation(error.getObjectName(), messageFor(error.getDefaultMessage()))));

        ProblemDetail problem = ApiProblem.of(HttpStatus.BAD_REQUEST, ApiProblem.VALIDATION,
                "Request validation failed.", request.getRequestURI());
        problem.setProperty("errors", errors);
        return problemResponse(problem);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<ProblemDetail> handleConstraintViolation(
            ConstraintViolationException exception, HttpServletRequest request) {
        List<FieldViolation> errors = exception.getConstraintViolations().stream()
                .map(this::toFieldViolation)
                .toList();
        ProblemDetail problem = ApiProblem.of(HttpStatus.BAD_REQUEST, ApiProblem.VALIDATION,
                "Request validation failed.", request.getRequestURI());
        problem.setProperty("errors", errors);
        return problemResponse(problem);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    ResponseEntity<ProblemDetail> handleMissingParameter(
            MissingServletRequestParameterException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.BAD_REQUEST, ApiProblem.BAD_REQUEST,
                "Required parameter '" + exception.getParameterName() + "' is missing.", request);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<ProblemDetail> handleTypeMismatch(
            MethodArgumentTypeMismatchException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.BAD_REQUEST, ApiProblem.BAD_REQUEST,
                "Invalid value for parameter '" + exception.getName() + "'.", request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ProblemDetail> handleUnreadableMessage(
            HttpMessageNotReadableException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.BAD_REQUEST, ApiProblem.BAD_REQUEST,
                "Request body is missing or malformed, or contains an invalid value.", request);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ResponseEntity<ProblemDetail> handleNoResource(
            NoResourceFoundException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.NOT_FOUND, ApiProblem.NOT_FOUND,
                "The requested resource was not found.", request);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<ProblemDetail> handleUnsupportedMediaType(
            HttpMediaTypeNotSupportedException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.UNSUPPORTED_MEDIA_TYPE, ApiProblem.UNSUPPORTED_MEDIA_TYPE,
                "Content type is not supported. Use application/json.", request);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<ProblemDetail> handleMethodNotSupported(
            HttpRequestMethodNotSupportedException exception, HttpServletRequest request) {
        return problemResponse(HttpStatus.METHOD_NOT_ALLOWED, ApiProblem.METHOD_NOT_ALLOWED,
                "HTTP method '" + exception.getMethod() + "' is not supported for this endpoint.",
                request);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ProblemDetail> handleUnexpected(
            Exception exception, HttpServletRequest request) {
        LOGGER.error("Unhandled error for {} {}", request.getMethod(), request.getRequestURI(),
                exception);
        return problemResponse(HttpStatus.INTERNAL_SERVER_ERROR, ApiProblem.INTERNAL_ERROR,
                "An unexpected error occurred.", request);
    }

    private FieldViolation toFieldViolation(ConstraintViolation<?> violation) {
        return new FieldViolation(
                String.valueOf(violation.getPropertyPath()), messageFor(violation.getMessage()));
    }

    private String messageFor(String message) {
        return message == null || message.isBlank() ? "Invalid value." : message;
    }

    private ResponseEntity<ProblemDetail> problemResponse(
            HttpStatus status, URI type, String detail, HttpServletRequest request) {
        return problemResponse(ApiProblem.of(status, type, detail, request.getRequestURI()));
    }

    private ResponseEntity<ProblemDetail> problemResponse(ProblemDetail problem) {
        return ResponseEntity.status(problem.getStatus())
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(problem);
    }

    public record FieldViolation(String field, String message) {
    }
}
