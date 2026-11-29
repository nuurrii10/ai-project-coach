// Local Spring Boot API. No mock fallback: failed requests reject their Promise.
const BACKEND_BASE_URL = 'http://localhost:8080';

async function requestBackend(path, options = {}) {
    const { timeoutMs = 15000, signal, ...fetchOptions } = options;
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);
    let response;
    try {
        response = await fetch(`${BACKEND_BASE_URL}${path}`, { ...fetchOptions, signal: controller.signal });
        if (!response.ok) {
            if (response.status === 400) throw new Error('The backend rejected the entered data (HTTP 400). Check the fields and try again.');
            if (response.status === 404) throw new Error('The project, sprint or story could not be found (HTTP 404). Reload and try again.');
            if (path.startsWith('/api/ai/')) {
                const messages = {
                    422: 'The AI could not generate a result for this requirement. Try rephrasing it (HTTP 422).',
                    429: 'The AI service is busy or its quota has been reached. Please try again later (HTTP 429).',
                    502: 'The AI service did not return a valid result. Please try again (HTTP 502).',
                    503: 'AI generation is currently unavailable. Please try again later or contact the project administrator (HTTP 503).',
                    504: 'The AI service took too long to respond. Please try again (HTTP 504).'
                };
                if (messages[response.status]) throw new Error(messages[response.status]);
            }
            throw new Error(`The backend request failed (HTTP ${response.status}). Please try again.`);
        }
        try {
            return await response.json();
        } catch {
            throw new Error('The backend returned an unexpected response. Please try again.');
        }
    } catch (error) {
        if (signal?.aborted) {
            const cancelled = new Error('Request cancelled.');
            cancelled.name = 'AbortError';
            throw cancelled;
        }
        if (timedOut) throw new Error('The request took too long. Please try again.');
        if (response) throw error;
        console.error(`API request failed: ${BACKEND_BASE_URL}${path}`, error);
        throw new Error(`Cannot reach the backend at localhost:8080 (${error.message}). Check that it is running and allows this frontend origin (CORS), then retry.`);
    } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', abort);
    }
}

const aiStoryService = {
    generate(requirement, { signal } = {}) {
        return requestBackend('/api/ai/user-stories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requirement: requirement.trim() }),
            timeoutMs: 60000,
            signal
        });
    },
    estimate(story, { signal } = {}) {
        return requestBackend('/api/ai/user-stories/estimate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: story.title,
                userStory: story.description || '',
                acceptanceCriteria: (story.acceptanceCriteria || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
            }),
            timeoutMs: 60000,
            signal
        });
    }
};

const projectService = {
    list() { return requestBackend('/api/projects'); },
    getById(id) { return requestBackend(`/api/projects/${encodeURIComponent(id)}`); },
    create({ name, description = '' }) {
        return requestBackend('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), description: description.trim() })
        });
    }
};

const userStoryService = {
    list(projectId) {
        return requestBackend(`/api/projects/${encodeURIComponent(projectId)}/user-stories`);
    },
    create(projectId, story) {
        return requestBackend(`/api/projects/${encodeURIComponent(projectId)}/user-stories`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(story)
        });
    },
    update(storyId, story) {
        return requestBackend(`/api/user-stories/${encodeURIComponent(storyId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(story)
        });
    },
    updateStatus(storyId, status) {
        return requestBackend(`/api/user-stories/${encodeURIComponent(storyId)}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });
    },
    updateStoryPoints(storyId, storyPoints) {
        return requestBackend(`/api/user-stories/${encodeURIComponent(storyId)}/story-points`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ storyPoints })
        });
    }
};

const sprintService = {
    list(projectId) {
        return requestBackend(`/api/projects/${encodeURIComponent(projectId)}/sprints`);
    },
    create(projectId, sprint) {
        return requestBackend(`/api/projects/${encodeURIComponent(projectId)}/sprints`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sprint)
        });
    },
    listStories(sprintId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/user-stories`);
    },
    assign(sprintId, storyId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/user-stories/${encodeURIComponent(storyId)}`, {
            method: 'PUT'
        });
    },
    remove(sprintId, storyId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/user-stories/${encodeURIComponent(storyId)}`, {
            method: 'DELETE'
        });
    },
    statistics(sprintId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/statistics`);
    }
};
