#!/bin/sh
# glycin encodes screenshots in loaders it starts through bwrap, which SELinux
# blocks inside a container. The container is the sandbox here, so this stand-in
# drops the bwrap options and runs the command that follows --seccomp <fd>.
while [ $# -gt 0 ]; do
  if [ "$1" = --seccomp ]; then
    shift 2
    exec "$@"
  fi
  shift
done
echo "bwrap stand-in: no --seccomp in arguments" >&2
exit 1
