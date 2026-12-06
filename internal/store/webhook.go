package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// The webhook outbox holds one row per finished workout that has to be sent
// (again). Sync schedules a send each time a finished workout, or one of its
// exercises or sets, changes; the delay groups a burst of edits into one send.
// due_at is NULL once the latest version has been delivered, or once the
// sender gave up on it: then failed_at and error say when and why, until the
// workout changes again or RetryFailedWebhooks queues it anew.

// EnableWebhookOutbox makes Sync schedule a webhook send delay after a
// finished workout changes. Call it before serving requests.
func (s *Store) EnableWebhookOutbox(delay time.Duration) {
	s.outboxDelay = delay
	s.outboxOn = true
}

// PendingWebhook is a workout whose latest version has not been delivered.
type PendingWebhook struct {
	WorkoutID string
	DueAt     int64 // ms; pass back to the Mark* methods
	Attempts  int
	Sent      bool // an earlier version was delivered
}

// scheduleWebhooks queues a send for every finished workout touched by the
// rows Sync just wrote (args in colNames order, per table).
func (s *Store) scheduleWebhooks(ctx context.Context, tx *sql.Tx, written map[*table][][]any) error {
	ids := map[string]bool{}
	for t, rows := range written {
		for _, args := range rows {
			switch t.name {
			case "workouts":
				ids[args[0].(string)] = true
			case "workout_exercises":
				ids[args[t.colIndex("workout_id")].(string)] = true
			case "sets":
				var wid string
				err := tx.QueryRowContext(ctx, "SELECT workout_id FROM workout_exercises WHERE id = ?",
					args[t.colIndex("workout_exercise_id")]).Scan(&wid)
				if errors.Is(err, sql.ErrNoRows) {
					continue
				}
				if err != nil {
					return err
				}
				ids[wid] = true
			}
		}
	}
	due := s.nowMs() + s.outboxDelay.Milliseconds()
	for id := range ids {
		// Only finished workouts are sent. A deleted one keeps its finished_at,
		// so its deletion is scheduled too; a discarded running one never is.
		_, err := tx.ExecContext(ctx, `INSERT INTO webhook_outbox (workout_id, due_at)
SELECT id, ? FROM workouts WHERE id = ? AND finished_at IS NOT NULL
ON CONFLICT(workout_id) DO UPDATE SET due_at = excluded.due_at, attempts = 0, failed_at = NULL, error = ''`, due, id)
		if err != nil {
			return err
		}
	}
	return nil
}

// DueWebhooks returns up to limit pending sends whose time has come, oldest first.
func (s *Store) DueWebhooks(ctx context.Context, limit int) ([]PendingWebhook, error) {
	rs, err := s.db.QueryContext(ctx,
		"SELECT workout_id, due_at, attempts, sent FROM webhook_outbox WHERE due_at IS NOT NULL AND due_at <= ? ORDER BY due_at LIMIT ?",
		s.nowMs(), limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rs.Close() }()
	var out []PendingWebhook
	for rs.Next() {
		var p PendingWebhook
		var sent int64
		if err := rs.Scan(&p.WorkoutID, &p.DueAt, &p.Attempts, &sent); err != nil {
			return nil, err
		}
		p.Sent = sent == 1
		out = append(out, p)
	}
	return out, rs.Err()
}

// MarkWebhookSent records a delivery. If the workout changed again since
// DueWebhooks returned it (due_at moved), the newer send stays pending, but
// the receiver still counts as having seen the workout.
func (s *Store) MarkWebhookSent(ctx context.Context, p PendingWebhook) error {
	_, err := s.db.ExecContext(ctx, `UPDATE webhook_outbox SET sent = 1,
  attempts = CASE WHEN due_at = ?1 THEN 0 ELSE attempts END,
  due_at = CASE WHEN due_at = ?1 THEN NULL ELSE due_at END
WHERE workout_id = ?2`, p.DueAt, p.WorkoutID)
	return err
}

// SkipWebhook clears a pending send that turned out to have nothing to deliver.
func (s *Store) SkipWebhook(ctx context.Context, p PendingWebhook) error {
	_, err := s.db.ExecContext(ctx,
		"UPDATE webhook_outbox SET due_at = NULL, attempts = 0 WHERE workout_id = ? AND due_at = ?",
		p.WorkoutID, p.DueAt)
	return err
}

// RetryWebhook reschedules a failed send after the given delay.
func (s *Store) RetryWebhook(ctx context.Context, p PendingWebhook, after time.Duration) error {
	_, err := s.db.ExecContext(ctx,
		"UPDATE webhook_outbox SET due_at = ?, attempts = attempts + 1 WHERE workout_id = ? AND due_at = ?",
		s.nowMs()+after.Milliseconds(), p.WorkoutID, p.DueAt)
	return err
}

// FailWebhook gives up on a send after its last attempt failed with errMsg.
func (s *Store) FailWebhook(ctx context.Context, p PendingWebhook, errMsg string) error {
	_, err := s.db.ExecContext(ctx,
		"UPDATE webhook_outbox SET due_at = NULL, attempts = attempts + 1, failed_at = ?, error = ? WHERE workout_id = ? AND due_at = ?",
		s.nowMs(), errMsg, p.WorkoutID, p.DueAt)
	return err
}

// FailedWebhook is a workout whose send was given up on.
type FailedWebhook struct {
	WorkoutID string `json:"workout_id"`
	Name      string `json:"name"`
	FailedAt  int64  `json:"failed_at"` // ms
	Error     string `json:"error"`
}

// FailedWebhooks lists the sends given up on, oldest first.
func (s *Store) FailedWebhooks(ctx context.Context) ([]FailedWebhook, error) {
	rs, err := s.db.QueryContext(ctx, `SELECT o.workout_id, COALESCE(w.name, ''), o.failed_at, o.error
FROM webhook_outbox o LEFT JOIN workouts w ON w.id = o.workout_id
WHERE o.failed_at IS NOT NULL ORDER BY o.failed_at, o.workout_id`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rs.Close() }()
	var out []FailedWebhook
	for rs.Next() {
		var f FailedWebhook
		if err := rs.Scan(&f.WorkoutID, &f.Name, &f.FailedAt, &f.Error); err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rs.Err()
}

// RetryFailedWebhooks queues every send given up on to go out now, and
// returns how many it queued.
func (s *Store) RetryFailedWebhooks(ctx context.Context) (int64, error) {
	res, err := s.db.ExecContext(ctx,
		"UPDATE webhook_outbox SET due_at = ?, attempts = 0, failed_at = NULL, error = '' WHERE failed_at IS NOT NULL",
		s.nowMs())
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}
