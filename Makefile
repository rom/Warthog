VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
BIN     := bin/warthog
PORT    ?= 8080

# The sandbox sets every thread up through the Go runtime, which only works
# without cgo. The result is one static file with the whole game inside.
export CGO_ENABLED=0

.PHONY: all build run dev test browser-test certs install uninstall release image clean

all: build

build:
	go build -trimpath -buildvcs=false -ldflags '-s -w -X main.version=$(VERSION)' -o $(BIN) ./cmd/warthog

run: build
	$(BIN) -port $(PORT)

# serve the client straight from ./web: edit, reload
dev: build
	$(BIN) -port $(PORT) -static-dir web -unlock-all -log-level debug

test:
	go vet ./...
	go test ./...

# needs Node with Playwright and a Chromium
browser-test: build
	node web/tests/smoke.cjs $(BIN)

certs:
	scripts/gen-selfsigned.sh

install: build
	sudo scripts/install.sh

uninstall:
	sudo scripts/install.sh --uninstall

release:
	for t in linux/amd64 linux/arm64 darwin/arm64 windows/amd64; do \
	  o=dist/warthog-$${t%/*}-$${t#*/}; [ $${t%/*} = windows ] && o=$$o.exe; \
	  GOOS=$${t%/*} GOARCH=$${t#*/} go build -trimpath -buildvcs=false -ldflags '-s -w -X main.version=$(VERSION)' -o $$o ./cmd/warthog || exit 1; done

image:
	docker build -t warthog -f deploy/Dockerfile --build-arg VERSION=$(VERSION) .

clean:
	rm -rf bin dist
