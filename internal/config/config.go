// Package config loads the server configuration. Later sources win:
// built-in defaults, the JSON file (-config), WARTHOG_* environment
// variables, command line flags.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Duration is a time.Duration written as "90s" in JSON.
type Duration time.Duration

func (d Duration) MarshalJSON() ([]byte, error) { return json.Marshal(time.Duration(d).String()) }
func (d *Duration) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return errors.New(`durations are strings such as "90s"`)
	}
	return d.Set(s)
}
func (d Duration) String() string { return time.Duration(d).String() }

// Set implements flag.Value.
func (d *Duration) Set(s string) error {
	v, err := time.ParseDuration(s)
	*d = Duration(v)
	return err
}

// List is a comma separated flag.
type List []string

func (l List) String() string { return strings.Join(l, ",") }

// Set implements flag.Value.
func (l *List) Set(s string) error {
	*l = List{}
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			*l = append(*l, p)
		}
	}
	return nil
}

// Difficulties, easiest first.
var Difficulties = []string{"supereasy", "easy", "normal", "hard", "superhard", "insane"}

// Config is the complete configuration.
type Config struct {
	Listen  string `json:"listen"`
	Port    int    `json:"port"`
	DataDir string `json:"dataDir"`

	TLSCert      string `json:"tlsCert"`
	TLSKey       string `json:"tlsKey"`
	RedirectPort int    `json:"redirectPort"`
	ACMEWebroot  string `json:"acmeWebroot"`

	FrameAncestors    List     `json:"frameAncestors"`
	TrustProxyHeaders bool     `json:"trustProxyHeaders"`
	TrustedProxies    List     `json:"trustedProxies"`
	AllowedHosts      List     `json:"allowedHosts"`
	ScoreRate         int      `json:"scoreRate"`
	ReadTimeout       Duration `json:"readTimeout"`
	IdleTimeout       Duration `json:"idleTimeout"`
	ShutdownTimeout   Duration `json:"shutdownTimeout"`

	LogLevel  string `json:"logLevel"`
	LogJSON   bool   `json:"logJSON"`
	AccessLog bool   `json:"accessLog"`

	Language   string   `json:"language"`
	Theme      string   `json:"theme"`
	Difficulty string   `json:"difficulty"`
	Quality    string   `json:"quality"`
	UnlockAll  bool     `json:"unlockAll"`
	Demo       bool     `json:"demo"`
	DemoAfter  Duration `json:"demoAfter"`

	Sandbox       bool   `json:"sandbox"`
	SandboxStrict bool   `json:"sandboxStrict"`
	User          string `json:"user"`
	Group         string `json:"group"`

	StaticDir string `json:"staticDir"`

	// Actions, not configuration.
	PrintConfig bool `json:"-"`
	CheckConfig bool `json:"-"`
	Version     bool `json:"-"`
	Healthcheck bool `json:"-"`
}

// Default returns the built-in settings.
func Default() Config {
	return Config{
		Listen: "127.0.0.1", Port: 8080, DataDir: "data",
		FrameAncestors: List{"'self'"}, TrustedProxies: List{"127.0.0.1/32", "::1/128"}, ScoreRate: 20,
		ReadTimeout: Duration(15 * time.Second), IdleTimeout: Duration(2 * time.Minute), ShutdownTimeout: Duration(10 * time.Second),
		LogLevel: "info", Theme: "hud", Difficulty: "normal", Quality: "auto", DemoAfter: Duration(90 * time.Second),
		Sandbox: true,
	}
}

// flags binds every option once; the same table serves the environment
// (WARTHOG_ + upper case name with "_").
func (c *Config) flags(fs *flag.FlagSet) {
	fs.StringVar(&c.Listen, "listen", c.Listen, "listen address (0.0.0.0 or :: for the network)")
	fs.IntVar(&c.Port, "port", c.Port, "network port")
	fs.StringVar(&c.DataDir, "data-dir", c.DataDir, "directory of the high score file")
	fs.StringVar(&c.TLSCert, "tls-cert", c.TLSCert, "TLS certificate chain (PEM); with -tls-key enables HTTPS")
	fs.StringVar(&c.TLSKey, "tls-key", c.TLSKey, "TLS private key (PEM)")
	fs.IntVar(&c.RedirectPort, "redirect-port", c.RedirectPort, "extra plain HTTP port that redirects to HTTPS (0 = off)")
	fs.StringVar(&c.ACMEWebroot, "acme-webroot", c.ACMEWebroot, "directory served under /.well-known/acme-challenge/ on the redirect port")
	fs.Var(&c.FrameAncestors, "frame-ancestors", "origins that may embed the game, comma separated")
	fs.BoolVar(&c.TrustProxyHeaders, "trust-proxy-headers", c.TrustProxyHeaders, "use X-Forwarded-For from trusted proxies")
	fs.Var(&c.TrustedProxies, "trusted-proxies", "CIDRs whose X-Forwarded-For is believed")
	fs.Var(&c.AllowedHosts, "allowed-hosts", "accepted Host names, comma separated (empty = all)")
	fs.IntVar(&c.ScoreRate, "score-rate", c.ScoreRate, "score submissions per client and minute")
	fs.Var(&c.ReadTimeout, "read-timeout", "time limit for reading a request")
	fs.Var(&c.IdleTimeout, "idle-timeout", "keep-alive limit")
	fs.Var(&c.ShutdownTimeout, "shutdown-timeout", "grace period at shutdown")
	fs.StringVar(&c.LogLevel, "log-level", c.LogLevel, "debug, info, warn or error")
	fs.BoolVar(&c.LogJSON, "log-json", c.LogJSON, "log as JSON")
	fs.BoolVar(&c.AccessLog, "access-log", c.AccessLog, "log every request")
	fs.StringVar(&c.Language, "language", c.Language, "default language, en or sv (empty = the browser's)")
	fs.StringVar(&c.Theme, "theme", c.Theme, "default theme: "+strings.Join(themes, ", "))
	fs.StringVar(&c.Difficulty, "difficulty", c.Difficulty, "default difficulty: "+strings.Join(Difficulties, ", "))
	fs.StringVar(&c.Quality, "quality", c.Quality, "default graphics: "+strings.Join(qualities, ", "))
	fs.BoolVar(&c.UnlockAll, "unlock-all", c.UnlockAll, "all missions are open from the start")
	fs.BoolVar(&c.Demo, "demo", c.Demo, "start in demo mode (kiosk)")
	fs.Var(&c.DemoAfter, "demo-after", "start the demo after this long idle in the menu (0s = never)")
	fs.BoolVar(&c.Sandbox, "sandbox", c.Sandbox, "confine the process: Landlock, seccomp, capabilities")
	fs.BoolVar(&c.SandboxStrict, "sandbox-strict", c.SandboxStrict, "refuse to start when a sandbox layer is missing")
	fs.StringVar(&c.User, "user", c.User, "switch to this user when started as root")
	fs.StringVar(&c.Group, "group", c.Group, "switch to this group when started as root (default: the user's)")
	fs.StringVar(&c.StaticDir, "static-dir", c.StaticDir, "serve the client from this directory (development)")
}

var (
	themes    = []string{"hud", "desert", "arctic", "midnight", "contrast"}
	qualities = []string{"auto", "low", "medium", "high", "ultra"}
	ancestor  = regexp.MustCompile(`^('self'|'none'|(https?://)?[A-Za-z0-9*][A-Za-z0-9.*-]*(:[0-9]{1,5}|:\*)?|\*|https?:|https?://\[[0-9a-fA-F:]+\](:[0-9]{1,5})?)$`)
)

// Load reads all sources and validates the result.
func Load(args []string, getenv func(string) string, out io.Writer) (*Config, error) {
	c := Default()
	probe := flag.NewFlagSet("warthog", flag.ContinueOnError)
	probe.SetOutput(io.Discard)
	tmp := Default()
	var file string
	register := func(fs *flag.FlagSet, c *Config) {
		c.flags(fs)
		fs.StringVar(&file, "config", getenv("WARTHOG_CONFIG"), "JSON configuration file")
		fs.BoolVar(&c.PrintConfig, "print-config", false, "print the effective configuration and exit")
		fs.BoolVar(&c.CheckConfig, "check-config", false, "validate the configuration and exit")
		fs.BoolVar(&c.Version, "version", false, "print the version and exit")
		fs.BoolVar(&c.Healthcheck, "healthcheck", false, "ask a running server for /healthz and exit")
	}
	register(probe, &tmp)
	probeErr := probe.Parse(args) // finds -config; errors are reported below
	if file != "" && probeErr == nil {
		b, err := os.ReadFile(file)
		if err != nil {
			return nil, err
		}
		dec := json.NewDecoder(bytes.NewReader(b))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&c); err != nil {
			return nil, fmt.Errorf("%s: %w", file, err)
		}
		if dec.More() {
			return nil, fmt.Errorf("%s: more than one JSON value", file)
		}
	}
	fs := flag.NewFlagSet("warthog", flag.ContinueOnError)
	fs.SetOutput(out)
	fs.Usage = func() {
		fmt.Fprint(out, "Warthog: close air support in the browser\n\nUsage: warthog [options]\n\nEvery option can also be set in the -config file or as WARTHOG_<NAME>.\n\n")
		fs.PrintDefaults()
	}
	register(fs, &c)
	var envErr error
	fs.VisitAll(func(f *flag.Flag) {
		name := "WARTHOG_" + strings.ToUpper(strings.ReplaceAll(f.Name, "-", "_"))
		if f.Name == "config" || envErr != nil {
			return
		}
		if v := getenv(name); v != "" {
			if err := f.Value.Set(v); err != nil {
				envErr = fmt.Errorf("%s: invalid value %q", name, v)
			}
		}
	})
	if envErr != nil {
		return nil, envErr
	}
	if err := fs.Parse(args); err != nil {
		return nil, err
	}
	if fs.NArg() > 0 {
		return nil, fmt.Errorf("unexpected argument %q", fs.Arg(0))
	}
	return &c, c.Validate()
}

// Validate reports every problem at once.
func (c *Config) Validate() error {
	var errs []error
	bad := func(ok bool, format string, a ...any) {
		if !ok {
			errs = append(errs, fmt.Errorf(format, a...))
		}
	}
	oneOf := func(name, v string, list []string) {
		bad(slices.Contains(list, v), "%s: %q is not one of %s", name, v, strings.Join(list, ", "))
	}
	bad(c.Port >= 1 && c.Port <= 65535, "port: %d is not between 1 and 65535", c.Port)
	bad(c.RedirectPort >= 0 && c.RedirectPort <= 65535, "redirectPort: %d is not between 0 and 65535", c.RedirectPort)
	bad(c.RedirectPort == 0 || c.RedirectPort != c.Port, "redirectPort must differ from port")
	bad(c.RedirectPort == 0 || c.TLSCert != "", "redirectPort needs tlsCert and tlsKey")
	bad(net.ParseIP(c.Listen) != nil || c.Listen == "localhost", "listen: %q is not an IP address", c.Listen)
	bad((c.TLSCert == "") == (c.TLSKey == ""), "tlsCert and tlsKey belong together")
	bad(c.DataDir != "", "dataDir is empty")
	bad(c.Language == "" || c.Language == "en" || c.Language == "sv", "language: %q is not en or sv", c.Language)
	bad(c.ScoreRate > 0, "scoreRate must be positive")
	bad(c.ReadTimeout > 0 && c.IdleTimeout > 0 && c.ShutdownTimeout > 0, "timeouts must be positive")
	bad(c.DemoAfter == 0 || time.Duration(c.DemoAfter) >= 10*time.Second, "demoAfter is shorter than 10s")
	oneOf("theme", c.Theme, themes)
	oneOf("quality", c.Quality, qualities)
	oneOf("difficulty", c.Difficulty, Difficulties)
	oneOf("logLevel", c.LogLevel, []string{"debug", "info", "warn", "error"})
	for _, a := range c.FrameAncestors {
		bad(ancestor.MatchString(a), "frameAncestors: %q is not an origin", a)
	}
	for _, p := range c.TrustedProxies {
		_, err := netip.ParsePrefix(p)
		bad(err == nil, "trustedProxies: %q is not a CIDR", p)
	}
	return errors.Join(errs...)
}

// Addr is the listen address of the game.
func (c *Config) Addr() string { return net.JoinHostPort(c.Listen, strconv.Itoa(c.Port)) }

// RedirectAddr is the listen address of the HTTPS redirect.
func (c *Config) RedirectAddr() string {
	return net.JoinHostPort(c.Listen, strconv.Itoa(c.RedirectPort))
}

// ReadPaths are the paths outside the data directory the server reads.
func (c *Config) ReadPaths() []string {
	var out []string
	for _, p := range []string{c.TLSCert, c.TLSKey} {
		if p == "" {
			continue
		}
		out = append(out, filepath.Dir(p)) // the directory, so renewed files stay readable
		if r, err := filepath.EvalSymlinks(p); err == nil {
			out = append(out, filepath.Dir(r))
		}
	}
	for _, p := range []string{c.ACMEWebroot, c.StaticDir} {
		if p != "" {
			out = append(out, p)
		}
	}
	slices.Sort(out)
	return slices.Compact(out)
}
