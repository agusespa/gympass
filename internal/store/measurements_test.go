package store

import (
	"context"
	"errors"
	"testing"
)

func TestMeasurementColumnsMatchValues(t *testing.T) {
	var v MeasurementValues
	if len(v.values()) != len(measureCols) {
		t.Fatalf("%d values, %d columns", len(v.values()), len(measureCols))
	}
}

// A check-in from the phone syncs like any other row; the read API sees it.
func TestMeasurementSyncs(t *testing.T) {
	s := openTest(t)
	ctx := context.Background()
	row := Row{"id": "m1", "updated_at": int64(100), "deleted": false, "date": "2026-12-05"}
	for _, c := range measureCols {
		row[c.name] = 0.0
	}
	row["weight_kg"], row["body_fat_pct"], row["waist_cm"] = 82.4, 14.5, 81.0
	if _, _, rejected, err := s.Sync(ctx, 0, map[string][]Row{"measurements": {row}}); err != nil || len(rejected) > 0 {
		t.Fatalf("sync: %v %v", err, rejected)
	}

	bad := Row{}
	for k, v := range row {
		bad[k] = v
	}
	bad["id"], bad["body_fat_pct"] = "m2", 101.0
	if _, _, rejected, _ := s.Sync(ctx, 0, map[string][]Row{"measurements": {bad}}); len(rejected) != 1 {
		t.Fatalf("body fat over 100 accepted: %v", rejected)
	}

	list, err := s.Measurements(ctx, "", "")
	if err != nil || len(list) != 1 {
		t.Fatalf("list = %+v, %v", list, err)
	}
	if m := list[0]; m.WeightKg != 82.4 || m.BodyFatPct != 14.5 || m.WaistCm != 81 || m.ChestCm != 0 {
		t.Fatalf("m = %+v", m)
	}
}

func TestLogMeasurement(t *testing.T) {
	s, clock := routineStore(t)
	ctx := context.Background()

	first, err := s.LogMeasurement(ctx, "2026-12-01", MeasurementValues{WeightKg: 83, ChestCm: 104})
	if err != nil || first.ID == "" {
		t.Fatalf("first: %+v %v", first, err)
	}
	clock.advance(1000)
	// Same date: merged into the check-in, values left out kept.
	merged, err := s.LogMeasurement(ctx, "2026-12-01", MeasurementValues{WeightKg: 82.5, BodyFatPct: 15})
	if err != nil || merged.ID != first.ID || merged.WeightKg != 82.5 || merged.ChestCm != 104 || merged.BodyFatPct != 15 {
		t.Fatalf("merged: %+v %v", merged, err)
	}
	if _, err := s.LogMeasurement(ctx, "2026-12-08", MeasurementValues{WaistCm: 80}); err != nil {
		t.Fatal(err)
	}

	all, _ := s.Measurements(ctx, "", "")
	if len(all) != 2 || all[0].Date != "2026-12-01" || all[1].WaistCm != 80 {
		t.Fatalf("all = %+v", all)
	}
	if later, _ := s.Measurements(ctx, "2026-12-02", ""); len(later) != 1 || later[0].Date != "2026-12-08" {
		t.Fatalf("from 12-02 = %+v", later)
	}
	if earlier, _ := s.Measurements(ctx, "", "2026-12-07"); len(earlier) != 1 || earlier[0].Date != "2026-12-01" {
		t.Fatalf("to 12-07 = %+v", earlier)
	}

	// Phones receive the logged rows.
	_, out := changedSince(t, s, 0)
	if len(out["measurements"]) != 2 {
		t.Fatalf("synced = %v", out["measurements"])
	}

	var ve *ValidationError
	for name, call := range map[string]func() error{
		"nothing":  func() error { _, err := s.LogMeasurement(ctx, "2026-12-01", MeasurementValues{}); return err },
		"bad date": func() error { _, err := s.LogMeasurement(ctx, "1 Dec", MeasurementValues{WeightKg: 80}); return err },
		"negative": func() error { _, err := s.LogMeasurement(ctx, "2026-12-01", MeasurementValues{HipsCm: -1}); return err },
		"too large": func() error {
			_, err := s.LogMeasurement(ctx, "2026-12-01", MeasurementValues{BodyFatPct: 120})
			return err
		},
		"range": func() error { _, err := s.Measurements(ctx, "2026-12-09", "2026-12-01"); return err },
	} {
		if err := call(); !errors.As(err, &ve) {
			t.Errorf("%s: err = %v, want a validation error", name, err)
		}
	}
}

// Check-ins sharing a date are ordered by last edit, as the app orders them,
// and the API logs into the latest of them.
func TestSameDayCheckInsOrder(t *testing.T) {
	s := openTest(t)
	ctx := context.Background()
	row := func(id string, at int64, weight float64) Row {
		r := Row{"id": id, "updated_at": at, "deleted": false, "date": "2026-12-05"}
		for _, c := range measureCols {
			r[c.name] = 0.0
		}
		r["weight_kg"] = weight
		return r
	}
	// "a" sorts first by id but was edited last.
	if _, _, rejected, err := s.Sync(ctx, 0, map[string][]Row{"measurements": {row("a", 200, 82), row("b", 100, 83)}}); err != nil || len(rejected) > 0 {
		t.Fatalf("sync: %v %v", err, rejected)
	}
	list, err := s.Measurements(ctx, "", "")
	if err != nil || len(list) != 2 || list[0].ID != "b" || list[1].ID != "a" {
		t.Fatalf("list = %+v, %v", list, err)
	}
	if m, err := s.LogMeasurement(ctx, "2026-12-05", MeasurementValues{WaistCm: 80}); err != nil || m.ID != "a" || m.WeightKg != 82 {
		t.Fatalf("logged into %+v, %v", m, err)
	}
}
