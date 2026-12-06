package store

import (
	"context"
	"database/sql"
	"strings"
)

// MeasurementValues are one check-in's measurements. 0 (left out of JSON)
// means not measured.
type MeasurementValues struct {
	WeightKg       float64 `json:"weight_kg,omitempty" jsonschema:"body weight, kg"`
	BodyFatPct     float64 `json:"body_fat_pct,omitempty" jsonschema:"body fat, percent"`
	ChestCm        float64 `json:"chest_cm,omitempty" jsonschema:"chest circumference, cm"`
	WaistCm        float64 `json:"waist_cm,omitempty" jsonschema:"waist circumference, cm"`
	HipsCm         float64 `json:"hips_cm,omitempty" jsonschema:"hips circumference, cm"`
	ArmLeftCm      float64 `json:"arm_left_cm,omitempty" jsonschema:"left upper arm circumference, cm"`
	ArmRightCm     float64 `json:"arm_right_cm,omitempty" jsonschema:"right upper arm circumference, cm"`
	ForearmLeftCm  float64 `json:"forearm_left_cm,omitempty" jsonschema:"left forearm circumference, cm"`
	ForearmRightCm float64 `json:"forearm_right_cm,omitempty" jsonschema:"right forearm circumference, cm"`
	ThighLeftCm    float64 `json:"thigh_left_cm,omitempty" jsonschema:"left thigh circumference, cm"`
	ThighRightCm   float64 `json:"thigh_right_cm,omitempty" jsonschema:"right thigh circumference, cm"`
	CalfLeftCm     float64 `json:"calf_left_cm,omitempty" jsonschema:"left calf circumference, cm"`
	CalfRightCm    float64 `json:"calf_right_cm,omitempty" jsonschema:"right calf circumference, cm"`
}

// values returns pointers to the fields in measureCols order.
func (v *MeasurementValues) values() []*float64 {
	return []*float64{
		&v.WeightKg, &v.BodyFatPct, &v.ChestCm, &v.WaistCm, &v.HipsCm,
		&v.ArmLeftCm, &v.ArmRightCm, &v.ForearmLeftCm, &v.ForearmRightCm,
		&v.ThighLeftCm, &v.ThighRightCm, &v.CalfLeftCm, &v.CalfRightCm,
	}
}

// Measurement is one body measurement check-in.
type Measurement struct {
	ID   string `json:"id"`
	Date string `json:"date"`
	MeasurementValues
}

func measurementSelect(where string) string {
	cols := []string{"id", "date", "updated_at"}
	for _, c := range measureCols {
		cols = append(cols, c.name)
	}
	return "SELECT " + strings.Join(cols, ", ") + " FROM measurements WHERE deleted = 0 AND " + where
}

// scanMeasurements reads rows of measurementSelect and closes them.
func scanMeasurements(rs *sql.Rows) ([]Measurement, []int64, error) {
	defer func() { _ = rs.Close() }()
	var out []Measurement
	var updated []int64
	for rs.Next() {
		var m Measurement
		var at int64
		dst := []any{&m.ID, &m.Date, &at}
		for _, p := range m.values() {
			dst = append(dst, p)
		}
		if err := rs.Scan(dst...); err != nil {
			return nil, nil, err
		}
		out = append(out, m)
		updated = append(updated, at)
	}
	return out, updated, rs.Err()
}

// Measurements returns the live check-ins dated from..to (YYYY-MM-DD,
// inclusive; "" leaves that end open), oldest first.
func (s *Store) Measurements(ctx context.Context, from, to string) ([]Measurement, error) {
	for _, d := range []string{from, to} {
		if d != "" && !dateRe.MatchString(d) {
			return nil, invalid("dates must be YYYY-MM-DD")
		}
	}
	if from != "" && to != "" && to < from {
		return nil, invalid("to is before from")
	}
	rs, err := s.db.QueryContext(ctx,
		measurementSelect("(?1 = '' OR date >= ?1) AND (?2 = '' OR date <= ?2) ORDER BY date, updated_at, id"), from, to)
	if err != nil {
		return nil, err
	}
	out, _, err := scanMeasurements(rs)
	return out, err
}

// LogMeasurement records the non-zero values in v as measured on date. When
// a check-in on that date exists (the latest edited, if several), the values
// are merged into it and the others keep theirs; otherwise a new check-in is
// created. Phones receive it through sync. Returns the saved check-in.
func (s *Store) LogMeasurement(ctx context.Context, date string, v MeasurementValues) (Measurement, error) {
	if !dateRe.MatchString(date) {
		return Measurement{}, invalid("date must be YYYY-MM-DD")
	}
	given := false
	for i, p := range v.values() {
		c := measureCols[i]
		if *p < 0 || *p > c.max {
			return Measurement{}, invalid("%s must be from 0 to %v", c.name, c.max)
		}
		given = given || *p > 0
	}
	if !given {
		return Measurement{}, invalid("give at least one measurement")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Measurement{}, err
	}
	defer func() { _ = tx.Rollback() }()
	rs, err := tx.QueryContext(ctx, measurementSelect("date = ? ORDER BY updated_at DESC, id DESC LIMIT 1"), date)
	if err != nil {
		return Measurement{}, err
	}
	found, updated, err := scanMeasurements(rs)
	if err != nil {
		return Measurement{}, err
	}

	m := Measurement{ID: newID(), Date: date}
	var old int64
	if len(found) > 0 {
		m, old = found[0], updated[0]
	}
	cur := m.values()
	for i, p := range v.values() {
		if *p > 0 {
			*cur[i] = *p
		}
	}

	w := &rowWriter{now: s.nowMs()}
	row := Row{"id": m.ID, "updated_at": w.stamp(old), "deleted": false, "date": m.Date}
	for i, c := range measureCols {
		row[c.name] = *cur[i]
	}
	w.add("measurements", row)
	if err := w.flush(ctx, tx); err != nil {
		return Measurement{}, err
	}
	if err := tx.Commit(); err != nil {
		return Measurement{}, err
	}
	return m, nil
}
