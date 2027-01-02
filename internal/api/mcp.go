package api

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/agusespa/gym-tracker/internal/store"
	"github.com/agusespa/gym-tracker/internal/webhook"
)

const mcpInstructions = `Gym Tracker holds the user's logged workouts, their routines (workout templates) and their body measurement check-ins.

Weights are kilograms, body measurements centimetres and body fat percent. Dates are YYYY-MM-DD in the user's own time zone.

A routine's exercises are chosen by name from list_exercises; there are no other exercises.

To change a routine, call get_routine, edit the result and pass the whole routine to update_routine. Keep the id of every exercise and set you keep; anything you leave out is deleted, and anything without an id is added. Routines hold no weights: a workout started from a routine takes each set's weight and reps from the last session of that exercise.

Changes reach the user's phone on its next sync.`

// newMCPHandler serves the Model Context Protocol at /mcp.
func newMCPHandler(s *store.Store) http.Handler {
	server := newMCPServer(s)
	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return server
	}, &mcp.StreamableHTTPOptions{
		Stateless:    true,
		JSONResponse: true,
		// The check rejects requests reaching a loopback address under another
		// host name, which is exactly how a cloudflared on the same machine
		// connects. The app is only exposed through the tunnel instead.
		DisableLocalhostProtection: true,
		MaxRequestBodyBytes:        maxBody,
	})
}

type workoutRangeArgs struct {
	From   string `json:"from" jsonschema:"first date, YYYY-MM-DD, inclusive"`
	To     string `json:"to" jsonschema:"last date, YYYY-MM-DD, inclusive; at most 366 days after from"`
	Limit  int    `json:"limit,omitempty" jsonschema:"most workouts to return, 1 to 200; defaults to 50"`
	Cursor string `json:"cursor,omitempty" jsonschema:"next_cursor from the previous call, to get the next page"`
}

type measurementRangeArgs struct {
	From string `json:"from,omitempty" jsonschema:"first date, YYYY-MM-DD, inclusive; leave out for no lower bound"`
	To   string `json:"to,omitempty" jsonschema:"last date, YYYY-MM-DD, inclusive; leave out for no upper bound"`
}

type pageArgs struct {
	Limit  int    `json:"limit,omitempty" jsonschema:"most items to return, 1 to 200; defaults to 50"`
	Cursor string `json:"cursor,omitempty" jsonschema:"next_cursor from the previous call, to get the next page"`
}

type idArgs struct {
	ID string `json:"id" jsonschema:"the id"`
}

type createRoutineArgs struct {
	Name      string          `json:"name" jsonschema:"routine name, e.g. Push A"`
	Split     string          `json:"split,omitempty" jsonschema:"the split it trains: full (whole body), upper, lower, push, pull or custom; leave out when none fits"`
	SplitName string          `json:"split_name,omitempty" jsonschema:"name of a custom split, e.g. Arms; only kept when split is custom"`
	Exercises []exerciseInput `json:"exercises,omitempty" jsonschema:"exercises in order"`
}

type updateRoutineArgs struct {
	ID        string          `json:"id" jsonschema:"id of the routine to change"`
	Name      string          `json:"name" jsonschema:"routine name"`
	Split     string          `json:"split,omitempty" jsonschema:"the split it trains: full (whole body), upper, lower, push, pull or custom; leave out when none fits"`
	SplitName string          `json:"split_name,omitempty" jsonschema:"name of a custom split, e.g. Arms; only kept when split is custom"`
	Exercises []exerciseInput `json:"exercises,omitempty" jsonschema:"the complete list of exercises in order; exercises left out are deleted"`
}

func newMCPServer(s *store.Store) *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: "gym-tracker", Version: "1"}, &mcp.ServerOptions{
		Instructions: mcpInstructions,
	})
	readOnly := &mcp.ToolAnnotations{ReadOnlyHint: true, IdempotentHint: true, OpenWorldHint: new(false)}

	mcp.AddTool(server, &mcp.Tool{
		Name:  "list_workouts",
		Title: "List workouts",
		Description: "Finished workouts dated in a range, oldest first, with each one's exercises and performed sets, plus totals for the whole range (working sets only). " +
			"Returns at most limit workouts; when next_cursor is set, call again with it as cursor for the rest.",
		Annotations: readOnly,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in workoutRangeArgs) (*mcp.CallToolResult, workoutList, error) {
		out, err := workoutRange(ctx, s, in.From, in.To, in.Limit, in.Cursor)
		return nil, out, toolError("list workouts", err)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "get_workout",
		Title:       "Get workout",
		Description: "One finished workout by id.",
		Annotations: readOnly,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in idArgs) (*mcp.CallToolResult, *webhook.Workout, error) {
		snap, err := s.FinishedWorkout(ctx, in.ID)
		if err != nil {
			return nil, nil, toolError("get workout", notFound(err, "finished workout", in.ID))
		}
		return nil, webhook.FromSnapshot(snap), nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "list_exercises",
		Title:       "List exercises",
		Description: "The exercises a routine can use, sorted by name, with what a set records (reps or time) and the equipment.",
		Annotations: readOnly,
	}, func(context.Context, *mcp.CallToolRequest, struct{}) (*mcp.CallToolResult, exerciseList, error) {
		return nil, exerciseList{Exercises: store.Exercises()}, nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:  "list_routines",
		Title: "List routines",
		Description: "Routines with their exercises and planned sets, sorted by name. " +
			"Returns at most limit routines; when next_cursor is set, call again with it as cursor for the rest.",
		Annotations: readOnly,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in pageArgs) (*mcp.CallToolResult, routineList, error) {
		out, err := routinePage(ctx, s, in.Limit, in.Cursor)
		return nil, out, toolError("list routines", err)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "get_routine",
		Title:       "Get routine",
		Description: "One routine by id, with the exercise and set ids needed to update it.",
		Annotations: readOnly,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in idArgs) (*mcp.CallToolResult, store.Routine, error) {
		r, err := s.Routine(ctx, in.ID)
		return nil, r, toolError("get routine", notFound(err, "routine", in.ID))
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "create_routine",
		Title:       "Create routine",
		Description: "Create a new routine. Returns it with its new ids.",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: new(false), OpenWorldHint: new(false)},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in createRoutineArgs) (*mcp.CallToolResult, store.Routine, error) {
		r, err := routineInput{Name: in.Name, Split: in.Split, SplitName: in.SplitName, Exercises: in.Exercises}.routine()
		if err != nil {
			return nil, store.Routine{}, err
		}
		saved, err := s.CreateRoutine(ctx, r)
		return nil, saved, toolError("create routine", err)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:  "update_routine",
		Title: "Update routine",
		Description: "Replace a routine with the given name and complete exercise list. " +
			"Exercises and sets that keep their id are updated, ones without an id are added, and existing ones left out are deleted. " +
			"Call get_routine first and send back everything you want to keep. Returns the saved routine.",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: new(true), IdempotentHint: true, OpenWorldHint: new(false)},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in updateRoutineArgs) (*mcp.CallToolResult, store.Routine, error) {
		r, err := routineInput(in).routine()
		if err != nil {
			return nil, store.Routine{}, err
		}
		saved, err := s.ReplaceRoutine(ctx, r)
		return nil, saved, toolError("update routine", notFound(err, "routine", in.ID))
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:  "list_measurements",
		Title: "List body measurements",
		Description: "Body measurement check-ins dated in a range, oldest first: weight, body fat and circumferences. " +
			"A measurement left out of a check-in was not taken that time.",
		Annotations: readOnly,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in measurementRangeArgs) (*mcp.CallToolResult, measurementList, error) {
		list, err := s.Measurements(ctx, in.From, in.To)
		return nil, measurementList{Measurements: nonNil(list)}, toolError("list measurements", err)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:  "log_measurement",
		Title: "Log body measurements",
		Description: "Record body measurements taken on a date. If that date already has a check-in, the given values replace its values " +
			"and the ones left out stay; otherwise a new check-in is created. Give at least one measurement. Returns the saved check-in.",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: new(false), IdempotentHint: true, OpenWorldHint: new(false)},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in measurementInput) (*mcp.CallToolResult, store.Measurement, error) {
		saved, err := s.LogMeasurement(ctx, in.Date, in.MeasurementValues)
		return nil, saved, toolError("log measurement", err)
	})
	return server
}

// notFound names the record a store.ErrNotFound is about; other errors pass through.
func notFound(err error, what, id string) error {
	if errors.Is(err, store.ErrNotFound) {
		return paramError(fmt.Sprintf("no %s with id %q", what, id))
	}
	return err
}

// toolError passes validation errors to the model so it can correct its
// call, and hides internal ones.
func toolError(what string, err error) error {
	if err == nil {
		return nil
	}
	if clientError(err) {
		return err
	}
	log.Printf("mcp %s: %v", what, err)
	return errors.New("internal error")
}
