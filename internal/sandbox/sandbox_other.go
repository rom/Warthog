//go:build !linux || !(amd64 || arm64)

package sandbox

import "errors"

// Apply is only implemented on Linux (amd64 and arm64).
func Apply(p Policy) error {
	if p.Strict {
		return errors.New("the sandbox needs Linux on amd64 or arm64")
	}
	p.Log.Warn("no sandbox on this platform")
	return nil
}
