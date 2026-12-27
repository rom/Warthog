package config

import (
	"io"
	"os"
	"path/filepath"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestPrecedence(t *testing.T) {
	f := filepath.Join(t.TempDir(), "c.json")
	os.WriteFile(f, []byte(`{"port": 1000, "listen": "0.0.0.0", "theme": "desert", "demoAfter": "30s"}`), 0o600)
	c, err := Load([]string{"-config", f, "-port", "3000"}, env(map[string]string{"WARTHOG_PORT": "2000", "WARTHOG_THEME": "arctic"}), io.Discard)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 3000 || c.Theme != "arctic" || c.Listen != "0.0.0.0" || c.DemoAfter.String() != "30s" {
		t.Fatalf("wrong precedence: %+v", c)
	}
}

func TestRejects(t *testing.T) {
	unknown := filepath.Join(t.TempDir(), "c.json")
	os.WriteFile(unknown, []byte(`{"prot": 1}`), 0o600)
	for _, a := range [][]string{
		{"-port", "0"}, {"-port", "70000"}, {"-tls-cert", "x"}, {"-theme", "pink"}, {"-listen", "nope"}, {"-config", unknown},
		{"-frame-ancestors", "https://a.example; script-src *"}, {"-trusted-proxies", "10.0.0.1"}, {"extra"}, {"-redirect-port", "80"},
	} {
		if _, err := Load(a, env(nil), io.Discard); err == nil {
			t.Errorf("%v was accepted", a)
		}
	}
	if _, err := Load(nil, env(map[string]string{"WARTHOG_PORT": "x"}), io.Discard); err == nil {
		t.Error("bad environment value was accepted")
	}
}

func TestExampleConfig(t *testing.T) {
	if _, err := Load([]string{"-config", "../../configs/warthog.json"}, env(nil), io.Discard); err != nil {
		t.Fatal(err)
	}
}
