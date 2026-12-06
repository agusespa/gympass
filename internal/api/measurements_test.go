package api

import (
	"net/http"
	"testing"

	"github.com/agusespa/gym-tracker/internal/store"
)

func TestMeasurementsEndpoints(t *testing.T) {
	srv := newRoutineServer(t)
	url := srv.URL + "/api/measurements"

	var empty map[string]any
	send(t, "GET", url, "", &empty)
	if list, ok := empty["measurements"].([]any); !ok || len(list) != 0 {
		t.Fatalf("empty list = %v", empty)
	}

	var saved store.Measurement
	if res := send(t, "POST", url, `{"date":"2026-12-05","weight_kg":82.4,"body_fat_pct":14.5}`, &saved); res.StatusCode != http.StatusOK || saved.ID == "" {
		t.Fatalf("POST status %d, %+v", res.StatusCode, saved)
	}
	var list measurementList
	send(t, "GET", url+"?from=2026-12-01&to=2026-12-31", "", &list)
	if len(list.Measurements) != 1 || list.Measurements[0].BodyFatPct != 14.5 {
		t.Fatalf("list = %+v", list)
	}

	for name, body := range map[string]string{
		"misspelt field": `{"date":"2026-12-05","weight":80}`,
		"no values":      `{"date":"2026-12-05"}`,
		"bad date":       `{"date":"5 Dec","weight_kg":80}`,
	} {
		if res := send(t, "POST", url, body, nil); res.StatusCode != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", name, res.StatusCode)
		}
	}
	if res := send(t, "GET", url+"?from=nope", "", nil); res.StatusCode != http.StatusBadRequest {
		t.Errorf("bad from: status %d, want 400", res.StatusCode)
	}
}
