//go:build linux && (amd64 || arm64)

package sandbox

import (
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
)

// The sandbox cannot be undone, so the checks run in a child process.
func TestSandbox(t *testing.T) {
	if os.Getenv("SANDBOX_CHILD") == "" {
		c := exec.Command(os.Args[0], "-test.run=TestSandbox$", "-test.v")
		c.Env = append(os.Environ(), "SANDBOX_CHILD="+t.TempDir())
		out, err := c.CombinedOutput()
		t.Logf("%s", out)
		if err != nil {
			t.Fatal(err)
		}
		return
	}
	dir := os.Getenv("SANDBOX_CHILD")
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go http.Serve(ln, http.NotFoundHandler())
	var log strings.Builder
	if err := Apply(Policy{Write: []string{dir}, Log: slog.New(slog.NewTextHandler(io.MultiWriter(&log, os.Stdout), nil))}); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "a"), []byte("x"), 0o600); err != nil {
		t.Errorf("data directory: %v", err)
	}
	if err := os.Rename(filepath.Join(dir, "a"), filepath.Join(dir, "b")); err != nil {
		t.Errorf("rename: %v", err)
	}
	if strings.Contains(log.String(), "landlock,") || strings.Contains(log.String(), "landlock\n") {
		if _, err := os.ReadFile("/etc/passwd"); err == nil {
			t.Error("landlock: /etc/passwd is readable")
		}
	}
	if !strings.Contains(log.String(), "seccomp") {
		t.Skip("no seccomp here")
	}
	if err := exec.Command("/bin/true").Run(); err == nil {
		t.Error("seccomp: a program could be started")
	}
	if _, err := net.Listen("tcp", "127.0.0.1:0"); err == nil {
		t.Error("seccomp: a new listener could be opened")
	}
	// the runtime must still be able to start threads and collect garbage
	var wg sync.WaitGroup
	for range 64 {
		wg.Go(func() { runtime.LockOSThread(); _ = make([]byte, 1<<20); os.ReadDir(dir) })
	}
	wg.Wait()
	runtime.GC()
}
