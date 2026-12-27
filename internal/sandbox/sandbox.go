// Package sandbox confines the server to what it needs once it is running:
// read its files, write its data directory and answer on sockets that are
// already open.
package sandbox

import "log/slog"

// Policy is what stays allowed.
type Policy struct {
	Read   []string // readable paths
	Write  []string // readable and writable paths
	User   string   // switch to this user when root
	Group  string
	Strict bool // a missing layer is an error
	Log    *slog.Logger
}
