package com.eyerov.tracker.common;

import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

public final class ApiProblem {

    public static final URI BAD_REQUEST = URI.create("urn:eyerov:problem:bad-request");
    public static final URI VALIDATION = URI.create("urn:eyerov:problem:validation");
    public static final URI UNSUPPORTED_MEDIA_TYPE =
            URI.create("urn:eyerov:problem:unsupported-media-type");
    public static final URI UNAUTHORIZED = URI.create("urn:eyerov:problem:unauthorized");
    public static final URI FORBIDDEN = URI.create("urn:eyerov:problem:forbidden");
    public static final URI NOT_FOUND = URI.create("urn:eyerov:problem:not-found");
    public static final URI METHOD_NOT_ALLOWED = URI.create("urn:eyerov:problem:method-not-allowed");
    public static final URI CONFLICT = URI.create("urn:eyerov:problem:conflict");
    public static final URI RATE_LIMIT_EXCEEDED =
            URI.create("urn:eyerov:problem:rate-limit-exceeded");
    public static final URI INTERNAL_ERROR = URI.create("urn:eyerov:problem:internal-error");

    private ApiProblem() {
    }

    public static ProblemDetail of(HttpStatus status, URI type, String detail, String path) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setType(type);
        problem.setTitle(status.getReasonPhrase());
        if (path != null && !path.isBlank()) {
            problem.setInstance(URI.create(path));
        }
        return problem;
    }
}
