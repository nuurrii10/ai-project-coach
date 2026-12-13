// Run: node --test frontend/tests/project-service.test.js (no extra dependencies).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../js/project-service.js'), 'utf8');

function services(fetch) {
    const context = vm.createContext({ window: { location: { port: "8765" } }, fetch, AbortController, setTimeout, clearTimeout, console: { error() {} } });
    vm.runInContext(source, context);
    return vm.runInContext('({ projectService, userStoryService, sprintService })', context);
}
function response(data, status = 200) {
    return { ok: status >= 200 && status < 300, status, json: async () => data };
}

test('loads the backend project list, including an actual empty list', async () => {
    const api = services(async (url) => {
        assert.equal(url, 'http://localhost:8080/api/projects');
        return response([]);
    });
    assert.deepEqual(await api.projectService.list(), []);
});

test('loads a project by its real ID', async () => {
    const api = services(async (url) => {
        assert.equal(url, 'http://localhost:8080/api/projects/42');
        return response({ id: 42, name: 'Backend project' });
    });
    assert.equal((await api.projectService.getById(42)).id, 42);
});

test('creates projects as JSON and returns the backend record', async () => {
    const api = services(async (url, options) => {
        assert.equal(url, 'http://localhost:8080/api/projects');
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['Content-Type'], 'application/json');
        assert.deepEqual(JSON.parse(options.body), { name: 'New project', description: 'Description' });
        return response({ id: 9, name: 'New project' }, 201);
    });
    assert.equal((await api.projectService.create({ name: ' New project ', description: ' Description ' })).id, 9);
});

test('loads only the selected project stories', async () => {
    const api = services(async (url) => {
        assert.equal(url, 'http://localhost:8080/api/projects/7/user-stories');
        return response([{ id: 3, projectId: 7, title: 'Saved story' }]);
    });
    assert.equal((await api.userStoryService.list(7))[0].projectId, 7);
});

test('sends the backend story field names, text criteria, enum priority, and numeric points', async () => {
    const story = { title: 'Title', description: 'Description', acceptanceCriteria: 'First\nSecond', priority: 'HIGH', storyPoints: 8 };
    const api = services(async (url, options) => {
        assert.equal(url, 'http://localhost:8080/api/projects/7/user-stories');
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['Content-Type'], 'application/json');
        assert.deepEqual(JSON.parse(options.body), story);
        return response({ ...story, id: 11, projectId: 7, status: 'BACKLOG' }, 201);
    });
    assert.equal((await api.userStoryService.create(7, story)).id, 11);
});

test('keeps omitted story points null instead of inventing a value', async () => {
    const api = services(async (_url, options) => {
        assert.equal(JSON.parse(options.body).storyPoints, null);
        return response({ id: 1 }, 201);
    });
    await api.userStoryService.create(1, { title: 'Title', priority: 'MEDIUM', storyPoints: null });
});

test('rejects HTTP failures without returning mock records', async () => {
    for (const status of [400, 404, 500]) {
        const api = services(async () => response(null, status));
        await assert.rejects(api.projectService.list(), new RegExp(`HTTP ${status}`));
        await assert.rejects(api.userStoryService.create(1, {}), new RegExp(`HTTP ${status}`));
    }
});

test('network/CORS failures reject clearly, and retry calls the server again', async () => {
    let attempts = 0;
    const api = services(async () => {
        if (++attempts === 1) throw new TypeError('Load failed');
        return response([{ id: 1, name: 'Real result' }]);
    });
    await assert.rejects(api.projectService.list(), /Cannot reach.*CORS/);
    assert.equal((await api.projectService.list())[0].name, 'Real result');
    assert.equal(attempts, 2);
});

test('invalid JSON is reported as an unexpected server response', async () => {
    const api = services(async () => ({ ok: true, json: async () => { throw new SyntaxError('Invalid JSON'); } }));
    await assert.rejects(api.projectService.list(), /unexpected response/);
});

test('updates and assigns persisted story points and sprint data', async () => {
    const requests = [];
    const api = services(async (url, options = {}) => {
        requests.push({ url, options });
        if (url.endsWith('/story-points')) return response({ id: 3, storyPoints: 8 });
        if (url.endsWith('/sprints')) return response(url.includes('/projects/') && options.method === 'POST'
            ? { id: 5, name: 'Sprint 1' }
            : [{ id: 5, name: 'Sprint 1' }], options.method === 'POST' ? 201 : 200);
        if (url.includes('/sprints/5/user-stories/3')) return response({ id: 3, sprintId: 5, storyPoints: 8 });
        if (url.includes('/statistics')) return response({ plannedStoryPoints: 8, completedStoryPoints: 0 });
        throw new Error(`Unexpected URL: ${url}`);
    });

    test('updates user story fields and status through the backend API', async () => {
        const calls = [];
        const api = services(async (url, options) => {
            calls.push({ url, options });
            return response({ id: 12, title: 'Updated story', status: 'IN_PROGRESS' });
        });
        const story = {
            title: 'Updated story',
            description: 'Updated description',
            acceptanceCriteria: 'Criterion',
            priority: 'HIGH',
            storyPoints: 5,
            status: 'IN_PROGRESS'
        };

        assert.equal((await api.userStoryService.update(12, story)).title, 'Updated story');
        assert.equal((await api.userStoryService.updateStatus(12, 'IN_PROGRESS')).status, 'IN_PROGRESS');
        assert.equal(calls[0].options.method, 'PUT');
        assert.deepEqual(JSON.parse(calls[0].options.body), story);
        assert.equal(calls[1].options.method, 'PATCH');
        assert.deepEqual(JSON.parse(calls[1].options.body), { status: 'IN_PROGRESS' });
    });

    assert.equal((await api.userStoryService.updateStoryPoints(3, 8)).storyPoints, 8);
    assert.equal((await api.sprintService.create(7, { name: 'Sprint 1', startDate: '2026-11-28', endDate: '2026-12-12' })).id, 5);
    assert.equal((await api.sprintService.assign(5, 3)).sprintId, 5);
    assert.equal(requests[0].options.method, 'PATCH');
    assert.deepEqual(JSON.parse(requests[0].options.body), { storyPoints: 8 });
});

test('shows the backend problem detail and exposes field errors', async () => {
    const api = services(async () => response({
        title: 'Validation failed',
        status: 400,
        detail: 'name: Sprint name must not be empty',
        errors: { name: 'Sprint name must not be empty' }
    }, 400));
    await assert.rejects(api.sprintService.create(1, {}), (error) => {
        assert.match(error.message, /Sprint name must not be empty \(HTTP 400\)/);
        assert.equal(error.status, 400);
        assert.equal(error.fieldErrors.name, 'Sprint name must not be empty');
        return true;
    });
});

test('reports forbidden status transitions with the allowed statuses', async () => {
    const api = services(async (url, options) => {
        assert.equal(url, 'http://localhost:8080/api/user-stories/5/status');
        assert.equal(options.method, 'PATCH');
        return response({
            title: 'Status change not allowed',
            status: 409,
            detail: 'A story cannot move from BACKLOG to DONE. Allowed next statuses: [BACKLOG, IN_PROGRESS]',
            allowedStatuses: ['BACKLOG', 'IN_PROGRESS']
        }, 409);
    });
    await assert.rejects(api.userStoryService.updateStatus(5, 'DONE'), (error) => {
        assert.match(error.message, /cannot move from BACKLOG to DONE.*HTTP 409/);
        assert.deepEqual(error.problem.allowedStatuses, ['BACKLOG', 'IN_PROGRESS']);
        return true;
    });
});

test('falls back to a generic message when the error body is not JSON', async () => {
    const api = services(async () => ({ ok: false, status: 409, json: async () => { throw new SyntaxError('no json'); } }));
    await assert.rejects(api.projectService.list(), /conflicts with the current state.*HTTP 409/);
});
