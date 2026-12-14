// These tests exercise the real browser UI with a deterministic API fixture.
// Backend persistence and provider HTTP integration are tested separately in Java.
const generatedStory = {
    title: 'Reserve a telescope for a study group',
    userStory: 'As a student, I want to reserve a telescope so that my group can complete its observation project.',
    acceptanceCriteria: [
        'Given an available telescope, when I reserve it, then the reservation is recorded.',
        'Given a reserved telescope, when another group selects the same slot, then the conflict is shown.'
    ],
    priority: 'MEDIUM',
    suggestedStoryPoints: 8,
    estimationReason: 'Reservation conflicts and group permissions require several integration paths.'
};

function deferred() {
    let resolve;
    const promise = new Promise((done) => { resolve = done; });
    return { promise, resolve };
}

async function installApi(page, options = {}) {
    const state = {
        projects: [
            { id: 41, name: 'Study teams', description: 'Collaborative study tools' },
            { id: 82, name: 'Robotics lab', description: 'Laboratory planning' }
        ],
        stories: structuredClone(options.stories || []),
        sprints: structuredClone(options.sprints || []),
        generationRequests: [], estimateRequests: [], saveRequests: [], sprintRequests: [],
        statusRequests: [], unhandled: [], pageErrors: [],
        generationGate: null, saveGate: null,
        failGeneration: 0, failSave: 0,
        generatedStory: structuredClone(generatedStory)
    };
    let nextStoryId = 501;
    let nextSprintId = 71;
    page.on('pageerror', (error) => state.pageErrors.push(error.message));
    await page.route('http://localhost:8080/api/**', async (route) => {
        const request = route.request();
        const method = request.method();
        const pathname = new URL(request.url()).pathname;
        const headers = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        };
        const respond = (json, status = 200) => route.fulfill({ status, json, headers });
        if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const body = request.postData() ? request.postDataJSON() : undefined;
        if (pathname === '/api/projects' && method === 'GET') return respond(state.projects);
        // Project members for the existing test projects.
const memberMatch = pathname.match(
    /^\/api\/projects\/(\d+)\/members$/
);

if (memberMatch && method === 'GET') {
    const projectId = Number(memberMatch[1]);

    if (!state.projects.some(project => project.id === projectId)) {
        return respond({ detail: 'Project not found' }, 404);
    }

    return respond([]);
}
        let match = pathname.match(/^\/api\/projects\/(\d+)$/);
        if (match && method === 'GET') return respond(state.projects.find((project) => project.id === Number(match[1])));

        if (pathname === '/api/ai/user-stories' && method === 'POST') {
            state.generationRequests.push(body);
            if (state.generationGate) await state.generationGate.promise;
            if (state.failGeneration > 0) {
                state.failGeneration--;
                return respond({ status: 502, detail: 'Provider fixture failure' }, 502);
            }
            return respond(state.generatedStory);
        }
        if (pathname === '/api/ai/user-stories/estimate' && method === 'POST') {
            state.estimateRequests.push(body);
            return respond({ suggestedStoryPoints: 13, estimationReason: 'The reviewed workflow spans several roles and conflict paths.' });
        }

        match = pathname.match(/^\/api\/projects\/(\d+)\/user-stories$/);
        if (match) {
            const projectId = Number(match[1]);
            if (method === 'GET') return respond(state.stories.filter((story) => story.projectId === projectId));
            if (method === 'POST') {
                state.saveRequests.push({ projectId, body });
                if (state.saveGate) await state.saveGate.promise;
                if (state.failSave > 0) {
                    state.failSave--;
                    return respond({ status: 503 }, 503);
                }
                const story = { id: nextStoryId++, projectId, sprintId: null, status: 'BACKLOG',
                    createdAt: '2026-11-29T12:00:00', ...body };
                state.stories.unshift(story);
                return respond(story, 201);
            }
        }
        match = pathname.match(/^\/api\/user-stories\/(\d+)(?:\/(status|story-points))?$/);
        if (match) {
            const story = state.stories.find((item) => item.id === Number(match[1]));
            if (!story) return respond({}, 404);
            if (method === 'PATCH' || method === 'PUT') {
                Object.assign(story, body);
                if (match[2] === 'status') state.statusRequests.push({ id: story.id, status: body.status });
            }
            return respond(story);
        }
        match = pathname.match(/^\/api\/projects\/(\d+)\/sprints$/);
        if (match) {
            const projectId = Number(match[1]);
            if (method === 'GET') return respond(state.sprints.filter((sprint) => sprint.projectId === projectId));
            if (method === 'POST') {
                state.sprintRequests.push({ projectId, body });
                const sprint = { id: nextSprintId++, projectId, ...body };
                state.sprints.push(sprint);
                return respond(sprint, 201);
            }
        }
        match = pathname.match(/^\/api\/sprints\/(\d+)\/user-stories(?:\/(\d+))?$/);
        if (match) {
            const sprintId = Number(match[1]);
            if (method === 'GET') return respond(state.stories.filter((story) => story.sprintId === sprintId));
            const story = state.stories.find((item) => item.id === Number(match[2]));
            const sprint = state.sprints.find((item) => item.id === sprintId);
            if (!story || !sprint) return respond({}, 404);
            if (story.projectId !== sprint.projectId) return respond({}, 400);
            story.sprintId = method === 'DELETE' ? null : sprintId;
            return respond(story);
        }
        match = pathname.match(/^\/api\/sprints\/(\d+)\/statistics$/);
        if (match && method === 'GET') {
            const stories = state.stories.filter((story) => story.sprintId === Number(match[1]));
            const done = stories.filter((story) => story.status === 'DONE');
            return respond({ sprintId: Number(match[1]), totalStories: stories.length,
                completedStories: done.length, remainingStories: stories.length - done.length,
                plannedStoryPoints: stories.reduce((sum, story) => sum + (story.storyPoints || 0), 0),
                completedStoryPoints: done.reduce((sum, story) => sum + (story.storyPoints || 0), 0) });
        }
        state.unhandled.push(`${method} ${pathname}`);
        return respond({ detail: 'Unexpected API request in browser fixture' }, 501);
    });
    return state;
}

module.exports = { installApi, deferred, generatedStory };
