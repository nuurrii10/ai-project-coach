package at.fhtw.aiprojectcoach.service;

import org.springframework.stereotype.Service;

@Service
public class GeminiService {
    private final GeminiClient geminiClient;

    public GeminiService(GeminiClient geminiClient) {
        this.geminiClient = geminiClient;
    }

    public String generateResponse(String prompt) {
        return geminiClient.generate(prompt, null);
    }
}
