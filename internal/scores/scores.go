// Package scores keeps the high score lists, one per difficulty, in a JSON
// file that is replaced atomically.
package scores

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
)

// Top is the length of a published list, keep what is stored per difficulty.
const (
	Top  = 10
	keep = 50
)

// Entry is one line of a list.
type Entry struct {
	Name       string    `json:"name"`
	Score      int       `json:"score"`
	Difficulty string    `json:"difficulty"`
	Country    string    `json:"country"`
	Campaign   string    `json:"campaign"`
	Level      int       `json:"level"`
	Date       time.Time `json:"date"`
}

// Store is safe for concurrent use.
type Store struct {
	mu    sync.RWMutex
	path  string
	lists map[string][]Entry
}

// Open reads dir/scores.json if it exists.
func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, err
	}
	s := &Store{path: filepath.Join(dir, "scores.json"), lists: map[string][]Entry{}}
	b, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &s.lists); err != nil {
		return nil, errors.New(s.path + " is damaged: " + err.Error())
	}
	if s.lists == nil {
		s.lists = map[string][]Entry{}
	}
	return s, nil
}

func order(a, b Entry) int {
	if a.Score != b.Score {
		return b.Score - a.Score
	}
	return a.Date.Compare(b.Date)
}

// List returns the best entries of a difficulty, or of all for "all".
func (s *Store) List(difficulty string) []Entry {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []Entry{}
	for d, l := range s.lists {
		if difficulty == "all" || d == difficulty {
			out = append(out, l...)
		}
	}
	slices.SortStableFunc(out, order)
	return out[:min(len(out), Top)]
}

// Add stores e and returns its rank in its list, 0 when it did not make the
// top ten.
func (s *Store) Add(e Entry) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	old := s.lists[e.Difficulty]
	l := append(slices.Clone(old), e)
	slices.SortStableFunc(l, order)
	rank := slices.Index(l, e) + 1
	s.lists[e.Difficulty] = l[:min(len(l), keep)]
	if err := s.save(); err != nil {
		s.lists[e.Difficulty] = old
		return 0, err
	}
	if rank > Top {
		rank = 0
	}
	return rank, nil
}

func (s *Store) save() error {
	b, err := json.MarshalIndent(s.lists, "", " ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(s.path), ".scores-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(b)
	err = errors.Join(err, f.Sync(), f.Close())
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), s.path)
}

// CleanName keeps printable text of up to 16 characters.
func CleanName(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.Is(unicode.M, r) || strings.ContainsRune(" -_.'!", r) {
			return r
		}
		return -1
	}, s)
	r := []rune(strings.Join(strings.Fields(s), " "))
	return strings.TrimSpace(string(r[:min(len(r), 16)]))
}
