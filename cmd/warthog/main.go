// Command warthog serves the game Warthog.
package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"github.com/rom/warthog/internal/config"
	"github.com/rom/warthog/internal/sandbox"
	"github.com/rom/warthog/internal/scores"
	"github.com/rom/warthog/internal/server"
	"github.com/rom/warthog/web"
)

var version = "dev" // set by the Makefile

func main() {
	if err := run(); err != nil && !errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(os.Stderr, "warthog:", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load(os.Args[1:], os.Getenv, os.Stderr)
	if err != nil {
		return err
	}
	switch {
	case cfg.Version:
		fmt.Println("warthog", version)
		return nil
	case cfg.PrintConfig:
		e := json.NewEncoder(os.Stdout)
		e.SetIndent("", "  ")
		e.SetEscapeHTML(false)
		return e.Encode(cfg)
	case cfg.CheckConfig:
		fmt.Println("configuration ok")
		return nil
	case cfg.Healthcheck:
		return healthcheck(cfg)
	}
	var level slog.Level
	level.UnmarshalText([]byte(cfg.LogLevel))
	opts := &slog.HandlerOptions{Level: level}
	log := slog.New(slog.NewTextHandler(os.Stderr, opts))
	if cfg.LogJSON {
		log = slog.New(slog.NewJSONHandler(os.Stderr, opts))
	}

	if cfg.DataDir, err = filepath.Abs(cfg.DataDir); err != nil {
		return err
	}
	store, err := scores.Open(cfg.DataDir)
	if err != nil {
		return err
	}
	var files fs.FS = web.Files
	if cfg.StaticDir != "" {
		files = os.DirFS(cfg.StaticDir)
	}
	h, err := server.New(cfg, files, store, version, log)
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	type unit struct {
		srv *http.Server
		ln  net.Listener
	}
	var units []unit
	listen := func(addr string, h http.Handler, tc *tls.Config) error {
		ln, err := net.Listen("tcp", addr)
		if err != nil {
			return err
		}
		if tc != nil {
			ln = tls.NewListener(ln, tc)
		}
		units = append(units, unit{&http.Server{Handler: h, TLSConfig: tc, ReadTimeout: time.Duration(cfg.ReadTimeout), ReadHeaderTimeout: 10 * time.Second,
			WriteTimeout: 5 * time.Minute, IdleTimeout: time.Duration(cfg.IdleTimeout), MaxHeaderBytes: 16 << 10, ErrorLog: slog.NewLogLogger(log.Handler(), slog.LevelDebug)}, ln})
		return nil
	}
	var tc *tls.Config
	scheme := "http"
	if cfg.TLSCert != "" {
		l, err := server.NewCertLoader(cfg.TLSCert, cfg.TLSKey, log)
		if err != nil {
			return err
		}
		tc, scheme = &tls.Config{MinVersion: tls.VersionTLS12, GetCertificate: l.Get, NextProtos: []string{"h2", "http/1.1"}}, "https"
	}
	if err := listen(cfg.Addr(), h, tc); err != nil {
		return err
	}
	if cfg.RedirectPort != 0 {
		if err := listen(cfg.RedirectAddr(), server.Redirect(cfg), nil); err != nil {
			return err
		}
	}
	if cfg.Sandbox {
		if err := sandbox.Apply(sandbox.Policy{Read: cfg.ReadPaths(), Write: []string{cfg.DataDir}, User: cfg.User, Group: cfg.Group, Strict: cfg.SandboxStrict, Log: log}); err != nil {
			return err
		}
	}
	errc := make(chan error, len(units))
	for _, u := range units {
		go func() { errc <- u.srv.Serve(u.ln) }()
	}
	log.Info("warthog is ready", "url", scheme+"://"+cfg.Addr()+"/", "version", version)
	select {
	case err = <-errc:
	case <-ctx.Done():
		log.Info("shutting down")
	}
	sctx, cancel := context.WithTimeout(context.Background(), time.Duration(cfg.ShutdownTimeout))
	defer cancel()
	for _, u := range units {
		u.srv.Shutdown(sctx)
	}
	if errors.Is(err, http.ErrServerClosed) {
		err = nil
	}
	return err
}

// healthcheck is for container and service probes on the same machine.
func healthcheck(cfg *config.Config) error {
	host := cfg.Listen
	if ip := net.ParseIP(host); ip != nil && ip.IsUnspecified() {
		host = "127.0.0.1"
	}
	scheme, c := "http", &http.Client{Timeout: 5 * time.Second}
	if cfg.TLSCert != "" {
		// only asks "is it up" over loopback, the certificate names the public host
		scheme, c.Transport = "https", &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}
	}
	r, err := c.Get(scheme + "://" + net.JoinHostPort(host, strconv.Itoa(cfg.Port)) + "/healthz")
	if err != nil {
		return err
	}
	defer r.Body.Close()
	if r.StatusCode != http.StatusOK {
		return errors.New(r.Status)
	}
	return nil
}
