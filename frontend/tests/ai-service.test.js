const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../js/project-service.js'), 'utf8');

function services(fetch) {
    const context = vm.createContext({ window: { location: { port: "8765" } }, fetch, AbortController, setTimeout, clearTimeout, console: { error() {} } });
    vm.runInContext(source, context);
    return vm.runInContext('({ aiStoryService, requestBackend })', context);
}
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });

test('AI generation calls the existing backend endpoint with requirement only', async () => {
    const draft = { title: 'Fresh generated result' };
    const { aiStoryService } = services(async (url, options) => {
        assert.equal(url, 'http://localhost:8080/api/ai/user-stories');
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['Content-Type'], 'application/json');
        assert.deepEqual(JSON.parse(options.body), { requirement: 'My own requirement' });
        assert.equal('x-goog-api-key' in options.headers, false);
        assert.equal('timeoutMs' in options, false);
        return response(draft);
    });
    assert.deepEqual(await aiStoryService.generate('  My own requirement  '), draft);
});

test('existing-story estimation uses its actual description and split acceptance criteria', async () => {
    const { aiStoryService } = services(async (url, options) => {
        assert.equal(url, 'http://localhost:8080/api/ai/user-stories/estimate');
        assert.deepEqual(JSON.parse(options.body), {
            title: 'Existing story', userStory: 'Existing description', acceptanceCriteria: ['First', 'Second']
        });
        return response({ suggestedStoryPoints: 13, estimationReason: 'Complex coordination' });
    });
    const result = await aiStoryService.estimate({ title: 'Existing story', description: 'Existing description', acceptanceCriteria: 'First\r\n\n Second ' });
    assert.equal(result.suggestedStoryPoints, 13);
});

test('AI errors are actionable and never expose raw provider response content', async () => {
    for (const [status, expected] of [[422, /rephrasing/], [429, /quota/], [502, /valid result/],
        [503, /unavailable/], [504, /too long/]]) {
        const { aiStoryService } = services(async () => response({ detail: 'sensitive provider response' }, status));
        await assert.rejects(aiStoryService.generate('Requirement'), (error) => expected.test(error.message)
            && !error.message.includes('sensitive provider response'));
    }
});

test('project-switch cancellation is distinguishable from a provider failure', async () => {
    const controller = new AbortController();
    const { aiStoryService } = services((_url, options) => new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }));
    const pending = aiStoryService.generate('Requirement', { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
});

test('a stalled backend request has a bounded timeout', async () => {
    const { requestBackend } = services((_url, options) => new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }));
    await assert.rejects(requestBackend('/api/ai/user-stories', { timeoutMs: 5 }), /took too long/);
});

test('the timeout covers a stalled response body, not just response headers', async () => {
    const { requestBackend } = services(async (_url, options) => ({ ok: true, status: 200,
        json: () => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted')))) }));
    await assert.rejects(requestBackend('/api/ai/user-stories', { timeoutMs: 5 }), /took too long/);
});
