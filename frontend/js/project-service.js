// Local Spring Boot API. No mock fallback: failed requests reject their Promise.
const BACKEND_BASE_URL = 'http://localhost:8080';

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
    let response;
    try {
        response = await fetch(`${BACKEND_BASE_URL}${path}`, options);
    } catch (error) {
        console.error(`API request failed: ${BACKEND_BASE_URL}${path}`, error);
        throw new Error(`Cannot reach the backend at localhost:8080 (${error.message}). Check that it is running and allows this frontend origin (CORS), then retry.`);
    }
    if (!response.ok) {
        throw await backendError(response);
    }
    try {
        return await response.json();
    } catch {
        throw new Error('The backend returned an unexpected response. Please try again.');
    }
}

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
