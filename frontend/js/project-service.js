
// Local Spring Boot API. No mock fallback: failed requests reject their Promise.
const BACKEND_BASE_URL =
    typeof window !== 'undefined' && window.location.port === '8765'
        ? 'http://localhost:8080'
        : '';

const FALLBACK_ERROR_MESSAGES = {
    400: 'The backend rejected the entered data. Check the fields and try again.',
    404: 'The project, sprint or story could not be found. Reload and try again.',
    409: 'The change conflicts with the current state. Reload and try again.'
};

// Builds an Error from the backend's problem-details JSON
// ({ title, status, detail, errors: { field: message } }), falling back to a generic text.
// error.status, error.fieldErrors and error.problem let callers show field-level messages.
async function backendError(response) {
    let problem = null;
    try {
        problem = await response.json();
    } catch {
        problem = null;
    }
    const detail = problem && typeof problem.detail === 'string' && problem.detail.trim()
        ? problem.detail.trim()
        : FALLBACK_ERROR_MESSAGES[response.status] || 'The backend request failed. Please try again.';
    const error = new Error(`${detail} (HTTP ${response.status})`);
    error.status = response.status;
    error.fieldErrors = problem && problem.errors && typeof problem.errors === 'object' ? problem.errors : {};
    error.problem = problem;
    return error;
}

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
            throw await backendError(response);
        }

        // Successful requests without a response body.
        if (response.status === 204) {
            return null;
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
    },
    update(id, { name, description = '' }) {
        return requestBackend(`/api/projects/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), description: description.trim() })
        });
    },
    // Also deletes the project's sprints, user stories and members. Resolves with null.
    delete(id) {
        return requestBackend(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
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
    },
    // Resolves with null
    delete(storyId) {
        return requestBackend(`/api/user-stories/${encodeURIComponent(storyId)}`, { method: 'DELETE' });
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
    },
    // Sprint lifecycle: PLANNED -> ACTIVE -> COMPLETED (sprint.status)
    start(sprintId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/start`, { method: 'POST' });
    },
    // Unfinished stories go back to the backlog
    complete(sprintId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/complete`, { method: 'POST' });
    },
    // Sprint result for review, retrospective and the AI coach
    outcome(sprintId) {
        return requestBackend(`/api/sprints/${encodeURIComponent(sprintId)}/outcome`);
    }
};

// Project Team Management
const projectMemberService = {
    list(projectId) {
        return requestBackend(
            `/api/projects/${encodeURIComponent(projectId)}/members`
        );
    },
    add(projectId, name) {
        return requestBackend(
            `/api/projects/${encodeURIComponent(projectId)}/members`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name.trim() })
            }
        );
    },
    remove(projectId, memberId) {
        return requestBackend(
            `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}`,
            { method: 'DELETE' }
        );
    }
};

// User Story Assignment
const storyAssignmentService = {
    assign(storyId, memberId) {
        return requestBackend(
            `/api/user-stories/${encodeURIComponent(storyId)}/assignee/${encodeURIComponent(memberId)}`,
            { method: 'PUT' }
        );
    },
    unassign(storyId) {
        return requestBackend(
            `/api/user-stories/${encodeURIComponent(storyId)}/assignee`,
            { method: 'DELETE' }
        );
    }
};
