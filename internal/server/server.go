// Package server serves the client, the score API and the health check.
package server

import (
	"bytes"
	"compress/gzip"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rom/warthog/internal/config"
	"github.com/rom/warthog/internal/scores"
)

// Limits that keep made-up scores out: a sortie takes at least minSortie,
// and no player earns more than maxRate points a second.
const (
	minSortie = 10 * time.Second
	maxSortie = 3 * time.Hour
	maxRate   = 4000
	maxLevel  = 60
)

// Campaigns and countries the score API accepts.
var (
	Campaigns = []string{"hostomel", "convoy", "kuwait", "iraq", "suwalki"}
	Countries = []string{"us", "ukraine", "nato"}
)

type asset struct {
	body, gz []byte
	etag     string
	ctype    string
}

// Server is an http.Handler.
type Server struct {
	cfg     *config.Config
	log     *slog.Logger
	store   *scores.Store
	version string
	assets  map[string]*asset
	key     [32]byte
	proxies []netip.Prefix
	csp     string

	mu    sync.Mutex
	used  map[string]time.Time // spent sortie tokens
	rates map[string]*window
	now   func() time.Time
}

type window struct {
	start time.Time
	n     int
}

// New prepares the static files (hash, gzip) in memory.
func New(cfg *config.Config, files fs.FS, store *scores.Store, version string, log *slog.Logger) (*Server, error) {
	s := &Server{cfg: cfg, log: log, store: store, version: version, assets: map[string]*asset{}, used: map[string]time.Time{}, rates: map[string]*window{}, now: time.Now}
	if _, err := rand.Read(s.key[:]); err != nil {
		return nil, err
	}
	for _, p := range cfg.TrustedProxies {
		if x, err := netip.ParsePrefix(p); err == nil {
			s.proxies = append(s.proxies, x)
		}
	}
	fa := strings.Join(cfg.FrameAncestors, " ")
	if fa == "" {
		fa = "'none'"
	}
	s.csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; " +
		"media-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors " + fa
	err := fs.WalkDir(files, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasSuffix(p, ".go") {
			return err
		}
		b, err := fs.ReadFile(files, p)
		if err != nil {
			return err
		}
		s.assets["/"+p] = newAsset(p, b)
		return nil
	})
	if s.assets["/index.html"] == nil && err == nil {
		err = fs.ErrNotExist
	}
	return s, err
}

func newAsset(p string, b []byte) *asset {
	sum := sha256.Sum256(b)
	a := &asset{body: b, etag: `"` + hex.EncodeToString(sum[:12]) + `"`, ctype: contentType(p)}
	switch path.Ext(p) {
	case ".js", ".css", ".html", ".json", ".svg", ".bin", ".webmanifest":
		var z bytes.Buffer
		w, _ := gzip.NewWriterLevel(&z, gzip.BestCompression)
		w.Write(b)
		w.Close()
		if z.Len() < len(b)*9/10 {
			a.gz = z.Bytes()
		}
	}
	return a
}

func contentType(p string) string {
	switch path.Ext(p) {
	case ".js":
		return "text/javascript; charset=utf-8"
	case ".webp":
		return "image/webp"
	case ".webmanifest":
		return "application/manifest+json"
	case ".bin":
		return "application/octet-stream"
	case ".json":
		return "application/json"
	}
	if t := mime.TypeByExtension(path.Ext(p)); t != "" {
		return t
	}
	return "application/octet-stream"
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	defer func() {
		if e := recover(); e != nil {
			if e == http.ErrAbortHandler {
				panic(e)
			}
			s.log.Error("panic", "error", e, "path", r.URL.Path)
			http.Error(w, "internal error", http.StatusInternalServerError)
		}
	}()
	h := w.Header()
	h.Set("Content-Security-Policy", s.csp)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	h.Set("Cross-Origin-Opener-Policy", "same-origin")
	h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), gamepad=(self), fullscreen=(self)")
	if r.TLS != nil {
		h.Set("Strict-Transport-Security", "max-age=31536000")
	}
	if s.cfg.AccessLog {
		s.log.Info("request", "method", r.Method, "path", r.URL.Path, "client", s.client(r))
	}
	if !s.hostAllowed(r.Host) {
		http.Error(w, "unknown host", http.StatusMisdirectedRequest)
		return
	}
	switch r.URL.Path {
	case "/healthz":
		s.json(w, http.StatusOK, map[string]string{"status": "ok"})
	case "/api/config":
		s.getOnly(w, r, func() {
			s.json(w, http.StatusOK, map[string]any{"version": s.version, "language": s.cfg.Language, "theme": s.cfg.Theme,
				"difficulty": s.cfg.Difficulty, "quality": s.cfg.Quality, "unlockAll": s.cfg.UnlockAll, "demo": s.cfg.Demo,
				"demoAfter": time.Duration(s.cfg.DemoAfter).Seconds()})
		})
	case "/api/sortie":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", "POST")
			s.fail(w, http.StatusMethodNotAllowed, "method")
			return
		}
		s.json(w, http.StatusOK, map[string]string{"token": s.token()})
	case "/api/scores":
		s.scores(w, r)
	default:
		s.static(w, r)
	}
}

func (s *Server) getOnly(w http.ResponseWriter, r *http.Request, f func()) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		s.fail(w, http.StatusMethodNotAllowed, "method")
		return
	}
	f()
}

func (s *Server) static(w http.ResponseWriter, r *http.Request) {
	s.getOnly(w, r, func() {
		p := path.Clean("/" + r.URL.Path)
		if p == "/" {
			p = "/index.html"
		}
		a := s.assets[p]
		if s.cfg.StaticDir != "" { // development: always from disk
			if b, err := os.ReadFile(filepath.Join(s.cfg.StaticDir, filepath.FromSlash(p))); err == nil {
				a = newAsset(p, b)
			}
		}
		if a == nil {
			http.NotFound(w, r)
			return
		}
		h := w.Header()
		h.Set("Content-Type", a.ctype)
		h.Set("Cache-Control", "no-cache") // revalidated by ETag, so an upgrade is seen at once
		h.Set("Vary", "Accept-Encoding")
		body, tag := a.body, a.etag
		if a.gz != nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") && r.Header.Get("Range") == "" {
			h.Set("Content-Encoding", "gzip")
			body, tag = a.gz, strings.TrimSuffix(a.etag, `"`)+`-gz"`
		}
		h.Set("ETag", tag)
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
	})
}

func (s *Server) scores(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.getOnly(w, r, func() {
			d := r.URL.Query().Get("difficulty")
			if d == "" {
				d = "all"
			}
			if d != "all" && !slices.Contains(config.Difficulties, d) {
				s.fail(w, http.StatusBadRequest, "difficulty")
				return
			}
			s.json(w, http.StatusOK, map[string]any{"difficulty": d, "entries": s.store.List(d)})
		})
		return
	}
	if o := r.Header.Get("Origin"); o != "" {
		if u, err := url.Parse(o); err != nil || u.Host != r.Host {
			s.fail(w, http.StatusForbidden, "origin")
			return
		}
	}
	if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); ct != "application/json" {
		s.fail(w, http.StatusUnsupportedMediaType, "type")
		return
	}
	if !s.allow(s.client(r)) {
		w.Header().Set("Retry-After", "60")
		s.fail(w, http.StatusTooManyRequests, "rate")
		return
	}
	var in struct {
		scores.Entry
		Token string `json:"token"`
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4096))
	if err != nil || json.Unmarshal(b, &in) != nil {
		s.fail(w, http.StatusBadRequest, "body")
		return
	}
	e := in.Entry
	e.Name, e.Date = scores.CleanName(e.Name), s.now().UTC().Truncate(time.Second)
	switch {
	case e.Name == "":
		s.fail(w, http.StatusBadRequest, "name")
	case !slices.Contains(config.Difficulties, e.Difficulty), !slices.Contains(Campaigns, e.Campaign), !slices.Contains(Countries, e.Country), e.Level < 1, e.Level > maxLevel, e.Score < 1:
		s.fail(w, http.StatusBadRequest, "fields")
	default:
		if !s.spend(in.Token, e.Score) {
			s.fail(w, http.StatusUnprocessableEntity, "token")
			return
		}
		rank, err := s.store.Add(e)
		if err != nil {
			s.log.Error("scores not saved", "error", err)
			s.fail(w, http.StatusInternalServerError, "storage")
			return
		}
		s.json(w, http.StatusCreated, map[string]any{"rank": rank, "entries": s.store.List(e.Difficulty)})
	}
}

// token is issued at take-off: time, nonce, HMAC.
func (s *Server) token() string {
	var b [24]byte
	binary.BigEndian.PutUint64(b[:], uint64(s.now().UnixMilli()))
	rand.Read(b[8:])
	m := hmac.New(sha256.New, s.key[:])
	m.Write(b[:])
	return base64.RawURLEncoding.EncodeToString(m.Sum(b[:]))
}

// spend checks a token once: signature, plausible flying time and score.
func (s *Server) spend(tok string, score int) bool {
	b, err := base64.RawURLEncoding.DecodeString(tok)
	if err != nil || len(b) != 24+sha256.Size {
		return false
	}
	m := hmac.New(sha256.New, s.key[:])
	m.Write(b[:24])
	if !hmac.Equal(m.Sum(nil), b[24:]) {
		return false
	}
	now := s.now()
	age := now.Sub(time.UnixMilli(int64(binary.BigEndian.Uint64(b[:8]))))
	if age < minSortie || age > maxSortie || float64(score) > age.Seconds()*maxRate {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, t := range s.used {
		if now.Sub(t) > maxSortie {
			delete(s.used, k)
		}
	}
	id := string(b[:24])
	if _, ok := s.used[id]; ok {
		return false
	}
	s.used[id] = now
	return true
}

func (s *Server) allow(client string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	if len(s.rates) > 4096 {
		for k, w := range s.rates {
			if now.Sub(w.start) > time.Minute {
				delete(s.rates, k)
			}
		}
	}
	w := s.rates[client]
	if w == nil || now.Sub(w.start) > time.Minute {
		w = &window{start: now}
		s.rates[client] = w
	}
	w.n++
	return w.n <= s.cfg.ScoreRate
}

func (s *Server) client(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if !s.cfg.TrustProxyHeaders {
		return host
	}
	trusted := func(h string) bool {
		a, err := netip.ParseAddr(h)
		return err == nil && slices.ContainsFunc(s.proxies, func(p netip.Prefix) bool { return p.Contains(a.Unmap()) })
	}
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(hops) - 1; i >= 0 && trusted(host); i-- {
		h := strings.TrimSpace(hops[i])
		if _, err := netip.ParseAddr(h); err != nil {
			break
		}
		host = h
	}
	return host
}

func (s *Server) hostAllowed(host string) bool {
	if len(s.cfg.AllowedHosts) == 0 {
		return true
	}
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	return slices.ContainsFunc(s.cfg.AllowedHosts, func(a string) bool { return strings.EqualFold(a, host) })
}

func (s *Server) json(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func (s *Server) fail(w http.ResponseWriter, code int, reason string) {
	s.json(w, code, map[string]string{"error": reason})
}

// Redirect sends plain HTTP to HTTPS and answers ACME challenges.
func Redirect(cfg *config.Config) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		const pre = "/.well-known/acme-challenge/"
		if name, ok := strings.CutPrefix(r.URL.Path, pre); ok && cfg.ACMEWebroot != "" {
			if name == "" || strings.ContainsAny(name, "/\\.") {
				http.NotFound(w, r)
				return
			}
			b, err := os.ReadFile(filepath.Join(cfg.ACMEWebroot, filepath.FromSlash(pre), name))
			if err != nil {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "text/plain")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Write(b)
			return
		}
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if cfg.Port != 443 {
			host = net.JoinHostPort(strings.Trim(host, "[]"), strconv.Itoa(cfg.Port))
		}
		http.Redirect(w, r, "https://"+host+r.URL.RequestURI(), http.StatusPermanentRedirect)
	})
}

// CertLoader returns certificates from disk and notices renewed files.
type CertLoader struct {
	cert, key string
	log       *slog.Logger
	mu        sync.Mutex
	cur       *tls.Certificate
	mod       time.Time
	checked   time.Time
}

// NewCertLoader fails when the pair cannot be loaded now.
func NewCertLoader(cert, key string, log *slog.Logger) (*CertLoader, error) {
	l := &CertLoader{cert: cert, key: key, log: log}
	return l, l.load()
}

func (l *CertLoader) load() error {
	st, err := os.Stat(l.cert)
	if err != nil {
		return err
	}
	c, err := tls.LoadX509KeyPair(l.cert, l.key)
	if err != nil {
		return err
	}
	l.cur, l.mod = &c, st.ModTime()
	return nil
}

// Get implements tls.Config.GetCertificate.
func (l *CertLoader) Get(*tls.ClientHelloInfo) (*tls.Certificate, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if time.Since(l.checked) > 30*time.Second {
		l.checked = time.Now()
		if st, err := os.Stat(l.cert); err == nil && !st.ModTime().Equal(l.mod) {
			if err := l.load(); err != nil {
				l.log.Warn("renewed certificate not usable yet", "error", err)
			} else {
				l.log.Info("certificate reloaded")
			}
		}
	}
	return l.cur, nil
}
