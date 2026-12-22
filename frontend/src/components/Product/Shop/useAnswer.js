import { useEffect, useState } from 'react';

// The last answer to every question asked this visit. Coming Back to a page
// shows it straight away, as tall as it was when you left it.
const answers = new Map();

/**
 * Asks the server something for a page of the shop, and asks again whenever
 * `question` (a string) changes. Until the new answer arrives `data` is still
 * the previous one and `stale` is true. `error` is only set when there is no
 * answer to show instead.
 */
export const useAnswer = (question, ask) => {
    const [answer, setAnswer] = useState({ to: question, data: answers.get(question) });
    const [error, setError] = useState(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let wanted = true; // until another question is asked
        const show = data => {
            answers.set(question, data);
            if (wanted) setAnswer({ to: question, data });
        };
        setError(null);
        if (answers.has(question)) show(answers.get(question));
        ask().then(show).catch(problem => {
            if (wanted && !answers.has(question)) setError(problem);
        });
        return () => { wanted = false; };
    }, [question, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

    return { data: answer.data, stale: answer.to !== question, error, retry: () => setAttempt(n => n + 1) };
};
