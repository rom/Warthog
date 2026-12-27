package server

import (
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/rom/warthog/internal/config"
	"github.com/rom/warthog/internal/scores"
)

func setup(t *testing.T, change func(*config.Config)) (*Server, *time.Time) {
	t.Helper()
	cfg := config.Default()
	if change != nil {
		change(&cfg)
	}
	st, err := scores.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	files := fstest.MapFS{"index.html": {Data: []byte("<!doctype html>" + strings.Repeat("x", 500))}, "js/a.js": {Data: []byte("1")}}
	s, err := New(&cfg, files, st, "test", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	now := time.Unix(1_800_000_000, 0)
	s.now = func() time.Time { return now }
	return s, &now
}

func do(s http.Handler, method, target, body string, hdr ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	if method == "POST" {
		r.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(hdr); i += 2 {
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

func token(t *testing.T, s *Server) string {
	var v struct{ Token string }
	if err := json.Unmarshal(do(s, "POST", "/api/sortie", "").Body.Bytes(), &v); err != nil || v.Token == "" {
		t.Fatal("no token")
	}
	return v.Token
}

func score(tok string, n int) string {
	return fmt.Sprintf(`{"name":"Ada","score":%d,"difficulty":"normal","country":"us","campaign":"kuwait","level":3,"token":%q}`, n, tok)
}

func TestScoreFlow(t *testing.T) {
	s, now := setup(t, nil)
	tok := token(t, s)
	if c := do(s, "POST", "/api/scores", score(tok, 500)).Code; c != 422 {
		t.Fatalf("score right after take-off: %d", c)
	}
	*now = now.Add(time.Minute)
	if c := do(s, "POST", "/api/scores", score(tok, 10_000_000)).Code; c != 422 {
		t.Fatalf("impossible score: %d", c)
	}
	if c := do(s, "POST", "/api/scores", score(tok, 5000), "Origin", "https://evil.example").Code; c != 403 {
		t.Fatalf("foreign origin: %d", c)
	}
	w := do(s, "POST", "/api/scores", score(tok, 5000), "Origin", "http://example.com")
	if w.Code != 201 || !strings.Contains(w.Body.String(), `"rank":1`) {
		t.Fatalf("valid score: %d %s", w.Code, w.Body)
	}
	if c := do(s, "POST", "/api/scores", score(tok, 5000)).Code; c != 422 {
		t.Fatalf("token used twice: %d", c)
	}
	if c := do(s, "POST", "/api/scores", score(tok[:len(tok)-2]+"AA", 5000)).Code; c != 422 {
		t.Fatalf("forged token: %d", c)
	}
	if b := do(s, "GET", "/api/scores?difficulty=all", "").Body.String(); !strings.Contains(b, "Ada") {
		t.Fatalf("list: %s", b)
	}
	if c := do(s, "GET", "/api/scores?difficulty=x", "").Code; c != 400 {
		t.Fatalf("bad difficulty: %d", c)
	}
}

func TestRateLimitPerClient(t *testing.T) {
	s, _ := setup(t, func(c *config.Config) {
		c.ScoreRate = 2
		c.TrustProxyHeaders = true
		c.TrustedProxies = config.List{"192.0.2.0/24"}
	})
	code := func(ip string) int { return do(s, "POST", "/api/scores", "{}", "X-Forwarded-For", ip).Code }
	code("203.0.113.1")
	code("203.0.113.1")
	if c := code("203.0.113.1"); c != 429 {
		t.Fatalf("third request: %d", c)
	}
	if c := code("203.0.113.2"); c != 400 {
		t.Fatalf("other client: %d", c)
	}
}

func TestStaticAndHeaders(t *testing.T) {
	s, _ := setup(t, func(c *config.Config) { c.AllowedHosts = config.List{"example.com"} })
	w := do(s, "GET", "/", "", "Accept-Encoding", "gzip")
	if w.Code != 200 || w.Header().Get("Content-Encoding") != "gzip" || !strings.Contains(w.Header().Get("Content-Security-Policy"), "script-src 'self'") {
		t.Fatalf("index: %d %v", w.Code, w.Header())
	}
	if c := do(s, "GET", "/", "", "Accept-Encoding", "gzip", "If-None-Match", w.Header().Get("ETag")).Code; c != 304 {
		t.Fatalf("etag: %d", c)
	}
	for _, p := range []string{"/nope", "/../go.mod", "/js"} {
		if c := do(s, "GET", p, "").Code; c != 404 {
			t.Errorf("%s: %d", p, c)
		}
	}
	if c := do(s, "GET", "http://other.example/", "").Code; c != 421 {
		t.Errorf("foreign host: %d", c)
	}
	if c := do(s, "DELETE", "/api/scores", "").Code; c != 405 {
		t.Errorf("delete: %d", c)
	}
}

func TestRedirect(t *testing.T) {
	cfg := config.Default()
	cfg.Port = 8443
	w := do(Redirect(&cfg), "GET", "http://game.example:8080/x?y=1", "")
	if w.Code != 308 || w.Header().Get("Location") != "https://game.example:8443/x?y=1" {
		t.Fatalf("%d %s", w.Code, w.Header().Get("Location"))
	}
}
