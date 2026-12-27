package scores

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRankAndReload(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 12; i++ {
		if _, err := s.Add(Entry{Name: "A", Score: i * 100, Difficulty: "hard", Date: time.Unix(int64(i), 0).UTC()}); err != nil {
			t.Fatal(err)
		}
	}
	if r, _ := s.Add(Entry{Name: "B", Score: 1150, Difficulty: "hard", Date: time.Now().UTC()}); r != 2 {
		t.Fatalf("rank %d, want 2", r)
	}
	if r, _ := s.Add(Entry{Name: "C", Score: 1, Difficulty: "hard"}); r != 0 {
		t.Fatalf("rank %d, want 0", r)
	}
	if s, err = Open(dir); err != nil {
		t.Fatal(err)
	}
	l := s.List("hard")
	if len(l) != Top || l[0].Score != 1200 || l[1].Name != "B" || len(s.List("all")) != Top || len(s.List("easy")) != 0 {
		t.Fatalf("unexpected list %+v", l)
	}
	left, _ := filepath.Glob(filepath.Join(dir, ".scores-*"))
	if len(left) != 0 {
		t.Fatal("temporary files left behind")
	}
	os.WriteFile(filepath.Join(dir, "scores.json"), []byte("{"), 0o600)
	if _, err := Open(dir); err == nil {
		t.Fatal("damaged file accepted")
	}
}

func TestCleanName(t *testing.T) {
	for in, want := range map[string]string{"  Åsa   K ": "Åsa K", "<b>x</b>": "bxb", "abcdefghijklmnopqrstu": "abcdefghijklmnop", "\u202eabc\x00": "abc", "💥": ""} {
		if got := CleanName(in); got != want {
			t.Errorf("CleanName(%q) = %q, want %q", in, got, want)
		}
	}
}
