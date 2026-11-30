// The assistant's state is independent of the DOM so races and save failures can
// be tested without replacing the application with a mock implementation.
(function (root) {
    const FIBONACCI_POINTS = [1, 2, 3, 5, 8, 13, 21];
    const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

    function reviewedStory(draft) {
        const title = String(draft.title || '').trim();
        const userStory = String(draft.userStory || '').trim();
        const acceptanceCriteria = (draft.acceptanceCriteria || []).map((item) => String(item).trim()).filter(Boolean);
        if (!title || title.length > 200) throw new Error('Enter a title of 1–200 characters.');
        if (!userStory || userStory.length > 500) throw new Error('Enter a user story of 1–500 characters.');
        if (!acceptanceCriteria.length || acceptanceCriteria.length > 6) throw new Error('Enter 1–6 acceptance criteria, one per line.');
        if (acceptanceCriteria.some((item) => item.length > 1000)) throw new Error('Keep each acceptance criterion within 1,000 characters.');
        if (!PRIORITIES.includes(draft.priority)) throw new Error('Choose Low, Medium or High priority.');
        const storyPoints = draft.storyPoints === '' || draft.storyPoints == null ? null : Number(draft.storyPoints);
        if (storyPoints !== null && !FIBONACCI_POINTS.includes(storyPoints)) throw new Error('Choose a Fibonacci estimate or leave the story unestimated.');
        return { title, userStory, acceptanceCriteria, priority: draft.priority, storyPoints,
            suggestedStoryPoints: draft.suggestedStoryPoints ?? null, estimationReason: draft.estimationReason || '' };
    }

    function generatedStory(result) {
        if (!result || typeof result.title !== 'string' || typeof result.userStory !== 'string'
            || !Array.isArray(result.acceptanceCriteria) || result.acceptanceCriteria.length < 2
            || result.acceptanceCriteria.some((item) => typeof item !== 'string' || !item.trim())) {
            throw new Error('The backend returned an invalid AI story. Please generate again.');
        }
        const hasEstimate = result.suggestedStoryPoints != null || result.estimationReason != null;
        if (hasEstimate && (!FIBONACCI_POINTS.includes(result.suggestedStoryPoints)
            || typeof result.estimationReason !== 'string' || !result.estimationReason.trim())) {
            throw new Error('The backend returned an invalid AI estimate. Please generate again.');
        }
        return reviewedStory({ ...result, storyPoints: null,
            acceptanceCriteria: result.acceptanceCriteria.map((item) => item.replace(/\s*\r?\n\s*/g, ' ')) });
    }

    function createAiStoryWorkflow({ generate, save, onChange = () => {}, onSaved = () => {} }) {
        let version = 0;
        let generationController;
        let state = { projectId: null, projectName: '', draft: null, draftRevision: 0,
            phase: 'idle', error: '', notice: '' };
        const snapshot = () => ({ ...state, draft: state.draft && { ...state.draft,
            acceptanceCriteria: [...state.draft.acceptanceCriteria] } });
        const notify = () => onChange(snapshot());
        const busy = () => ['generating', 'saving'].includes(state.phase);

        return {
            getState: snapshot,
            selectProject(projectId, projectName = '') {
                const nextId = projectId == null || projectId === '' ? null : String(projectId);
                if (nextId === state.projectId) {
                    state.projectName = projectName;
                    notify();
                    return;
                }
                version++;
                generationController?.abort();
                state = { projectId: nextId, projectName, draft: null, draftRevision: state.draftRevision + 1,
                    phase: 'idle', error: '', notice: '' };
                notify();
            },
            async generate(requirement, reviewedDraft) {
                if (busy()) return;
                state.error = '';
                state.notice = '';
                const input = String(requirement || '').trim();
                if (!state.projectId || !input || input.length > 2000) {
                    state.error = !state.projectId ? 'Select a project before generating a story.'
                        : 'Describe the requirement using 1–2,000 characters.';
                    notify();
                    return;
                }
                const requestVersion = ++version;
                generationController = new AbortController();
                // Keep the user's current edits available until a replacement
                // has arrived and passed validation. A provider failure must not
                // destroy a draft that was already ready for review.
                if (state.draft && reviewedDraft) state.draft = { ...state.draft, ...reviewedDraft };
                state.phase = 'generating';
                state.draftRevision++;
                notify();
                try {
                    const response = await generate(input, { signal: generationController.signal });
                    if (requestVersion !== version) return;
                    state.draft = generatedStory(response);
                    state.draftRevision++;
                    state.phase = 'review';
                    state.notice = 'Draft generated. Review the details before accepting it.';
                } catch (error) {
                    if (requestVersion !== version) return;
                    state.phase = state.draft ? 'review' : 'idle';
                    state.error = error.message;
                    if (state.draft) state.notice = 'Your previous draft and edits have been kept.';
                } finally {
                    if (requestVersion === version) notify();
                }
            },
            reject() {
                if (busy() || !state.draft) return;
                state.draft = null;
                state.draftRevision++;
                state.phase = 'idle';
                state.error = '';
                state.notice = 'Suggestion rejected. Nothing was saved.';
                notify();
            },
            async save(reviewedDraft) {
                if (busy() || !state.projectId || !state.draft) return;
                state.error = '';
                state.notice = '';
                try {
                    state.draft = reviewedStory({ ...state.draft, ...reviewedDraft });
                } catch (error) {
                    state.error = error.message;
                    notify();
                    return;
                }
                state.draftRevision++;
                const requestVersion = version;
                const { projectId, projectName, draft } = state;
                state.phase = 'saving';
                notify();
                let saved;
                try {
                    saved = await save(projectId, {
                        title: draft.title, description: draft.userStory,
                        acceptanceCriteria: draft.acceptanceCriteria.join('\n'),
                        priority: draft.priority, storyPoints: draft.storyPoints
                    });
                    if (!saved?.id || String(saved.projectId) !== projectId) {
                        throw new Error('The backend returned an unexpected save confirmation.');
                    }
                } catch (error) {
                    if (requestVersion === version) {
                        state.phase = 'review';
                        state.error = `We couldn't confirm the save. Your draft is still here. Check the backlog before retrying. ${error.message}`;
                        notify();
                    }
                    return;
                }
                if (requestVersion === version) {
                    state.draft = null;
                    state.draftRevision++;
                    state.phase = 'saved';
                    state.notice = `US-${String(saved.id).padStart(3, '0')} was saved to ${projectName || 'the selected project'}.`;
                    notify();
                }
                // A project switch does not cancel a write already accepted by the
                // server. Report the captured destination, never the new selection.
                onSaved({ story: saved, projectId, projectName });
                return saved;
            }
        };
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = { createAiStoryWorkflow, generatedStory, reviewedStory };
    else root.createAiStoryWorkflow = createAiStoryWorkflow;
})(typeof window !== 'undefined' ? window : globalThis);
