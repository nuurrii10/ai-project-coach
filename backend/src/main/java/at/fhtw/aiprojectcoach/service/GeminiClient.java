package at.fhtw.aiprojectcoach.service;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** Server-side transport shared by structured generation and the legacy text endpoint. */
@Component
public class GeminiClient {

    private static final Set<String> BLOCKED_FINISH_REASONS = Set.of(
            "SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII");

    private final RestClient restClient;
    private final String model;
    private final boolean configured;

    public GeminiClient(
            @Qualifier("geminiRestClientBuilder") RestClient.Builder builder,
            @Value("${gemini.api.key:}") String apiKey,
            @Value("${gemini.api.model}") String model,
            @Value("${gemini.api.base-url:https://generativelanguage.googleapis.com/v1beta}") String baseUrl) {
        this.model = model;
        this.configured = apiKey != null && !apiKey.isBlank();
        this.restClient = builder.clone()
                .baseUrl(baseUrl)
                .defaultHeader("x-goog-api-key", configured ? apiKey.strip() : "")
                .build();
    }

    public String generate(String prompt, Map<String, Object> generationConfig) {
        if (!configured) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "AI generation is not configured. Set GEMINI_API_KEY on the backend.");
        }

        Map<String, Object> requestBody = new LinkedHashMap<>();
        requestBody.put("contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))));
        if (generationConfig != null && !generationConfig.isEmpty()) {
            requestBody.put("generationConfig", generationConfig);
        }

        GeminiResponse response;
        try {
            response = restClient.post()
                    .uri("/models/{model}:generateContent", model)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(GeminiResponse.class);
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == 429) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Gemini's request limit was reached. Please wait and try again.");
            }
            if (status == 401 || status == 403) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                        "Gemini authentication failed. Check the backend API key and permissions.");
            }
            if (status == 404) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                        "The configured Gemini model is unavailable. Check GEMINI_API_MODEL on the backend.");
            }
            if (status == 503) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                        "Gemini is temporarily unavailable. Please try again shortly.");
            }
            // Do not expose provider response bodies, request headers or API keys.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Gemini could not complete the request. Please try again.");
        } catch (ResourceAccessException exception) {
            if (isTimeout(exception)) {
                throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT,
                        "Gemini took too long to respond. Please try again.");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Could not reach Gemini. Please try again.");
        } catch (RestClientException exception) {
            throw invalidResponse();
        }

        if (response != null && response.promptFeedback() != null
                && response.promptFeedback().blockReason() != null
                && !response.promptFeedback().blockReason().equals("BLOCK_REASON_UNSPECIFIED")) {
            throw blockedResponse();
        }
        if (response == null || response.candidates() == null || response.candidates().isEmpty()) {
            throw invalidResponse();
        }

        Candidate candidate = response.candidates().getFirst();
        if (candidate != null && candidate.finishReason() != null
                && BLOCKED_FINISH_REASONS.contains(candidate.finishReason())) {
            throw blockedResponse();
        }
        // Never present truncated or partially generated content as a complete draft.
        if (candidate == null || !"STOP".equals(candidate.finishReason())
                || candidate.content() == null || candidate.content().parts() == null) {
            throw invalidResponse();
        }
        String text = candidate.content().parts().stream()
                .filter(Objects::nonNull)
                .filter(part -> !Boolean.TRUE.equals(part.thought()))
                .map(Part::text)
                .filter(Objects::nonNull)
                .collect(Collectors.joining());
        if (text.isBlank()) {
            throw invalidResponse();
        }
        return text;
    }

    private boolean isTimeout(Throwable exception) {
        for (Throwable cause = exception; cause != null; cause = cause.getCause()) {
            if (cause instanceof HttpTimeoutException || cause instanceof SocketTimeoutException) {
                return true;
            }
        }
        return false;
    }

    private ResponseStatusException invalidResponse() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "Gemini returned an invalid or incomplete response. Please try again.");
    }

    private ResponseStatusException blockedResponse() {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "Gemini could not generate content for this requirement. Rephrase it and try again.");
    }

    private record GeminiResponse(List<Candidate> candidates, PromptFeedback promptFeedback) {}
    private record PromptFeedback(String blockReason) {}
    private record Candidate(Content content, String finishReason) {}
    private record Content(List<Part> parts) {}
    private record Part(String text, Boolean thought) {}
}
