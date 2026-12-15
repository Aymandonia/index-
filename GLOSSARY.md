# Domain Glossary

Canonical terms used across modules, interfaces, and tests:

- **Subject**: One of `arabic`, `computer`, `english`, or the combined view `all`.
- **Question**: A single multiple-choice item from the bank containing `uid`, `id`, `subject`, `subject_name`, `question`, `options`, `answer`, `hint`, `explanation`, `category`, `difficulty`, `stage`, and `is_corrected`.
- **Uid**: Globally unique composite identifier `${subject}:${id}` preventing cross-subject numeric ID collisions.
- **Stage**: Numbered progressive difficulty tier (`1..N`) within a `Subject`.
- **Topic**: Thematic `category` grouping questions within a `Subject`.
- **QuizMode**: One of `stage`, `topic`, `exam`, `mistakes`, `bookmarks`, `search`.
- **Session**: An active or resumable practice/exam run over an ordered list of `Question` items, tracking `currentIndex`, `answers`, `flagged`, `hintsUsed`, `instantFeedback`, and optional `remainingSeconds`.
- **AnswerRecord**: Recorded user choice `{ selectedOption, isCorrect, usedHint }` keyed by `uid`.
- **Mistake**: A `Uid` automatically recorded when answered incorrectly and cleared when answered correctly.
- **Bookmark**: A `Uid` explicitly saved by the learner for targeted review.
- **Streak**: Consecutive days with at least one answered question, stored locally.
- **InstantFeedback**: Setting controlling whether correctness and `explanation` reveal immediately on selection (`true`) or upon finishing the `Session` (`false`).
