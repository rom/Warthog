//go:build linux && (amd64 || arm64)

package sandbox

import (
	"encoding/binary"
	"errors"
	"fmt"
	"os"
	"os/user"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/unix"
)

// Apply switches user, then stacks the layers. Listening sockets and files
// must be open before.
func Apply(p Policy) error {
	// The bounding set can only be emptied with CAP_SETPCAP, so before
	// root is given up. Capabilities already held are not affected yet.
	bounding := dropBounding()
	if err := dropUser(p); err != nil {
		return err // never optional: running on as root would be a surprise
	}
	layers := []struct {
		name string
		f    func() error
	}{
		{"limits", limits},
		{"capabilities", func() error { return errors.Join(bounding, dropCaps()) }},
		{"no-new-privs", func() error { return all(unix.SYS_PRCTL, unix.PR_SET_NO_NEW_PRIVS, 1, 0) }},
		{"landlock", func() error { return landlock(p) }},
		{"seccomp", seccomp},
	}
	var active []string
	for _, l := range layers {
		if err := l.f(); err != nil {
			if p.Strict {
				return fmt.Errorf("sandbox layer %s: %w", l.name, err)
			}
			p.Log.Warn("sandbox layer missing", "layer", l.name, "error", err)
			continue
		}
		active = append(active, l.name)
	}
	p.Log.Info("sandbox", "active", strings.Join(active, ","))
	return nil
}

// all runs a system call on every thread of the process.
func all(nr, a, b, c uintptr) error {
	if _, _, e := syscall.AllThreadsSyscall(nr, a, b, c); e != 0 {
		return e
	}
	return nil
}

func dropUser(p Policy) error {
	if p.User == "" || os.Getuid() != 0 {
		return nil
	}
	u, err := user.Lookup(p.User)
	if err != nil {
		return err
	}
	gidText := u.Gid
	if p.Group != "" {
		g, err := user.LookupGroup(p.Group)
		if err != nil {
			return err
		}
		gidText = g.Gid
	}
	uid, _ := strconv.Atoi(u.Uid)
	gid, _ := strconv.Atoi(gidText)
	for _, d := range p.Write {
		if err := chown(d, uid, gid); err != nil {
			return err
		}
	}
	if err := errors.Join(syscall.Setgroups([]int{gid}), syscall.Setresgid(gid, gid, gid), syscall.Setresuid(uid, uid, uid)); err != nil {
		return err
	}
	if uid != 0 && syscall.Setuid(0) == nil {
		return errors.New("root could be regained")
	}
	return nil
}

func chown(dir string, uid, gid int) error {
	es, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range es {
		if err := os.Lchown(dir+"/"+e.Name(), uid, gid); err != nil {
			return err
		}
	}
	return os.Lchown(dir, uid, gid)
}

func limits() error {
	return errors.Join(
		unix.Setrlimit(unix.RLIMIT_CORE, &unix.Rlimit{}),
		unix.Setrlimit(unix.RLIMIT_FSIZE, &unix.Rlimit{Cur: 64 << 20, Max: 64 << 20}),
		all(unix.SYS_PRCTL, unix.PR_SET_DUMPABLE, 0, 0),
	)
}

func dropBounding() error {
	for c := uintptr(0); c <= 63; c++ {
		if e := all(unix.SYS_PRCTL, unix.PR_CAPBSET_DROP, c, 0); e != nil {
			if e == unix.EINVAL { // past the last capability
				break
			}
			if e == unix.EPERM { // not root: the bounding set cannot be used anyway
				break
			}
			return e
		}
	}
	return nil
}

func dropCaps() error {
	if e := all(unix.SYS_PRCTL, unix.PR_CAP_AMBIENT, unix.PR_CAP_AMBIENT_CLEAR_ALL, 0); e != nil && e != unix.EINVAL {
		return e
	}
	hdr := unix.CapUserHeader{Version: unix.LINUX_CAPABILITY_VERSION_3}
	var data [2]unix.CapUserData
	err := all(unix.SYS_CAPSET, uintptr(unsafe.Pointer(&hdr)), uintptr(unsafe.Pointer(&data[0])), 0)
	runtime.KeepAlive(&data)
	return err
}

// Landlock UAPI, include/uapi/linux/landlock.h.
const (
	fsExecute   = 1 << 0
	fsWriteFile = 1 << 1
	fsReadFile  = 1 << 2
	fsReadDir   = 1 << 3
	fsRemove    = 1<<4 | 1<<5 // directory, file
	fsMakeDir   = 1 << 7
	fsMakeReg   = 1 << 8
	fsBase      = 1<<13 - 1 // every right of ABI 1
	fsRefer     = 1 << 13   // ABI 2
	fsTruncate  = 1 << 14   // ABI 3
	fsIoctl     = 1 << 15   // ABI 5
	fsOnFiles   = fsExecute | fsWriteFile | fsReadFile | fsTruncate | fsIoctl
	netTCP      = 1<<0 | 1<<1 // ABI 4: bind, connect
	scopes      = 1<<0 | 1<<1 // ABI 6: abstract unix sockets, signals
)

func landlock(p Policy) error {
	abi, _, e := unix.Syscall(unix.SYS_LANDLOCK_CREATE_RULESET, 0, 0, 1)
	if e != 0 {
		return fmt.Errorf("not offered by this kernel: %w", e)
	}
	attr, size := [3]uint64{fsBase}, uintptr(8)
	if abi >= 2 {
		attr[0] |= fsRefer
	}
	if abi >= 3 {
		attr[0] |= fsTruncate
	}
	if abi >= 5 {
		attr[0] |= fsIoctl
	}
	if abi >= 4 { // no rule is added: no new listener, no outgoing connection
		attr[1], size = netTCP, 16
	}
	if abi >= 6 {
		attr[2], size = scopes, 24
	}
	fd, _, e := unix.Syscall(unix.SYS_LANDLOCK_CREATE_RULESET, uintptr(unsafe.Pointer(&attr[0])), size, 0)
	if e != 0 {
		return e
	}
	defer unix.Close(int(fd))
	add := func(path string, rights uint64) error {
		pfd, err := unix.Open(path, unix.O_PATH|unix.O_CLOEXEC, 0)
		if err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
		defer unix.Close(pfd)
		if st, err := os.Stat(path); err == nil && !st.IsDir() {
			rights &= fsOnFiles
		}
		var rule [12]byte // packed struct: u64 rights, s32 fd
		binary.NativeEndian.PutUint64(rule[:], rights&attr[0])
		binary.NativeEndian.PutUint32(rule[8:], uint32(pfd))
		if _, _, e := unix.Syscall6(unix.SYS_LANDLOCK_ADD_RULE, fd, 1, uintptr(unsafe.Pointer(&rule[0])), 0, 0, 0); e != 0 {
			return fmt.Errorf("%s: %w", path, e)
		}
		return nil
	}
	for _, d := range p.Read {
		if err := add(d, fsReadFile|fsReadDir); err != nil {
			return err
		}
	}
	for _, d := range p.Write {
		if err := add(d, fsReadFile|fsReadDir|fsWriteFile|fsTruncate|fsRemove|fsMakeDir|fsMakeReg); err != nil {
			return err
		}
	}
	return all(unix.SYS_LANDLOCK_RESTRICT_SELF, fd, 0, 0)
}

// allowed is everything the Go runtime, net/http and the score file need.
// Any other call fails with EPERM.
var allowed = append([]uintptr{
	unix.SYS_READ, unix.SYS_WRITE, unix.SYS_READV, unix.SYS_WRITEV, unix.SYS_PREAD64, unix.SYS_PWRITE64, unix.SYS_CLOSE,
	unix.SYS_OPENAT, unix.SYS_LSEEK, unix.SYS_FSTAT, unix.SYS_STATX, unix.SYS_GETDENTS64, unix.SYS_READLINKAT, unix.SYS_FACCESSAT, unix.SYS_FACCESSAT2,
	unix.SYS_FCNTL, unix.SYS_FSYNC, unix.SYS_FDATASYNC, unix.SYS_FTRUNCATE, unix.SYS_FCHMOD, unix.SYS_FCHMODAT, unix.SYS_MKDIRAT, unix.SYS_UNLINKAT, unix.SYS_RENAMEAT, unix.SYS_RENAMEAT2, unix.SYS_GETCWD,
	unix.SYS_ACCEPT, unix.SYS_ACCEPT4, unix.SYS_RECVFROM, unix.SYS_RECVMSG, unix.SYS_SENDTO, unix.SYS_SENDMSG, unix.SYS_SHUTDOWN, unix.SYS_GETSOCKNAME, unix.SYS_GETPEERNAME, unix.SYS_SETSOCKOPT, unix.SYS_GETSOCKOPT,
	unix.SYS_SENDFILE, unix.SYS_SPLICE, unix.SYS_PIPE2, unix.SYS_EPOLL_CREATE1, unix.SYS_EPOLL_CTL, unix.SYS_EPOLL_PWAIT, unix.SYS_EPOLL_PWAIT2, unix.SYS_EVENTFD2, unix.SYS_PPOLL,
	unix.SYS_MMAP, unix.SYS_MUNMAP, unix.SYS_MPROTECT, unix.SYS_MADVISE, unix.SYS_MREMAP, unix.SYS_BRK, unix.SYS_MINCORE, unix.SYS_PRCTL,
	unix.SYS_CLONE, unix.SYS_EXIT, unix.SYS_EXIT_GROUP, unix.SYS_FUTEX, unix.SYS_SET_ROBUST_LIST, unix.SYS_RSEQ, unix.SYS_SCHED_YIELD, unix.SYS_SCHED_GETAFFINITY,
	unix.SYS_GETTID, unix.SYS_GETPID, unix.SYS_GETPPID, unix.SYS_GETUID, unix.SYS_GETEUID, unix.SYS_GETGID, unix.SYS_GETEGID, unix.SYS_TGKILL, unix.SYS_KILL,
	unix.SYS_RT_SIGACTION, unix.SYS_RT_SIGPROCMASK, unix.SYS_RT_SIGRETURN, unix.SYS_SIGALTSTACK, unix.SYS_RESTART_SYSCALL,
	unix.SYS_NANOSLEEP, unix.SYS_CLOCK_NANOSLEEP, unix.SYS_CLOCK_GETTIME, unix.SYS_CLOCK_GETRES, unix.SYS_GETTIMEOFDAY, unix.SYS_SETITIMER, unix.SYS_TIMER_CREATE, unix.SYS_TIMER_SETTIME, unix.SYS_TIMER_DELETE,
	unix.SYS_GETRANDOM, unix.SYS_UNAME, unix.SYS_SYSINFO, unix.SYS_PRLIMIT64, unix.SYS_GETRUSAGE,
}, allowedArch...)

func filter() []unix.SockFilter {
	const (
		load = unix.BPF_LD | unix.BPF_W | unix.BPF_ABS
		jeq  = unix.BPF_JMP | unix.BPF_JEQ | unix.BPF_K
		jset = unix.BPF_JMP | unix.BPF_JSET | unix.BPF_K
		jge  = unix.BPF_JMP | unix.BPF_JGE | unix.BPF_K
		ret  = unix.BPF_RET | unix.BPF_K
	)
	f := []unix.SockFilter{
		{Code: load, K: 4}, // seccomp_data.arch
		{Code: jeq, Jt: 1, K: auditArch},
		{Code: ret, K: unix.SECCOMP_RET_KILL_PROCESS},
		{Code: load, K: 0}, // seccomp_data.nr
		{Code: jge, Jf: 1, K: 0x40000000},
		{Code: ret, K: unix.SECCOMP_RET_KILL_PROCESS}, // x32 calls
		// clone3 cannot be inspected; ENOSYS makes callers fall back to clone
		{Code: jeq, Jf: 1, K: unix.SYS_CLONE3},
		{Code: ret, K: unix.SECCOMP_RET_ERRNO | uint32(unix.ENOSYS)},
		// clone only for threads, never for processes; the kernel itself
		// refuses new namespaces together with CLONE_THREAD for user and pid
		{Code: jeq, Jf: 4, K: unix.SYS_CLONE},
		{Code: load, K: 16}, // low half of the first argument
		{Code: jset, Jf: 1, K: unix.CLONE_THREAD},
		{Code: ret, K: unix.SECCOMP_RET_ALLOW},
		{Code: ret, K: unix.SECCOMP_RET_ERRNO | uint32(unix.EPERM)},
	}
	for _, nr := range allowed {
		if nr != unix.SYS_CLONE {
			f = append(f, unix.SockFilter{Code: jeq, Jf: 1, K: uint32(nr)}, unix.SockFilter{Code: ret, K: unix.SECCOMP_RET_ALLOW})
		}
	}
	return append(f, unix.SockFilter{Code: ret, K: unix.SECCOMP_RET_ERRNO | uint32(unix.EPERM)})
}

func seccomp() error {
	f := filter()
	prog := unix.SockFprog{Len: uint16(len(f)), Filter: &f[0]}
	r, _, e := unix.Syscall(unix.SYS_SECCOMP, unix.SECCOMP_SET_MODE_FILTER, unix.SECCOMP_FILTER_FLAG_TSYNC, uintptr(unsafe.Pointer(&prog)))
	runtime.KeepAlive(f)
	if e != 0 {
		return e
	}
	if r != 0 {
		return fmt.Errorf("thread %d was not synchronised", r)
	}
	return nil
}
