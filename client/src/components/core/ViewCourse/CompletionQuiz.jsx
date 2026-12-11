import { useCallback, useEffect, useRef, useState } from "react";
import { requestCompletionQuiz } from "../../../services/operations/courseDetailsAPI";

const primaryButton = "rounded-md bg-yellow-50 px-4 py-2 font-semibold text-richblack-900 disabled:opacity-50";

export default function CompletionQuiz({ courseId, subSectionId, token, onClose, onSwitchQuiz }) {
  const dialogRef = useRef(null);
  const headingRef = useRef(null);
  const initialRequest = useRef(false);
  const [question, setQuestion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [missingQuestion, setMissingQuestion] = useState(null);
  const title = subSectionId ? "Lecture quiz" : "Course quiz";

  const submit = useCallback(async (action, fields, retry = false) => {
    setError("");
    setLoading(true);
    try {
      const result = await requestCompletionQuiz({ courseId, subSectionId, action, ...fields }, token);
      setMissingQuestion(null);
      setQuestion(result);
    } catch (requestError) {
      if (action !== "answer" && requestError.response?.status === 422) {
        setMissingQuestion({ action, fields, exhausted: retry });
      } else {
        setError(requestError.response?.data?.message || "Could not connect to the quiz. Try again.");
      }
    } finally {
      setLoading(false);
    }
  }, [courseId, subSectionId, token]);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (initialRequest.current) return;
    initialRequest.current = true;
    submit("open");
  }, [submit]);

  useEffect(() => {
    if (question?.id) headingRef.current?.focus();
  }, [question?.id]);

  const feedback = question?.feedback;
  const finalQuestion = question?.number === question?.limit;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-labelledby="completion-quiz-title"
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-richblack-600 bg-richblack-800 p-5 text-richblack-5 backdrop:bg-black/70 sm:p-7"
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id="completion-quiz-title" className="text-xl font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="rounded px-2 text-sm text-richblack-100 hover:text-white">
          Close
        </button>
      </div>

      {question && !missingQuestion && (
        <>
          <p className="mt-4 text-sm text-richblack-200">Question {question.number} of {question.limit}</p>
          <h3 ref={headingRef} tabIndex={-1} className="mt-2 text-lg font-medium">{question.prompt}</h3>
          <div className="mt-4 space-y-2">
            {question.choices.map((choice, index) => {
              const isCorrect = feedback?.correctIndex === index;
              const isIncorrectSelection = feedback?.selectedIndex === index && !isCorrect;
              const color = isCorrect
                ? "border-caribbeangreen-200 text-caribbeangreen-50"
                : isIncorrectSelection
                  ? "border-pink-200 text-pink-100"
                  : "border-richblack-600 text-richblack-5 enabled:hover:border-yellow-50";
              return (
                <button
                  type="button"
                  key={choice}
                  disabled={loading || Boolean(feedback)}
                  onClick={() => submit("answer", { questionId: question.id, selectedIndex: index })}
                  className={`w-full whitespace-pre-wrap break-words rounded-md border bg-richblack-900 px-3 py-2.5 text-left ${color}`}
                >
                  {choice}
                  {isCorrect && <span className="ml-2 text-sm font-semibold">Correct answer</span>}
                  {isIncorrectSelection && <span className="ml-2 text-sm font-semibold">Your answer</span>}
                </button>
              );
            })}
          </div>
          {feedback && (
            <div className="mt-4" role="status">
              <p className="font-semibold">{feedback.correct ? "Correct" : "Incorrect"}</p>
            </div>
          )}
        </>
      )}

      {loading && <p role="status" className="mt-4 text-sm text-richblack-200">{question && !feedback ? "Checking your answer…" : "Preparing a question…"}</p>}
      {error && <p role="alert" className="mt-4 text-sm text-pink-100">{error}</p>}
      {missingQuestion && !loading && !error && (
        <p role="status" className="mt-4 text-sm text-richblack-200">
          {missingQuestion.exhausted
            ? subSectionId ? "No questions in this video." : "No questions in this course."
            : "Found no question."}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!question && !missingQuestion && error && <button type="button" onClick={() => submit("open")} className={primaryButton}>Try again</button>}
        {missingQuestion?.exhausted && <button type="button" onClick={onClose} className={primaryButton}>Done</button>}
        {missingQuestion && !missingQuestion.exhausted && (
          <button
            type="button"
            disabled={loading}
            onClick={() => submit(missingQuestion.action, missingQuestion.fields, true)}
            className={primaryButton}
          >
            Retry
          </button>
        )}
        {feedback && !missingQuestion && (
          <button
            type="button"
            disabled={loading}
            onClick={() => finalQuestion ? onClose() : submit("next", { questionId: question.id })}
            className={primaryButton}
          >
            {finalQuestion ? "Done" : "Next question"}
          </button>
        )}
        {onSwitchQuiz && !missingQuestion?.exhausted && (
          <button type="button" onClick={onSwitchQuiz} className="rounded-md border border-richblack-500 px-4 py-2 hover:border-yellow-50">
            {subSectionId ? "Open course quiz" : "Open lecture quiz"}
          </button>
        )}
      </div>
    </dialog>
  );
}
