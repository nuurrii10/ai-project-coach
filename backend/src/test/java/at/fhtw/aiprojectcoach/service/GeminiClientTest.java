package at.fhtw.aiprojectcoach.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class GeminiClientTest {
    private MockRestServiceServer server;
    private GeminiClient client;
    private RestClient.Builder builder;
    private final JsonMapper jsonMapper = new JsonMapper();

    @BeforeEach
    void setUp() {
        builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new GeminiClient(builder, "test-api-key", "test-model", "https://example.test/v1beta");
    }

    @Test
    void sendsAuthenticationOnServerAndIgnoresThoughtParts() {
        server.expect(requestTo("https://example.test/v1beta/models/test-model:generateContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", "test-api-key"))
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value("A requirement"))
                .andExpect(jsonPath("$.generationConfig.responseMimeType").value("application/json"))
                .andRespond(withSuccess(jsonMapper.writeValueAsString(Map.of("candidates", List.of(Map.of(
                        "finishReason", "STOP", "content", Map.of("parts", List.of(
                                Map.of("thought", true, "text", "private thought"),
                                Map.of("text", "{\"value\":"), Map.of("text", "3}"))))))), MediaType.APPLICATION_JSON));

        assertEquals("{\"value\":3}", client.generate("A requirement", Map.of("responseMimeType", "application/json")));
        server.verify();
    }

    @Test
    void missingKeyReturns503WithoutMakingAProviderRequest() {
        GeminiClient unconfigured = new GeminiClient(builder, " ", "test-model", "https://example.test/v1beta");
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> unconfigured.generate("A requirement", null));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        assertTrue(error.getReason().contains("GEMINI_API_KEY"));
        server.verify();
    }

    @Test
    void rateLimitReturns429WithoutLeakingProviderResponse() {
        server.expect(anything()).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS)
                .contentType(MediaType.APPLICATION_JSON).body("{\"error\":\"sensitive test-api-key details\"}"));
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.generate("A requirement", null));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, error.getStatusCode());
        assertFalse(error.toString().contains("test-api-key"));
        assertNull(error.getCause());
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(ints = {401, 403, 404})
    void unavailableConfigurationReturns503(int status) {
        server.expect(anything()).andRespond(withStatus(HttpStatus.valueOf(status)));
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.generate("A requirement", null));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        server.verify();
    }

    @Test
    void providerUnavailabilityReturns503WithoutLeakingDetails() {
        server.expect(anything()).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE)
                .contentType(MediaType.APPLICATION_JSON).body("{\"error\":\"private provider detail\"}"));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> client.generate("A requirement", null));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        assertTrue(error.getReason().contains("temporarily unavailable"));
        assertFalse(error.toString().contains("private provider detail"));
        server.verify();
    }

    @Test
    void timeoutHasBoundedFailureStatus() {
        server.expect(anything()).andRespond(withException(new SocketTimeoutException("timed out")));
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.generate("A requirement", null));
        assertEquals(HttpStatus.GATEWAY_TIMEOUT, error.getStatusCode());
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{}",
            "{\"candidates\":[]}",
            "{\"candidates\":[null]}",
            "{\"candidates\":[{\"finishReason\":\"STOP\",\"content\":{\"parts\":[]}}]}",
            "{\"candidates\":[{\"finishReason\":\"MAX_TOKENS\",\"content\":{\"parts\":[{\"text\":\"partial\"}]}}]}",
            "not JSON"
    })
    void invalidAndTruncatedResponsesAreNeverDrafts(String response) {
        server.expect(anything()).andRespond(withSuccess(response, MediaType.APPLICATION_JSON));
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.generate("A requirement", null));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        server.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}",
            "{\"candidates\":[{\"finishReason\":\"SAFETY\"}]}"
    })
    void blockedResponsesAskUserToRephrase(String response) {
        server.expect(anything()).andRespond(withSuccess(response, MediaType.APPLICATION_JSON));
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.generate("A requirement", null));
        assertEquals(422, error.getStatusCode().value());
        assertTrue(error.getReason().contains("Rephrase"));
        server.verify();
    }
}
