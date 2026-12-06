package api

import (
	"encoding/json"
	"net/http"

	"github.com/agusespa/gym-tracker/internal/store"
)

// measurementList is the response of GET /api/measurements and
// list_measurements.
type measurementList struct {
	Measurements []store.Measurement `json:"measurements"`
}

// measurementInput is the body of POST /api/measurements and the input of
// log_measurement. Unknown fields are rejected so a misspelt one fails
// instead of being dropped.
type measurementInput struct {
	Date string `json:"date" jsonschema:"the day measured, YYYY-MM-DD"`
	store.MeasurementValues
}

func listMeasurementsHandler(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		list, err := s.Measurements(r.Context(), q.Get("from"), q.Get("to"))
		if err != nil {
			writeError(w, "list measurements", err)
			return
		}
		writeJSON(w, http.StatusOK, measurementList{Measurements: nonNil(list)})
	}
}

func logMeasurementHandler(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
		dec.DisallowUnknownFields()
		var in measurementInput
		if err := dec.Decode(&in); err != nil {
			jsonError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
			return
		}
		saved, err := s.LogMeasurement(r.Context(), in.Date, in.MeasurementValues)
		if err != nil {
			writeError(w, "log measurement", err)
			return
		}
		writeJSON(w, http.StatusOK, saved)
	}
}

// nonNil makes an empty list encode as [] rather than null.
func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
