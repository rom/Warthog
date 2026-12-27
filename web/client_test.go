package web

import (
	"encoding/json"
	"io/fs"
	"regexp"
	"sort"
	"strings"
	"testing"
)

func texts(t *testing.T, name string) map[string]string {
	t.Helper()
	b, err := fs.ReadFile(Files, "i18n/"+name+".json")
	if err != nil {
		t.Fatal(err)
	}
	m := map[string]string{}
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func placeholders(s string) string {
	p := regexp.MustCompile(`\{\w+\}`).FindAllString(s, -1)
	sort.Strings(p)
	return strings.Join(p, " ")
}

// Every text exists in both languages, with the same placeholders.
func TestLanguagesMatch(t *testing.T) {
	en, sv := texts(t, "en"), texts(t, "sv")
	for k, v := range en {
		if s, ok := sv[k]; !ok || (s == "" && k != "hud.oclock") {
			t.Errorf("sv lacks %q", k)
		} else if placeholders(v) != placeholders(sv[k]) {
			t.Errorf("%q: placeholders differ", k)
		}
	}
	for k := range sv {
		if en[k] == "" {
			t.Errorf("en lacks %q", k)
		}
	}
}

// Every literal key the client asks for exists, and every relative import
// and asset path in the code points to an embedded file.
func TestClientReferences(t *testing.T) {
	en := texts(t, "en")
	key := regexp.MustCompile(`\bt\('([\w.]+)'[,)]`)
	imp := regexp.MustCompile(`(?m)^(?:import|export)[^'\n]*from '(\.[^']+)'`)
	err := fs.WalkDir(Files, "js", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(p, ".js") || strings.Contains(p, "vendor") {
			return err
		}
		b, err := fs.ReadFile(Files, p)
		if err != nil {
			return err
		}
		for _, m := range key.FindAllStringSubmatch(string(b), -1) {
			if en[m[1]] == "" {
				t.Errorf("%s: no text for %q", p, m[1])
			}
		}
		for _, m := range imp.FindAllStringSubmatch(string(b), -1) {
			parts := strings.Split(p[:strings.LastIndex(p, "/")]+"/"+m[1], "/")
			var out []string
			for _, s := range parts {
				if s == ".." {
					out = out[:len(out)-1]
				} else if s != "." {
					out = append(out, s)
				}
			}
			if _, err := fs.Stat(Files, strings.Join(out, "/")); err != nil {
				t.Errorf("%s: import %s: %v", p, m[1], err)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []string{"hostomel", "convoy", "kuwait", "iraq", "suwalki"} {
		if _, err := fs.Stat(Files, "assets/cards/"+c+".jpg"); err != nil {
			t.Error(err)
		}
	}
}
