(function (root) {
    const asId = (id) => id == null ? '' : String(id);
    const text = (value) => typeof value === 'string' ? value : '';
    function validContent(content) {
        return content && typeof content.title === 'string' && content.title.trim()
            && (content.description == null || typeof content.description === 'string')
            && (content.acceptanceCriteria == null || typeof content.acceptanceCriteria === 'string');
    }
    function validatePreview(result, projectId, storyId, mode) {
        if (!result || asId(result.projectId) !== asId(projectId) || asId(result.storyId) !== asId(storyId)
            || result.mode !== mode || !validContent(result.original) || !validContent(result.proposal)
            || typeof result.improvementReason !== 'string' || !result.improvementReason.trim()
            || typeof result.proposal.acceptanceCriteria !== 'string' || !result.proposal.acceptanceCriteria.trim()
            || (mode === 'STORY' && (!text(result.proposal.description).trim() || result.proposal.title.length > 200 || result.proposal.description.length > 500))) {
            throw new Error('The backend returned an unexpected refinement. Generate it again.');
        }
        if (mode === 'CRITERIA' && (result.original.title !== result.proposal.title
            || result.original.description !== result.proposal.description)) {
            throw new Error('Criteria-only refinement tried to change story wording.');
        }
        return result;
    }
    function reviewedPayload(draft, values) {
        const criteria = text(values.acceptanceCriteria).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (!criteria.length || criteria.length > 6 || criteria.some(s => s.length > 1000)) {
            throw new Error('Enter 1–6 acceptance criteria, one per line, up to 1,000 characters each.');
        }
        const title = draft.mode === 'CRITERIA' ? draft.original.title : text(values.title).trim();
        const description = draft.mode === 'CRITERIA' ? draft.original.description : text(values.description).trim();
        if (draft.mode === 'STORY' && (!title || title.length > 200 || !description || description.length > 500)) {
            throw new Error('Enter a title of 1–200 characters and a story of 1–500 characters.');
        }
        return { mode: draft.mode, original: draft.original,
            reviewed: { title, description, acceptanceCriteria: criteria.join('\n') } };
    }
    function createRefinementWorkflow({ list, preview, save, onChange = () => {}, onSaved = () => {} }) {
        let state = { projectId: '', projectName: '', storyId: '', stories: [], draft: null,
            phase: 'idle', error: '', notice: '', revision: 0 };
        let epoch = 0;
        let controller;
        const emit = () => onChange({ ...state, stories: [...state.stories] });
        const busy = () => ['loading', 'generating', 'saving'].includes(state.phase);
        async function reload() {
            if (!state.projectId || busy() || state.draft) return;
            const token = ++epoch;
            const projectId = state.projectId;
            const selected = state.storyId;
            state.phase = 'loading'; state.error = ''; emit();
            try {
                const items = await list(projectId);
                if (token !== epoch) return;
                if (!Array.isArray(items)) throw new Error('The backend did not return a story list.');
                state.stories = items.filter(s => s && asId(s.projectId) === projectId && s.id != null);
                state.storyId = state.stories.some(s => asId(s.id) === selected) ? selected : '';
                state.notice = state.stories.length ? '' : 'No saved stories in this project.';
            } catch (error) {
                if (token !== epoch) return;
                state.stories = []; state.storyId = ''; state.error = error.message;
            } finally {
                if (token === epoch) { state.phase = 'idle'; emit(); }
            }
        }
        return {
            getState: () => ({ ...state, stories: [...state.stories] }),
            async selectProject(id, name = '') {
                const next = asId(id);
                if (next === state.projectId) return;
                epoch++; controller?.abort();
                state = { projectId: next, projectName: name, storyId: '', stories: [], draft: null,
                    phase: 'idle', error: '', notice: '', revision: state.revision + 1 };
                emit();
                await reload();
            },
            reload,
            selectStory(id) {
                if (busy() || state.draft) return;
                state.storyId = state.stories.some(s => asId(s.id) === asId(id)) ? asId(id) : '';
                state.error = ''; state.notice = ''; emit();
            },
            async generate(mode) {
                if (busy() || state.draft || !state.storyId || !['STORY', 'CRITERIA'].includes(mode)) return;
                const token = ++epoch;
                const { projectId, storyId } = state;
                controller = new AbortController();
                state.phase = 'generating'; state.error = ''; state.notice = 'Gemini is preparing a suggestion…'; emit();
                try {
                    const result = await preview(projectId, storyId, mode, { signal: controller.signal });
                    if (token !== epoch) return;
                    state.draft = validatePreview(result, projectId, storyId, mode);
                    state.revision++; state.phase = 'review'; state.notice = 'Review the suggestion before saving.';
                } catch (error) {
                    if (token !== epoch) return;
                    state.phase = 'idle'; state.error = error.message; state.notice = '';
                } finally { if (token === epoch) emit(); }
            },
            reject() {
                if (busy() || !state.draft) return;
                state.draft = null; state.phase = 'idle'; state.revision++;
                state.error = ''; state.notice = 'Suggestion rejected. The saved story is unchanged.'; emit();
            },
            async accept(values) {
                if (busy() || !state.draft) return;
                let payload;
                try { payload = reviewedPayload(state.draft, values); }
                catch (error) { state.error = error.message; emit(); return; }
                const token = epoch;
                const { projectId, storyId, projectName } = state;
                state.phase = 'saving'; state.error = ''; state.notice = 'Saving the reviewed content…'; emit();
                let saved;
                try {
                    saved = await save(projectId, storyId, payload);
                    if (!saved || asId(saved.id) !== storyId || asId(saved.projectId) !== projectId) {
                        throw new Error('Unexpected save confirmation. Check the backlog before retrying.');
                    }
                } catch (error) {
                    if (token === epoch) { state.phase = 'review'; state.error = error.message; state.notice = 'Your reviewed edits are still here.'; emit(); }
                    return;
                }
                if (token === epoch) {
                    state.draft = null; state.phase = 'idle'; state.revision++;
                    state.stories = state.stories.map(s => asId(s.id) === storyId ? saved : s);
                    state.notice = 'The existing story was updated.'; emit();
                }
                onSaved({ story: saved, projectId, projectName });
                return saved;
            }
        };
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { createRefinementWorkflow, reviewedPayload, validatePreview };
        return;
    }
    const panel = document.querySelector('#ai-refinement');
    if (!panel) return;
    const byId = (id) => document.getElementById(id);
    const select = byId('refinement-story');
    const reload = byId('refinement-reload');
    const improve = byId('refinement-improve');
    const criteriaOnly = byId('refinement-criteria-only');
    const title = byId('refinement-title');
    const description = byId('refinement-description');
    const criteria = byId('refinement-criteria');
    let renderedRevision = -1;
    let renderedOptions = '';
    function render(state) {
        const busy = ['loading', 'generating', 'saving'].includes(state.phase);
        const optionsKey = JSON.stringify(state.stories.map(s => [s.id, s.title]));
        if (optionsKey !== renderedOptions) {
            select.replaceChildren(new Option('Choose a story', ''));
            for (const story of state.stories) select.add(new Option(`US-${story.id} — ${story.title}`, asId(story.id)));
            renderedOptions = optionsKey;
        }
        select.value = state.storyId;
        select.disabled = !state.projectId || busy || Boolean(state.draft);
        reload.disabled = !state.projectId || busy || Boolean(state.draft);
        improve.disabled = criteriaOnly.disabled = !state.storyId || busy || Boolean(state.draft);
        byId('refinement-error').textContent = state.error;
        byId('refinement-status').textContent = state.notice || (!state.projectId ? 'Select a project first.' : '');
        byId('refinement-review').hidden = !state.draft;
        byId('refinement-fields').disabled = busy || !state.draft;
        byId('refinement-save').textContent = state.phase === 'saving' ? 'Saving…' : 'Accept and update story';
        panel.setAttribute('aria-busy', String(busy));
        if (state.draft && renderedRevision !== state.revision) {
            const { original, proposal, improvementReason, mode } = state.draft;
            byId('refinement-original-title').value = text(original.title);
            byId('refinement-original-description').value = text(original.description);
            byId('refinement-original-criteria').value = text(original.acceptanceCriteria);
            title.value = text(proposal.title);
            description.value = text(proposal.description);
            criteria.value = text(proposal.acceptanceCriteria);
            title.readOnly = description.readOnly = mode === 'CRITERIA';
            byId('refinement-reason').textContent = improvementReason;
        }
        renderedRevision = state.revision;
    }
    const storyPath = (projectId, storyId) => `/projects/${encodeURIComponent(projectId)}/user-stories/${encodeURIComponent(storyId)}`;
    const workflow = createRefinementWorkflow({
        list: projectId => userStoryService.list(projectId),
        preview: (projectId, storyId, mode, { signal }) => requestBackend(`/api/ai${storyPath(projectId, storyId)}/refine`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }), timeoutMs: 60000, signal
        }),
        save: (projectId, storyId, payload) => requestBackend(`/api${storyPath(projectId, storyId)}/content`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        }),
        onChange: render,
        onSaved: detail => root.dispatchEvent(new CustomEvent('user-story-saved', { detail }))
    });
    render(workflow.getState());
    root.addEventListener('project-selected', event => workflow.selectProject(event.detail.projectId, event.detail.projectName));
    root.addEventListener('user-story-saved', event => {
        if (asId(event.detail.projectId) === workflow.getState().projectId) workflow.reload();
    });
    select.addEventListener('change', () => workflow.selectStory(select.value));
    reload.addEventListener('click', () => workflow.reload());
    improve.addEventListener('click', () => workflow.generate('STORY'));
    criteriaOnly.addEventListener('click', () => workflow.generate('CRITERIA'));
    byId('refinement-reject').addEventListener('click', () => workflow.reject());
    byId('refinement-form').addEventListener('submit', event => {
        event.preventDefault();
        workflow.accept({ title: title.value, description: description.value, acceptanceCriteria: criteria.value });
    });
})(typeof window !== 'undefined' ? window : globalThis);
